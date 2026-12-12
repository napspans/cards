
import assert from "node:assert/strict";
import fs from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { runCommand } from "../lib/process.js";
import { CardStore } from "../lib/store.js";
import { FIRST, PROJECT, SESSION, batch, file, folder } from "./fixture.js";

function push(root, id) {
  const input = batch();
  input.cards = [{ ...input.cards[0], id }];
  return runCommand([process.execPath, file("cards.js"), "push", "--data-dir", root, "-"], {
    input: JSON.stringify(input), timeout: 10
  });
}

test("期限切れのロックを複数のプロセスが回収しても書き込みは排他になる", async t => {
  const root = folder();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const lock = join(root, ".cards-write-lock");
  fs.mkdirSync(lock);
  const marker = join(lock, "terminated-owner");
  fs.writeFileSync(marker, "");
  const attempts = Promise.allSettled([push(root, FIRST), push(root, FIRST), push(root, "another"), push(root, "third")]);

  await sleep(200);
  assert.equal(fs.existsSync(marker), true);
  assert.deepEqual(new CardStore(root).listPiles(), []);
  const expired = Date.now() / 1000 - 31;
  fs.utimesSync(marker, expired, expired);

  const results = await attempts;
  for (const result of results) {
    assert.equal(result.status, "fulfilled", String(result.reason));
  }
  const [first, second, another, third] = results.map(result => result.value);
  assert.deepEqual([first.code, second.code].sort(), [0, 1]);
  assert.match(first.stderr + second.stderr, /同じIDのカードがすでにあります。/);
  assert.equal(another.code, 0, another.stderr);
  assert.equal(third.code, 0, third.stderr);
  const store = new CardStore(root);
  assert.deepEqual(store.listCards(PROJECT, SESSION).map(card => card.id).sort(), [FIRST, "another", "third"].sort());
  const due = store.takeDueNotices(0);
  assert.equal(due.length, 1);
  assert.equal(due[0].count, 3);
  assert.equal(fs.existsSync(lock), false);
});
