import { CardError, CardNotFound, isObject, requireText } from "./cards.js";

export function pileKey({ project, session }) {
  return JSON.stringify([project, session]);
}

function validTime(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)) {
    return false;
  }
  const iso = value.replace(" ", "T") + ".000Z";
  const date = new Date(iso);
  return Number.isFinite(date.getTime()) && date.toISOString() === iso;
}

export function validateShelf(value) {
  if (!isObject(value) || !Array.isArray(value.piles)) {
    throw new Error("山札のアーカイブを読み込めませんでした。");
  }
  const keys = new Set();
  for (const pile of value.piles) {
    if (!isObject(pile) || typeof pile.project !== "string" || !pile.project.trim() ||
        typeof pile.session !== "string" || !pile.session.trim() ||
        !validTime(pile.shelved_at) || keys.has(pileKey(pile))) {
      throw new Error("山札のアーカイブを読み込めませんでした。");
    }
    keys.add(pileKey(pile));
  }
  return value;
}

export function shelfRequest({ piles, shelved }) {
  if (!Array.isArray(piles) || !piles.length || typeof shelved !== "boolean") {
    throw new CardError("山札と操作を指定してください。");
  }
  const names = piles.map(function (pile) {
    const project = requireText(pile?.project, "プロジェクト名");
    const session = requireText(pile?.session, "セッション名");
    return { project, session };
  });
  return { piles: names, shelved };
}

function changeShelf(shelf, piles, at) {
  const entries = new Map(shelf.piles.map(pile => [pileKey(pile), pile]));
  const changed = [];
  for (const { project, session } of piles) {
    const name = { project, session };
    const key = pileKey(name);
    if (entries.has(key) === Boolean(at)) {
      continue;
    }
    if (at) {
      entries.set(key, { ...name, shelved_at: at });
    } else {
      entries.delete(key);
    }
    changed.push(name);
  }
  return { shelf: { piles: [...entries.values()] }, changed };
}

export function shelve(shelf, piles, at, cards) {
  const missing = new Set(piles.map(pileKey));
  for (const card of cards) {
    missing.delete(pileKey(card));
    if (!missing.size) {
      break;
    }
  }
  if (missing.size) {
    throw new CardNotFound("山札が見つかりません。");
  }
  return changeShelf(shelf, piles, at);
}

export function unshelve(shelf, piles) {
  return changeShelf(shelf, piles, null);
}

export function sessionForPush(shelf, project, session) {
  const taken = new Set(shelf.piles.filter(pile => pile.project === project).map(pile => pile.session));
  let name = session;
  for (let suffix = 2; taken.has(name); suffix += 1) {
    name = session + " " + suffix;
  }
  return name;
}
