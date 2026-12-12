import fs from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { CardError, isObject } from "./cards.js";
import { withWriteLock } from "./lock.js";

export const BUILTIN_IDS = ["dark", "light"];
const BUILTIN_DIR = fileURLToPath(new URL("../web/packs/", import.meta.url));
const DEFAULT_PACKS_DIR = fileURLToPath(new URL("../packs/", import.meta.url));

export function resolvePacksDir(directory) {
  return resolve(directory ?? (process.env.CARDS_PACKS_DIR || DEFAULT_PACKS_DIR));
}

function isPackId(value) {
  return typeof value === "string" && /^[a-z0-9-]+$/.test(value);
}

function hasText(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isAssetPath(value) {
  return hasText(value) && !/[\\:<>"|*?#%\u0000-\u001f\u007f]/.test(value) &&
    value.split("/").every(function (part) {
      return part && !/[. ]$/.test(part);
    });
}

function isTitlesMap(value) {
  return isObject(value) && Object.values(value).every(function (locales) {
    return isObject(locales) && Object.values(locales).every(isAssetPath);
  });
}

export function validatePack(pack, id) {
  if (!isObject(pack) || !isPackId(id) || pack.id !== id) {
    throw new CardError("id がパックのフォルダ名と一致しません。");
  }
  if (pack.kind !== "theme") {
    throw new CardError("kind は theme を指定してください。");
  }
  if (!isObject(pack.names) || !Object.hasOwn(pack.names, "ja") || !Object.hasOwn(pack.names, "en") ||
      !Object.values(pack.names).every(hasText)) {
    throw new CardError("names には ja と en を含む名前を指定してください。");
  }
  if (pack.scheme !== undefined && pack.scheme !== "dark" && pack.scheme !== "light") {
    throw new CardError("scheme は dark または light を指定してください。");
  }
  if (pack.swatch !== undefined && (!Array.isArray(pack.swatch) || !pack.swatch.length ||
      !pack.swatch.every(function (color) {
        return typeof color === "string" && /^#(?:[a-f\d]{3}|[a-f\d]{6})$/i.test(color);
      }))) {
    throw new CardError("swatch には 3 桁または 6 桁の 16 進色を指定してください。");
  }
  if ((pack.css !== undefined && !isAssetPath(pack.css)) ||
      (pack.voices != null && !isAssetPath(pack.voices))) {
    throw new CardError("css と voices はパック内の相対パスを指定してください。");
  }
  if (pack.scene !== undefined && !isAssetPath(pack.scene)) {
    throw new CardError("scene はテーマのパック内の相対パスを指定してください。");
  }
  if (pack.effect !== undefined && !isAssetPath(pack.effect)) {
    throw new CardError("effect はテーマのパック内の相対パスを指定してください。");
  }
  if (pack.fonts !== undefined && (!isObject(pack.fonts) ||
      !Object.values(pack.fonts).every(function (font) {
        return isObject(font) && hasText(font.name) && isAssetPath(font.file);
      }))) {
    throw new CardError("fonts は言語ごとに name とパック内の file を指定してください。");
  }
  if (pack.titles !== undefined && !isTitlesMap(pack.titles)) {
    throw new CardError("titles は言葉ごとに言語とパック内の相対パスを指定してください。");
  }
  return pack;
}

export function isInside(root, path) {
  const difference = relative(root, path);
  return difference !== ".." && !difference.startsWith(".." + sep) && !isAbsolute(difference);
}

export function readPack(directory, id) {
  const manifest = join(directory, "pack.json");
  if (!fs.lstatSync(manifest).isFile()) {
    throw new CardError("pack.json を通常のファイルとして置いてください。");
  }
  const source = new TextDecoder("utf-8", { fatal: true }).decode(fs.readFileSync(manifest));
  return validatePack(JSON.parse(source), id);
}

export function installedPacks(directory) {
  const packs = BUILTIN_IDS.map(function (id) {
    return { ...readPack(join(BUILTIN_DIR, id), id), base: "/packs/" + id + "/" };
  });
  let entries;
  try {
    entries = fs.readdirSync(directory, { withFileTypes: true });
  } catch (error) {
    if (error.code !== "ENOENT") {
      console.error("DLC の置き場を読み込めませんでした。");
    }
    return packs;
  }
  for (const entry of entries.sort(function (a, b) { return a.name.localeCompare(b.name); })) {
    if (entry.name.startsWith(".") || (!entry.isDirectory() && !entry.isSymbolicLink())) {
      continue;
    }
    try {
      if (!entry.isDirectory() || !isPackId(entry.name) || BUILTIN_IDS.includes(entry.name)) {
        throw new CardError("パックのフォルダ名を使えません。");
      }
      const pack = readPack(join(directory, entry.name), entry.name);
      packs.push({ ...pack, base: "/packs/" + pack.id + "/" });
    } catch (error) {
      const message = error instanceof CardError ? error.message : "pack.json を読み込めませんでした。";
      console.error("DLC " + JSON.stringify(entry.name) + " を読み飛ばしました。 " + message);
    }
  }
  return packs;
}

function dlcDestination(directory, id) {
  if (!isPackId(id) || BUILTIN_IDS.includes(id)) {
    throw new CardError("DLC のパック名を指定してください。本体の dark と light は変更できません。");
  }
  return join(directory, id);
}

export function addPack(directory, id, from, force) {
  const target = dlcDestination(directory, id);
  if (!from) {
    throw new CardError("公開リリースからの取得は切り出し後に対応します。今は --from でパックのフォルダを指定してください。");
  }
  const source = fs.realpathSync(from);
  readPack(source, id);
  if (isInside(source, directory)) {
    throw new CardError("パックの中を DLC の置き場には指定できません。");
  }
  fs.mkdirSync(directory, { recursive: true });
  if (isInside(source, fs.realpathSync(directory))) {
    throw new CardError("パックの中を DLC の置き場には指定できません。");
  }
  const stage = fs.mkdtempSync(join(directory, ".pack-add-"));
  const copy = join(stage, "new");
  const backup = join(stage, "previous");
  let replaced = false;
  try {
    fs.cpSync(source, copy, {
      recursive: true,
      filter: function (file) {
        const stat = fs.lstatSync(file);
        if (!stat.isDirectory() && !stat.isFile()) {
          throw new CardError("パックには通常のファイルとフォルダだけを置いてください。");
        }
        return true;
      }
    });
    readPack(copy, id);
    withWriteLock(directory, function (checkOwnership) {
      const exists = fs.lstatSync(target, { throwIfNoEntry: false });
      if (exists && !force) {
        throw new CardError("同じ名前のパックが入っています。置き換えるには --force を指定してください。");
      }
      checkOwnership();
      if (exists) {
        fs.renameSync(target, backup);
      }
      try {
        fs.renameSync(copy, target);
        replaced = true;
      } catch (error) {
        if (exists) {
          fs.renameSync(backup, target);
        }
        throw error;
      }
    });
  } finally {
    if (replaced || !fs.lstatSync(backup, { throwIfNoEntry: false })) {
      fs.rmSync(stage, { recursive: true, force: true });
    }
  }
}

export function removePack(directory, id) {
  const target = dlcDestination(directory, id);
  if (!fs.lstatSync(target, { throwIfNoEntry: false })) {
    throw new CardError("指定の DLC は入っていません。");
  }
  const stage = fs.mkdtempSync(join(directory, ".pack-remove-"));
  try {
    withWriteLock(directory, function (checkOwnership) {
      if (!fs.lstatSync(target, { throwIfNoEntry: false })) {
        throw new CardError("指定の DLC は入っていません。");
      }
      checkOwnership();
      fs.renameSync(target, join(stage, id));
    });
  } finally {
    fs.rmSync(stage, { recursive: true, force: true });
  }
}
