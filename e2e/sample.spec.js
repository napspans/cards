import { execSync } from "node:child_process";
import { readFileSync, unlinkSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { CardStore } from "../lib/store.js";
import { pullDown } from "./pull-gesture.js";

test.use({ locale: "ja-JP", colorScheme: "dark" });

const sample = JSON.parse(readFileSync(new URL("../sample/ja.json", import.meta.url), "utf8"));
const english = JSON.parse(readFileSync(new URL("../sample/en.json", import.meta.url), "utf8"));
const { project, session, cards } = sample;
const firstCard = cards[0];
const cardCount = cards.length;
const cardsQuery = new URLSearchParams({ project, session }).toString();

const directions = {
  yes: { side: "right", label: "承認", dx: 110, dy: 0 },
  no: { side: "left", label: "否認", dx: -110, dy: 0 },
  direction: { side: "up", label: "方向は合ってる", dx: 0, dy: -110 },
  hold: { side: "down", label: "保留", dx: 0, dy: 110 }
};

test.beforeEach(() => {
  execSync(process.env.CARDS_E2E_RESET || "node cards.js --data-dir .e2e-data sample", {
    cwd: new URL("../", import.meta.url),
    stdio: "inherit",
    timeout: 15_000
  });
});

function sampleTile(page) {
  return page.getByRole("button").filter({ hasText: session }).and(page.locator(".pile"));
}

function topCard(page) {
  return page.locator(".stack .card.top");
}

function tab(page, label) {
  return page.locator(".bin").and(page.getByRole("button", {
    name: new RegExp("^" + label + "\\s*\\d+$")
  }));
}

async function expectCount(page, label, count) {
  await expect(page.locator(".bar .remain .label").first()).toHaveText(label);
  await expect(page.locator(".bar .remain .num")).toHaveText(String(count));
}

async function expectTab(page, label, count) {
  await expect(tab(page, label).locator("b")).toHaveText(String(count));
}

async function enterDeck(page) {
  await sampleTile(page).tap();
  await expect(page.locator(".bar .title b")).toHaveText(session);
  await expect(page.locator(".pile-zoom, .pile-zooming")).toHaveCount(0);
  await expect(topCard(page).locator(".card-title")).toHaveText(firstCard.front.title);
}

async function openSample(page) {
  await page.goto("/");
  await enterDeck(page);
}

test("ホームは引いた距離で更新を決め、失敗しても今の一覧を残す", async function ({ page }) {
  await page.goto("/");
  await expect(sampleTile(page)).toBeVisible();
  const home = page.locator(".home");
  const indicator = page.locator(".pull-refresh");
  let reads = 0;
  let fail = false;
  await page.route("**/api/piles", async function (route) {
    reads += 1;
    if (fail) {
      await route.fulfill({ status: 500, json: {} });
    } else {
      await route.continue();
    }
  });
  await pullDown(page, home, 80, async function () {
    await expect(indicator).toHaveText("引いて更新");
  });
  await expect(indicator).toHaveCount(0);
  expect(reads).toBe(0);

  const response = page.waitForResponse("**/api/piles");
  await pullDown(page, home, 164, async function () {
    await expect(indicator).toHaveText("離して更新");
  });
  expect((await response).ok()).toBe(true);
  await expect(indicator).toHaveCount(0);
  expect(reads).toBe(1);

  fail = true;
  await pullDown(page, home, 164);
  await expect(page.locator("#toast")).toHaveText("更新できませんでした");
  await expect(sampleTile(page)).toBeVisible();
  await expect(indicator).toHaveCount(0);
});

test("ホームは上のバーからも引け、引いている間は山札の並びが指について下へずれる", async function ({ page }) {
  await page.goto("/");
  await expect(sampleTile(page)).toBeVisible();
  const home = page.locator(".home");
  const response = page.waitForResponse("**/api/piles");
  await pullDown(page, page.locator("#app > .bar"), 164, async function () {
    await expect(page.locator(".pull-refresh")).toHaveText("離して更新");
    const shift = await home.evaluate(function (node) {
      return new DOMMatrix(getComputedStyle(node).transform).m42;
    });
    expect(shift).toBeGreaterThan(60);
  });
  expect((await response).ok()).toBe(true);
  await expect(page.locator(".pull-refresh")).toHaveCount(0);
  await expect.poll(async function () {
    return page.locator(".home").evaluate(function (node) {
      return getComputedStyle(node).transform;
    });
  }).toBe("none");
});

test("ホームを下へスクロールしているときは、引いても更新しない", async function ({ page }) {
  await page.goto("/");
  await expect(sampleTile(page)).toBeVisible();
  const home = page.locator(".home");
  await home.evaluate(function (node) {
    const filler = document.createElement("div");
    filler.style.height = "2000px";
    node.append(filler);
    node.scrollTop = 300;
  });
  let reads = 0;
  await page.route("**/api/piles", async function (route) {
    reads += 1;
    await route.continue();
  });
  await pullDown(page, home, 164);
  await page.waitForTimeout(300);
  expect(reads).toBe(0);
  await expect(page.locator(".pull-refresh")).toHaveCount(0);
});

test("カードを下に引くと保留になり、上のバーから引くと山札が更新される", async function ({ page, request }) {
  await openSample(page);
  const indicator = page.locator(".pull-refresh");
  await pullDown(page, topCard(page).locator(".card-head"), 164, async function () {
    await expect(indicator).toHaveCount(0);
    await expect(page.locator(".bin.down")).toHaveClass(/\baim\b/);
  });
  await expectSaved(request, firstCard, { versions: [{ answer: { kind: "hold" } }] });
  const nextCard = await topCard(page).getAttribute("data-id");
  const draft = "更新後も残す一言";
  await page.getByRole("button", { name: "付箋を貼る", exact: true }).tap();
  const note = topCard(page).getByPlaceholder("コメントを書く");
  await note.fill(draft);
  await pullDown(page, page.locator(".bar .title"), 164, async function () {
    await expect(indicator).toHaveCount(0);
  });
  await note.blur();
  const response = page.waitForResponse(function (response) {
    return new URL(response.url()).pathname === "/api/cards";
  });
  await pullDown(page, page.locator(".bar .title"), 164, async function () {
    await expect(indicator).toHaveText("離して更新");
  });
  expect((await response).ok()).toBe(true);
  await expect(indicator).toHaveCount(0);
  await expect(topCard(page)).toHaveAttribute("data-id", nextCard);
  await expect(note).toHaveValue(draft);
});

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
}

async function chooseReason(page, kind, choice) {
  const reasons = page.locator(".why");
  await expect(reasons.locator(".lead")).toContainText(directions[kind].label + " の理由");
  await reasons.getByRole("button", { name: choice, exact: true }).tap();
  await expect(reasons).toHaveCount(0);
}

async function swipeReasonDown(page) {
  const heading = page.locator(".why .lead");
  await heading.click({ trial: true });
  const { x, y, width, height } = await heading.boundingBox();
  const point = { x: Math.round(x + width / 2), y: Math.round(y + height / 2) };
  const touch = await page.context().newCDPSession(page);
  const at = Date.now() / 1000;
  try {
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point], timestamp: at });
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchMove", touchPoints: [{ ...point, y: point.y + 72 }], timestamp: at + 0.08
    });
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [], timestamp: at + 0.09 });
  } finally {
    await touch.detach();
  }
}

async function expectSaved(request, sampleCard, expected) {
  await expect.poll(async () => {
    const response = await request.get("/api/cards?" + cardsQuery);
    expect(response.ok()).toBe(true);
    const { cards: savedCards } = await response.json();
    return savedCards.find(card => card.versions[0].front.title === sampleCard.front.title);
  }).toMatchObject(expected);
}

async function openLane(page, kind, title) {
  const { label } = directions[kind];
  await tab(page, label).tap();
  await expect(page.locator(".bar .title b")).toHaveText(label + "の山札");
  await expect(topCard(page).locator(".card-title")).toHaveText(title);
  await expect(page.locator('.stack[class*="pan-"]')).toHaveCount(0);
}

async function returnToDeck(page) {
  await tab(page, "山札").tap();
  await expect(page.locator(".bar .title b")).toHaveText(session);
  await expect(page.locator('.stack[class*="pan-"]')).toHaveCount(0);
}

test("ホームの並べ方を切り替えて見本の山札を開く", async ({ page }) => {
  await page.goto("/");
  await expect(sampleTile(page)).toBeVisible();
  await page.getByRole("button", { name: "全部", exact: true }).tap();
  await expect(page.getByRole("button", { name: "カテゴリ別", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: project, exact: true })).toBeVisible();
  await expect(sampleTile(page)).toBeVisible();
  await enterDeck(page);
  await expectCount(page, "残り", cardCount);
});

test("右・左・上・下にドラッグして答えと理由を保存する", async ({ page, request }) => {
  await openSample(page);
  const reason = cards[1].front.reject_reasons[0];
  const answers = [
    { kind: "yes", reason: "" },
    { kind: "no", reason, choice: reason },
    { kind: "direction", reason: "", choice: "飛ばす" },
    { kind: "hold", reason: "" }
  ];

  for (const [index, { kind, reason, choice }] of answers.entries()) {
    const card = cards[index];
    const { label } = directions[kind];
    await test.step(label + "に流す", async () => {
      await expect(topCard(page).locator(".card-title")).toHaveText(card.front.title);
      await expectTab(page, label, 0);
      await swipe(page, kind);
      if (choice) {
        await chooseReason(page, kind, choice);
      }
      await expectCount(page, "残り", cardCount - index - 1);
      await expectTab(page, label, 1);
      await expectSaved(request, card, {
        status: kind === "hold" ? "held" : "answered",
        versions: [{ answer: { kind, reason } }]
      });
    });
  }
});

test("矢印キーでカードを流す", async ({ page, request }) => {
  await openSample(page);
  await page.keyboard.press("ArrowRight");
  await expectCount(page, "残り", cardCount - 1);
  await expectTab(page, "承認", 1);
  await expectSaved(request, firstCard, { versions: [{ answer: { kind: "yes" } }] });
});

test("向きの山札で振り分け直し、未回答に戻し、反対へ移す", async ({ page, request }) => {
  const card = cards[1];
  const { title } = card.front;
  await openSample(page);
  await page.keyboard.press("ArrowDown");
  await expectTab(page, "保留", 1);
  await expect(topCard(page).locator(".card-title")).toHaveText(title);
  await page.keyboard.press("ArrowRight");
  await expectTab(page, "承認", 1);

  await openLane(page, "hold", firstCard.front.title);
  await page.keyboard.press("ArrowUp");
  await expectTab(page, "山札", cardCount - 1);
  await expectSaved(request, firstCard, { status: "open" });
  await returnToDeck(page);
  await expect(topCard(page).locator(".card-title")).toHaveText(firstCard.front.title);

  await openLane(page, "yes", title);
  await expectCount(page, "承認", 1);
  await expectTab(page, "保留", 0);
  await swipe(page, "hold");
  await expectCount(page, "承認", 0);
  await expectTab(page, "保留", 1);
  await expectSaved(request, card, { versions: [{ answer: { kind: "hold" } }] });

  await openLane(page, "hold", title);
  await expectTab(page, "承認", 0);
  await expectTab(page, "山札", cardCount - 1);
  await swipe(page, "direction");
  await expectCount(page, "保留", 0);
  await expectTab(page, "山札", cardCount);
  await expectSaved(request, card, {
    status: "open",
    versions: [{
      answer: null,
      answer_history: [{ kind: "yes" }, { kind: "hold" }]
    }]
  });
  await returnToDeck(page);
  await expect(topCard(page).locator(".card-title")).toHaveText(title);
  await expectCount(page, "残り", cardCount);

  await page.keyboard.press("ArrowRight");
  await expectTab(page, "承認", 1);
  await openLane(page, "yes", title);
  await page.getByRole("button", { name: "否認に移す", exact: true }).tap();
  await chooseReason(page, "no", "飛ばす");
  await expectCount(page, "承認", 0);
  await expectSaved(request, card, { versions: [{ answer: { kind: "no" } }] });
  await returnToDeck(page);
  await expectTab(page, "承認", 0);
  await expectTab(page, "否認", 1);
});

test("貼った付箋の文を答えの一言に保存する", async ({ page, request }) => {
  await openSample(page);
  const note = "集合場所も前日までに知らせる";
  await page.getByRole("button", { name: "付箋を貼る", exact: true }).tap();
  const input = topCard(page).getByPlaceholder("コメントを書く");
  await input.fill(note);
  await expect(input).toHaveValue(note);
  await swipe(page, "yes");
  await expectTab(page, "承認", 1);
  await expectSaved(request, firstCard, { versions: [{ answer: { kind: "yes", note } }] });
});

test("見本をすべて流すと完了し、再装填で元に戻る", async ({ page, request }) => {
  await openSample(page);
  for (let left = cardCount; left > 0; left -= 1) {
    await expect(topCard(page)).toBeVisible();
    await page.keyboard.press("ArrowRight");
    await expectCount(page, "残り", left - 1);
    await expectTab(page, "承認", cardCount - left + 1);
  }
  const stamp = page.locator(".main-cleared .wrapped-bundle .bundle-stamp");
  await expect(stamp).toHaveText("完了");
  await expect(stamp).toBeVisible();
  await expect(stamp).toHaveCSS("opacity", "1");
  await expect(topCard(page)).toHaveCount(0);
  const reload = page.locator(".main-cleared").getByRole("button", { name: "再装填", exact: true });
  await expect(reload).toBeVisible();
  await reload.tap();
  await expectCount(page, "残り", cardCount);
  await expect(topCard(page).locator(".card-title")).toHaveText(firstCard.front.title);
  await expectSaved(request, firstCard, { status: "open", versions: [{ answer: null }] });
});

test("英語の見本をすべて流して再装填する", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("cards.lang", "en"));
  await page.goto("/");
  await page.locator(".pile").filter({ hasText: english.session }).tap();
  await expect(page.locator(".bar .title b")).toHaveText(english.session);
  await expect(page.locator(".pile-zoom, .pile-zooming")).toHaveCount(0);
  await expect(topCard(page).locator(".card-title")).toHaveText(english.cards[0].front.title);
  for (let left = english.cards.length; left > 0; left -= 1) {
    await page.keyboard.press("ArrowRight");
    await expect(page.locator(".remain .num")).toHaveText(String(left - 1));
  }
  await page.locator(".main-cleared").getByRole("button", { name: "Reset", exact: true }).tap();
  await expect(page.locator(".remain .num")).toHaveText(String(english.cards.length));
  await expect(topCard(page).locator(".card-title")).toHaveText(english.cards[0].front.title);
});

test("見本という名前の通常の山札には再装填が出ない", async ({ page }) => {
  const store = new CardStore(".e2e-data");
  const ordinary = { ...sample, session: "通常の山札", cards: [{ ...firstCard, sample: true }] };
  const [id] = store.addCards(ordinary);
  try {
    await page.goto("/");
    await page.locator(".pile").filter({ hasText: ordinary.session }).tap();
    await expect(page.locator(".pile-zoom, .pile-zooming")).toHaveCount(0);
    await expect(topCard(page)).toBeVisible();
    await expect(page.getByRole("button", { name: "再装填", exact: true })).toHaveCount(0);
    await page.keyboard.press("ArrowRight");
    await expect(page.locator(".main-cleared .bundle-stamp")).toHaveText("完了");
    await expect(page.getByRole("button", { name: "再装填", exact: true })).toHaveCount(0);
  } finally {
    unlinkSync(store.cardPath(id));
  }
});

test("カードを裏返して目的を読み、表に戻す", async ({ page }) => {
  await openSample(page);
  const card = topCard(page);
  await card.locator(".card-front .yes-means").tap();
  const purpose = card.getByText(firstCard.back.purpose, { exact: true });
  await expect(card).toHaveClass(/\bflipped\b/);
  await expect(card.getByRole("heading", { name: "目的", exact: true })).toBeVisible();
  await expect(purpose).toBeVisible();
  await expect.poll(() => isOnTop(purpose)).toBe(true);

  await purpose.tap();
  const question = card.getByText(firstCard.front.question, { exact: true });
  await expect(card).not.toHaveClass(/\bflipped\b/);
  await expect.poll(() => isOnTop(question)).toBe(true);
  await expect.poll(() => isOnTop(purpose)).toBe(false);
});

function isOnTop(locator) {
  return locator.evaluate(node => {
    const rect = node.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    return node === hit || node.contains(hit);
  });
}

async function openSettings(page, name = "設定") {
  await page.getByRole("button", { name, exact: true }).tap();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  return dialog;
}

test("保存前は端末の設定に印が付き、選んだテーマは再読み込みしても使う", async ({ page }) => {
  await page.goto("/");
  const root = page.locator("html");
  await expect(root).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(15, 17, 21)");
  let dialog = await openSettings(page);
  const themes = dialog.getByRole("group", { name: "テーマ", exact: true });
  const languages = dialog.getByRole("group", { name: "言語", exact: true });
  await expect(dialog.getByRole("radio", { name: "端末に合わせる" })).toHaveCount(0);
  await expect(themes.getByRole("radio", { name: "ダーク", exact: true })).toBeChecked();
  await expect(languages.getByRole("radio", { name: "日本語", exact: true })).toBeChecked();
  expect(await page.evaluate(() => [localStorage.getItem("cards.theme"), localStorage.getItem("cards.lang")]))
    .toEqual([null, null]);
  await page.emulateMedia({ colorScheme: "light" });
  await expect(themes.getByRole("radio", { name: "ライト", exact: true })).toBeChecked();
  await themes.getByRole("radio", { name: "ライト", exact: true }).click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem("cards.theme"))).toBe("light");
  await expect(root).toHaveAttribute("data-theme", "light");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(248, 244, 234)");
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#f8f4ea");
  await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute("content", "light");
  await page.reload();
  await expect(root).toHaveAttribute("data-theme", "light");
  dialog = await openSettings(page);
  await expect(dialog.getByRole("radio", { name: "ライト" })).toBeChecked();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(root).toHaveAttribute("data-theme", "light");
});

test("理由の面を下へ閉じ、非表示を覚えて設定から戻せる", async ({ page, request }) => {
  await openSample(page);
  const reasons = page.locator(".why");
  await swipe(page, "no");
  await expect(reasons).toBeVisible();
  await swipeReasonDown(page);
  await expect(reasons).toHaveCount(0);
  await expectSaved(request, cards[0], { versions: [{ answer: { kind: "no", reason: "" } }] });

  await swipe(page, "direction");
  const reason = cards[1].front.reject_reasons[0];
  await reasons.getByRole("checkbox", { name: "次から表示しない", exact: true }).check();
  await chooseReason(page, "direction", reason);
  await expectSaved(request, cards[1], { versions: [{ answer: { kind: "direction", reason } }] });
  expect(await page.evaluate(() => localStorage.getItem("cards.askReason"))).toBe("off");

  await swipe(page, "no");
  await expect(reasons).toHaveCount(0);
  await expectSaved(request, cards[2], { versions: [{ answer: { kind: "no", reason: "" } }] });
  await page.reload();
  const dialog = await openSettings(page);
  const preference = dialog.getByRole("group", { name: "理由を聞く", exact: true });
  await expect(preference.getByRole("radio", { name: "オフ", exact: true })).toBeChecked();
  await preference.getByRole("radio", { name: "オン", exact: true }).check();
  await page.keyboard.press("Escape");
  await expect(topCard(page).locator(".card-title")).toHaveText(cards[3].front.title);
  await swipe(page, "direction");
  await expect(reasons).toBeVisible();
  await chooseReason(page, "direction", "飛ばす");
});

test("4 言語の表示を切り替え、言語を保存する", async ({ page }) => {
  await page.goto("/");
  const locales = [
    { id: "en", choice: "English", service: "Swipe-O-Matic", setting: "Settings", all: "All", yes: "Approve" },
    { id: "zh-CN", choice: "简体中文", service: "审批小能手", setting: "设置", all: "全部", yes: "批准" },
    { id: "ko", choice: "한국어", service: "승인돌이", setting: "설정", all: "전체", yes: "승인" }
  ];

  let settingsName = "設定";
  for (const locale of locales) {
    const dialog = await openSettings(page, settingsName);
    await dialog.getByRole("radio", { name: locale.choice, exact: true }).check();
    await expect(page.locator("html")).toHaveAttribute("lang", locale.id);
    await expect(page).toHaveTitle(locale.service);
    await expect(page.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute("content", locale.service);
    await page.keyboard.press("Escape");
    await expect(page.locator(".bar .title b")).toHaveText(locale.service);
    await expect(page.getByRole("button", { name: locale.all, exact: true })).toBeVisible();
    await enterDeck(page);
    await expect(page.locator(".bin.yes span")).toHaveText(locale.yes);
    await expect(topCard(page).locator(".q")).toHaveText(firstCard.front.question);
    await page.goBack();
    await expect(page.locator(".bar .title b")).toHaveText(locale.service);
    settingsName = locale.setting;
  }
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "ko");
});

test("設定と上のバーの音を同期し、演出パックの項目を隠す", async ({ page }) => {
  await page.goto("/");
  let dialog = await openSettings(page);
  const sound = dialog.getByRole("group", { name: "音", exact: true });
  await sound.getByRole("radio", { name: "オフ", exact: true }).check();
  await expect(sound.getByRole("radio", { name: "オフ", exact: true })).toBeChecked();
  await expect(dialog.getByText("スーパードパガキ仕様", { exact: true })).toHaveCount(0);
  await expect(dialog.getByText("BGM", { exact: true })).toHaveCount(0);
  await expect(dialog.getByText("音量", { exact: true })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "音 切", exact: true }).tap();
  dialog = await openSettings(page);
  await expect(dialog.getByRole("group", { name: "音", exact: true })
    .getByRole("radio", { name: "オン", exact: true })).toBeChecked();
});

test("連続したスワイプを数え、4 秒で最初に戻す", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("cards.sound", "off"));
  await openSample(page);
  const recorded = [];
  await page.exposeFunction("recordTestSwipe", detail => recorded.push(detail));
  await page.evaluate(async () => {
    const { cardEvents } = await import("/js/events.js");
    cardEvents.addEventListener("card-swiped", event => window.recordTestSwipe(event.detail));
  });
  const start = Date.now();
  await page.clock.setFixedTime(new Date(start));
  for (let index = 0; index < 4; index += 1) {
    if (index === 3) {
      await page.clock.setFixedTime(new Date(start + 4000));
    }
    await page.keyboard.press("ArrowRight");
    await expectCount(page, "残り", cardCount - index - 1);
  }
  await expect.poll(() => recorded.map(event => [event.kind, event.streak])).toEqual([
    ["yes", 1], ["yes", 2], ["yes", 3], ["yes", 1]
  ]);
});

function menuFor(page, name) {
  return page.getByTestId("pile-tile").filter({ hasText: name }).getByTestId("pile-menu");
}

async function archiveSample(page) {
  await menuFor(page, session).tap();
  const item = page.getByTestId("pile-menu-action");
  await expect(item).toHaveText("アーカイブ");
  await item.tap();
  await expect(page.getByTestId("shelf-toggle")).toHaveText("アーカイブ 1");
}

test("山札のメニューでしまい、展開したまま開いてホームへ戻ってから戻す", async function ({ page }) {
  await page.goto("/");
  await archiveSample(page);
  const toggle = page.getByTestId("shelf-toggle");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(sampleTile(page)).toBeHidden();
  await toggle.tap();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await enterDeck(page);
  await page.locator(".bar > button.icon").first().tap();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator(".pile-zoom, .pile-zooming")).toHaveCount(0);
  await menuFor(page, session).tap();
  await expect(page.getByTestId("pile-menu-action")).toHaveText("戻す");
  await page.getByTestId("pile-menu-action").tap();
  await expect(toggle).toHaveCount(0);
  await expect(sampleTile(page)).toBeVisible();
});

test("元に戻す操作は実際に移動した山札だけに効く", async function ({ page }) {
  await page.goto("/");
  await page.getByTestId("select-piles").tap();
  await sampleTile(page).tap();
  const other = page.getByTestId("pile").filter({ hasText: english.session });
  await other.tap();
  await expect(page.getByTestId("selection-count")).toHaveText("2 つ選択中");
  const response = await page.request.post("/api/shelf", {
    data: { piles: [{ project, session }], shelved: true }
  });
  expect(response.ok()).toBe(true);
  await page.getByTestId("shelf-action").tap();
  await expect(page.getByTestId("shelf-toggle")).toHaveText("アーカイブ 2");
  await expect(page.locator("#toast")).toContainText("1つアーカイブしました");
  await page.getByTestId("toast-action").tap();
  await expect(page.getByTestId("shelf-toggle")).toHaveText("アーカイブ 1");
  await expect(other).toBeVisible();
  await expect(sampleTile(page)).toBeHidden();
});

test("選択で二つしまい、最初の選択と反対側は選べず、全解除で切り替えられる", async function ({ page }) {
  await page.goto("/");
  const action = page.getByTestId("shelf-action");
  await page.getByTestId("select-piles").tap();
  await expect(action).toBeDisabled();
  await sampleTile(page).tap();
  await page.getByTestId("pile").filter({ hasText: english.session }).tap();
  await action.tap();
  await expect(action).toHaveCount(0);
  const toggle = page.getByTestId("shelf-toggle");
  await expect(toggle).toHaveText("アーカイブ 2");
  await toggle.tap();
  await page.getByTestId("select-piles").tap();
  const home = page.locator(".pile-grid").first().getByTestId("pile").first();
  await home.tap();
  await expect(sampleTile(page)).toHaveAttribute("aria-disabled", "true");
  await sampleTile(page).dispatchEvent("click");
  await expect(sampleTile(page)).toHaveAttribute("aria-pressed", "false");
  await home.tap();
  await sampleTile(page).tap();
  await expect(home).toHaveAttribute("aria-disabled", "true");
  await expect(action).toHaveText("戻す");
  await page.keyboard.press("Escape");
  await expect(action).toHaveCount(0);
});

test("長押し後に離しても選択が残り、移動した場合は長押しにならない", async function ({ page }) {
  await page.goto("/");
  const tile = sampleTile(page);
  await expect(tile).toBeVisible();
  const rect = await tile.boundingBox();
  const x = rect.x + rect.width / 2;
  const y = rect.y + rect.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 12, y);
  await page.waitForTimeout(550);
  await page.mouse.up();
  await expect(page.getByTestId("select-piles")).toBeVisible();
  await page.mouse.down();
  await expect(tile).toHaveAttribute("aria-pressed", "true");
  await page.mouse.up();
  await expect(tile).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("selection-count")).toHaveText("1 つ選択中");
  await expect(page.locator(".deck")).toHaveCount(0);
});

test("送信に失敗したら選択を残してやり直せる", async function ({ page }) {
  await page.goto("/");
  await page.route("**/api/shelf", function (route) {
    return route.fulfill({ status: 500, json: { error: "internal_error" } });
  }, { times: 1 });
  await page.getByTestId("select-piles").tap();
  await sampleTile(page).tap();
  const action = page.getByTestId("shelf-action");
  await action.tap();
  await expect(page.locator("#toast")).toHaveText("アーカイブできませんでした");
  await expect(sampleTile(page)).toHaveAttribute("aria-pressed", "true");
  await action.tap();
  await expect(page.getByTestId("shelf-toggle")).toHaveText("アーカイブ 1");
});
