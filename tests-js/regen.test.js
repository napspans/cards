
import assert from "node:assert/strict";
import fs from "node:fs";
import { afterEach, beforeEach, test } from "node:test";
import { CardStore } from "../lib/store.js";
import { regenerate, regenerationOptions, runWorker, systemPrompt } from "../regen.js";
import { FIRST, batch, folder } from "./fixture.js";

const OUTPUT = {
  title: "題", question: "次の案にする", yes_means: "別案を使う", premise: "新しい前提。",
  reasons: ["理由"], reject_reasons: ["別案"], candidate: "b"
};

let root;
let store;
let pending;
let logs;
let requests;

beforeEach(() => {
  root = folder();
  store = new CardStore(root);
  store.addCards(batch());
  pending = store.answer(FIRST, 1, "no", { regenAlive: true });
  logs = [];
  requests = [];
});

afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

async function withApi(fetch, options = {}) {
  await regenerate(store, pending, regenerationOptions({
    backend: "api",
    env: { ANTHROPIC_API_KEY: "stub-key", CARDS_OWNER_NAME: "見本の持ち主" },
    fetch(url, init) {
      requests.push([url, init]);
      return fetch(url, init);
    },
    log: line => logs.push(line),
    ...options
  }));
  return store.getCard(FIRST);
}

function toolResponse(input) {
  return new Response(JSON.stringify({
    content: [{ type: "tool_use", name: "next_card", input }]
  }));
}

function assertFailure(card, kind, message) {
  assert.equal(card.status, "failed");
  assert.equal(card.regen_error.kind, kind);
  assert.equal(card.regen_error.message, message);
  assert.ok(!("regen" in card));
  assert.ok(!logs.join("\n").includes("stub-key"));
  assert.ok(!JSON.stringify(card).includes("stub-key"));
}

test("API の tool_use で次の版を受け取る", async () => {
  const card = await withApi(() => toolResponse(OUTPUT));
  assert.equal(requests.length, 1);
  const [[url, init]] = requests;
  assert.equal(url, "https://api.anthropic.com/v1/messages");
  assert.equal(init.method, "POST");
  assert.equal(init.headers["x-api-key"], "stub-key");
  assert.equal(init.headers["anthropic-version"], "2023-06-01");
  const body = JSON.parse(init.body);
  assert.equal(body.model, "claude-sonnet-5-5");
  assert.ok(body.system.includes("持ち主(見本の持ち主)"));
  assert.ok(body.system.includes("見本の持ち主は、前の会話や設計を"));
  assert.ok(!init.body.includes("stub-key"));
  assert.deepEqual(body.tool_choice, { type: "tool", name: body.tools[0].name });
  assert.equal(body.tools.length, 1);
  assert.deepEqual(body.tools[0].input_schema.required, Object.keys(OUTPUT));
  assert.equal(JSON.parse(body.messages[0].content).answer.kind, "no");
  assert.equal(card.status, "open");
  assert.equal(card.versions.length, 2);
  const latest = card.versions.at(-1);
  assert.equal(latest.made_by, "Claude API (claude-sonnet-5-5)");
  assert.equal(latest.front.title, "集計");
  assert.equal(latest.front.question, OUTPUT.question);
  assert.equal(latest.candidate, "b");
});

test("API の 429 と 529 を利用上限として記録する", async () => {
  for (const status of [429, 529]) {
    const card = await withApi(() => new Response("stub-key", { status }));
    assertFailure(card, "usage", "利用上限のため、今は作り直せません。");
    pending = store.retryRegeneration(FIRST, true);
  }
});

test("API の形の異なる応答とその他の HTTP 失敗を記録する", async () => {
  for (const response of [
    () => toolResponse({ ...OUTPUT, reasons: [3] }),
    () => new Response('{"content":[]}'),
    () => new Response("not JSON"),
    () => new Response("service error", { status: 500 })
  ]) {
    const card = await withApi(response);
    assertFailure(card, "error", "作り直せませんでした。");
    pending = store.retryRegeneration(FIRST, true);
  }
});

test("API の時間切れで通信を中止して失敗を記録する", async () => {
  let aborted = false;
  const card = await withApi((url, { signal }) => new Promise((resolve, reject) => {
    signal.addEventListener("abort", () => {
      aborted = true;
      reject(signal.reason);
    }, { once: true });
  }), { timeout: 0.02 });
  assert.equal(aborted, true);
  assertFailure(card, "error", "作り直せませんでした。");
});

test("既定の none は見本だけを作り直し、通常の通知を送る", async () => {
  const input = batch();
  input.project = "見本";
  input.cards = [{ id: "sample", front: { question: "見本の問い" } }];
  store.resetSample(input);
  store.answer("sample", 1, "direction", { regenAlive: true });
  store.notePush("P", "S", 1, true);
  const controller = new AbortController();
  const commands = [];
  const options = regenerationOptions({
    env: { CARDS_NOTIFY_CMD: '["notifier", "{message}"]' },
    waitForSample: async () => {},
    run(command) {
      commands.push(command);
      return { code: 0 };
    },
    log(line) {
      logs.push(line);
      if (line.includes("notice sent")) {
        controller.abort();
      }
    }
  });
  assert.equal(options.backend, "none");
  await runWorker(store, options, { signal: controller.signal });
  assert.equal(store.regenAlive(), false);
  assert.equal(store.regenAlive(store.getCard("sample")), true);
  assert.equal(store.regenAlive(pending), false);
  assert.equal(store.getCard(FIRST).status, "answered");
  assert.equal(store.getCard(FIRST).regen_stop, "offline");
  assert.equal(store.getCard("sample").versions.at(-1).made_by, "見本の係");
  assert.equal(commands.length, 1);
  assert.equal(commands[0][0], "notifier");
});

test("作り直しの決まりの文は、呼び名が無ければ持ち主と書く", () => {
  const text = systemPrompt({});
  assert.ok(text.startsWith("あなたは、持ち主に 1 つの判断を"));
  assert.ok(text.includes("持ち主は、前の会話や設計を"));
  assert.ok(!text.includes("持ち主(持ち主)"));
});

test("作り直しの決まりの文は、呼び名を設定すると括弧の中に入る", () => {
  const text = systemPrompt({ CARDS_OWNER_NAME: "山田" });
  assert.ok(text.startsWith("あなたは、持ち主(山田)に 1 つの判断を"));
  assert.ok(text.includes("山田は、前の会話や設計を"));
});

test("作り直しの決まりの文は、ファイルで丸ごと差し替えられる", () => {
  const path = root + "/prompt.txt";
  fs.writeFileSync(path, "差し替えた決まり", "utf8");
  assert.equal(systemPrompt({ CARDS_REGEN_PROMPT: path, CARDS_OWNER_NAME: "山田" }), "差し替えた決まり");
});
