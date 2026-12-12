import assert from "node:assert/strict";
import { once } from "node:events";
import fs from "node:fs";
import http from "node:http";
import { join } from "node:path";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { validatePack } from "../lib/packs.js";
import { backgroundTier } from "../packs/super-dopagaki/background.js";
import { createCoinShower, cueFor, swipeTier, titleFor, words } from "../packs/super-dopagaki/cues.js";
import { makeParticles, sceneLights } from "../packs/super-dopagaki/lighting.js";
import { makeMusic, musicEvents } from "../packs/super-dopagaki/music.js";
import {
  applyMusicCue, BPM, idleMusic, initialMusic, liftFor, MELODIES,
  nextBeatStep, partLevels, PROGRESSIONS, RHYTHMS, seeded, STEP
} from "../packs/super-dopagaki/score.js";
import { createSpriteAtlas, SPRITES } from "../packs/super-dopagaki/sprites.js";
import { completionTail, swipeSound } from "../packs/super-dopagaki/swipe-sound.js";
import { createCardsServer } from "../server.js";
import { swatchWidths, themesInDisplayOrder } from "../web/js/settings-choices.js";
import { file, folder, writeJson } from "./fixture.js";

const wood = JSON.parse(fs.readFileSync(file("packs/wood/pack.json"), "utf8"));
const tokyo = JSON.parse(fs.readFileSync(file("packs/tokyo-pixel/pack.json"), "utf8"));
const dopagaki = JSON.parse(fs.readFileSync(file("packs/super-dopagaki/pack.json"), "utf8"));

test("テーマの帯は1色目が半分、残りは等幅になる", function () {
  assert.deepEqual(swatchWidths(0), []);
  assert.deepEqual(swatchWidths(1), [100]);
  assert.deepEqual(swatchWidths(2), [50, 50]);
  assert.deepEqual(swatchWidths(3), [50, 25, 25]);
  assert.deepEqual(swatchWidths(6), [50, 10, 10, 10, 10, 10]);
});

test("スーパードパガキ仕様はカタログの順によらず最後に並ぶ", function () {
  const dark = { id: "dark" };
  const light = { id: "light" };
  const installed = [dark, dopagaki, light, wood, tokyo];
  assert.deepEqual(themesInDisplayOrder(installed), [dark, light, wood, tokyo, dopagaki]);
  assert.equal(installed[1], dopagaki);
  assert.deepEqual(themesInDisplayOrder([dark, light, wood]), [dark, light, wood]);
});

test("スーパードパガキ仕様と演出モジュールの相対パスを確かめる", function () {
  assert.equal(validatePack(dopagaki, "super-dopagaki"), dopagaki);
  assert.equal(dopagaki.kind, "theme");
  assert.equal(dopagaki.scheme, "light");
  assert.ok(dopagaki.swatch.length > 0);
  assert.equal(dopagaki.css, "theme.css");
  for (const effect of [null, 3, "../effect.js", "/effect.js", "https://host/effect.js", "a/%2e%2e/b.js"]) {
    assert.throws(function () {
      validatePack({ ...dopagaki, effect }, dopagaki.id);
    }, /effect/);
  }
  for (const titles of [{ clear: "clear.webp" }, { clear: { dark: { ja: "clear.webp" } } }]) {
    assert.throws(function () {
      validatePack({ ...dopagaki, titles }, dopagaki.id);
    }, /titles/);
  }
});

test("決め文字は4言語を持ち、共通語と未対応の言語は日本語で描く", function () {
  const locales = ["en", "ja", "ko", "zh-CN"];
  assert.deepEqual(Object.keys(dopagaki.names).sort(), locales);
  assert.deepEqual(Object.keys(dopagaki.titles).sort(), Object.keys(words).sort());
  for (const [word, translations] of Object.entries(words)) {
    const shared = word === "sticky";
    assert.deepEqual(Object.keys(translations).sort(), shared ? ["ja"] : locales);
    assert.ok(Object.values(translations).every(function (text) { return text.trim(); }));
    const imageLocales = shared ? ["ja"] : locales.filter(function (locale) {
      return !(locale === "zh-CN" && word === "direction");
    });
    assert.deepEqual(Object.keys(dopagaki.titles[word]).sort(), imageLocales);
    for (const locale of imageLocales) {
      assert.equal(dopagaki.titles[word][locale], "titles/" + locale + "/" + word + ".webp");
    }
    assert.equal(titleFor({}, word, "fr").text, translations.ja);
    if (shared) {
      assert.equal(titleFor({}, word, "en").text, translations.ja);
    }
  }
});

test("決め文字画像は表示言語、日本語の順に探す", function () {
  const titles = {
    clear: { en: "clear-en.webp", ja: "clear-ja.webp" },
    sticky: { en: "sticky-en.webp", ja: "sticky-ja.webp" }
  };
  assert.deepEqual(titleFor(titles, "clear", "en"), {
    text: "COMPLETE", language: "en", images: ["clear-en.webp", "clear-ja.webp"]
  });
  assert.deepEqual(titleFor(titles, "clear", "ko").images, ["clear-ja.webp"]);
  assert.deepEqual(titleFor(titles, "clear", "fr").images, ["clear-ja.webp"]);
  assert.deepEqual(titleFor(titles, "sticky", "en").images, ["sticky-ja.webp"]);
  assert.deepEqual(titleFor(titles, "yes", "ja").images, []);
  assert.deepEqual(titleFor({ clear: { en: "clear.webp", ja: "clear.webp" } }, "clear", "en").images,
    ["clear.webp"]);
});

function storedPreferences(hype, entries = []) {
  const storage = new Map([
    ["cards.theme", "light"], ["cards.hype", hype], ["cards.bgm", "on"], ["cards.bgmVolume", "0.4"],
    ...entries
  ]);
  const actions = [];
  const window = { matchMedia: function () { return { matches: true }; } };
  const root = { dataset: {}, style: {}, setAttribute: function () {} };
  const meta = {
    'meta[name="theme-color"]': {},
    'meta[name="color-scheme"]': {}
  };
  runInNewContext(fs.readFileSync(file("web/js/initial-settings.js"), "utf8"), {
    window,
    navigator: { languages: ["ja-JP"] },
    document: {
      documentElement: root,
      querySelector: function (selector) { return meta[selector]; }
    },
    localStorage: {
      getItem: function (key) { return storage.get(key) ?? null; },
      setItem: function (key, value) {
        actions.push([key, value]);
        storage.set(key, value);
      },
      removeItem: function (key) {
        actions.push([key, null]);
        storage.delete(key);
      }
    }
  });
  return { actions, root, meta, ...window.cardsPreferences };
}

test("専用テーマの配色は既定で白になり、選んだ色を端末に読み書きする", function () {
  const { actions, dopagakiTone, read, setDopagakiTone } = storedPreferences(null);
  assert.equal(dopagakiTone(), "white");
  assert.equal(read("dopagakiTone"), null);
  setDopagakiTone("black");
  assert.equal(dopagakiTone(), "black");
  setDopagakiTone("blue");
  assert.equal(dopagakiTone(), "black");
  setDopagakiTone("white");
  assert.equal(dopagakiTone(), "white");
  assert.deepEqual(actions, [["cards.dopagakiTone", "black"], ["cards.dopagakiTone", "white"]]);
});

test("読み込みの最初に専用テーマの配色とブラウザーの色を設定する", function () {
  for (const [stored, tone, mode, color] of [
    [null, "white", "light", "#fbf5e6"],
    ["white", "white", "light", "#fbf5e6"],
    ["black", "black", "dark", "#100e10"],
    ["blue", "white", "light", "#fbf5e6"]
  ]) {
    const { root, meta, applyTheme, read } = storedPreferences(null, [
      ["cards.theme", "super-dopagaki"], ["cards.dopagakiTone", stored]
    ]);
    assert.deepEqual(root.dataset, { theme: "super-dopagaki", tone });
    assert.equal(root.style.colorScheme, mode);
    assert.equal(meta['meta[name="color-scheme"]'].content, mode);
    assert.equal(meta['meta[name="theme-color"]'].content, color);
    applyTheme("light", "light", "#f8f4ea");
    assert.deepEqual(root.dataset, { theme: "light" });
    assert.equal(read("dopagakiTone"), stored);
  }
});

test("理由を聞く設定は既定でオンになり、同じ端末の設定を読み書きする", function () {
  const { actions, askReasonEnabled, read, setAskReason, write } = storedPreferences(null);
  assert.equal(askReasonEnabled(), true);
  assert.equal(read("askReason"), null);
  write("askReason", "off");
  assert.equal(askReasonEnabled(), false);
  setAskReason(true);
  assert.equal(askReasonEnabled(), true);
  setAskReason(false);
  assert.equal(askReasonEnabled(), false);
  assert.deepEqual(actions, [["cards.askReason", "off"], ["cards.askReason", "on"], ["cards.askReason", "off"]]);
});

test("旧設定がオンならインストール済みの専用テーマへ一度だけ移す", function () {
  const { actions, migrateTheme, read, write } = storedPreferences("on");
  assert.equal(migrateTheme([wood, dopagaki]), "super-dopagaki");
  assert.deepEqual(actions, [["cards.theme", "super-dopagaki"], ["cards.hype", null]]);
  assert.equal(read("hype"), null);
  assert.equal(read("bgm"), "on");
  assert.equal(read("bgmVolume"), "0.4");
  write("theme", "wood");
  assert.equal(migrateTheme([wood, dopagaki]), "wood");
});

test("専用テーマが入っていないか旧設定がオフなら旧キーだけを消す", function () {
  for (const [legacy, packs] of [["on", [wood]], ["off", [wood, dopagaki]]]) {
    const { actions, migrateTheme } = storedPreferences(legacy);
    assert.equal(migrateTheme(packs), "light");
    assert.deepEqual(actions, [["cards.hype", null]]);
  }
});

test("3・10・40枚の山札で、答えた割合と向きから決め文字を選ぶ", function () {
  for (const [total, counts, tiers] of [
    [3, [0, 1, 2, 3], [1, 2, 3, 5]],
    [10, [0, 1, 2, 3, 4, 5, 7, 8, 9, 10], [1, 1, 1, 2, 2, 3, 3, 4, 4, 5]],
    [40, [1, 9, 10, 19, 20, 31, 32, 39, 40], [1, 1, 2, 2, 3, 3, 4, 4, 5]]
  ]) {
    assert.deepEqual(counts.map(function (answered) { return swipeTier(total, total - answered); }), tiers);
  }
  for (const [remaining, tier, duration] of [[9, 1, 350], [7, 2, 760], [5, 3, 1050], [2, 4, 1450]]) {
    for (const destination of ["yes", "no", "hold", "direction", "open"]) {
      const cue = cueFor("card-swiped", { total: 10, remaining, streak: 1, destination });
      assert.equal(cue.tier, tier);
      assert.equal(cue.word, destination);
      assert.equal(cue.gold, tier < 3);
      assert.equal(cue.duration, duration);
    }
  }
  for (const event of ["cards-inserted", "last-card", "sticky-added"]) {
    assert.equal(cueFor(event).tier, 2);
  }
  assert.deepEqual(cueFor("deck-cleared"), { word: "clear", tier: 5, duration: 4500, gold: true });
});

test("背景は割合の境で上がり、完了表示が出るまで段4にとどまる", function () {
  const remaining = [40, 31, 30, 21, 20, 9, 8, 1, 0];
  assert.deepEqual(remaining.map(function (count) {
    return backgroundTier({ total: 40, remaining: count, complete: false });
  }), [1, 1, 2, 2, 3, 3, 4, 4, 4]);
  assert.equal(backgroundTier({ total: 40, remaining: 0, complete: true }), 5);
  assert.equal(backgroundTier({ total: 0, remaining: 0, complete: false }), 1);
});

test("専用音は同じ進み具合なら向きごとの音数・時刻・長さ・音量が等しい", function () {
  for (const pixel of [false, true]) {
    for (const ratio of [0.1, 0.28, 0.38, 0.53, 0.81, 1]) {
      for (const shower of [false, true]) {
        function notes(direction) {
          return swipeSound(ratio, direction, pixel, shower, seeded(16));
        }
        function envelope(plan) {
          return plan.map(function ([type, , at, length, level]) {
            return { type, at, length, level };
          });
        }
        for (const direction of ["no", "hold", "direction", "open"]) {
          assert.deepEqual(envelope(notes(direction)), envelope(notes("yes")));
        }
        assert.ok(notes("no")[0][5] < notes("no")[0][1]);
        assert.ok(notes("yes")[0][5] > notes("yes")[0][1]);
        if (pixel) {
          assert.deepEqual(new Set(notes("yes").map(function ([type]) { return type; })),
            new Set(["pulse", "triangle", "square", "noise"]));
        }
      }
    }
    const early = swipeSound(0.28, "yes", pixel, false, seeded(16));
    const later = swipeSound(0.43, "yes", pixel, false, seeded(16));
    assert.ok(early[0][1] < later[0][1]);
    assert.ok(early.length < later.length);
    const calls = completionTail(pixel).filter(function (_, index) { return index % 3 === 0; });
    assert.equal(calls.length, 3);
    assert.ok(calls[0][1] < calls[1][1] && calls[1][1] < calls[2][1]);
    assert.ok(calls[2][3] > calls[0][3] && calls[2][3] > calls[1][3]);
  }
});

test("不意打ちのコインは種で再現でき、向きに関係なく3枚以上空き、完了では出ない", function () {
  for (const destination of ["yes", "no", "hold", "direction", "open"]) {
    const roll = createCoinShower(seeded(16));
    const hits = [];
    for (let answered = 1; answered <= 40; answered += 1) {
      const { tier } = cueFor("card-swiped", { destination, total: 40, remaining: 40 - answered });
      if (roll(tier)) {
        hits.push(answered);
      }
    }
    assert.deepEqual(hits, [6, 15, 36]);
  }
  const always = createCoinShower(function () { return 0; });
  assert.deepEqual([1, 1, 2, 3, 4, 5, 1].map(always), [true, false, false, false, true, false, false]);
  assert.equal(createCoinShower(function () { return 0; })(5), false);
  assert.equal(createCoinShower(function () { return 1 / 8; })(1), false);
});

test("演出の音を登録した名前だけ差し替え、解除するとテーマの音が鳴る", async function () {
  function audioNode() {
    return {
      connect: function () {},
      start: function () {},
      gain: {},
      delayTime: {}
    };
  }
  class TestAudioContext {
    state = "running";
    sampleRate = 1000;
    currentTime = 0;
    createGain = audioNode;
    createDelay = audioNode;
    createBufferSource = audioNode;

    createBuffer(_channels, size) {
      return { getChannelData: function () { return new Float32Array(size); } };
    }
  }
  globalThis.document = new EventTarget();
  globalThis.window = {
    AudioContext: TestAudioContext,
    cardsPreferences: {
      read: function () { return "on"; },
      write: function () {}
    }
  };
  try {
    const sound = await import("../web/sound.js");
    const heard = [];
    const selected = [];
    sound.setVoices({
      yes: function (shift) { heard.push(["yes", shift]); },
      edit: function () { heard.push(["edit"]); },
      stick: function () { heard.push(["stick"]); }
    });
    sound.soundEvents.addEventListener("voice", function ({ detail }) { selected.push(detail.source); });
    let returning = false;
    const unregister = sound.registerVoiceOverrides(["yes", "edit"], function (kind) {
      if (kind === "yes" || returning) {
        return function () { heard.push(["effect", kind]); };
      }
    });
    sound.play("yes", 2);
    sound.play("stick");
    sound.play("edit");
    returning = true;
    sound.play("edit");
    unregister();
    sound.play("yes", 2);
    sound.setEnabled(false);
    sound.play("yes", 2);
    assert.deepEqual(heard, [["effect", "yes"], ["stick"], ["edit"], ["effect", "edit"], ["yes", 2]]);
    assert.deepEqual(selected, ["effect", "theme", "theme", "effect", "theme", "theme"]);
  } finally {
    delete globalThis.document;
    delete globalThis.window;
  }
});

test("BGM の各パートは別々の割合の境で段を上げ下げする", function () {
  assert.equal(BPM, 192);
  assert.equal(PROGRESSIONS.length, 4);
  assert.ok(PROGRESSIONS.every(function (progression) { return progression.length === 8; }));
  assert.equal(MELODIES.length, 8);
  assert.equal(RHYTHMS.length, 8);

  const seed = initialMusic(192);
  for (const [name, thresholds] of [
    ["drums", [0, 0.25, 0.5]],
    ["kick", [0.5, 0.8]],
    ["bass", [0.1, 0.35, 0.65]],
    ["harmony", [0, 0.4, 0.8]],
    ["lead", [0.25, 0.6, 0.8]],
    ["effects", [0.7, 0.8]]
  ]) {
    for (const [level, boundary] of thresholds.entries()) {
      const below = boundary - 0.001;
      assert.equal(partLevels(below)[name], level, name);
      assert.equal(partLevels(boundary)[name], level + 1, name);
      assert.equal(partLevels(boundary + 0.001)[name], level + 1, name);
      const higher = applyMusicCue(seed, { ratio: boundary }, 4);
      assert.equal(higher.parts[name].level, level + 1, name);
      if (boundary) {
        const lower = applyMusicCue(higher, { ratio: below }, 8);
        assert.equal(lower.parts[name].level, level, name);
      }
    }
  }
  assert.equal(liftFor(applyMusicCue(seed, { ratio: 0.799 }, 4)), 0);
  assert.equal(liftFor(applyMusicCue(seed, { ratio: 0.8 }, 4)), 2);
});

test("1枚ごとに直前と異なる1〜2パートの型が、どの向きでも同じように変わる", function () {
  for (const seed of [0, 1, 192, 0xdeadbeef]) {
    let state = initialMusic(seed);
    const counts = new Set();
    const ratios = [0, 0.06, 0.1, 0.2, 0.3, 0.5, 0.9, 1, 0.02, 0.01, 0.7, 0.8, 0];
    for (const [index, ratio] of ratios.entries()) {
      const step = (index + 1) * 4;
      const shower = index === 3;
      const next = applyMusicCue(state, { ratio, direction: "yes", shower }, step);
      for (const direction of ["no", "hold", "direction", "open"]) {
        assert.deepEqual(applyMusicCue(state, { ratio, direction, shower }, step), next);
      }
      const changed = Object.keys(next.parts).filter(function (name) {
        return state.parts[name].pattern !== next.parts[name].pattern;
      });
      assert.ok(changed.length >= 1 && changed.length <= 2);
      assert.deepEqual(changed.sort(), [...next.lastSwipe].sort());
      assert.ok(changed.every(function (name) {
        return !state.lastSwipe.includes(name) && next.parts[name].level > 0 && next.parts[name].since === step;
      }));
      if (shower) {
        assert.equal(next.shower.step, step);
        assert.ok(["stutter", "riser"].includes(next.shower.pattern));
      } else {
        assert.equal(next.shower, null);
      }
      counts.add(changed.length);
      state = next;
    }
    assert.deepEqual(counts, new Set([1, 2]));
  }
});

test("拍の頭は192 BPMの4分音符で、小節の途中でも選べる", function () {
  const beat = 60 / BPM;
  for (const origin of [0, 0.04, 3.17, 1234.56789]) {
    assert.equal(nextBeatStep(origin, origin - 0.002), 0);
    for (let position = 0; position < 32; position += 1) {
      const at = origin + position * beat;
      assert.equal(nextBeatStep(origin, at - 0.001), position * 4);
      assert.equal(nextBeatStep(origin, at), (position + 1) * 4);
      assert.equal(nextBeatStep(origin, at + beat * 0.7) * STEP + origin, origin + (position + 1) * beat);
    }
    assert.equal(nextBeatStep(origin, origin + beat * 1.5), 8);
  }
});

test("待っている間は段を保って型を替え、完了の2小節のあとに和音だけを残す", function () {
  const start = initialMusic(192);
  let state = applyMusicCue(start, { ratio: 0.8 }, 4);
  const types = [];
  for (let index = 1; index <= 8; index += 1) {
    const nextStep = 4 + index * 32;
    assert.equal(idleMusic(state, nextStep - 4), state);
    const next = idleMusic(state, nextStep);
    const changed = Object.keys(state.parts).filter(function (name) {
      assert.equal(next.parts[name].level, state.parts[name].level);
      return next.parts[name].pattern !== state.parts[name].pattern;
    });
    assert.equal(changed.length, 1);
    types.push(changed[0]);
    assert.deepEqual(next.lastSwipe, state.lastSwipe);
    state = next;
  }
  assert.ok(new Set(types).size > 1);
  const clear = applyMusicCue(state, { word: "clear" }, 264);
  assert.equal(clear.mode, "finale");
  assert.deepEqual(Object.values(clear.parts).map(function (part) { return part.level; }), [3, 2, 3, 3, 3, 2]);
  assert.equal(idleMusic(clear, 292), clear);
  const quiet = idleMusic(clear, 296);
  assert.equal(quiet.mode, "afterglow");
  assert.deepEqual(Object.values(quiet.parts).map(function (part) { return part.level; }), [0, 0, 0, 1, 0, 0]);
  assert.equal(liftFor(quiet), 2);
  assert.deepEqual(applyMusicCue(quiet, { word: "reset" }, 300), initialMusic(192, 300));
});

test("同じ拍に間に合った振り分けは予約を取り消し、順番に適用する", function () {
  const context = {
    currentTime: 10,
    createGain: function () {
      return {
        gain: { value: 1 },
        connect: function (node) { return node; },
        disconnect: function () {}
      };
    }
  };
  const cuts = [];
  const events = [];
  const played = [];
  const chip = {
    voice: function (owner, type, pitch, at) { played.push({ owner, type, pitch, at }); },
    cutMusic: function (at, parts) { cuts.push({ at, parts }); },
    stop: function () {}
  };
  function receive(event) {
    events.push(event.detail);
  }
  musicEvents.addEventListener("change", receive);
  const state = initialMusic(192);
  const music = makeMusic(context, {}, chip, true, 1, { state, step: 0 });
  try {
    const beat = 10.04 + 60 / BPM;
    context.currentTime = beat - 0.031;
    const first = { ratio: 0.1 };
    music.cue(first);
    context.currentTime = beat - 0.014;
    const second = { ratio: 0.3, shower: true };
    music.cue(second);
    assert.ok(played.some(function (note) { return note.at === beat; }));
    assert.deepEqual(cuts.filter(function ({ parts }) { return !parts.length; }), [{ at: beat, parts: [] }]);
    assert.equal(events.length, 0);
    context.currentTime = beat + 0.001;
    music.cue({ ratio: 0.4 });
    assert.deepEqual(events, [{ at: beat, state: applyMusicCue(applyMusicCue(state, first, 4), second, 4) }]);
  } finally {
    musicEvents.removeEventListener("change", receive);
    music.dispose();
  }
});

function recordingCanvas() {
  const marks = [];
  const paint = { addColorStop: function () {} };
  const context = {
    setTransform: function (_a, _b, _c, _d, x, y) { this.origin = [x, y]; },
    createRadialGradient: function () { return paint; },
    createLinearGradient: function () { return paint; },
    createConicGradient: function () { return paint; },
    beginPath: function () {},
    arc: function () {},
    moveTo: function () {},
    lineTo: function () {},
    closePath: function () {},
    save: function () {},
    restore: function () {},
    rotate: function () {},
    fill: function () { marks.push({ position: this.origin }); },
    stroke: function () { marks.push({ position: this.origin }); },
    fillRect: function (x, y, width, height) {
      marks.push({ position: this.origin ?? [x, y], width, height, color: this.fillStyle });
    }
  };
  return { marks, getContext: function () { return context; } };
}

test("Tokyo Pixel の光の素材をパレット内の1ドットで描く", function () {
  const css = fs.readFileSync(file("packs/tokyo-pixel/theme.css"), "utf8");
  const pixelPalette = new Set(Array.from(css.matchAll(/--pixel-[a-z-]+:\s*(#[\da-f]{6});/g), function (match) {
    return match[1];
  }));
  const palette = { accent: "#d986ae", rim: "#8ed5e4", ember: "#e9c278" };
  for (const [pixel, dim, gold] of [[false, false, false], [true, false, false], [true, true, false],
    [true, false, true], [true, true, true]]) {
    const canvas = recordingCanvas();
    const { bounds } = createSpriteAtlas(canvas, palette, pixel, dim, gold);
    for (const type of SPRITES) {
      const { x, y, size } = bounds[type];
      assert.ok(canvas.marks.some(function ({ position: [px, py] }) {
        return px >= x && px < x + size && py >= y && py < y + size;
      }), type);
    }
    if (pixel) {
      for (const mark of canvas.marks) {
        assert.equal(mark.width, 1);
        assert.equal(mark.height, 1);
        assert.ok(pixelPalette.has(mark.color), mark.color);
      }
    }
  }
});

test("初回は小さく、完了は粒を減らしても金と虹の光と粒を重ねる", function () {
  const card = { x: 15, y: 110, width: 340, height: 470 };
  const title = { x: 30, y: 295, width: 310, height: 100 };
  const options = { width: 375, height: 812, progress: 0.23, flash: true, pixel: false, card };
  const light = sceneLights({ ...options, title, tier: 1, particles: makeParticles(1, 18), limit: 18 });
  assert.ok(light.length <= 19);
  assert.ok(light.some(function (sprite) { return sprite.type === "cross"; }));
  assert.ok(light.every(function (sprite) { return sprite.type !== "ray" && sprite.type !== "prismRay"; }));
  const complete = { ...options, title, tier: 5, particles: makeParticles(5, 160), limit: 20 };
  const sprites = sceneLights(complete);
  assert.equal(sprites.filter(function (sprite) { return sprite.type === "prismRing"; }).length, 3);
  const types = new Set(sprites.map(function (sprite) { return sprite.type; }));
  for (const type of ["bloom", "ray", "prismRay", "prismRing", "bokeh", "orb", "cross", "cross8"]) {
    assert.ok(types.has(type), type);
  }
  assert.equal(sprites.length - sceneLights({ ...complete, limit: 0 }).length, 20);

  const particle = { type: "goldFoil", angle: 1, size: 1, depth: 1, phase: 0.05, speed: 0.5 };
  function fallingY(progress) {
    return sceneLights({ ...complete, progress, particles: [particle] }).at(-1).y;
  }
  assert.ok(fallingY(0.3) > fallingY(0.05));
  assert.ok(fallingY(0.9) < fallingY(0.7));

  const reduced = sceneLights({ ...complete, reduced: true });
  assert.ok(reduced.every(function (sprite) {
    return ["bloom", "orb", "prismRing", "cross", "cross8"].includes(sprite.type);
  }));
});

test("箔が裏を向き、手前の粒は大きく速く、速い粒の尾も予算に含める", function () {
  const particle = { type: "goldFoil", angle: 0, size: 1, depth: 1.3, phase: 0, speed: 0.7 };
  const options = { width: 375, height: 812, tier: 3, flash: true, limit: 10 };
  const near = sceneLights({ ...options, progress: 0, particles: [particle] });
  assert.equal(near.at(-1).type, "goldFoil");
  assert.equal(near.at(-2).type, "trail");
  const back = sceneLights({ ...options, progress: 0.34, particles: [particle] }).at(-1);
  const far = sceneLights({ ...options, progress: 0.34, particles: [{ ...particle, depth: 0.5 }] }).at(-1);
  assert.equal(back.type, "goldBack");
  assert.ok(back.x > far.x);
  assert.ok(back.h > far.h);
  const limited = sceneLights({ ...options, limit: 1, progress: 0, particles: [particle] });
  assert.equal(limited.length, near.length - 1);
});

test("Tokyo Pixel とテーマ内の場面モジュールを受け付ける", function () {
  assert.equal(validatePack(tokyo, "tokyo-pixel"), tokyo);
  const nested = { ...tokyo, scene: "background/scene.js" };
  assert.equal(validatePack(nested, "tokyo-pixel"), nested);
  for (const scene of [
    null, 42, "", "../scene.js", "/scene.js", "//host/scene.js", "https://host/scene.js",
    "background/../scene.js", "background\\scene.js", "%2e%2e/scene.js", "scene.js?x", "scene.js#x"
  ]) {
    assert.throws(function () {
      validatePack({ ...tokyo, scene }, "tokyo-pixel");
    }, /scene/);
  }
  assert.throws(function () {
    validatePack({ ...tokyo, kind: "hype" }, "tokyo-pixel");
  }, /kind/);
});

test("本体と同じ形のテーマと、必須項目だけのテーマを受け付ける", function () {
  assert.equal(validatePack(wood, "wood"), wood);
  const theme = { id: "another-1", kind: "theme", names: { ja: "テーマ", en: "Theme" } };
  assert.equal(validatePack(theme, "another-1"), theme);
  assert.doesNotThrow(function () {
    validatePack({ ...wood, titles: { clear: { ja: "images/完了.svg" } } }, "wood");
  });
});

test("id・種類・名称・任意項目の形を確かめる", function () {
  for (const patch of [
    { id: "other" },
    { kind: "effect" },
    { names: { ja: "木" } },
    { names: { en: "Wood" } },
    { names: { ja: "木", en: "" } },
    { scheme: "auto" },
    { swatch: "#c39a73" },
    { swatch: [] },
    { swatch: ["bad color"] },
    { css: 4 },
    { voices: [] },
    { fonts: { ja: { name: "Zen Old Mincho" } } },
    { titles: { clear: 1 } }
  ]) {
    assert.throws(function () { validatePack({ ...wood, ...patch }, "wood"); }, Error, JSON.stringify(patch));
  }
  for (const id of ["Wood", "unsafe/name", "space name", "../wood", ""]) {
    assert.throws(function () { validatePack({ ...wood, id }, id); });
  }
});

test("CSS・音・フォント・決め文字はパック内の相対パスに限る", function () {
  for (const path of [
    "../other/file", "sub/../file", "sub/./file", "/file", "//host/file", "sub\\file",
    "C:/file", "https://host/file", "%2e%2e/file", "a?b", "a#b", "a//b", "a/.. /b"
  ]) {
    for (const patch of [
      { css: path },
      { voices: path },
      { fonts: { ja: { name: "Test", file: path } } },
      { titles: { clear: { ja: path } } }
    ]) {
      assert.throws(function () { validatePack({ ...wood, ...patch }, "wood"); }, Error, path);
    }
  }
});

async function serve(t, directory) {
  const server = createCardsServer(join(directory, "data"), undefined, join(directory, "dlc"));
  t.after(function () {
    return new Promise(function (resolve) { server.close(resolve); });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return function (path) {
    return new Promise(function (resolve, reject) {
      const request = http.get({
        hostname: "127.0.0.1", port: server.address().port, path
      }, async function (response) {
        try {
          const chunks = [];
          for await (const chunk of response) {
            chunks.push(chunk);
          }
          const bytes = Buffer.concat(chunks);
          resolve({
            status: response.statusCode,
            type: response.headers["content-type"],
            body: bytes.toString("utf8"),
            bytes
          });
        } catch (error) {
          reject(error);
        }
      });
      request.once("error", reject);
    });
  };
}

function temporaryRoot(t) {
  const directory = folder();
  t.after(function () { fs.rmSync(directory, { recursive: true, force: true }); });
  return directory;
}

async function catalog(get) {
  const response = await get("/api/packs");
  assert.equal(response.status, 200);
  return JSON.parse(response.body).packs;
}

test("/api/packs は DLC の置き場が空または無いとき本体だけを返す", async function (t) {
  for (const exists of [false, true]) {
    const directory = temporaryRoot(t);
    if (exists) {
      fs.mkdirSync(join(directory, "dlc"));
    }
    const get = await serve(t, directory);
    const packs = await catalog(get);
    assert.deepEqual(packs.map(function (pack) { return [pack.id, pack.base]; }), [
      ["dark", "/packs/dark/"], ["light", "/packs/light/"]
    ]);
    assert.equal((await get("/packs/dark/theme.css")).status, 200);
    assert.equal((await get("/packs/wood/theme.css")).status, 404);
  }
});

test("/api/packs はウッドと配信パスを返し、登録済みのパック内のファイルを配る", async function (t) {
  const directory = temporaryRoot(t);
  const dlc = join(directory, "dlc");
  fs.cpSync(file("packs/wood"), join(dlc, "wood"), { recursive: true });
  fs.writeFileSync(join(dlc, "wood", "fonts", "test.woff2"), "font fixture");
  const outside = join(directory, "outside");
  fs.mkdirSync(outside);
  fs.writeFileSync(join(outside, "outside.css"), "");
  fs.symlinkSync(outside, join(dlc, "wood", "outside"), "junction");
  const get = await serve(t, directory);
  const packs = await catalog(get);
  assert.deepEqual(packs.at(-1), { ...wood, base: "/packs/wood/" });
  const stylesheet = await get("/packs/wood/theme.css");
  assert.equal(stylesheet.status, 200);
  assert.match(stylesheet.type, /^text\/css/);
  assert.match(stylesheet.body, /data-theme="wood"/);
  assert.equal((await get("/packs/wood/voices.js")).status, 200);
  assert.equal((await get("/packs/wood/fonts/test.woff2")).type, "font/woff2");
  for (const path of [
    "/packs/wood/../wood/theme.css",
    "/packs/wood/%2e%2e/wood/theme.css",
    "/packs/wood/fonts%5c..%5ctheme.css",
    "/packs/wood/outside/outside.css"
  ]) {
    assert.equal((await get(path)).status, 404);
  }
});

test("専用テーマのマニフェストとモジュールと決め文字画像を配信する", async function (t) {
  const directory = temporaryRoot(t);
  fs.cpSync(file("packs/super-dopagaki"), join(directory, "dlc", dopagaki.id), { recursive: true });
  const get = await serve(t, directory);
  const pack = (await catalog(get)).at(-1);
  assert.deepEqual(pack, { ...dopagaki, base: "/packs/super-dopagaki/" });
  for (const asset of [
    pack.effect, pack.css, "effect.css", "audio.js", "background.js", "cues.js", "instruments.js", "lighting.js",
    "music.js", "renderer.js", "score.js", "sprites.js", "swipe-sound.js"
  ]) {
    assert.equal((await get(pack.base + asset)).status, 200);
  }
  for (const { ja } of Object.values(pack.titles)) {
    const image = await get(pack.base + ja);
    assert.equal(image.status, 200);
    assert.equal(image.type, "image/webp");
    assert.deepEqual(image.bytes, fs.readFileSync(file("packs/super-dopagaki/" + ja)));
  }
});

test("/api/packs は壊れたマニフェストを読み飛ばし、標準エラーに一行出す", async function (t) {
  const directory = temporaryRoot(t);
  const dlc = join(directory, "dlc");
  fs.cpSync(file("packs/wood"), join(dlc, "wood"), { recursive: true });
  fs.mkdirSync(join(dlc, "broken"));
  writeJson(join(dlc, "broken", "pack.json"), { ...wood, id: "broken", css: "../wood/theme.css" });
  const warn = t.mock.method(console, "error", function () {});
  const get = await serve(t, directory);
  const packs = await catalog(get);
  assert.deepEqual(packs.map(function (pack) { return pack.id; }), ["dark", "light", "wood"]);
  assert.equal((await get("/packs/broken/pack.json")).status, 404);
  assert.equal(warn.mock.callCount(), 1);
  assert.match(warn.mock.calls[0].arguments[0], /broken/);
});
