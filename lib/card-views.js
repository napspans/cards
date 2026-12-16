import { KINDS } from "./cards.js";
import { pileKey } from "./shelf.js";

export function publicCard(card) {
  const { discarded, versions, regen_error, ...fields } = card;
  return structuredClone({
    ...fields,
    ...(regen_error ? { regen_error: { kind: regen_error.kind, at: regen_error.at } } : {}),
    versions: versions.map(function (version) {
      return { ...version, front: { premise: "", ...version.front } };
    })
  });
}

const PILE_COUNTS = ["open", ...KINDS, "regenerating", "failed", "archived"];
const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

export function timestamp(instant = new Date()) {
  return new Date(instant.getTime() + JST_OFFSET_MS).toISOString().slice(0, 19).replace("T", " ");
}

function compare(a, b) {
  if (a === b) {
    return 0;
  }
  return a < b ? -1 : 1;
}

function compareNames(a, b) {
  if (a === b) {
    return 0;
  }
  const left = Array.from(a);
  const right = Array.from(b);
  for (let i = 0; i < Math.min(left.length, right.length); i += 1) {
    const order = left[i].codePointAt(0) - right[i].codePointAt(0);
    if (order) {
      return order;
    }
  }
  return left.length - right.length;
}

export function samePile(card, project, session) {
  return card.project === project && card.session === session;
}

export function listCards(cards, project, session, includeArchived = false) {
  return Array.from(cards).filter(card =>
    samePile(card, project, session) && (includeArchived || card.status !== "archived")
  ).sort((a, b) => compare(a.origin.at, b.origin.at) ||
    (a.order ?? 0) - (b.order ?? 0) || compare(a.id, b.id));
}

export function pileDecisions(cards, project, session, excludeId) {
  const decisions = [];
  for (const card of listCards(cards, project, session, true)) {
    const { answer, front } = card.versions.at(-1);
    if (card.id !== excludeId && answer?.kind === "yes") {
      const { title = "", question = "", yes_means = "" } = front;
      decisions.push({ title, question, yes_means });
    }
  }
  return decisions;
}

export function listPiles(cards, shelf = { piles: [] }) {
  const datesByPile = new Map(shelf.piles.map(pile => [pileKey(pile), pile.shelved_at]));
  const piles = new Map();
  for (const card of cards) {
    const { project, session, status } = card;
    const key = pileKey(card);
    const pushedAt = card.origin.at;
    if (!piles.has(key)) {
      piles.set(key, {
        pile: {
          project, session, ...Object.fromEntries(PILE_COUNTS.map(name => [name, 0])),
          last_answered_at: null, last_pushed_at: pushedAt, shelved_at: datesByPile.get(key) ?? null
        },
        activity: ""
      });
    }
    const entry = piles.get(key);
    const { pile } = entry;
    if (PILE_COUNTS.includes(status)) {
      pile[status] += 1;
    }
    const dates = [entry.activity, pushedAt, card.archived_at ?? ""];
    pile.last_pushed_at = [pile.last_pushed_at, pushedAt].sort().at(-1);
    for (const version of card.versions) {
      dates.push(version.made_at);
      if (version.answer) {
        const { kind, at } = version.answer;
        if (status !== "archived") {
          pile[kind] += 1;
        }
        pile.last_answered_at = [pile.last_answered_at ?? "", at].sort().at(-1);
        dates.push(at);
      }
    }
    entry.activity = dates.sort().at(-1);
  }
  return [...piles.values()].sort((a, b) =>
    Number(Boolean(a.pile.shelved_at)) - Number(Boolean(b.pile.shelved_at)) ||
    compare(b.pile.shelved_at ?? "", a.pile.shelved_at ?? "") ||
    Number(b.pile.open > 0) - Number(a.pile.open > 0) ||
    compare(b.activity, a.activity) || compareNames(a.pile.project, b.pile.project) ||
    compareNames(a.pile.session, b.pile.session)
  ).map(entry => entry.pile);
}
