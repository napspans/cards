
import assert from "node:assert/strict";
import fs from "node:fs";
import { afterEach, beforeEach, test } from "node:test";
import { CardNotFound } from "../lib/cards.js";
import { CardStore } from "../lib/store.js";
import { folder } from "./fixture.js";

let root;
let store;

beforeEach(() => {
  root = folder();
  store = new CardStore(root);
});

afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

function batch(project) {
  return {
    project, session: "試し", origin: { host: "TEST", sibling: "Claude" },
    cards: [{ front: { question: "一枚目" } }, { front: { question: "二枚目" } }]
  };
}

test("再装填で見本のカードを未回答に戻す", () => {
  const [first, second] = store.addCards(batch("見本"));
  store.answer(first, 1, "yes");
  store.answer(first, 1, "no", { reason: "理由", note: "一言" });
  store.answer(second, 1, "hold");
  store.archive([first]);
  assert.equal(store.reloadSample("試し"), 2);
  const cards = store.listCards("見本", "試し");
  assert.deepEqual(cards.map(card => card.status), ["open", "open"]);
  for (const card of cards) {
    assert.equal(card.versions[0].answer, null);
    assert.deepEqual(card.versions[0].answer_history, []);
    assert.ok(!("archived_at" in card));
  }
});

test("再装填で他のプロジェクトを変えない", () => {
  const [first] = store.addCards(batch("lifelog"));
  store.answer(first, 1, "yes");
  assert.throws(() => store.reloadSample("試し"), CardNotFound);
  assert.equal(store.getCard(first).status, "answered");
});
