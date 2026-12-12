
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const PROJECT = "暮らし & 設計";
export const SESSION = "カードの要件詰め / 初回";
export const FIRST = "candidate-a";
export const ORIGIN = { host: "PC-1", sibling: "Claude" };
export const QUERY = new URLSearchParams({ project: PROJECT, session: SESSION });

export function batch() {
  return {
    project: PROJECT, session: SESSION, origin: { ...ORIGIN },
    cards: [
      {
        id: FIRST,
        candidate: "a",
        back: {
          purpose: "集計の設計",
          sources: ["設計書"],
          candidates: [
            { key: "a", summary: "元の候補を使う", shown: true },
            { key: "b", summary: "別の候補を使う", shown: false }
          ]
        },
        front: {
          title: "集計", question: "この案で進める？", detail_html: "<p>前の版の材料</p>"
        }
      },
      { front: { question: "次の問いを追加する？" } }
    ]
  };
}

export function folder() {
  return fs.mkdtempSync(join(tmpdir(), "cards-test-"));
}

export function file(relative) {
  return fileURLToPath(new URL("../" + relative, import.meta.url));
}

export function cli(data, args, input) {
  const result = spawnSync(process.execPath, [file("cards.js"), "--data-dir", data, ...args], {
    input, encoding: "utf8", timeout: 5000
  });
  assert.ifError(result.error);
  return result;
}

export function writeJson(path, data) {
  fs.writeFileSync(path, JSON.stringify(data));
}

export function lines(string) {
  return string.trimEnd() ? string.trimEnd().split(/\r?\n/) : [];
}
