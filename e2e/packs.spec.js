import { once } from "node:events";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { createCardsServer } from "../server.js";

test.use({ locale: "ja-JP", colorScheme: "dark" });

async function themeChoices(page) {
  await page.getByRole("button", { name: "設定", exact: true }).tap();
  return page.getByRole("dialog").getByRole("group", { name: "テーマ", exact: true });
}

test("設定からウッドを選ぶと、再読み込みしてもウッドで開く", async function ({ page }) {
  await page.goto("/");
  let themes = await themeChoices(page);
  const fontRequest = page.waitForRequest("**/packs/wood/fonts/zen-old-mincho.woff2");
  await themes.getByRole("radio", { name: "ウッド", exact: true }).check();
  const root = page.locator("html");
  await expect(root).toHaveAttribute("data-theme", "wood");
  await expect(root).toHaveCSS("background-color", "rgb(214, 174, 131)");
  await fontRequest;
  await page.reload();
  await expect(root).toHaveAttribute("data-theme", "wood");
  await expect(root).not.toHaveAttribute("data-theme-pending", "");
  themes = await themeChoices(page);
  await expect(themes.getByRole("radio", { name: "ウッド", exact: true })).toBeChecked();
});

test("DLC が空のサーバーでは保存済みのウッドから端末の配色に戻る", async function ({ page }) {
  const directory = mkdtempSync(join(tmpdir(), "cards-e2e-packs-"));
  const dlc = join(directory, "dlc");
  mkdirSync(dlc);
  const server = createCardsServer(join(directory, "data"), undefined, dlc);
  try {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const url = "http://127.0.0.1:" + server.address().port;
    await page.goto(url);
    await page.evaluate(function () {
      localStorage.setItem("cards.theme", "wood");
    });
    await page.reload();
    const choices = await themeChoices(page);
    await expect(choices.getByRole("radio", { name: "ウッド", exact: true })).toHaveCount(0);
    await expect(choices.getByRole("radio", { name: "端末に合わせる" })).toHaveCount(0);
    await expect(choices.getByRole("radio", { name: "ダーク", exact: true })).toBeChecked();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    expect(await page.evaluate(function () { return localStorage.getItem("cards.theme"); })).toBeNull();
  } finally {
    await new Promise(function (resolve) { server.close(resolve); });
    rmSync(directory, { recursive: true, force: true });
  }
});
