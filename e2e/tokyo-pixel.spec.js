import { expect, test } from "@playwright/test";

test.use({ locale: "ja-JP", colorScheme: "dark" });

async function themeChoices(page) {
  await page.getByRole("button", { name: "設定", exact: true }).tap();
  return page.getByRole("dialog").getByRole("group", { name: "テーマ", exact: true });
}

test("Tokyo Pixel を選んだ間だけ背景を読み込んで表示する", async function ({ page }) {
  const sceneRequests = [];
  page.on("request", function (request) {
    if (new URL(request.url()).pathname === "/packs/tokyo-pixel/scene.js") {
      sceneRequests.push(request);
    }
  });
  await page.goto("/");
  const themes = await themeChoices(page);
  const scene = page.locator("canvas.tokyo-pixel-scene");
  expect(sceneRequests).toHaveLength(0);
  await expect(scene).toHaveCount(0);

  await themes.getByRole("radio", { name: "Tokyo Pixel", exact: true }).check();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "tokyo-pixel");
  await expect(scene).toHaveCount(1);
  await expect(scene).toHaveCSS("image-rendering", "pixelated");
  expect(sceneRequests).toHaveLength(1);

  await themes.getByRole("radio", { name: "ダーク", exact: true }).check();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(scene).toHaveCount(0);

  await themes.getByRole("radio", { name: "Tokyo Pixel", exact: true }).check();
  await expect(scene).toHaveCount(1);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "tokyo-pixel");
  await expect(scene).toHaveCount(1);
});

test("動きを減らす設定では描画が止まり、設定を戻すと再開する", async function ({ page }) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.install();
  await page.addInitScript(function () {
    const original = CanvasRenderingContext2D.prototype.fillRect;
    window.tokyoPixelDraws = 0;
    CanvasRenderingContext2D.prototype.fillRect = function (x, y, width, height) {
      if (this.canvas.classList.contains("tokyo-pixel-scene") &&
          x === 0 && y === 0 && width === this.canvas.width && height === this.canvas.height) {
        window.tokyoPixelDraws += 1;
      }
      return original.call(this, x, y, width, height);
    };
  });
  await page.goto("/");
  const themes = await themeChoices(page);
  await themes.getByRole("radio", { name: "Tokyo Pixel", exact: true }).check();
  const scene = page.locator("canvas.tokyo-pixel-scene");
  await expect(scene).toHaveCount(1);
  const readDraws = function () {
    return page.evaluate(function () { return window.tokyoPixelDraws; });
  };
  const still = await readDraws();
  expect(still).toBeGreaterThan(0);
  await page.clock.runFor(1000);
  expect(await readDraws()).toBe(still);

  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect.poll(async function () {
    await page.clock.runFor(200);
    return readDraws();
  }).toBeGreaterThan(still);
  await themes.getByRole("radio", { name: "ダーク", exact: true }).check();
  await expect(scene).toHaveCount(0);
  const stopped = await readDraws();
  await page.clock.runFor(1000);
  expect(await readDraws()).toBe(stopped);
});
