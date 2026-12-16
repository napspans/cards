
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import http from "node:http";
import { join } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { UNCLEAR_REASON } from "../lib/cards.js";
import { CardStore } from "../lib/store.js";
import { regenerate, regenerationOptions } from "../regen.js";
import { createCardsServer } from "../server.js";
import { FIRST, ORIGIN, PROJECT, QUERY, SESSION, batch, cli, file, folder, lines, writeJson } from "./fixture.js";

let root;
let data;
let store;
let server;
let instant;
const pileArgs = ["--project", PROJECT, "--session", SESSION];

beforeEach(async () => {
  root = folder();
  data = join(root, "data");
  const web = join(root, "web");
  fs.mkdirSync(web);
  fs.writeFileSync(join(web, "index.html"), "<h1>カード</h1>");
  fs.writeFileSync(join(web, "app.js"), "void 0");
  fs.writeFileSync(join(root, "store.py"), "公開範囲の外");
  instant = undefined;
  store = new CardStore(data, { now: () => instant ?? new Date() });
  server = createCardsServer(data, web);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
});

afterEach(async () => {
  if (server?.listening) {
    const closed = once(server, "close");
    server.close();
    await closed;
  }
  fs.rmSync(root, { recursive: true, force: true });
});

async function request(path, { payload, raw, userAgent, method } = {}) {
  const body = payload === undefined ? raw : JSON.stringify(payload);
  const headers = {};
  if (body !== undefined) {
    headers["Content-Length"] = Buffer.byteLength(body);
    headers["Content-Type"] = "application/json";
  }
  if (userAgent) {
    headers["User-Agent"] = userAgent;
  }
  const result = http.request({
    hostname: "127.0.0.1", port: server.address().port, path,
    method: method ?? (body === undefined ? "GET" : "POST"), headers, timeout: 5000
  });
  result.once("timeout", () => result.destroy(new Error("HTTP timeout")));
  const incoming = once(result, "response");
  result.end(body);
  const [response] = await incoming;
  assert.equal(response.headers["cache-control"], "no-store");
  const chunks = [];
  for await (const chunk of response) {
    chunks.push(chunk);
  }
  let value = Buffer.concat(chunks).toString("utf8");
  if (response.headers["content-type"].startsWith("application/json")) {
    assert.equal(response.headers["content-type"], "application/json; charset=utf-8");
    value = JSON.parse(value);
  }
  return [response.statusCode, value];
}

function answer({ id = FIRST, userAgent, ...fields } = {}) {
  return request("/api/cards/" + id + "/answer", { payload: { version: 1, kind: "yes", ...fields }, userAgent });
}

function unanswer(id = FIRST, version = 1) {
  return request("/api/cards/" + id + "/unanswer", { payload: { version } });
}

async function pile() {
  const [status, body] = await request("/api/piles");
  assert.equal(status, 200);
  return body.piles[0];
}

function regenOnce(mode = "ok", timeout = 5) {
  const log = join(root, "fake-claude.jsonl");
  const result = spawnSync(process.execPath, [
    file("regen.js"), "--data-dir", data, "--regen", "claude-cli", "--claude", file("tests-js/fake_claude.js"),
    "--timeout", String(timeout), "--once"
  ], {
    env: { ...process.env, FAKE_CLAUDE_MODE: mode, FAKE_CLAUDE_LOG: log },
    encoding: "utf8", timeout: 10_000
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, "");
  return { ...result, log };
}

function apiError([actual, body], expected) {
  assert.equal(actual, expected, JSON.stringify(body));
  assert.deepEqual(Object.keys(body), ["error"]);
  const codes = { 400: "bad_request", 404: "not_found", 409: "conflict" };
  assert.equal(body.error, codes[expected]);
}

test("push、山札の集計、公開カードを取得する", async () => {
  const ids = store.addCards(batch());
  assert.equal(ids[0], FIRST);
  assert.match(ids[1], /^c-\d{8}-\d{6}-[0-9a-f]{4}$/);
  assert.deepEqual(await request("/api/health"), [200, { ok: true, regen: false }]);
  assert.deepEqual(await pile(), {
    project: PROJECT, session: SESSION, open: 2, yes: 0, no: 0, direction: 0, hold: 0,
    regenerating: 0, failed: 0, archived: 0, shelved_at: null, last_answered_at: null, last_pushed_at: store.getCard(FIRST).origin.at
  });
  const [status, { cards }] = await request("/api/cards?" + QUERY);
  assert.equal(status, 200);
  assert.deepEqual(cards.map(card => card.id).sort(), [...ids].sort());
  for (const card of cards) {
    assert.ok("back" in card);
    assert.ok(!("discarded" in card));
    assert.ok(!("host" in card.origin));
    assert.match(card.origin.at, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
    const version = card.versions[0];
    assert.equal(version.made_at, card.origin.at);
    assert.equal(version.made_by, ORIGIN.sibling);
    assert.equal(version.answer, null);
    assert.deepEqual(version.front.reasons, []);
  }
});

test("見本の API は4言語を入れ、指定した山札の印付きカードだけ戻す", async () => {
  const path = "/api/sample/reload";
  assert.deepEqual(await request(path, { payload: {} }), [200, { reloaded: 40 }]);
  const [status, { piles }] = await request("/api/piles");
  assert.equal(status, 200);
  assert.equal(piles.length, 4);
  const english = { project: "Sample", session: "Festival prep" };
  const [sample] = store.listCards(english.project, english.session);
  const [ordinary] = store.addCards({
    ...batch(), ...english, cards: [{ id: "ordinary", sample: true, front: { question: "An ordinary card" } }]
  });
  store.answer(sample.id, 1, "yes");
  store.answer(ordinary, 1, "yes");
  assert.deepEqual(await request(path, { payload: english }), [200, { reloaded: 10 }]);
  assert.equal(store.getCard(sample.id).status, "open");
  assert.equal(store.getCard(ordinary).status, "answered");
  assert.equal(store.getCard(ordinary).sample, false);
  apiError(await request(path, { payload: { session: english.session } }), 400);
});

test("新旧のカードを前提付きで公開する", async () => {
  const input = batch();
  const premise = "今の状態。\n<em>新しい状態。</em>";
  input.cards[0].front.premise = premise;
  const pushed = cli(data, ["push", "-"], JSON.stringify(input));
  assert.equal(pushed.status, 0, pushed.stderr);
  const [first, second] = lines(pushed.stdout);
  assert.equal(store.getCard(first).versions[0].front.premise, premise);
  const older = store.getCard(second);
  assert.equal(older.versions[0].front.premise, "");
  delete older.versions[0].front.premise;
  writeJson(store.cardPath(second), older);
  const [status, { cards }] = await request("/api/cards?" + QUERY);
  assert.equal(status, 200);
  const fronts = new Map(cards.map(card => [card.id, card.versions[0].front]));
  assert.equal(fronts.get(first).premise, premise);
  assert.equal(fronts.get(second).premise, "");
});

test("説明の依頼に前提を渡し、空なら元の前提を引き継ぐ", async () => {
  const input = batch();
  input.cards[0].front.premise = "元の前提。";
  store.addCards(input);
  store.touchHeartbeat();
  const [status, { card }] = await answer({ kind: "no", reason: UNCLEAR_REASON });
  assert.equal(status, 200);
  assert.equal(card.regen.mode, "explain");
  const { log } = regenOnce("empty-premise");
  const prompt = JSON.parse(JSON.parse(fs.readFileSync(log, "utf8")).stdin);
  assert.equal(prompt.mode, "explain");
  assert.equal(prompt.versions[0].front.premise, "元の前提。");
  const latest = store.getCard(FIRST).versions.at(-1);
  assert.equal(latest.explain, true);
  assert.equal(latest.candidate, "a");
  assert.equal(latest.front.premise, "元の前提。");
});

test("説明の作り直しを普通の作り直しの上限に数えない", () => {
  store.addCards(batch());
  for (const [index, reason] of [UNCLEAR_REASON, "", "", ""].entries()) {
    const pending = store.answer(FIRST, index + 1, "no", { reason, regenAlive: true });
    assert.equal(pending.status, "regenerating");
    assert.equal(store.completeRegeneration(FIRST, pending.regen.token, { question: "案を使う" }, "a", "係"), true);
  }
  const card = store.answer(FIRST, 5, "no", { regenAlive: true });
  assert.equal(card.status, "answered");
  assert.equal(card.regen_stop, "limit");
});

test("説明を二回作り直すと上限に達する", () => {
  store.addCards(batch());
  for (const version of [1, 2]) {
    const pending = store.answer(FIRST, version, "direction", { reason: UNCLEAR_REASON, regenAlive: true });
    assert.equal(pending.regen.mode, "explain");
    assert.equal(store.completeRegeneration(FIRST, pending.regen.token, { question: "案を使う" }, "a", "係"), true);
  }
  const card = store.answer(FIRST, 3, "no", { reason: UNCLEAR_REASON, regenAlive: true });
  assert.equal(card.status, "answered");
  assert.equal(card.regen_stop, "limit");
  assert.ok(!("regen" in card));
});

test("見本は Claude を呼ばずに次の版を作る", async () => {
  const input = batch();
  input.project = "見本";
  store.resetSample(input);
  let calls = 0;
  const options = regenerationOptions({
    backend: "claude-cli", waitForSample: async () => {}, log: () => {}, run: () => { calls += 1; }
  });
  let pending = store.answer(FIRST, 1, "no", { regenAlive: true });
  await regenerate(store, pending, options);
  let latest = store.getCard(FIRST).versions.at(-1);
  assert.equal(latest.version, 2);
  assert.equal(latest.made_by, "見本の係");
  assert.equal(latest.candidate, "b");
  assert.equal(latest.front.question, "別の候補を使う");
  assert.equal(latest.front.yes_means, "別の候補を使う");
  assert.deepEqual(latest.front.reasons, ["前の案は否認されたので、別の候補を出した(見本)"]);
  pending = store.answer(FIRST, 2, "no", { reason: UNCLEAR_REASON, regenAlive: true });
  await regenerate(store, pending, options);
  latest = store.getCard(FIRST).versions.at(-1);
  assert.equal(calls, 0);
  assert.equal(latest.explain, true);
  assert.equal(latest.front.premise, "説明を足した版(見本)。");
  assert.equal(store.reloadSample(input.project, SESSION), 2);
  const reloaded = store.getCard(FIRST);
  assert.equal(reloaded.versions.length, 1);
  assert.ok(!("explain" in reloaded.versions[0]));
  assert.ok(!("regen" in reloaded));
  assert.equal(reloaded.status, "open");
});

test("sample は通知せずに見本のカードだけを入れ直す", () => {
  const input = batch();
  input.project = "見本";
  const [first] = store.resetSample(input);
  const outside = batch();
  outside.cards = [{ id: "outside", front: { question: "残すカード" } }];
  store.addCards(outside);
  const path = join(root, "sample-input.json");

  input.project = "Sample";
  input.session = "別の見本";
  input.cards = [{ id: first, front: { question: "新しいカード" } }];
  writeJson(path, input);
  const replaced = cli(data, ["sample", path]);
  assert.equal(replaced.status, 0, replaced.stderr);
  assert.deepEqual(lines(replaced.stdout), [first]);
  assert.deepEqual(store.listCards("見本", SESSION), []);
  const cards = store.listCards(input.project, input.session);
  assert.equal(cards.length, 1);
  assert.equal(cards[0].versions[0].front.question, "新しいカード");
  assert.equal(store.getCard("outside").project, PROJECT);
  assert.equal(fs.existsSync(store.noticesPath), false);
});

test("承認と保留の枚数を増やし、端末を記録する", async () => {
  const [, second] = store.addCards(batch());
  const [status, { card }] = await answer({ userAgent: "Mozilla/5.0 (iPhone)" });
  assert.equal(status, 200);
  assert.ok("back" in card);
  assert.equal(card.status, "answered");
  const answered = card.versions[0].answer;
  assert.equal(answered.device, "iPhone");
  let counts = await pile();
  assert.deepEqual([counts.open, counts.yes], [1, 1]);
  assert.equal(counts.last_answered_at, answered.at);
  const [holdStatus, held] = await answer({ id: second, kind: "hold", userAgent: "iPad" });
  assert.equal(holdStatus, 200);
  assert.equal(held.card.status, "held");
  assert.equal(held.card.versions[0].answer.device, "iPad");
  counts = await pile();
  assert.deepEqual([counts.open, counts.yes, counts.hold], [0, 1, 1]);
});

test("承認を取り消すと履歴と山札の枚数を更新する", async () => {
  store.addCards(batch());
  const [status, answered] = await answer({ note: "承認したときの一言" });
  assert.equal(status, 200);
  const before = await pile();
  const [unanswerStatus, result] = await unanswer();
  const { card } = result;
  assert.equal(unanswerStatus, 200);
  assert.equal(card.status, "open");
  assert.equal(card.versions[0].answer, null);
  assert.deepEqual(card.versions[0].answer_history, [answered.card.versions[0].answer]);
  const after = await pile();
  assert.equal(after.open, before.open + 1);
  assert.equal(after.yes, before.yes - 1);
  assert.deepEqual(await unanswer(), [200, result]);
});

test("前の版の答えを取り消すとそれより新しい版を取り下げる", async () => {
  store.addCards(batch());
  const pending = store.answer(FIRST, 1, "no", { regenAlive: true });
  assert.equal(store.completeRegeneration(FIRST, pending.regen.token, { question: "二つ目の案？" }, "b", "テスト"), true);
  const second = store.getCard(FIRST).versions[1];
  const [status, response] = await unanswer();
  assert.equal(status, 200);
  assert.ok(!("discarded" in response.card));
  const card = store.getCard(FIRST);
  assert.equal(card.status, "open");
  assert.equal(card.versions.length, 1);
  assert.equal(card.versions[0].answer, null);
  assert.deepEqual(card.versions[0].answer_history, [pending.versions[0].answer]);
  assert.equal(card.discarded.length, 1);
  const { discarded_at, ...discarded } = card.discarded[0];
  assert.ok(discarded_at);
  assert.deepEqual(discarded, second);
  assert.ok(!("reopened_at" in card));
});

test("保留を取り消すと未回答に戻る", async () => {
  store.addCards(batch());
  assert.equal((await answer({ kind: "hold" }))[0], 200);
  const [status, { card }] = await unanswer();
  assert.equal(status, 200);
  assert.equal(card.status, "open");
  assert.equal(card.versions[0].answer, null);
  assert.equal((await pile()).hold, 0);
});

test("答えを取り消すと作り直しの状態も消える", async () => {
  store.addCards(batch());
  for (const field of ["regen", "regen_error", "regen_stop"]) {
    const card = store.answer(FIRST, 1, "no", { regenAlive: field !== "regen_stop" });
    const token = card.regen?.token;
    if (field === "regen_error") {
      assert.equal(store.failRegeneration(FIRST, token, "error", "失敗"), true);
    }
    assert.ok(field in store.getCard(FIRST));
    assert.equal((await unanswer())[0], 200);
    const reopened = store.getCard(FIRST);
    assert.equal(reopened.status, "open");
    assert.ok(!(field in reopened));
    if (token) {
      assert.equal(store.completeRegeneration(FIRST, token, { question: "古い依頼の案？" }, "b", "テスト"), false);
    }
  }
});

test("無効な版や済みのカードの答えを取り消せない", async () => {
  store.addCards(batch());
  apiError(await unanswer("bad%2Fid"), 400);
  apiError(await unanswer("missing"), 404);
  apiError(await unanswer(FIRST, true), 400);
  apiError(await unanswer(FIRST, 2), 404);
  assert.equal((await answer())[0], 200);
  assert.deepEqual(store.archive([FIRST], { project: PROJECT, session: SESSION }), [FIRST]);
  apiError(await unanswer(), 409);
});

test("答えの振り分け直しで前の答えを履歴に残す", async () => {
  store.addCards(batch());
  const [firstStatus, first] = await answer({ kind: "no", reason: "前提が違う", note: "前の一言" });
  assert.equal(firstStatus, 200);
  const [secondStatus, second] = await answer({ kind: "direction", note: "新しい一言", userAgent: "Android" });
  assert.equal(secondStatus, 200);
  const version = second.card.versions[0];
  assert.deepEqual(version.answer_history, [first.card.versions[0].answer]);
  assert.equal(version.answer.note, "新しい一言");
  assert.equal(version.answer.device, "Android");
  const result = await pile();
  assert.deepEqual([result.open, result.no, result.direction], [1, 0, 1]);
});

test("前の版の答えを直すとそれより新しい版を取り下げる", async () => {
  store.addCards(batch());
  store.touchHeartbeat();
  for (const kind of ["yes", "no"]) {
    const start = store.answer(FIRST, 1, "no", { regenAlive: true });
    const token = start.regen.token;
    assert.equal(store.completeRegeneration(FIRST, token, { question: "二つ目の案？" }, "b", "テスト"), true);
    store.answer(FIRST, 2, "direction", { note: "第2版への回答", regenAlive: true });
    const pending = store.getCard(FIRST).regen.token;
    assert.equal(store.completeRegeneration(FIRST, pending, { question: "三つ目の案？" }, "b", "テスト"), true);
    const later = store.getCard(FIRST).versions.slice(1);
    const [status, response] = await answer({ kind });
    assert.equal(status, 200);
    const card = store.getCard(FIRST);
    assert.equal(card.versions.length, 1);
    assert.equal(card.versions[0].answer.kind, kind);
    assert.deepEqual(card.discarded.slice(-2), later.map(version => ({
      ...version, discarded_at: card.versions[0].answer.at
    })));
    assert.ok(!("discarded" in response.card));
    if (kind === "yes") {
      assert.equal(card.status, "answered");
      assert.ok(!("regen" in card));
    } else {
      assert.equal(card.status, "regenerating");
      assert.ok(![token, pending].includes(card.regen.token));
    }
  }
  const [status, { cards }] = await request("/api/cards?" + QUERY);
  assert.equal(status, 200);
  for (const card of cards) {
    assert.ok("back" in card);
    assert.ok(!("discarded" in card));
  }
  const pull = cli(data, ["pull", ...pileArgs, "--json"]);
  assert.equal(pull.status, 0, pull.stderr);
  assert.equal(JSON.parse(pull.stdout).cards[0].discarded.length, 4);
});

test("係の印の時刻で作り直しの可否を決める", async () => {
  store.addCards(batch());
  let [status, result] = await answer({ kind: "no" });
  assert.equal(status, 200);
  assert.equal(result.card.status, "answered");
  assert.equal(result.card.regen_stop, "offline");
  assert.ok(!("regen" in result.card));
  const pull = ["pull", ...pileArgs];
  assert.match(cli(data, pull).stdout, /  作り直し 係が動いていなかった/);
  store.touchHeartbeat();
  assert.deepEqual(await request("/api/health"), [200, { ok: true, regen: true }]);
  [status, result] = await answer({ kind: "no" });
  assert.equal(status, 200);
  assert.equal(result.card.status, "regenerating");
  assert.match(result.card.regen.token, /^[0-9a-f]{16}$/);
  assert.ok(!("regen_stop" in result.card));
  assert.equal(result.card.regen.mode, "remake");
  assert.match(cli(data, pull).stdout, /  状態 作り直し中/);
  const expired = Date.now() / 1000 - 21;
  fs.utimesSync(store.heartbeat, expired, expired);
  assert.deepEqual(await request("/api/health"), [200, { ok: true, regen: false }]);
});

test("作り直し係に文脈を渡し、次の版を未回答で追加する", async () => {
  const input = batch();
  input.cards = input.cards.slice(0, 1);
  store.addCards(input);
  const decision = batch();
  decision.cards = [{
    id: "decided", front: { title: "決定", question: "これで決める？", yes_means: "この条件を使う" }
  }];
  store.addCards(decision);
  store.answer("decided", 1, "yes");
  store.archive(["decided"]);
  decision.cards[0].id = "outside";
  decision.session = "別の山";
  store.addCards(decision);
  store.answer("outside", 1, "yes");
  store.answer(FIRST, 1, "no", { reason: "前提が違う", note: "一言", regenAlive: true });
  const { stdout, log } = regenOnce();
  assert.match(stdout, /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d candidate-a ok \d+\.\d{2}\n$/);
  assert.equal(store.regenAlive(), true);
  const card = store.getCard(FIRST);
  assert.equal(card.status, "open");
  assert.equal(card.versions.length, 2);
  assert.ok(!("regen" in card));
  const latest = card.versions.at(-1);
  assert.equal(latest.version, 2);
  assert.equal(latest.made_by, "claude -p (sonnet)");
  assert.equal(card.reopened_at, latest.made_at);
  assert.equal(latest.candidate, "b");
  assert.equal(latest.answer, null);
  assert.deepEqual(latest.answer_history, []);
  assert.equal(latest.front.title, "集計");
  assert.equal(latest.front.detail_html, "");
  assert.equal(latest.front.reasons.length, 3);
  assert.equal(latest.front.reject_reasons.length, 3);
  assert.equal(card.back.candidates[1].shown, true);

  const record = JSON.parse(fs.readFileSync(log, "utf8"));
  assert.ok(record.argv.includes("--no-session-persistence"));
  assert.equal(record.argv[record.argv.indexOf("--tools") + 1], "");
  const schema = JSON.parse(record.argv[record.argv.indexOf("--json-schema") + 1]);
  assert.equal(schema.additionalProperties, false);
  assert.deepEqual(new Set(schema.required), new Set(Object.keys(schema.properties)));
  assert.deepEqual(record.cwd_entries, []);
  assert.equal(fs.existsSync(record.cwd), false);
  const prompt = JSON.parse(record.stdin);
  assert.ok(record.stdin.includes("前提が違う"));
  assert.deepEqual(prompt.answer, { kind: "no", reason: "前提が違う", note: "一言" });
  assert.deepEqual(prompt.versions[0].answer, prompt.answer);
  assert.equal(prompt.back.purpose, "集計の設計");
  assert.deepEqual(prompt.back.sources, ["設計書"]);
  assert.equal(prompt.mode, "remake");
  assert.equal(prompt.versions[0].front.premise, "");
  assert.equal(latest.front.premise, "説明を追加する。");
  assert.deepEqual(prompt.decided, [{ title: "決定", question: "これで決める？", yes_means: "この条件を使う" }]);
  const counts = await pile();
  assert.deepEqual([counts.no, counts.open, counts.yes], [1, 1, 0]);
  assert.match(cli(data, ["pull", ...pileArgs]).stdout, /  版 第 2 版/);
});

test("none の印は見本の回答だけを作り直し中にする", async () => {
  store.addCards(batch());
  const sample = batch();
  sample.project = "見本";
  sample.cards = [{ id: "sample", front: { question: "見本の問い" } }];
  store.resetSample(sample);
  store.touchHeartbeat("none");
  assert.deepEqual(await request("/api/health"), [200, { ok: true, regen: false }]);
  const [status, regular] = await answer({ kind: "no" });
  assert.equal(status, 200);
  assert.equal(regular.card.status, "answered");
  assert.equal(regular.card.regen_stop, "offline");
  assert.ok(!("regen" in regular.card));
  const [sampleStatus, pending] = await answer({ id: "sample", kind: "no" });
  assert.equal(sampleStatus, 200);
  assert.equal(pending.card.status, "regenerating");
  assert.equal(pending.card.regen.mode, "remake");
});

test("--once は作り直し待ちのカードをすべて処理する", () => {
  const ids = store.addCards(batch());
  for (const id of ids) {
    store.answer(id, 1, "no", { regenAlive: true });
  }
  const { stdout, log } = regenOnce();
  assert.deepEqual(lines(stdout).map(line => line.split(" ")[2]).sort(), [...ids].sort());
  assert.equal(lines(fs.readFileSync(log, "utf8")).length, ids.length);
  for (const id of ids) {
    const card = store.getCard(id);
    assert.equal(card.status, "open");
    assert.equal(card.versions.length, 2);
  }
  assert.equal(regenOnce().stdout, "");
});

test("作り直しの失敗を記録し、印がある場合だけやり直す", async () => {
  store.addCards(batch());
  const retry = () => request("/api/cards/" + FIRST + "/retry", { method: "POST" });
  apiError(await retry(), 409);
  for (const mode of ["error", "badjson", "slow", "usage"]) {
    const pending = store.answer(FIRST, 1, "direction", { regenAlive: true });
    regenOnce(mode, mode === "slow" ? 1 : 5);
    const failed = store.getCard(FIRST);
    assert.equal(failed.status, "failed");
    assert.equal(failed.regen_error.kind, mode === "usage" ? "usage" : "error");
    assert.ok(!("regen" in failed));

    fs.unlinkSync(store.heartbeat);
    assert.deepEqual(await retry(), [409, { error: "regen_unavailable" }]);
    assert.deepEqual(store.getCard(FIRST), failed);
    store.touchHeartbeat();
    const [status, { card }] = await retry();
    assert.equal(status, 200);
    assert.equal(card.status, "regenerating");
    assert.notEqual(card.regen.token, pending.regen.token);
    assert.ok(!("regen_error" in card));
  }
});

test("API は作り直しの失敗を種類で返す", async () => {
  store.addCards(batch());
  const pending = store.answer(FIRST, 1, "direction", { regenAlive: true });
  assert.equal(store.failRegeneration(FIRST, pending.regen.token, "usage", "利用上限です。"), true);
  const [status, { cards }] = await request("/api/cards?" + QUERY);
  const failed = cards.find(card => card.id === FIRST);
  assert.equal(status, 200);
  assert.deepEqual(failed.regen_error, { kind: "usage", at: store.getCard(FIRST).regen_error.at });
  assert.equal(store.getCard(FIRST).regen_error.message, "利用上限です。");
  assert.deepEqual(await request("/api/cards/" + FIRST + "/retry", { method: "POST" }), [
    409, { error: "regen_unavailable" }
  ]);
});

test("古い依頼の印では成功も失敗も保存しない", () => {
  store.addCards(batch());
  const first = store.answer(FIRST, 1, "no", { regenAlive: true });
  const changed = store.answer(FIRST, 1, "direction", { regenAlive: true });
  const token = first.regen.token;
  assert.notEqual(token, changed.regen.token);
  assert.equal(store.completeRegeneration(FIRST, token, {}, "b", "テスト"), false);
  assert.equal(store.failRegeneration(FIRST, token, "error", "作り直せませんでした。"), false);
  assert.deepEqual(store.getCard(FIRST), changed);
});

test("係が動いていなくても回数上限を優先する", async () => {
  store.addCards(batch());
  for (const version of [1, 2, 3]) {
    const pending = store.answer(FIRST, version, "no", { regenAlive: true });
    assert.equal(store.completeRegeneration(FIRST, pending.regen.token, { question: "次の版？" }, "b", "テスト"), true);
  }
  const card = store.answer(FIRST, 4, "no");
  assert.equal(card.status, "answered");
  assert.equal(card.regen_stop, "limit");
  assert.ok(!("regen" in card));
  assert.equal((await pile()).no, 4);
  assert.match(cli(data, ["pull", ...pileArgs]).stdout, /  作り直し 3 回で止めた/);
});

test("origin にホスト名が無くても push できる", () => {
  const input = batch();
  delete input.origin.host;
  const result = cli(data, ["push", "-"], JSON.stringify(input));
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(new Set(Object.keys(store.getCard(FIRST).origin)), new Set(["sibling", "at"]));
});

test("回答、作り直し、済みの日時で最後に入れた日時は変わらない", async () => {
  const input = batch();
  input.cards = input.cards.slice(0, 1);
  instant = new Date("2026-12-10T23:00:00+09:00");
  store.addCards(input);
  assert.equal((await pile()).last_pushed_at, "2026-12-10 23:00:00");
  input.cards[0].id = "second-push";
  instant = new Date("2026-12-11T01:00:00+09:00");
  store.addCards(input);
  const latest = store.getCard("second-push").origin.at;
  assert.equal((await pile()).last_pushed_at, latest);
  instant = new Date("2026-12-12T12:00:00+09:00");
  const pending = store.answer("second-push", 1, "no", { regenAlive: true });
  assert.equal(store.completeRegeneration("second-push", pending.regen.token, input.cards[0].front, "a", ORIGIN.sibling), true);
  store.answer("second-push", 2, "yes");
  assert.equal((await pile()).last_pushed_at, latest);
  assert.deepEqual(store.archive(undefined, { project: PROJECT, session: SESSION }), ["second-push"]);
  assert.equal((await pile()).last_pushed_at, latest);
});

test("未回答がある山札を優先し、動きの新しい順に並べる", async () => {
  for (const [day, name] of ["先の山", "次の山", "回答済みの山"].entries()) {
    const input = batch();
    input.session = name;
    input.cards = [{ id: "card-" + (day + 1), front: { question: "この案で進める？" } }];
    instant = new Date(Date.UTC(2026, 11, day + 1, 3));
    store.addCards(input);
  }
  assert.equal((await answer({ id: "card-3" }))[0], 200);
  const [status, { piles }] = await request("/api/piles");
  assert.equal(status, 200);
  assert.deepEqual(piles.map(each => each.session), ["次の山", "先の山", "回答済みの山"]);
});

test("無効な push ではカードを一枚も保存しない", async () => {
  const invalid = Array.from({ length: 5 }, batch);
  delete invalid[0].project;
  delete invalid[1].session;
  delete invalid[2].origin.sibling;
  invalid[3].cards[1].front.question = "  ";
  invalid[4].cards[1].id = FIRST;
  for (const input of invalid) {
    const result = cli(data, ["push", "-"], JSON.stringify(input));
    assert.equal(result.status, 1);
    assert.match(result.stderr.trimEnd(), /。$/);
    assert.deepEqual(await request("/api/piles"), [200, { piles: [] }]);
  }
});

test("ファイルの置き換えに失敗した push を巻き戻す", () => {
  const failing = new CardStore(data, {
    replace(source, target) {
      if (target !== store.cardPath(FIRST)) {
        throw new Error("書き込み失敗");
      }
      fs.renameSync(source, target);
    }
  });
  assert.throws(() => failing.addCards(batch()), /書き込み失敗/);
  assert.deepEqual(fs.readdirSync(store.cardsDir), []);
});

test("無効な回答、カード ID、本文を拒否する", async () => {
  store.addCards(batch());
  apiError(await answer({ kind: "maybe" }), 400);
  apiError(await answer({ id: "missing" }), 404);
  apiError(await answer({ version: 2 }), 404);
  apiError(await answer({ version: null }), 400);
  apiError(await answer({ version: true }), 400);
  for (const version of ["1.0", "1e0"]) {
    apiError(await request("/api/cards/" + FIRST + "/answer", {
      raw: '{"version":' + version + ',"kind":"yes","ignored":{"version":1}}'
    }), 400);
  }
  apiError(await answer({ note: "あ".repeat(2001) }), 400);
  apiError(await answer({ reason: "あ".repeat(201) }), 400);
  apiError(await answer({ id: "bad%2Fid" }), 400);
  apiError(await request("/api/cards/" + FIRST + "/answer", { raw: Buffer.alloc(65_537, "x") }), 400);
  apiError(await request("/api/cards/" + FIRST + "/answer", { raw: "[" }), 400);
  assert.equal((await pile()).open, 2);
});

test("静的配信を web の配下に制限する", async () => {
  assert.deepEqual(await request("/"), [200, "<h1>カード</h1>"]);
  assert.deepEqual(await request("/app.js"), [200, "void 0"]);
  for (const path of ["/../store.py", "/%2e%2e/store.py", "/..%5cstore.py"]) {
    apiError(await request(path), 404);
  }
  apiError(await request("/api/cards", { payload: batch() }), 404);
});

test("CLI で push、pull、piles、archive を使う", async () => {
  const source = join(root, "入力.json");
  writeJson(source, batch());
  const pushed = cli(data, ["push", source]);
  assert.equal(pushed.status, 0, pushed.stderr);
  const [first, second] = lines(pushed.stdout);
  assert.equal(first, FIRST);
  assert.equal((await answer({ note: "集計する", reason: "これで決まり" }))[0], 200);
  const text = cli(data, ["pull", ...pileArgs]);
  assert.equal(text.status, 0, text.stderr);
  const headings = lines(text.stdout).filter(line => line.startsWith("## "));
  assert.deepEqual(headings, ["## 承認", "## 方向は合ってる", "## 否認", "## 保留", "## 未回答"]);
  for (const value of [first, second, "この案で進める？", "これで決まり", "集計する", "PC"]) {
    assert.ok(text.stdout.includes(value));
  }
  const json = cli(data, ["pull", ...pileArgs, "--json"]);
  assert.equal(json.status, 0, json.stderr);
  const card = JSON.parse(json.stdout).cards.find(card => card.id === first);
  assert.equal(card.back.purpose, "集計の設計");
  assert.equal(card.versions[0].answer.note, "集計する");
  const piles = cli(data, ["piles"]);
  assert.equal(piles.status, 0, piles.stderr);
  assert.match(piles.stdout, /未回答 1/);

  const archived = cli(data, ["archive", ...pileArgs]);
  assert.equal(archived.status, 0, archived.stderr);
  assert.deepEqual(lines(archived.stdout), [first]);
  const [status, visible] = await request("/api/cards?" + QUERY);
  assert.equal(status, 200);
  assert.deepEqual(visible.cards.map(card => card.id), [second]);
  const [allStatus, all] = await request("/api/cards?" + QUERY + "&include_archived=1");
  assert.equal(allStatus, 200);
  const saved = all.cards.find(card => card.id === first);
  assert.equal(saved.status, "archived");
  assert.ok("archived_at" in saved);
  assert.ok("back" in saved);
  const counts = await pile();
  assert.deepEqual([counts.yes, counts.archived], [0, 1]);
  apiError(await answer(), 409);
});

test("ID を指定した archive は山札と全 ID を検証する", async () => {
  const [, second] = store.addCards(batch());
  assert.equal((await answer({ kind: "hold" }))[0], 200);
  const args = ["archive", ...pileArgs, "--ids", FIRST];
  assert.equal(cli(data, [...args, second]).status, 1);
  assert.equal(store.getCard(FIRST).status, "held");
  assert.equal(cli(data, ["archive", "--project", "別の山", "--session", SESSION, "--ids", FIRST]).status, 1);
  const archived = cli(data, args);
  assert.equal(archived.status, 0, archived.stderr);
  assert.deepEqual(lines(archived.stdout), [FIRST]);
});

const firstPile = { project: PROJECT, session: SESSION };
const secondPile = { project: PROJECT, session: SESSION + " 2" };

function extraCard(pile = firstPile) {
  return { ...pile, origin: ORIGIN, cards: [{ front: { question: "追加しますか？" } }] };
}

test("山札をまとめて一度だけ保存し、再指定で時刻を変えず、変更分だけを返す", async function (context) {
  store.addCards(batch());
  store.addCards(extraCard(secondPile));
  assert.equal((await pile()).shelved_at, null);
  assert.equal(fs.existsSync(store.shelfPath), false);
  const rename = context.mock.method(fs, "renameSync");
  const writes = function () {
    return rename.mock.calls.filter(call => call.arguments[1] === store.shelfPath).length;
  };
  const piles = [firstPile, secondPile];
  const body = { piles: [...piles, firstPile], shelved: true };
  instant = new Date("2026-12-16T15:10:11Z");
  assert.deepEqual(store.setShelf(body), piles);
  assert.equal(writes(), 1);
  const saved = JSON.parse(fs.readFileSync(store.shelfPath));
  assert.deepEqual(saved.piles, piles.map(name => ({ ...name, shelved_at: "2026-12-17 00:10:11" })));
  instant = new Date("2026-12-17T07:00:00Z");
  assert.deepEqual(store.setShelf(body), []);
  assert.equal(writes(), 1);
  assert.deepEqual(store.readShelf(), saved);
  const payload = { ...body, shelved: false };
  assert.deepEqual(await request("/api/shelf", { payload }), [200, { piles }]);
  assert.deepEqual(await request("/api/shelf", { payload }), [200, { piles: [] }]);
  assert.equal(writes(), 2);
  assert.deepEqual(store.readShelf(), { piles: [] });
});

test("山札の不正な指定や存在しない山札を含む操作は全体を拒む", async function () {
  store.addCards(batch());
  for (const payload of [
    {}, null, { piles: [], shelved: true }, { piles: firstPile, shelved: false },
    { piles: [firstPile], shelved: 1 }, { piles: [firstPile], shelved: "false" },
    { piles: [firstPile, null], shelved: true },
    { piles: [{ ...firstPile, project: "   " }], shelved: true },
    { piles: [{ ...firstPile, session: 2 }], shelved: false },
    { piles: [{ ...firstPile, session: "a".repeat(65536) }], shelved: true }
  ]) {
    apiError(await request("/api/shelf", { payload }), 400);
  }
  const payload = { piles: [firstPile, secondPile], shelved: true };
  apiError(await request("/api/shelf", { payload }), 404);
  assert.equal(fs.existsSync(store.shelfPath), false);
  assert.deepEqual(await request("/api/shelf", { payload: { ...payload, piles: [firstPile] } }),
    [200, { piles: [firstPile] }]);
  const original = fs.readFileSync(store.shelfPath);
  apiError(await request("/api/shelf", { payload }), 404);
  assert.deepEqual(fs.readFileSync(store.shelfPath), original);
});

test("壊れた棚を空とみなさず、上書きも投入もしない", async function () {
  store.addCards(batch());
  const payload = { piles: [firstPile], shelved: true };
  for (const invalid of [
    "{", "null", "{}", '{"piles":false}', '{"piles":[null]}',
    JSON.stringify({ piles: [{ ...firstPile, shelved_at: "2026-02-30 12:00:00" }] }),
    Buffer.from([255])
  ]) {
    fs.writeFileSync(store.shelfPath, invalid);
    assert.deepEqual(await request("/api/piles"), [500, { error: "internal_error" }]);
    assert.deepEqual(await request("/api/shelf", { payload }), [500, { error: "internal_error" }]);
    assert.throws(() => store.addCards(extraCard()));
    assert.deepEqual(fs.readFileSync(store.shelfPath), Buffer.from(invalid));
  }
  assert.equal(store.listCards(PROJECT, SESSION).length, 2);
});

test("連番は同じカテゴリのアーカイブだけを避け、ホームの山札と知らせに足す", function () {
  const input = extraCard();
  store.addCards(input);
  store.setShelf({ piles: [firstPile], shelved: true });
  function push(pile) {
    const [id] = store.addCards(extraCard(pile), { notice: true });
    return store.getCard(id).session;
  }
  assert.equal(push(firstPile), secondPile.session);
  assert.equal(push(firstPile), secondPile.session);
  assert.equal(store.listCards(PROJECT, secondPile.session).length, 2);
  assert.deepEqual(store.takeDueNotices(0).map(({ last_at, ...notice }) => notice), [{ ...secondPile, count: 2 }]);
  assert.equal(push(firstPile), secondPile.session);
  assert.deepEqual(store.readNotices(), []);
  store.setShelf({ piles: [secondPile], shelved: true });
  assert.equal(push(firstPile), SESSION + " 3");
  assert.equal(push(secondPile), SESSION + " 2 2");
  assert.equal(push({ ...firstPile, project: "別" }), SESSION);
});

test("しまった山札でも回答とカードの済みを独立して扱える", async function () {
  store.addCards(batch());
  store.setShelf({ piles: [firstPile], shelved: true });
  const time = (await pile()).shelved_at;
  assert.ok(time);
  assert.equal((await answer())[0], 200);
  assert.deepEqual(store.archive([FIRST]), [FIRST]);
  assert.equal((await pile()).archived, 1);
  assert.equal((await pile()).shelved_at, time);
  store.setShelf({ piles: [firstPile], shelved: false });
  assert.equal(store.getCard(FIRST).status, "archived");
  assert.equal(store.listCards(PROJECT, SESSION).length, 1);
  assert.equal(store.listCards(PROJECT, SESSION, true).length, 2);
});

test("見本の再装填は棚を保ち、入れ直しは対象だけを戻す", function () {
  store.resetSample(batch());
  store.addCards(extraCard(secondPile));
  store.setShelf({ piles: [firstPile, secondPile], shelved: true });
  store.reloadSample(PROJECT, SESSION);
  assert.equal(store.readShelf().piles.length, 2);
  store.resetSample(batch());
  assert.deepEqual(store.listPiles().map(pile => Boolean(pile.shelved_at)), [false, true]);
  assert.equal(store.readShelf().piles[0].session, secondPile.session);
});

test("CLI の山札操作、時刻順の一覧と JSON、連番の標準エラー", function () {
  store.addCards(batch());
  const output = PROJECT + " / " + SESSION;
  const result = cli(data, ["shelve", ...pileArgs]);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(lines(result.stdout), [output]);
  assert.equal(cli(data, ["shelve", ...pileArgs]).stdout, "");
  const pushed = cli(data, ["push", "-"], JSON.stringify(extraCard()));
  assert.equal(pushed.status, 0);
  assert.deepEqual(lines(pushed.stderr), ["「" + SESSION + "」はアーカイブ済みのため、「" + SESSION + " 2」に入れました。"]);
  assert.deepEqual(lines(pushed.stdout), store.listCards(PROJECT, secondPile.session).map(card => card.id));
  instant = new Date("2099-01-01T00:00:00Z");
  store.setShelf({ piles: [secondPile], shelved: true });
  store.addCards(extraCard());
  const listing = lines(cli(data, ["piles"]).stdout);
  assert.equal(listing[0], output + " 3");
  assert.equal(listing[2], output + " 2 [アーカイブ 2099-01-01 09:00:00]");
  assert.equal(listing[4], output + " [アーカイブ " + store.listPiles()[2].shelved_at + "]");
  assert.deepEqual(JSON.parse(cli(data, ["piles", "--json"]).stdout), { piles: store.listPiles() });
  const restored = cli(data, ["unshelve", ...pileArgs]);
  assert.equal(restored.status, 0, restored.stderr);
  assert.deepEqual(lines(restored.stdout), [output]);
  assert.equal(cli(data, ["unshelve", ...pileArgs]).stdout, "");
});
