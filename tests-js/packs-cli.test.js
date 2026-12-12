import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { file, folder, lines, writeJson } from "./fixture.js";

test("CLI はパックを検証して追加・一覧・置き換え・削除できる", function (t) {
  const directory = folder();
  t.after(function () { fs.rmSync(directory, { recursive: true, force: true }); });
  const source = join(directory, "wood");
  const destination = join(directory, "dlc");
  const envPacksDir = join(directory, "from-env");
  fs.cpSync(file("packs/wood"), source, { recursive: true });

  function run(...args) {
    const result = spawnSync(process.execPath, [file("cards.js"), ...args], {
      env: { ...process.env, CARDS_PACKS_DIR: envPacksDir }, encoding: "utf8", timeout: 5000
    });
    assert.ifError(result.error);
    return result;
  }

  const missingFrom = run("add", "wood");
  assert.equal(missingFrom.status, 1);
  assert.match(missingFrom.stderr, /切り出し後.*--from/);
  assert.equal(run("remove", "dark").status, 1);
  assert.equal(run("remove", "light").status, 1);
  assert.equal(run("remove", "wood").status, 1);

  const add = ["add", "wood", "--from", source, "--packs-dir", destination];
  const manifest = join(source, "pack.json");
  const original = JSON.parse(fs.readFileSync(manifest, "utf8"));
  writeJson(manifest, { ...original, voices: "../voices.js" });
  assert.equal(run(...add).status, 1);
  assert.equal(fs.existsSync(destination), false);
  writeJson(manifest, original);

  const installed = run(...add);
  assert.equal(installed.status, 0, installed.stderr);
  assert.deepEqual(lines(run("packs", "--packs-dir", destination).stdout), ["dark", "light", "wood"]);
  assert.deepEqual(lines(run("packs").stdout), ["dark", "light"]);
  assert.equal(run(...add).status, 1);

  fs.writeFileSync(join(destination, "wood", "old.css"), "");
  fs.writeFileSync(join(source, "new.css"), "");
  assert.equal(run(...add, "--force").status, 0);
  assert.equal(fs.existsSync(join(destination, "wood", "old.css")), false);
  assert.equal(fs.existsSync(join(destination, "wood", "new.css")), true);
  assert.equal(run("remove", "wood", "--packs-dir", destination).status, 0);
  assert.deepEqual(lines(run("packs", "--packs-dir", destination).stdout), ["dark", "light"]);

  assert.equal(run("add", "wood", "--from", source).status, 0);
  assert.equal(fs.existsSync(join(envPacksDir, "wood", "pack.json")), true);
  assert.equal(run("remove", "wood").status, 0);
  assert.equal(fs.existsSync(join(envPacksDir, "wood")), false);
});
