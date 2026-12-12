
import assert from "node:assert/strict";
import fs from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { CardStore } from "../lib/store.js";
import { flush, messageFor, VOICES } from "../notify.js";
import { cli, file, folder, writeJson } from "./fixture.js";

const CMD = {
  CARDS_NOTIFY_CMD: '["ssh", "host", "notify-bot send {message_q}"]',
  CARDS_PUBLIC_URL: "https://cards.example"
};

let root;
let store;

beforeEach(() => {
  root = folder();
  store = new CardStore(root);
});

afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

function runner(code = 0) {
  const calls = [];
  return {
    calls,
    run(command) {
      calls.push(command);
      return { code };
    }
  };
}

test("同じ山札への push を一通にまとめる", async () => {
  store.notePush("lifelog", "要件 詰め", 3, true);
  store.notePush("lifelog", "要件 詰め", 2, false);
  store.notePush("Business", "見積もり", 1, true);
  const { calls, run } = runner();
  const options = { env: { ...CMD, CARDS_NOTIFY_VOICES: file("notify-voices.example.json") }, run };
  assert.deepEqual(await flush(store, { ...options, quietSec: 60 }), []);
  assert.deepEqual(calls, []);
  assert.deepEqual((await flush(store, options)).sort(), ["notice sent 1", "notice sent 5"]);
  assert.equal(calls.length, 2);
  const first = calls[0];
  assert.deepEqual(first.slice(0, 2), ["ssh", "host"]);
  for (const value of [
    "lifelog / 要件 詰め", "5 枚", "山札", "https://cards.example/#p=lifelog&s=%E8%A6%81%E4%BB%B6%20%E8%A9%B0%E3%82%81"
  ]) {
    assert.ok(first[2].includes(value));
  }
  assert.ok(first[2].startsWith("notify-bot send '"));
  assert.deepEqual(await flush(store, options), []);
});

test("見本の山札は知らせない", async () => {
  store.notePush("見本", "試し", 4, true);
  const { calls, run } = runner();
  assert.deepEqual(await flush(store, { env: CMD, run }), []);
  assert.deepEqual(calls, []);
});

test("通知コマンドが設定されていなければ送らない", async () => {
  store.notePush("lifelog", "要件", 1, true);
  const { calls, run } = runner();
  assert.deepEqual(await flush(store, { env: {}, run }), ["notice skipped 1"]);
  assert.deepEqual(calls, []);
});

test("通知に失敗した場合は再試行しない", async () => {
  store.notePush("lifelog", "要件", 2, true);
  const { calls, run } = runner(1);
  assert.deepEqual(await flush(store, { env: CMD, run }), ["notice gave-up 2"]);
  assert.deepEqual(await flush(store, { env: CMD, run, quietSec: -3600 }), []);
  assert.equal(calls.length, 1);
});

test("既存の山札への追加は知らせない", async () => {
  store.notePush("lifelog", "要件", 2, false);
  const { calls, run } = runner();
  assert.deepEqual(await flush(store, { env: CMD, run }), []);
  assert.deepEqual(calls, []);
});

test("push は新しい山札だけを知らせる", async () => {
  const input = JSON.stringify({
    project: "lifelog", session: "新しい山", origin: { sibling: "Claude" }, cards: [{ front: { question: "一枚目" } }]
  });
  const push = () => {
    const result = cli(root, ["push", "-"], input);
    assert.equal(result.status, 0, result.stderr);
  };
  push();
  push();
  const { calls, run } = runner();
  assert.deepEqual(await flush(store, { env: CMD, run }), ["notice sent 2"]);
  push();
  assert.deepEqual(await flush(store, { env: CMD, run }), []);
  assert.equal(calls.length, 1);
});

test("通知本文には山札名と枚数とリンクだけを使う", () => {
  const voices = JSON.parse(fs.readFileSync(file("notify-voices.example.json"), "utf8"));
  assert.equal(voices.length, 2);
  for (const voice of [...voices, ...VOICES]) {
    const message = messageFor(
      { project: "P", session: "S", count: 2, question: "非公開の問い" },
      "https://cards.example/", { pick: () => voice }
    );
    assert.ok(message.includes("P / S"));
    assert.ok(message.includes("2 枚"));
    assert.ok(message.endsWith("\nhttps://cards.example/#p=P&s=S"));
    assert.ok(!message.includes("非公開の問い"));
  }
});

test("通知の既定文と既定 URL を使い、言い回しの設定エラーを記録する", async () => {
  const { calls, run } = runner();
  store.notePush("P", "S !'()*", 2, true);
  const env = { CARDS_NOTIFY_CMD: '["command", "{message}", "{message_q}"]' };
  assert.deepEqual(await flush(store, { env, run }), ["notice sent 2"]);
  assert.match(calls[0][1], /^新しい山札が届きました。P \/ S !'\(\)\*、2 枚。/);
  assert.match(calls[0][1], /http:\/\/127\.0\.0\.1:8790\/#p=P&s=S%20%21%27%28%29%2A$/);
  assert.ok(calls[0][2].includes("'\"'\"'"));
  const voices = join(root, "voices.json");
  writeJson(voices, []);
  store.notePush("P", "S", 1, true);
  assert.deepEqual(await flush(store, { env: { ...env, CARDS_NOTIFY_VOICES: voices }, run }), ["notice config-error"]);
  assert.equal(calls.length, 1);
});
