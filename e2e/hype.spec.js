import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { CardStore } from "../lib/store.js";
import { createCardsServer } from "../server.js";

test.use({ locale: "ja-JP", colorScheme: "dark" });

const sample = JSON.parse(readFileSync(new URL("../sample.json", import.meta.url), "utf8"));
const packs = fileURLToPath(new URL("../packs/", import.meta.url));

async function serve(installed, run) {
  const root = mkdtempSync(join(tmpdir(), "cards-e2e-hype-"));
  const data = join(root, "data");
  const server = createCardsServer(data, undefined, installed ? packs : join(root, "empty"));
  try {
    new CardStore(data).addCards(sample, { sample: true });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    await run("http://127.0.0.1:" + server.address().port);
  } finally {
    await new Promise(function (resolve) { server.close(resolve); });
    rmSync(root, { recursive: true, force: true });
  }
}

async function settings(page) {
  await page.getByRole("button", { name: "設定", exact: true }).tap();
  return page.getByRole("dialog");
}

function themeOption(dialog, name) {
  return dialog.getByRole("group", { name: "テーマ", exact: true })
    .getByRole("radio", { name, exact: true });
}

function toneOptions(dialog) {
  return dialog.getByRole("group", { name: "配色", exact: true });
}

test("専用テーマの白と黒は音の上で選べ、再読み込みしても端末に残る", async function ({ page }) {
  await serve(true, async function (url) {
    await page.goto(url);
    let dialog = await settings(page);
    const root = page.locator("html");
    const tone = toneOptions(dialog);
    const white = tone.getByRole("radio", { name: "白", exact: true });
    const black = tone.getByRole("radio", { name: "黒", exact: true });
    const themeColor = page.locator('meta[name="theme-color"]');
    await expect(tone).toHaveCount(0);
    await themeOption(dialog, "スーパードパガキ仕様").check();
    await expect(root).toHaveAttribute("data-tone", "white");
    await expect(root).toHaveCSS("background-color", "rgb(251, 245, 230)");
    await expect(root).toHaveCSS("color-scheme", "light");
    await expect(themeColor).toHaveAttribute("content", "#fbf5e6");
    await expect(tone.getByRole("radio")).toHaveCount(2);
    await expect(white).toBeChecked();
    expect(await tone.evaluate(function (group) {
      return group.nextElementSibling.querySelector("legend").textContent;
    })).toBe("音");

    await black.check();
    await expect(root).toHaveAttribute("data-tone", "black");
    await expect(root).toHaveCSS("background-color", "rgb(16, 14, 16)");
    await expect(root).toHaveCSS("color-scheme", "dark");
    await expect(themeColor).toHaveAttribute("content", "#100e10");
    await expect(page.locator(".hype-background")).toHaveCSS("opacity", "0.2");
    expect(await page.evaluate(function () { return localStorage.getItem("cards.dopagakiTone"); })).toBe("black");

    await page.reload();
    dialog = await settings(page);
    await expect(root).toHaveAttribute("data-theme", "super-dopagaki");
    await expect(root).toHaveAttribute("data-tone", "black");
    await expect(black).toBeChecked();
    await themeOption(dialog, "ライト").check();
    await expect(root).toHaveAttribute("data-theme", "light");
    await expect(root).not.toHaveAttribute("data-tone", /.*/);
    await expect(tone).toHaveCount(0);
    await themeOption(dialog, "スーパードパガキ仕様").check();
    await expect(black).toBeChecked();
    await white.check();
    await expect(root).toHaveAttribute("data-tone", "white");
  });
});

async function swipeRight(page) {
  const handle = page.locator(".stack .card.top .card-head");
  await handle.click({ trial: true });
  const { x, y, width, height } = await handle.boundingBox();
  const startX = x + width / 2;
  const startY = y + height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX + 110, startY, { steps: 12 });
  await expect(page.locator(".bin.right")).toHaveClass(/\baim\b/);
  await page.mouse.up();
}

test("専用テーマを選ぶと決め文字を初回に読み込み、完了まで表示する", async function ({ page }) {
  await serve(true, async function (url) {
    const requests = [];
    page.on("request", function (request) {
      const path = new URL(request.url()).pathname;
      if (path.startsWith("/packs/super-dopagaki/")) {
        requests.push(path);
      }
    });
    await page.goto(url);
    let dialog = await settings(page);
    await expect(themeOption(dialog, "スーパードパガキ仕様")).not.toBeChecked();
    await expect(dialog.getByRole("group", { name: "テーマ", exact: true }).getByRole("radio").last())
      .toHaveAccessibleName("スーパードパガキ仕様");
    await expect(dialog.getByRole("group", { name: "BGM", exact: true })).toHaveCount(0);
    await expect(dialog.getByRole("slider", { name: "音量", exact: true })).toHaveCount(0);
    expect(requests).toHaveLength(0);
    const loaded = page.waitForResponse("**/super-dopagaki/theme.css");
    await themeOption(dialog, "スーパードパガキ仕様").check();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "super-dopagaki");
    await expect(dialog.getByRole("group", { name: "BGM", exact: true })).toBeVisible();
    await expect(dialog.getByRole("slider", { name: "音量", exact: true })).toBeVisible();
    expect((await loaded).ok()).toBe(true);
    expect(requests.filter(function (path) { return path.endsWith(".webp"); })).toEqual([]);
    await page.keyboard.press("Escape");
    const background = page.locator(".hype-background");
    await expect(background).toHaveAttribute("data-tier", "1");
    await page.locator(".pile").filter({ hasText: sample.session }).tap();
    await expect(page.locator(".pile-zoom, .pile-zooming")).toHaveCount(0);
    await expect(page.locator(".bar .title b")).toHaveText(sample.session);
    await expect(page.locator(".stack .card.top .card-title")).toHaveText(sample.cards[0].front.title);
    const start = new Date();
    await page.clock.setFixedTime(start);
    const layer = page.locator(".cards-hype");
    const approved = layer.locator('.hype-title img[src$="/titles/ja/yes.webp"]');
    const remaining = page.locator(".bar .remain .num");

    for (let index = 1; index <= 5; index += 1) {
      await page.keyboard.press("ArrowRight");
      if (index === 1 || index === 3) {
        await expect(approved).toBeVisible();
        await expect(layer).toHaveAttribute("data-tier", index === 1 ? "1" : "2");
      }
      await expect(remaining).toHaveText(String(sample.cards.length - index));
      const tier = index < 3 ? "1" : index < 5 ? "2" : "3";
      await expect(background).toHaveAttribute("data-tier", tier);
    }
    await expect(layer).toHaveAttribute("data-tier", "3");
    await expect(layer.locator(".hype-cutin")).toBeVisible();
    await expect(approved).toHaveAttribute("alt", "承認");
    await expect(layer).toHaveCSS("pointer-events", "none");
    await page.clock.setFixedTime(new Date(start.getTime() + 4100));
    await swipeRight(page);
    await expect(remaining).toHaveText(String(sample.cards.length - 6));
    await expect(layer).toHaveAttribute("data-tier", "3");
    for (let index = 7; index <= sample.cards.length; index += 1) {
      await page.keyboard.press("ArrowRight");
      await expect(remaining).toHaveText(String(sample.cards.length - index));
      if (index === 8) {
        await expect(background).toHaveAttribute("data-tier", "4");
      }
    }
    await expect(layer.locator('.hype-title img[src$="/titles/ja/clear.webp"]')).toBeVisible();
    await expect(layer).toHaveAttribute("data-tier", "5");
    await expect(layer.locator(".hype-prop")).toHaveCount(1);
    const lights = layer.locator("canvas.hype-burst");
    await expect(lights).toBeVisible();
    await expect(lights).toHaveAttribute("data-sprites", /goldFoil prismRay prismRing/);
    await expect(layer.locator(".hype-gold-wash")).toHaveCount(1);
    await expect(background).toHaveAttribute("data-tier", "5");
    await expect(layer).toHaveCount(0, { timeout: 7000 });
    await expect(background).toHaveAttribute("data-tier", "5");
    await expect(page.locator(".main-cleared").getByRole("button", { name: "再装填", exact: true })).toBeVisible();
    await expect(background).toHaveCSS("pointer-events", "none");
    await expect(background).toHaveCSS("opacity", "0.6");
    await page.locator(".bar > button.icon").first().tap();
    await expect(page.locator(".pile").filter({ hasText: sample.session })).toBeVisible();
    await expect(background).toHaveAttribute("data-tier", "1");

    dialog = await settings(page);
    await themeOption(dialog, "ウッド").check();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "wood");
    await expect(layer).toHaveCount(0);
    await expect(background).toHaveCount(0);
    await expect(dialog.getByRole("group", { name: "BGM", exact: true })).toHaveCount(0);
    await expect(dialog.getByRole("slider", { name: "音量" })).toHaveCount(0);
    expect(requests.filter(function (path) { return path.endsWith("/titles/ja/yes.webp"); })).toHaveLength(1);
  });
});

test("BGM はカードの振り分けでパートが変わり、完了の画面を離れると戻る", async function ({ page }) {
  await serve(true, async function (url) {
    await page.addInitScript(function () {
      localStorage.setItem("cards.theme", "super-dopagaki");
      localStorage.setItem("cards.bgm", "on");
      localStorage.setItem("cards.sound", "on");
      window.AudioContext = class extends window.AudioContext {
        constructor() {
          super();
          this.silentDestination = this.createGain();
          this.silentDestination.gain.value = 0;
          this.silentDestination.connect(super.destination);
        }

        get destination() {
          return this.silentDestination;
        }
      };
    });
    await page.goto(url);
    await page.evaluate(async function () {
      const { musicEvents } = await import("/packs/super-dopagaki/music.js");
      window.musicStates = [];
      musicEvents.addEventListener("change", function ({ detail }) {
        window.musicStates.push(detail.state);
      });
    });
    await page.locator(".pile").filter({ hasText: sample.session }).tap();
    await expect(page.locator(".pile-zoom, .pile-zooming")).toHaveCount(0);
    const remaining = page.locator(".bar .remain .num");
    await expect(remaining).toHaveText("10");
    async function lastMusic() {
      return page.evaluate(function () { return window.musicStates.at(-1); });
    }
    async function musicAfterSwipe(number) {
      return page.evaluate(function (number) {
        return window.musicStates.find(function (state) { return state.swipes === number; });
      }, number);
    }

    await page.keyboard.press("ArrowRight");
    await expect(remaining).toHaveText("9");
    await expect.poll(function () { return musicAfterSwipe(1); }).toMatchObject({
      swipes: 1, ratio: 0.1, parts: { bass: { level: 1 }, kick: { level: 0 }, lead: { level: 0 } }
    });
    const first = await musicAfterSwipe(1);
    await page.keyboard.press("ArrowRight");
    await expect(remaining).toHaveText("8");
    await expect.poll(function () { return musicAfterSwipe(2); }).toMatchObject({ swipes: 2, ratio: 0.2 });
    const second = await musicAfterSwipe(2);
    expect(second.lastSwipe.every(function (part) {
      return !first.lastSwipe.includes(part) && second.parts[part].pattern !== first.parts[part].pattern;
    })).toBe(true);

    for (let remainingCount = 7; remainingCount >= 0; remainingCount -= 1) {
      await page.keyboard.press("ArrowRight");
      await expect(remaining).toHaveText(String(remainingCount));
    }
    await expect.poll(lastMusic, { timeout: 9000 }).toMatchObject({
      mode: "afterglow", parts: { drums: { level: 0 }, harmony: { level: 1 }, lead: { level: 0 } }
    });
    const modes = await page.evaluate(function () {
      return window.musicStates.map(function (state) { return state.mode; });
    });
    expect(modes).toContain("finale");
    await page.locator(".bar > button.icon").first().tap();
    await expect.poll(lastMusic).toMatchObject({
      swipes: 0, mode: "deck", ratio: 0, parts: { drums: { level: 1 }, bass: { level: 0 } }
    });
  });
});

test("決め文字の画像が読めないときは仮文字を表示する", async function ({ page }) {
  await serve(true, async function (url) {
    await page.addInitScript(function () {
      localStorage.setItem("cards.theme", "super-dopagaki");
      localStorage.setItem("cards.lang", "en");
    });
    await page.route("**/titles/ja/yes.webp", function (route) { return route.abort(); });
    const effect = page.waitForResponse("**/super-dopagaki/effect.js");
    await page.goto(url);
    await effect;
    await page.locator(".pile").filter({ hasText: sample.session }).tap();
    await expect(page.locator(".pile-zoom, .pile-zooming")).toHaveCount(0);
    await swipeRight(page);
    const title = page.locator(".cards-hype .hype-title");
    await expect(title.locator(".hype-face")).toHaveText("APPROVED");
    await expect(title.locator("img")).toHaveCount(0);
  });
});

test("別のテーマに替えると専用の演出とスワイプ音を外す", async function ({ page }) {
  await serve(true, async function (url) {
    await page.addInitScript(function () {
      localStorage.setItem("cards.theme", "super-dopagaki");
      localStorage.setItem("cards.sound", "off");
    });
    await page.goto(url);
    await page.evaluate(async function () {
      const { soundEvents } = await import("/sound.js");
      window.swipeVoices = [];
      soundEvents.addEventListener("voice", function ({ detail }) {
        if (detail.kind === "yes") {
          window.swipeVoices.push(detail.source);
        }
      });
    });
    await page.locator(".pile").filter({ hasText: sample.session }).tap();
    await expect(page.locator(".pile-zoom, .pile-zooming")).toHaveCount(0);
    const remaining = page.locator(".bar .remain .num");
    await expect(remaining).toHaveText("10");
    await page.keyboard.press("ArrowRight");
    await expect(remaining).toHaveText("9");
    const dialog = await settings(page);
    await themeOption(dialog, "ダーク").check();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await page.keyboard.press("ArrowRight");
    await expect(remaining).toHaveText("8");
    await expect(page.locator(".cards-hype")).toHaveCount(0);
    expect(await page.evaluate(function () { return window.swipeVoices; })).toEqual(["effect", "theme"]);
  });
});

test("旧設定がオンだった端末は専用テーマで開く", async function ({ page }) {
  await serve(true, async function (url) {
    await page.addInitScript(function () {
      localStorage.setItem("cards.hype", "on");
      localStorage.setItem("cards.theme", "light");
    });
    await page.goto(url);
    const dialog = await settings(page);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "super-dopagaki");
    await expect(page.locator("html")).toHaveAttribute("data-tone", "white");
    await expect(themeOption(dialog, "スーパードパガキ仕様")).toBeChecked();
    expect(await page.evaluate(function () {
      return [localStorage.getItem("cards.theme"), localStorage.getItem("cards.hype")];
    })).toEqual(["super-dopagaki", null]);
  });
});

test("DLC が無ければ旧キーを消して元のテーマを使う", async function ({ page }) {
  await serve(false, async function (url) {
    await page.addInitScript(function () {
      localStorage.setItem("cards.hype", "on");
      localStorage.setItem("cards.theme", "light");
    });
    await page.goto(url);
    const dialog = await settings(page);
    await expect(themeOption(dialog, "スーパードパガキ仕様")).toHaveCount(0);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await expect(dialog.getByRole("group", { name: "BGM", exact: true })).toHaveCount(0);
    await expect(page.locator(".cards-hype")).toHaveCount(0);
    expect(await page.evaluate(function () { return localStorage.getItem("cards.hype"); })).toBeNull();
  });
});
