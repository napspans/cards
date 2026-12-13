import { countText, t } from "./i18n.js";
import { isArtifact } from "./runtime.js";
import {
  KINDS, MAX_EXPLANATIONS, MAX_REGENERATIONS, OPEN_TAB, OPPOSITE_KIND, UNCLEAR_REASON
} from "./constants.js";

export const app = document.getElementById("app");

export const state = {
  pile: null,
  cards: [],
  queue: [],
  sending: new Set(),
  regenAlive: false,
  offline: false,
  pending: null,
  party: false,
  sheet: null,
  dragging: false,
  lane: null,
  laneOrder: [],
  deckRefs: null,
  routeNumber: 0,
  pollTimer: null
};

export function lastVersion(card) {
  return card.versions[card.versions.length - 1];
}

export function isSamplePile() {
  return state.cards.length > 0 && state.cards.every(card => card.sample === true);
}

export function openCards() {
  const byId = {};
  state.cards.forEach(function (card) {
    byId[card.id] = card;
  });
  return state.queue.map(function (id) {
    return byId[id];
  }).filter(function (card) {
    return card && card.status === "open";
  });
}

export function openIds(cards) {
  return cards.filter(function (card) {
    return card.status === "open";
  }).map(function (card) {
    return card.id;
  });
}

export function answeredEntries() {
  const entries = [];
  state.cards.forEach(function (card) {
    card.versions.forEach(function (version) {
      if (version.answer) {
        entries.push({ card: card, version: version });
      }
    });
  });
  return entries;
}

export function countAnswers(entries) {
  const counts = { yes: 0, direction: 0, no: 0, hold: 0 };
  entries.forEach(function (entry) {
    counts[entry.version.answer.kind] += 1;
  });
  return counts;
}

function entriesOfKind(kind) {
  return answeredEntries().filter(function (entry) {
    return entry.version.answer.kind === kind;
  }).sort(function (a, b) {
    return b.version.answer.at.localeCompare(a.version.answer.at);
  });
}

export function itemKey(card, version) {
  return card.id + "#" + version.version;
}

export function laneItems() {
  if (!state.lane) {
    return openCards().map(function (card) {
      return { card: card, version: lastVersion(card) };
    });
  }
  const entries = entriesOfKind(state.lane);
  const byKey = {};
  entries.forEach(function (entry) {
    byKey[itemKey(entry.card, entry.version)] = entry;
  });
  const items = [];
  state.laneOrder.forEach(function (key) {
    if (byKey[key]) {
      items.push(byKey[key]);
      delete byKey[key];
    }
  });
  entries.forEach(function (entry) {
    if (byKey[itemKey(entry.card, entry.version)]) {
      items.push(entry);
    }
  });
  return items;
}

export function tabDestination(kind) {
  if (kind === state.lane) {
    return null;
  }
  return kind === OPPOSITE_KIND[state.lane] ? "open" : kind;
}

export function destinationStyle(destination) {
  return destination === "open"
    ? OPEN_TAB
    : { label: KINDS[destination].label, color: "var(--" + destination + ")" };
}

export function countStatus(status) {
  return state.cards.filter(function (card) {
    return card.status === status;
  }).length;
}

export function willRegenerate(card, kind, reason) {
  if (!["no", "direction"].includes(kind) || !(state.regenAlive || (isArtifact && card.sample === true))) {
    return false;
  }
  const explaining = reason === UNCLEAR_REASON;
  const count = card.versions.slice(1).filter(function (version) {
    return Boolean(version.explain) === explaining;
  }).length;
  return count < (explaining ? MAX_EXPLANATIONS : MAX_REGENERATIONS);
}

export function stopNote(card, version) {
  if (version !== lastVersion(card)) {
    return "";
  }
  if (card.status === "regenerating") {
    return t("making");
  }
  if (card.status === "failed") {
    if (card.regen_error?.kind === "not_granted") {
      return t("regenNotGranted");
    }
    return t(card.regen_error?.kind === "usage" ? "regenUsage" : "regenFailed");
  }
  if (card.regen_stop === "limit") {
    return version.answer.reason === UNCLEAR_REASON
      ? countText("explanationLimit", MAX_EXPLANATIONS)
      : countText("regenLimit", MAX_REGENERATIONS);
  }
  if (card.regen_stop === "offline") {
    return t("regenOffline");
  }
  return "";
}

export function replaceCard(fresh) {
  const index = state.cards.findIndex(function (card) {
    return card.id === fresh.id;
  });
  if (index >= 0) {
    state.cards[index] = fresh;
  }
}
