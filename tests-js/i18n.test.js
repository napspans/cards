import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { cardEvents, reportSwipe } from "../web/js/events.js";

function dictionary(locale) {
  return JSON.parse(readFileSync(new URL("../web/i18n/" + locale + ".json", import.meta.url), "utf8"));
}

function placeholders(text) {
  return Array.from(text.matchAll(/\{(\w+)\}/g), function ([match]) {
    return match;
  }).sort();
}

const japanese = dictionary("ja");
for (const locale of ["en", "zh-CN", "ko"]) {
  test(locale + " の翻訳キーと置換項目は ja と一致する", function () {
    const messages = dictionary(locale);
    assert.deepEqual(Object.keys(messages).sort(), Object.keys(japanese).sort());
    for (const [key, text] of Object.entries(messages)) {
      assert.ok(text.trim(), key);
      assert.deepEqual(placeholders(text), placeholders(japanese[key]), key);
    }
  });
}

test("スワイプの出来事は 4 秒未満を連続として数え、音と同じ値を返す", function (context) {
  context.mock.method(Date, "now", function () { return 1000; });
  const events = [];
  function receive(event) {
    events.push(event.detail);
  }
  cardEvents.addEventListener("card-swiped", receive);
  try {
    assert.equal(reportSwipe("yes", "yes", 10, 9), 1);
    Date.now.mock.mockImplementation(function () { return 4999; });
    assert.equal(reportSwipe("hold", "hold", 10, 8), 2);
    assert.equal(reportSwipe("direction", "open", 10, 9), 3);
    Date.now.mock.mockImplementation(function () { return 8999; });
    assert.equal(reportSwipe("no", "no", 10, 8), 1);
    assert.deepEqual(events, [
      { kind: "yes", destination: "yes", streak: 1, total: 10, remaining: 9 },
      { kind: "hold", destination: "hold", streak: 2, total: 10, remaining: 8 },
      { kind: "direction", destination: "open", streak: 3, total: 10, remaining: 9 },
      { kind: "no", destination: "no", streak: 1, total: 10, remaining: 8 }
    ]);
  } finally {
    cardEvents.removeEventListener("card-swiped", receive);
  }
});
