
import assert from "node:assert/strict";
import fs from "node:fs";
import { afterEach, beforeEach, test } from "node:test";
import { CardNotFound } from "../lib/cards.js";
import { SAMPLE_LANGUAGES } from "../lib/samples.js";
import { CardStore } from "../lib/store.js";
import { cli, folder, lines } from "./fixture.js";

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
  const input = batch("見本");
  const [first, second] = store.resetSample(input);
  const [ordinary] = store.addCards({ ...input, cards: [{ ...input.cards[0], sample: true }] }, { notice: true });
  store.answer(first, 1, "yes");
  store.answer(first, 1, "no", { reason: "理由", note: "一言" });
  store.answer(second, 1, "hold");
  store.answer(ordinary, 1, "yes");
  store.archive([first]);
  assert.equal(store.reloadSample("見本", "試し"), 2);
  const cards = store.listCards("見本", "試し");
  assert.equal(store.getCard(ordinary).sample, false);
  assert.equal(store.getCard(ordinary).status, "answered");
  const samples = cards.filter(card => card.sample === true);
  assert.deepEqual(samples.map(card => card.status), ["open", "open"]);
  for (const card of samples) {
    assert.equal(card.versions[0].answer, null);
    assert.deepEqual(card.versions[0].answer_history, []);
    assert.ok(!("archived_at" in card));
  }
});

test("再装填で他のプロジェクトを変えない", () => {
  const [first] = store.addCards(batch("lifelog"));
  store.answer(first, 1, "yes");
  assert.throws(() => store.reloadSample("lifelog", "試し"), CardNotFound);
  assert.equal(store.getCard(first).status, "answered");
});

test("見本という名前で push しても入力の印を無視して知らせを出す", () => {
  const input = { ...batch("見本"), sample: true };
  input.cards[0].sample = true;
  const result = cli(root, ["push", "-"], JSON.stringify(input));
  assert.equal(result.status, 0, result.stderr);
  for (const id of lines(result.stdout)) {
    assert.equal(store.getCard(id).sample, false);
  }
  assert.throws(() => store.reloadSample(input.project, input.session), CardNotFound);
  assert.equal(store.readNotices()[0].count, 2);
});

test("印がない旧カードを読むと見本になり、次の書き込みで印が残る", () => {
  const input = batch("見本");
  const [id] = store.addCards(input);
  const path = store.cardPath(id);
  const raw = JSON.parse(fs.readFileSync(path));
  delete raw.sample;
  fs.writeFileSync(path, JSON.stringify(raw));
  assert.equal(store.getCard(id).sample, true);
  assert.equal(Object.hasOwn(JSON.parse(fs.readFileSync(path)), "sample"), false);
  assert.equal(store.reloadSample(input.project, input.session), 1);
  assert.equal(JSON.parse(fs.readFileSync(path)).sample, true);
});

function bundledSample(language) {
  return JSON.parse(fs.readFileSync(new URL("../sample/" + language + ".json", import.meta.url)));
}

test("ファイルを省いた sample は4言語を入れ、再装填は選んだ山札だけを戻す", () => {
  const result = cli(root, ["sample"]);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(lines(result.stdout).length, 40);
  assert.equal(store.listPiles().length, 4);
  for (const language of SAMPLE_LANGUAGES) {
    const { project, session, cards } = bundledSample(language);
    const stored = store.listCards(project, session);
    assert.deepEqual(stored.map(card => card.versions[0].front.title), cards.map(card => card.front.title));
    assert.ok(stored.every(card => card.sample === true));
    store.answer(stored[0].id, 1, "yes");
  }
  const japan = bundledSample("ja");
  const english = bundledSample("en");
  assert.equal(store.reloadSample(english.project, english.session), 10);
  assert.equal(store.listCards(english.project, english.session)[0].status, "open");
  assert.equal(store.listCards(japan.project, japan.session)[0].status, "answered");
});

test("4言語の見本は同じ順序でカードと候補をそろえる", () => {
  const names = [
    ["見本", "お祭りの準備"], ["Sample", "Festival prep"], ["示例", "庙会准备"], ["예시", "축제 준비"]
  ];
  const structure = ({ cards }) => cards.map(({ candidate, back }) => ({
    candidate,
    options: back.candidates.map(({ key, shown }) => ({ key, shown })),
    constraints: back.constraints.length,
    sources: back.sources.length
  }));
  const expected = structure(bundledSample("ja"));
  assert.equal(expected.length, 10);
  SAMPLE_LANGUAGES.forEach((language, index) => {
    const batch = bundledSample(language);
    assert.equal(batch.language, language);
    assert.deepEqual([batch.project, batch.session], names[index]);
    assert.deepEqual(structure(batch), expected);
  });
});
