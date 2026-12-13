import { countText, number, t } from "./i18n.js";
import * as CardSound from "../sound.js";
import { addSticky, cardNode, setFlipped } from "./card.js";
import { bundlePositions, renderCleared, returnMinis } from "./cleared.js";
import { KINDS, POLL_MS, reducedMotion } from "./constants.js";
import { emitCardEvent, reportDeckProgress } from "./events.js";
import { lanePanel, paintLane, setLane, stampCard } from "./lane.js";
import { navigate, pileHash, zoom } from "./navigation.js";
import { api, checkRegen, flushArtifactUpdates, poll, savePending } from "./network.js";
import { isArtifact } from "./runtime.js";
import { closeSheet, openFailed, settingsButton } from "./sheets.js";
import { appendLayers, updateBins } from "./stacks.js";
import { updateStampTool } from "./stamps.js";
import { app, countStatus, isSamplePile, laneItems, openCards, openIds, state, tabDestination } from "./state.js";
import { el, soundButton, toast } from "./tools.js";

async function reloadSample() {
  if (state.sheet === "stamp" || !isSamplePile()) {
    return;
  }
  const pile = state.pile;
  closeSheet();
  try {
    await savePending();
    if (state.pile !== pile || !isSamplePile()) {
      return;
    }
    await api("/api/sample/reload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ project: pile.project, session: pile.session })
    });
  } catch (error) {
    toast(t("reloadFailed"));
    return;
  }
  if (state.pile !== pile) {
    return;
  }
  state.party = false;
  state.lane = null;
  state.laneOrder = [];
  CardSound.play("reload");
  loadDeck();
}

function reloadButton(className) {
  const button = el("button", className, t("reload"));
  button.addEventListener("click", reloadSample);
  return button;
}

export async function loadDeck(move, number = state.routeNumber) {
  const pile = state.pile;
  let data;
  try {
    data = await api("/api/cards?project=" + encodeURIComponent(pile.project) + "&session=" + encodeURIComponent(pile.session));
  } catch (error) {
    if (number === state.routeNumber && !state.deckRefs) {
      renderDeckError();
      app.inert = state.sheet === "settings";
      flushArtifactUpdates();
    }
    return;
  }
  if (state.pile !== pile) {
    return;
  }
  await checkRegen();
  if (state.pile !== pile) {
    return;
  }
  zoom(move, number, function () {
    const before = new Set(state.queue);
    state.cards = data.cards;
    state.queue = openIds(data.cards);
    if (state.deckRefs) {
      const inserted = state.queue.filter(function (id) {
        return !before.has(id);
      });
      if (inserted.length) {
        emitCardEvent("cards-inserted", { ids: inserted, count: inserted.length });
      }
      paintLane();
      updateDeck();
      return state.deckRefs.stack;
    }
    renderDeck();
    emitCardEvent("deck-opened", { ...pile, lane: null });
    return state.deckRefs.stack;
  });
}

function renderDeckError() {
  const bar = el("header", "bar");
  const back = el("button", "icon", "‹");
  back.setAttribute("aria-label", t("backToList"));
  back.addEventListener("click", function () {
    navigate("");
  });
  bar.append(back, el("div", "title"), soundButton(), settingsButton());
  app.replaceChildren(bar, el("div", "empty-home", t("loadFailed")));
}

export function refreshDeckLanguage() {
  if (state.deckRefs) {
    renderDeck(state.deckRefs);
  } else if (app.querySelector(".empty-home")) {
    renderDeckError();
  }
}

function renderDeck(existing) {
  const bar = el("header", "bar");
  const back = el("button", "icon", "‹");
  back.addEventListener("click", function () {
    if (state.lane) {
      setLane(null);
    } else {
      navigate("", state.deckRefs.stack, pileHash(state.pile.project, state.pile.session));
    }
  });
  const title = el("div", "title");
  const titleSmall = el("small");
  const titleBig = el("b");
  title.append(titleSmall, titleBig);
  bar.append(back, title);
  const reload = reloadButton("icon");
  reload.style.width = "auto";
  reload.style.padding = "0 10px";
  reload.style.fontSize = "13px";
  const remain = el("div", "remain");
  const num = el("span", "num", "0");
  const remainLabel = el("span", "label");
  const remainUnit = el("span", "label");
  remain.append(remainLabel, num, remainUnit);
  title.after(remain);
  bar.append(soundButton(), settingsButton());

  const progress = el("div", "progress");
  const progressBar = el("i");
  progress.append(progressBar);

  const notice = el("div", "notice");

  const stage = el("div", "stage");
  const bins = {};
  Object.keys(KINDS).forEach(function (kind) {
    const bin = el("button", "bin " + kind + " " + KINDS[kind].side);
    const count = el("b", null, "0");
    const label = el("span");
    bin.append(label, count);
    bin.addEventListener("click", function () {
      const destination = tabDestination(kind);
      if (destination) {
        setLane(destination === "open" ? null : destination);
      }
    });
    const minis = el("div", "mini-stack " + kind + " " + KINDS[kind].side);
    minis.setAttribute("aria-hidden", "true");
    bins[kind] = { node: bin, label: label, count: count, minis: minis };
    stage.append(minis, bin);
  });
  const stack = existing?.stack ?? el("div", "stack");
  existing?.bundle?.remove();
  stage.append(stack);
  const tool = el("button", "tool-sticky");
  tool.setAttribute("aria-label", t("stickyAdd"));
  tool.append(el("span", null, t("sticky")));
  tool.addEventListener("click", function () {
    const top = state.deckRefs.stack.querySelector(".card.top");
    if (!top || state.sheet || top.classList.contains("flipped")) {
      return;
    }
    const existing = top.querySelector(".sticky .note");
    if (existing) {
      existing.focus();
      return;
    }
    CardSound.unlock();
    addSticky(top, "", true, true);
  });
  const stampTool = el("button", "tool-stamp");
  const stampLabel = el("span", "tool-stamp-face");
  stampTool.append(stampLabel);
  stampTool.addEventListener("click", stampCard);
  stage.append(tool, stampTool);

  const hint = el("div", "hint");

  const deck = el("div", "deck");
  deck.append(progress, notice, stage, hint);
  app.replaceChildren(bar, deck);
  app.inert = state.sheet === "settings";

  state.deckRefs = Object.assign(existing ?? {}, {
    bar: bar,
    reload: reload,
    remain: remain,
    num: num,
    progress: progress,
    progressBar: progressBar,
    notice: notice,
    stage: stage,
    stack: stack,
    bins: bins,
    flights: existing?.flights ?? new Map(),
    bundle: null,
    tool: tool,
    stampTool: stampTool,
    stampLabel: stampLabel,
    back: back,
    titleSmall: titleSmall,
    titleBig: titleBig,
    remainLabel: remainLabel,
    remainUnit: remainUnit,
    hint: hint,
    needsRefresh: false,
    shown: null,
    openCount: existing?.openCount ?? null
  });
  paintLane();
  updateDeck();
  clearInterval(state.pollTimer);
  if (isArtifact) {
    flushArtifactUpdates();
  } else {
    state.pollTimer = setInterval(poll, POLL_MS);
  }
}

export function updateDeck(insertedId) {
  if (!state.deckRefs) {
    return;
  }
  if (state.dragging || state.sheet === "stamp") {
    state.deckRefs.needsRefresh = true;
    return;
  }
  state.deckRefs.needsRefresh = false;
  const { reload, remain } = state.deckRefs;
  if (isSamplePile()) {
    if (!reload.isConnected) {
      remain.before(reload);
    }
  } else {
    reload.remove();
  }
  const items = laneItems();
  const total = state.cards.length;
  const open = openCards().length;
  const lastCard = state.deckRefs.openCount > 1 && open === 1;
  state.deckRefs.openCount = open;
  if (lastCard) {
    emitCardEvent("last-card", { ...state.pile });
  }

  if (state.deckRefs.shown !== null && state.deckRefs.shown !== items.length) {
    state.deckRefs.num.classList.remove("tick");
    void state.deckRefs.num.offsetWidth;
    state.deckRefs.num.classList.add("tick");
  }
  state.deckRefs.shown = items.length;
  state.deckRefs.num.textContent = number(items.length);
  state.deckRefs.progressBar.style.width = total > 0 ? Math.round(((total - open) / total) * 100) + "%" : "0%";

  const previousBundle = state.deckRefs.bundle;
  const returning = previousBundle && !state.lane && open > 0 && !reducedMotion.matches &&
    typeof previousBundle.animate === "function";
  const origins = returning ? bundlePositions(previousBundle) : null;
  updateNotice();
  updateBins();
  renderStack(items, insertedId);
  if (state.lane && open === 0) {
    reportDeckProgress();
  } else {
    reportDeckProgress(total, open, Boolean(state.deckRefs.bundle));
  }
  if (state.deckRefs.bundle !== previousBundle) {
    updateBins();
  }
  if (origins) {
    returnMinis(origins);
  }
  updateStampTool();
}

export function updateNotice() {
  if (!state.deckRefs) {
    return;
  }
  const regenerating = countStatus("regenerating");
  const failed = countStatus("failed");
  const parts = [];
  if (regenerating > 0) {
    parts.push(el("span", "making", countText("makingCount", regenerating)));
  }
  if (failed > 0) {
    const button = el("button", "failed-link", countText("failedNotice", failed));
    button.addEventListener("click", openFailed);
    parts.push(button);
  }
  state.deckRefs.notice.replaceChildren.apply(state.deckRefs.notice, parts);
}

function renderStack(items, insertedId) {
  const stack = state.deckRefs.stack;
  state.deckRefs.tool.disabled = items.length === 0;
  if (items.length === 0 && !state.lane) {
    renderCleared(stack, reloadButton);
    return;
  }
  state.deckRefs.bundle = null;
  const oldTop = stack.querySelector(".card.top");
  const oldNote = oldTop ? oldTop.querySelector(".note") : null;
  const keptId = oldTop ? oldTop.dataset.id : null;
  const kept = oldNote ? { value: oldNote.value, focused: document.activeElement === oldNote } : null;
  const hadSticky = Boolean(oldTop && oldTop.querySelector(".sticky"));
  const wasFlipped = oldTop && oldTop.classList.contains("flipped");
  const backScroll = wasFlipped ? oldTop.querySelector(".card-back").scrollTop : 0;
  const oldBody = oldTop ? oldTop.querySelector(".card-front > .card-body") : null;
  const bodyScroll = oldBody ? oldBody.scrollTop : 0;
  stack.replaceChildren();
  if (items.length === 0) {
    stack.append(lanePanel());
    return;
  }
  const under = appendLayers(stack, items.length, function () {
    return cardNode(items[1], false);
  });
  const top = cardNode(items[0], true);
  stack.append(top);
  if (keptId === top.dataset.id) {
    top.classList.add("still");
    const pasted = top.querySelector(".sticky");
    if (pasted && !hadSticky) {
      pasted.remove();
      top.classList.remove("has-sticky");
    }
    if (kept) {
      if (pasted && hadSticky) {
        pasted.remove();
        top.classList.remove("has-sticky");
      }
      addSticky(top, kept.value, kept.focused, false);
    }
    if (wasFlipped) {
      setFlipped(top, true, false);
      top.querySelector(".card-back").scrollTop = backScroll;
    }
    if (bodyScroll) {
      requestAnimationFrame(function () {
        top.querySelector(".card-front > .card-body").scrollTop = bodyScroll;
      });
    }
  }
  if (insertedId && under && items[1].card.id === insertedId) {
    under.classList.add("insert");
    top.classList.add("lift");
  } else if (insertedId && items[0].card.id === insertedId) {
    top.classList.add("insert");
  }
}
