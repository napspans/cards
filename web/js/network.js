import { countText, t } from "./i18n.js";
import * as CardSound from "../sound.js";
import { HEALTH_POLL_MS } from "./constants.js";
import { updateDeck, updateNotice } from "./deck-updates.js";
import { emitCardEvent } from "./events.js";
import { route } from "./navigation.js";
import { setAskReason } from "./preferences.js";
import { isArtifact } from "./runtime.js";
import { updateStampTool } from "./stamps.js";
import { app, countStatus, itemKey, laneItems, openCards, openIds, replaceCard, state, willRegenerate } from "./state.js";
import { toast } from "./tools.js";

const offlineBar = document.getElementById("offline");
let healthTimer = null;
let saveNumber = 0;
let artifactBackend;
let refreshArtifactView;
let artifactDirty = false;
let artifactRefreshTimer;
let refreshingView = false;
let refreshNumber = 0;
const activeSends = new Set();

function backend() {
  artifactBackend ??= import("./artifact-backend.js").then(function ({ createArtifactBackend }) {
    return createArtifactBackend(window.claude);
  });
  return artifactBackend;
}

function setOffline(value) {
  if (state.offline === value) {
    return;
  }
  state.offline = value;
  offlineBar.hidden = !value;
  updateStampTool();
  clearInterval(healthTimer);
  if (value && !isArtifact) {
    healthTimer = setInterval(function () {
      api("/api/health").then(function () {
        route();
      }).catch(function () {});
    }, HEALTH_POLL_MS);
  }
}

export async function api(path, options) {
  if (isArtifact) {
    try {
      return await (await backend()).api(path, options);
    } catch (error) {
      throw new Error(t(error.cause ? error.message : "internal_error"), { cause: error });
    }
  }
  return serverApi(path, options);
}

async function serverApi(path, options) {
  let response;
  try {
    response = await fetch(path, options);
  } catch (error) {
    setOffline(true);
    throw new Error(t("offline"));
  }
  if (response.status >= 502 && response.status <= 504) {
    setOffline(true);
    throw new Error(t("offline"));
  }
  setOffline(false);
  let data = {};
  try {
    data = await response.json();
  } catch (error) {
    data = {};
  }
  if (!response.ok) {
    const errors = { 400: "bad_request", 404: "not_found", 409: "conflict" };
    const code = data.error;
    const key = ["bad_request", "not_found", "conflict", "regen_unavailable", "internal_error"].includes(code)
      ? code : errors[response.status] ?? "internal_error";
    throw new Error(t(key));
  }
  return data;
}

export async function observeArtifact(refreshView) {
  refreshArtifactView = refreshView;
  try {
    const connection = await backend();
    let started = false;
    await connection.observe(function () {
      if (!started) {
        started = true;
        setTimeout(function () {
          connection.resumeRegeneration().catch(function () {});
        }, 0);
      }
      artifactDirty = true;
      flushArtifactUpdates();
    }, setOffline);
  } catch {
    setOffline(true);
  }
}

function busy() {
  return state.sheet || state.dragging || state.pending || state.offline || state.sending.size > 0;
}

export function flushArtifactUpdates() {
  if (!artifactDirty || artifactRefreshTimer !== undefined) {
    return;
  }
  artifactRefreshTimer = setTimeout(function () {
    artifactRefreshTimer = undefined;
    if (refreshingView || app.inert || busy() || document.visibilityState !== "visible") {
      return;
    }
    artifactDirty = false;
    if (state.pile && state.deckRefs) {
      poll();
    } else {
      refreshArtifactView();
    }
  }, 0);
}

function signature(cards) {
  if (isArtifact) {
    return JSON.stringify(cards);
  }
  return cards.map(function (card) {
    const answers = card.versions.map(function (version) {
      return version.version + ":" + (version.answer ? version.answer.kind : "");
    });
    return card.id + ":" + card.status + ":" + answers.join(",");
  }).sort().join("|");
}

export async function refreshView(refreshHome) {
  const routeNumber = state.routeNumber;
  const options = isArtifact ? { fresh: true } : { cache: "no-store" };
  refreshingView = true;
  refreshNumber += 1;
  try {
    flushPending();
    await Promise.all(activeSends);
    if (routeNumber !== state.routeNumber) {
      return false;
    }
    if (state.pile) {
      return await refreshDeckCards(options);
    }
    return await refreshHome(options);
  } finally {
    refreshingView = false;
    flushArtifactUpdates();
  }
}

export function poll() {
  if (refreshingView || !state.deckRefs || busy() || document.visibilityState !== "visible") {
    return;
  }
  return refreshDeckCards();
}

async function refreshDeckCards(options) {
  const pile = state.pile;
  const requestSaveNumber = saveNumber;
  const requestRefreshNumber = refreshNumber;
  let data;
  try {
    data = await api("/api/cards?project=" + encodeURIComponent(pile.project) + "&session=" + encodeURIComponent(pile.session), options);
  } catch (error) {
    if (options) {
      throw error;
    }
    return;
  }
  if (state.pile !== pile) {
    return false;
  }
  if (!state.deckRefs || saveNumber !== requestSaveNumber || refreshNumber !== requestRefreshNumber ||
      (options ? state.sheet || state.dragging || state.pending : busy())) {
    artifactDirty ||= isArtifact;
    flushArtifactUpdates();
    return false;
  }
  if (!isArtifact) {
    checkRegen();
  }
  if (!options && signature(data.cards) === signature(state.cards)) {
    return;
  }
  if (options && state.lane) {
    const top = laneItems()[0];
    if (top) {
      const key = itemKey(top.card, top.version);
      state.laneOrder = [key].concat(state.laneOrder.filter(function (id) {
        return id !== key;
      }));
    }
  }
  const nowOpen = openIds(data.cards);
  const inserted = nowOpen.filter(function (id) {
    return state.queue.indexOf(id) < 0;
  });
  state.cards = data.cards;
  state.queue = state.queue.filter(function (id) {
    return nowOpen.indexOf(id) >= 0;
  });
  const at = state.queue.length > 0 ? 1 : 0;
  Array.prototype.splice.apply(state.queue, [at, 0].concat(inserted));
  if (inserted.length > 0) {
    state.party = false;
  }
  if (inserted.length > 0 && !options) {
    CardSound.play("insert");
    emitCardEvent("cards-inserted", { ids: inserted, count: inserted.length });
    const remade = data.cards.filter(function (card) {
      return inserted.indexOf(card.id) >= 0 && card.versions.length > 1;
    }).length;
    if (remade === inserted.length) {
      toast(remade === 1 ? t("reworkedOne") : countText("reworkedMany", remade));
    } else {
      toast(countText("inserted", inserted.length));
    }
  }
  updateDeck(!options && inserted.length > 0 ? inserted[0] : null);
  return true;
}

export async function checkRegen() {
  const pile = state.pile;
  try {
    const query = isArtifact && pile ? "?project=" + encodeURIComponent(pile.project) : "";
    const data = await api("/api/health" + query);
    if (!isArtifact || state.pile === pile) {
      state.regenAlive = Boolean(data.regen);
    }
  } catch (error) {
    if (!isArtifact || state.pile === pile) {
      state.regenAlive = false;
    }
  }
}

export function flushPending() {
  const pending = state.pending;
  if (!pending) {
    return;
  }
  state.pending = null;
  clearTimeout(pending.timer);
  if (pending.hideReason?.checked) {
    setAskReason(false);
  }
  pending.sheet?.remove();
  send(pending).catch(function () {});
  updateStampTool();
}

export function send(pending) {
  const request = saveAnswer(pending);
  activeSends.add(request);
  function cleanup() {
    activeSends.delete(request);
  }
  request.then(cleanup, cleanup);
  return request;
}

async function saveAnswer(pending) {
  const pile = state.pile;
  const card = pending.card;
  const version = card.versions.find(function (item) {
    return item.version === pending.version;
  });
  if (version && version.answer) {
    version.answer.reason = pending.reason;
  }
  saveNumber += 1;
  state.sending.add(card.id);
  updateStampTool();
  if (!pending.previous && card.status !== "held") {
    const status = willRegenerate(card, pending.kind, pending.reason) ? "regenerating" : "answered";
    if (status !== card.status) {
      card.status = status;
      if (!state.dragging && !state.lane && openCards().length === 0) {
        updateDeck();
      } else {
        updateNotice();
      }
    }
  }
  try {
    const action = pending.unanswer ? "unanswer" : "answer";
    const body = pending.unanswer
      ? { version: pending.version }
      : { version: pending.version, kind: pending.kind, reason: pending.reason, note: pending.note };
    const data = await api("/api/cards/" + encodeURIComponent(card.id) + "/" + action, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      keepalive: true,
      body: JSON.stringify(body)
    });
    if (state.pile !== pile) {
      return;
    }
    const guessed = card.status;
    replaceCard(data.card);
    if (data.card.status !== "open") {
      state.queue = state.queue.filter(function (id) {
        return id !== card.id;
      });
    }
    if (pending.previous) {
      updateDeck();
    } else if (data.card.status !== guessed) {
      updateDeck();
    } else {
      updateNotice();
    }
  } catch (error) {
    if (state.pile !== pile) {
      throw error;
    }
    const key = card.id + "#" + pending.version;
    const flight = state.deckRefs.flights.get(key);
    if (flight) {
      flight.node.remove();
      state.deckRefs.flights.delete(key);
    }
    if (pending.unanswer) {
      const previous = pending.previous;
      replaceCard(previous.card);
      state.queue = state.queue.filter(function (id) {
        return id !== card.id;
      });
      if (previous.card.status === "open") {
        const oldIndex = previous.queue.indexOf(card.id);
        const nextIndex = state.queue.findIndex(function (id) {
          return previous.queue.indexOf(id) > oldIndex;
        });
        state.queue.splice(nextIndex < 0 ? state.queue.length : nextIndex, 0, card.id);
      }
      if (state.lane === previous.lane) {
        state.laneOrder = [key].concat(state.laneOrder.filter(function (id) {
          return id !== key;
        }));
      }
    } else if (pending.previous) {
      version.answer = pending.previous.answer;
      card.status = pending.previous.status;
    } else {
      version.answer = null;
      card.status = "open";
      state.party = false;
      if (state.queue.indexOf(card.id) < 0) {
        state.queue.unshift(card.id);
      }
    }
    toast(t("saveFailed"));
    updateDeck();
    throw error;
  } finally {
    state.sending.delete(card.id);
    updateStampTool();
    if (state.pile === pile && state.party && !state.lane && !state.pending && state.sending.size === 0) {
      if (countStatus("regenerating") > 0) {
        state.party = false;
      }
      updateDeck();
    }
    flushArtifactUpdates();
  }
}
