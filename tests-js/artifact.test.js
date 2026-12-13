import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { appendNotice, noticeKey, NOTICE_LIMIT } from "../lib/artifact-notices.js";
import { listCards, listPiles, publicCard } from "../lib/card-views.js";
import { answerCard, cardsFromBatch } from "../lib/cards.js";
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
      regenerating: 0, failed: 1, archived: 0, last_pushed_at: at, last_answered_at: null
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
