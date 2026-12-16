import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { answerCard, cardsFromBatch } from "../lib/cards.js";
import { installArtifact } from "./artifact-db.js";
import { pullDown } from "./pull-gesture.js";

test.use({ locale: "ja-JP", colorScheme: "dark" });

const sample = JSON.parse(readFileSync(new URL("../sample/ja.json", import.meta.url), "utf8"));
const english = JSON.parse(readFileSync(new URL("../sample/en.json", import.meta.url), "utf8"));
const batch = { ...sample, project: "地域の企画", session: "夏の準備", cards: sample.cards.slice(0, 1) };
const at = "2026-12-12 12:00:00";
const [{ id, ...regular }] = cardsFromBatch(batch, at);
const output = {
  title: "更新した提案",
  question: "集合を 9 時に変更する",
  yes_means: "9 時に集合する",
  premise: "準備時間を確保する",
  reasons: ["準備が間に合う"],
  reject_reasons: [],
  candidate: "b"
};
const directions = {
  yes: { side: "right", dx: 110, dy: 0 },
  no: { side: "left", dx: -110, dy: 0 },
  direction: { side: "up", dx: 0, dy: -110 },
  hold: { side: "down", dx: 0, dy: 110 }
};

function topCard(page) {
  return page.locator(".stack .card.top");
}

async function open(page, fixture = {}) {
  await page.addInitScript(installArtifact, fixture);
  await page.goto("./");
}

test("引っ張って更新すると db を読み直し、購読を続ける", async function ({ page }) {
  await open(page, { documents: { ["cards/" + id]: regular } });
  const tile = page.locator(".pile").filter({ hasText: batch.session });
  const indicator = page.locator(".pull-refresh");
  await expect(tile).toBeVisible();
  const before = await stats(page);
  await pullDown(page, page.locator(".home"), 164, async function () {
    await expect(indicator).toHaveText("離して更新");
  });
  await expect.poll(async function () {
    return (await stats(page)).cardReads;
  }).toBe(before.cardReads + 1);
  await expect(indicator).toHaveCount(0);
  expect((await stats(page)).listening).toBe(before.listening);

  await enter(page, batch.session);
  await pullDown(page, page.locator(".bar .title"), 164);
  await expect.poll(async function () {
    return (await stats(page)).cardReads;
  }).toBe(before.cardReads + 2);
  await expect(indicator).toHaveCount(0);
  await expect(topCard(page)).toHaveAttribute("data-id", id + "#1");
});

async function enter(page, session) {
  await page.locator(".pile").filter({ hasText: session }).tap();
  await expect(page.locator(".bar .title b")).toHaveText(session);
  await expect(page.locator(".pile-zoom, .pile-zooming")).toHaveCount(0);
  await expect(topCard(page)).toBeVisible();
}

async function swipe(page, kind) {
  const { side, dx, dy } = directions[kind];
  const handle = topCard(page).locator(".card-head");
  await handle.click({ trial: true });
  const { x, y, width, height } = await handle.boundingBox();
  const startX = x + width / 2;
  const startY = y + height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  try {
    await page.mouse.move(startX + dx, startY + dy, { steps: 12 });
    await expect(page.locator(".bin." + side)).toHaveClass(/\baim\b/);
  } finally {
    await page.mouse.up();
  }
  if ((kind === "no" || kind === "direction") && await page.locator(".why").isVisible()) {
    await page.getByRole("button", { name: "飛ばす", exact: true }).tap();
  }
}

function storedCard(page, id) {
  return page.evaluate(function (id) { return window.artifactTest.read("cards/" + id); }, id);
}

function stats(page) {
  return page.evaluate(function () { return window.artifactTest.stats(); });
}

test("空で開いてから見本を入れ、4方向へ流し、振り分けを直して付箋を保存し、完了する", async function ({ page }) {
  await open(page);
  const seed = page.getByRole("button", { name: "見本の山札を入れる" });
  await expect(seed).toBeVisible();
  expect((await stats(page)).writes).toBe(0);
  await expect(page.getByRole("button", { name: "音 切", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "音 切", exact: true }).tap();
  await expect(page.getByRole("button", { name: "音 入", exact: true })).toBeVisible();
  await seed.tap();
  await expect.poll(async function () {
    return page.evaluate(function () { return window.artifactTest.cards().length; });
  }).toBe(sample.cards.length * 4);
  await expect(page.locator(".pile")).toHaveCount(4);
  await enter(page, sample.session);
  await expect(seed).toHaveCount(0);

  for (const kind of Object.keys(directions)) {
    const cardId = (await topCard(page).getAttribute("data-id")).split("#")[0];
    await swipe(page, kind);
    await expect.poll(async function () {
      return (await storedCard(page, cardId)).versions.some(function (version) {
        return version.answer?.kind === kind;
      });
    }).toBe(true);
    if (kind === "no" || kind === "direction") {
      await expect.poll(async function () {
        return (await storedCard(page, cardId)).status;
      }).toBe("open");
    }
  }

  await page.locator(".bin.hold").tap();
  await expect(page.locator(".bar .title b")).toHaveText("保留の山札");
  await expect(page.locator('.stack[class*="pan-"]')).toHaveCount(0);
  const held = (await topCard(page).getAttribute("data-id")).split("#")[0];
  await swipe(page, "direction");
  await expect.poll(async function () { return (await storedCard(page, held)).status; }).toBe("open");
  await page.locator(".bin").filter({ hasText: /^山札/ }).tap();
  await expect(page.locator(".bar .title b")).toHaveText(sample.session);
  await expect(page.locator('.stack[class*="pan-"]')).toHaveCount(0);

  const noted = (await topCard(page).getAttribute("data-id")).split("#")[0];
  await page.getByRole("button", { name: "付箋を貼る", exact: true }).tap();
  await topCard(page).getByPlaceholder("コメントを書く").fill("集合場所も知らせる");
  await swipe(page, "yes");
  await expect.poll(async function () {
    return (await storedCard(page, noted)).versions.at(-1).answer?.note;
  }).toBe("集合場所も知らせる");

  const left = Number(await page.locator(".remain .num").textContent());
  for (let remaining = left - 1; remaining >= 0; remaining -= 1) {
    await page.keyboard.press("ArrowRight");
    await expect(page.locator(".remain .num")).toHaveText(String(remaining));
  }
  await expect(page.locator(".main-cleared .bundle-stamp")).toHaveText("完了");
  expect((await stats(page)).sampleCalls).toHaveLength(0);
});

for (const demo of [false, true]) {
  test((demo ? "デモ" : "アーティファクト") + "で4言語を入れ、選んだ山札だけを戻す", async function ({ page }) {
    if (demo) {
      await page.goto("../demo/");
    } else {
      await open(page);
      await page.getByRole("button", { name: "見本の山札を入れる" }).tap();
    }
    await expect(page.locator(".pile")).toHaveCount(4);
    for (const session of [sample.session, english.session, "庙会准备", "축제 준비"]) {
      await expect(page.locator(".pile").filter({ hasText: session })).toHaveCount(1);
    }

    await enter(page, sample.session);
    await page.keyboard.press("ArrowRight");
    await expect(page.locator(".remain .num")).toHaveText("9");
    await page.goBack();
    await expect(page.locator(".pile")).toHaveCount(4);
    await enter(page, english.session);
    if (demo) {
      const rejected = (await topCard(page).getAttribute("data-id")).split("#")[0];
      await swipe(page, "no");
      await expect.poll(async function () {
        return (await demoVersions(page, rejected)).at(-1).front.question;
      }).toBe(english.cards[0].back.candidates[1].summary);
      const refined = (await topCard(page).getAttribute("data-id")).split("#")[0];
      const before = (await demoVersions(page, refined)).length;
      await swipe(page, "direction");
      await expect.poll(async function () {
        return (await demoVersions(page, refined)).length;
      }).toBe(before + 1);
      await expect(page.locator(".remain .num")).toHaveText("10");
    }
    for (let left = english.cards.length; left > 0; left -= 1) {
      await page.keyboard.press("ArrowRight");
      await expect(page.locator(".remain .num")).toHaveText(String(left - 1));
    }
    await page.locator(".main-cleared").getByRole("button", { name: "再装填", exact: true }).tap();
    await expect(page.locator(".remain .num")).toHaveText("10");
    await expect(topCard(page).locator(".card-title")).toHaveText(english.cards[0].front.title);
    await page.goBack();
    await enter(page, sample.session);
    await expect(page.locator(".remain .num")).toHaveText("9");
  });
}

function demoVersions(page, id) {
  return page.evaluate(async function (id) {
    const db = await window.claude.use("db");
    return (await db.doc("cards/" + id).get()).data().versions;
  }, id);
}

test("設定をDBに保存し、通常のカードを否認すると作り直した版が現れる", async function ({ page }) {
  await open(page, { documents: { "cards/regular": regular }, replies: [{ output }] });
  await page.getByRole("button", { name: "設定", exact: true }).tap();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("radio", { name: "作り直さない" })).toBeChecked();
  await dialog.getByRole("radio", { name: "アーティファクト(sample)" }).check();
  await expect.poll(function () {
    return page.evaluate(function () { return window.artifactTest.read("config/settings"); });
  }).toEqual({ regen: "sample" });
  await page.keyboard.press("Escape");
  await enter(page, batch.session);
  await swipe(page, "no");
  await expect(topCard(page).locator(".q")).toHaveText(output.question);
  await expect.poll(async function () { return (await storedCard(page, "regular")).versions.length; }).toBe(2);
  const { sampleCalls } = await stats(page);
  expect(sampleCalls).toHaveLength(1);
  expect(sampleCalls[0].options).toEqual({ cache: false });
  expect(sampleCalls[0].prompt).toContain('"kind":"no"');
});

test("sampleの許可がないときは表示し、ボタンを押してから再依頼する", async function ({ page }) {
  await open(page, {
    documents: { "cards/regular": regular, "config/settings": { regen: "sample" } },
    replies: [{ error: "not_granted" }, { output }]
  });
  await enter(page, batch.session);
  await swipe(page, "no");
  await page.locator(".failed-link").tap();
  await expect(page.getByText("Claude の許可がないため、作り直しを使えません。")).toBeVisible();
  expect((await stats(page)).sampleCalls).toHaveLength(1);
  await page.getByRole("button", { name: "やり直す", exact: true }).tap();
  await expect.poll(async function () { return (await storedCard(page, "regular")).versions.length; }).toBe(2);
  await page.locator("#sheet-root").getByRole("button", { name: "戻る", exact: true }).tap();
  await expect(topCard(page).locator(".q")).toHaveText(output.question);
  expect((await stats(page)).sampleCalls).toHaveLength(2);
});

test("開いたときの作り直し待ちを拾い、同じトークンの依頼を重ねない", async function ({ page }) {
  const { id, ...pending } = answerCard({ ...regular, id: "regular" }, 1, {
    kind: "no", reason: "", note: "", at, device: "PC"
  }, true, "pending-token");
  await open(page, {
    documents: { "cards/regular": pending, "config/settings": { regen: "sample" } },
    replies: [{ output }]
  });
  await page.evaluate(async function () {
    const { createArtifactBackend } = await import(new URL("js/artifact-backend.js", location.href));
    const other = createArtifactBackend(window.claude);
    await other.resumeRegeneration();
  });
  await enter(page, batch.session);
  await expect(topCard(page).locator(".q")).toHaveText(output.question);
  expect((await stats(page)).sampleCalls).toHaveLength(1);
});

test("キャッシュ応答だけでは10秒で帯を出し、確認済みの応答で消す", async function ({ page }) {
  await page.clock.install();
  await open(page, { connection: "cache" });
  await expect.poll(async function () { return (await stats(page)).listening; }).toBe(2);
  const banner = page.locator("#offline");
  await expect(banner).toBeHidden();
  await page.clock.fastForward(10_000);
  await expect(banner).toBeVisible();
  await page.evaluate(function () { window.artifactTest.connect("ready"); });
  await expect(banner).toBeHidden();
  await expect(page.getByRole("button", { name: "見本の山札を入れる" })).toBeVisible();
  expect((await stats(page)).writes).toBe(0);
});

test("購読中に追加されたカードを表示し、購読がエラーで終わると帯を出す", async function ({ page }) {
  await open(page);
  await expect(page.getByRole("button", { name: "見本の山札を入れる" })).toBeVisible();
  await page.evaluate(function (card) { return window.artifactTest.add("cards/regular", card); }, regular);
  await enter(page, batch.session);
  await page.evaluate(function () { window.artifactTest.connect("error"); });
  await expect(page.locator("#offline")).toBeVisible();
  await page.evaluate(function () { window.artifactTest.connect("ready"); });
  await expect(page.locator("#offline")).toBeVisible();
  expect((await stats(page)).listening).toBe(2);
});

test("メニューで山札をしまって戻し、別端末からの棚の変更を反映する", async function ({ page }) {
  await open(page, { documents: { "cards/regular": regular } });
  const menu = page.getByTestId("pile-menu");
  const action = page.getByTestId("pile-menu-action");
  const toggle = page.getByTestId("shelf-toggle");
  await menu.tap();
  await expect(action).toHaveText("アーカイブ");
  await action.tap();
  await expect(toggle).toHaveText("アーカイブ 1");
  await expect(page.locator(".total")).toHaveText("答えるカードはありません");
  const shelf = await page.evaluate(function () {
    return window.artifactTest.read("config/shelf");
  });
  expect(shelf.piles[0].session).toBe(batch.session);
  await toggle.tap();
  await menu.tap();
  await expect(action).toHaveText("戻す");
  await action.tap();
  await expect(toggle).toHaveCount(0);
  await expect(page.getByTestId("pile")).toBeVisible();
  await page.getByTestId("select-piles").tap();
  await page.getByTestId("pile").tap();
  await expect(page.getByTestId("selection-count")).toHaveText("1 つ選択中");
  await page.evaluate(function (value) {
    return window.artifactTest.add("config/shelf", value);
  }, shelf);
  await expect(toggle).toHaveText("アーカイブ 1");
  await expect(page.getByTestId("selection-count")).toHaveText("0 つ選択中");
  await expect(page.getByTestId("shelf-action")).toBeDisabled();
});
