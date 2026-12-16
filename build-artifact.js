import fs from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { BUILTIN_IDS, readPack } from "./lib/packs.js";

const ROOT = fs.realpathSync(fileURLToPath(new URL("./", import.meta.url)));
const DIST = join(ROOT, "dist");
const TARGET = join(DIST, "artifact");
const BROWSER_LIBS = ["cards.js", "card-views.js", "shelf.js", "regen-prompt.js", "regeneration.js", "samples.js"];

function requestedPacks(args) {
  if (args.length === 0) {
    return [];
  }
  const [flag, value] = args;
  if (args.length !== 2 || flag !== "--with") {
    throw new Error("使い方: node build-artifact.js [--with パック名,...]");
  }
  const ids = [...new Set(value.split(","))];
  for (const id of ids) {
    if (!/^[a-z0-9-]+$/.test(id) || BUILTIN_IDS.includes(id)) {
      throw new Error("追加する DLC の名前を指定してください: " + id);
    }
  }
  return ids;
}

function copyTree(source, target) {
  fs.cpSync(source, target, {
    recursive: true,
    filter: function (file) {
      const stat = fs.lstatSync(file);
      if (!stat.isFile() && !stat.isDirectory()) {
        throw new Error("通常のファイルとフォルダだけを載せられます: " + file);
      }
      return true;
    }
  });
}

function replaceArtifact(stage) {
  const previous = join(stage, "previous");
  const existing = fs.lstatSync(TARGET, { throwIfNoEntry: false });
  if (existing && (!existing.isDirectory() || fs.realpathSync(TARGET) !== TARGET)) {
    throw new Error("dist/artifact の置き場所を確認してください。");
  }
  if (existing) {
    fs.renameSync(TARGET, previous);
  }
  try {
    fs.renameSync(join(stage, "next"), TARGET);
  } catch (error) {
    if (existing) {
      fs.renameSync(previous, TARGET);
    }
    throw error;
  }
  if (existing) {
    fs.rmSync(previous, { recursive: true });
  }
}

function build(ids) {
  const packs = [...BUILTIN_IDS, ...ids].map(function (id) {
    const source = join(ROOT, BUILTIN_IDS.includes(id) ? join("web", "packs") : "packs", id);
    return { source, manifest: { ...readPack(source, id), base: "./packs/" + id + "/" } };
  });
  fs.mkdirSync(DIST, { recursive: true });
  if (fs.realpathSync(DIST) !== DIST) {
    throw new Error("dist の置き場所を確認してください。");
  }
  const stage = fs.mkdtempSync(join(DIST, ".artifact-"));
  const next = join(stage, "next");
  try {
    copyTree(join(ROOT, "web"), next);
    for (const { source, manifest } of packs) {
      if (!BUILTIN_IDS.includes(manifest.id)) {
        copyTree(source, join(next, "packs", manifest.id));
      }
    }
    fs.mkdirSync(join(next, "lib"));
    for (const name of BROWSER_LIBS) {
      fs.copyFileSync(join(ROOT, "lib", name), join(next, "lib", name));
    }
    copyTree(join(ROOT, "sample"), join(next, "sample"));
    fs.writeFileSync(join(next, "packs.json"), JSON.stringify({
      packs: packs.map(function ({ manifest }) { return manifest; })
    }, null, 2) + "\n");
    replaceArtifact(stage);
  } finally {
    if (!fs.existsSync(join(stage, "previous"))) {
      fs.rmSync(stage, { recursive: true, force: true });
    }
  }
}

try {
  build(requestedPacks(process.argv.slice(2)));
  console.log("dist/artifact/ を作りました。");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
