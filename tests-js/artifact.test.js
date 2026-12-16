import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { cpSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "node:test";
import { appendNotice, noticeKey, NOTICE_LIMIT } from "../lib/artifact-notices.js";
import { listCards, listPiles, publicCard } from "../lib/card-views.js";
import { answerCard, cardsFromBatch } from "../lib/cards.js";
import { sessionForPush, shelve, unshelve } from "../lib/shelf.js";
import { file, folder } from "./fixture.js";
import { promptFor, resultFromOutput, sampleResult } from "../lib/regeneration.js";

const sample = JSON.parse(readFileSync(new URL("../sample/ja.json", import.meta.url)));
const at = "2026-12-12 12:00:00";

test("知らせの鍵は日本語を含む山札の組から安定したASCII値を作る", async function () {
  const project = "東京/横浜";
  const session = "祭り";
  const expected = createHash("sha256").update(JSON.stringify([project, session])).digest("hex");
  assert.equal(await noticeKey(project, session), expected);
  assert.match(expected, /^[a-f0-9]{64}$/);
  assert.notEqual(await noticeKey("東京", "横浜/祭り"), expected);
});

test("知らせは古い順に並び最新の50件だけ残す", function () {
  let notice;
  for (let index = NOTICE_LIMIT + 5; index >= 0; index -= 1) {
    notice = appendNotice(notice, "東京", "祭り", 2, index);
  }
  assert.deepEqual(notice, {
    project: "東京",
    session: "祭り",
    entries: Array.from({ length: 50 }, function (_, index) {
      return { count: 2, last_at: index + 6 };
    })
  });
});

test("山札とカードは既存APIと同じ形になり、内部の失敗詳細と取り下げた版を除く", function () {
  const { project, session } = sample;
  const [first, second] = cardsFromBatch(sample, at, true);
  const failed = {
    ...first, id: "first", status: "failed", discarded: [{}],
    regen_error: { kind: "not_granted", at, message: "detail" }
  };
  const open = { ...second, id: "second" };
  const cards = [open, failed];
  assert.deepEqual({ piles: listPiles(cards) }, {
    piles: [{
      project, session, open: 1, yes: 0, direction: 0, no: 0, hold: 0,
      regenerating: 0, failed: 1, archived: 0, shelved_at: null, last_pushed_at: at, last_answered_at: null
    }]
  });
  const data = { cards: listCards(cards, project, session).map(publicCard) };
  assert.deepEqual(data.cards.map(function (card) { return card.id; }), ["first", "second"]);
  assert.deepEqual(data.cards[0].regen_error, { kind: "not_granted", at });
  assert.equal(Object.hasOwn(data.cards[0], "discarded"), false);
  const originalQuestion = failed.versions[0].front.question;
  data.cards[0].versions[0].front.question = "変更";
  assert.equal(failed.versions[0].front.question, originalQuestion);
});

test("作り直しの依頼、返事の検査、見本の次の版を共通の関数で作る", function () {
  const [card] = cardsFromBatch(sample, at, true);
  const answered = answerCard({ ...card, id: "sample-1" }, 1, {
    kind: "no", note: "先に集合する", reason: "", device: "PC", at
  }, true, "token");
  const decided = [{ title: "確認済み" }];
  const prompt = JSON.parse(promptFor(answered, decided));
  const previous = answered.versions[0];
  assert.equal(prompt.answer.note, "先に集合する");
  assert.deepEqual(prompt.decided, decided);
  assert.notEqual(sampleResult(answered, previous, "remake").front.question, previous.front.question);
  const { front } = previous;
  const output = { ...front, title: "新しい題", question: "新しい案", candidate: "b" };
  assert.equal(resultFromOutput(output, previous, "remake").front.title, front.title);
  assert.equal(resultFromOutput(output, previous, "explain").candidate, previous.candidate);
  assert.deepEqual(resultFromOutput({ ...output, question: "  " }, previous, "remake"), { error: "error" });
});

test("山札の変更は入力を保ち、初回の時刻と実際の変更だけを返す", function () {
  const pile = { project: "旅行", session: "フェーズ 2" };
  const other = { ...pile, session: "費用" };
  const empty = { piles: [] };
  const first = shelve(empty, [pile], at, [pile]);
  const later = "2026-12-17 13:00:00";
  const next = shelve(first.shelf, [pile, other], later, [pile, other]);
  assert.deepEqual(empty, { piles: [] });
  assert.deepEqual(first.shelf.piles, [{ ...pile, shelved_at: at }]);
  assert.deepEqual(next.changed, [other]);
  assert.deepEqual(next.shelf.piles, [...first.shelf.piles, { ...other, shelved_at: later }]);
  assert.equal(sessionForPush(next.shelf, pile.project, pile.session), "フェーズ 2 2");
  assert.deepEqual(unshelve(next.shelf, [other, other]), {
    shelf: first.shelf, changed: [other]
  });
  assert.equal(next.shelf.piles.length, 2);
});

test("デモの DB でアーティファクトの棚を読み書きし、更新を購読して見本を戻す", async function (context) {
  const root = folder();
  context.after(function () {
    rmSync(root, { force: true, recursive: true });
  });
  writeFileSync(join(root, "package.json"), '{"type":"module"}');
  for (const [source, target] of [
    ["lib", "lib"], ["web/js", "js"], ["demo/demo.js", "demo.js"], ["sample", "sample"]
  ]) {
    cpSync(file(source), join(root, target), { recursive: true });
  }
  const storage = new Map();
  const globals = {
    window: {},
    document: { readyState: "loading", addEventListener() {} },
    localStorage: {
      getItem(name) {
        return storage.get(name);
      },
      setItem(name, value) {
        storage.set(name, value);
      }
    },
    async fetch(url) {
      return {
        ok: true,
        json() {
          return JSON.parse(readFileSync(url, "utf8"));
        }
      };
    }
  };
  for (const [name, value] of Object.entries(globals)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    context.after(function () {
      if (previous) {
        Object.defineProperty(globalThis, name, previous);
      } else {
        delete globalThis[name];
      }
    });
  }
  await import(pathToFileURL(join(root, "demo.js")));
  const { createArtifactBackend } = await import(pathToFileURL(join(root, "js/artifact-backend.js")));
  const backend = createArtifactBackend(window.claude);
  const db = await window.claude.use("db");
  const shelf = db.doc("config/shelf");
  let updates = 0;
  await backend.observe(function () {
    updates += 1;
  }, function (offline) {
    assert.equal(offline, false);
  });
  const snapshot = await db.collection("cards").get();
  const cards = snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }));
  assert.equal((await shelf.get()).exists, false);
  assert.deepEqual(await backend.api("/api/piles"), { piles: listPiles(cards) });
  const names = listPiles(cards).map(({ project, session }) => ({ project, session }));
  function post(piles, shelved) {
    return backend.api("/api/shelf", { method: "POST", body: JSON.stringify({ piles, shelved }) });
  }
  await assert.rejects(post([], true), /bad_request/);
  await assert.rejects(post([...names, { project: "別", session: "別" }], true), /not_found/);
  assert.equal((await shelf.get()).exists, false);
  const before = updates;
  assert.deepEqual(await post(names, true), { piles: names });
  assert.ok(updates > before);
  const stored = (await shelf.get()).data();
  assert.equal(stored.piles.length, 4);
  assert.ok(stored.piles.every(pile => pile.shelved_at));
  assert.deepEqual(await backend.api("/api/piles"), { piles: listPiles(cards, stored) });
  assert.deepEqual(await post(names, true), { piles: [] });
  assert.deepEqual(await post([names[0]], false), { piles: [names[0]] });
  assert.equal((await shelf.get()).data().piles.length, 3);
  const options = { method: "POST", body: "{}" };
  assert.deepEqual(await backend.api("/api/sample/reload", options), { reloaded: 0 });
  assert.deepEqual((await shelf.get()).data(), { piles: [] });
  assert.deepEqual(await backend.api("/api/piles"), { piles: listPiles(cards) });
});
