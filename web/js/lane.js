import { countParts, t } from "./i18n.js";
import * as CardSound from "../sound.js";
import {
  CARD_FOOT_PX, KINDS, LANE_TAB_FADE_MS, OPPOSITE_KIND, PAN_IN_MS, PAN_OUT_MS, reducedMotion,
  STAMP_MS
} from "./constants.js";
import { emitCardEvent, reportSwipe } from "./events.js";
import { updateDeck } from "./deck-updates.js";
import { flushArtifactUpdates, flushPending, send } from "./network.js";
import { askWhy, closeSheet, openFan } from "./sheets.js";
import { fly } from "./stacks.js";
import { answerStamp, fitStampGap, updateStampTool } from "./stamps.js";
import { destinationStyle, laneItems, openCards, replaceCard, state, tabDestination } from "./state.js";
import { el, nowString, toast } from "./tools.js";

function opposite(side) {
  return { left: "right", right: "left", up: "down", down: "up" }[side];
}

export function paintLane(fade = false) {
  if (!state.deckRefs) {
    return;
  }
  const lane = state.lane;
  state.deckRefs.stampTool.hidden = !lane;
  if (lane) {
    const stamp = destinationStyle(OPPOSITE_KIND[lane]);
    state.deckRefs.stampTool.style.setProperty("--kind", stamp.color);
    state.deckRefs.stampTool.setAttribute("aria-label", t("moveTo", { kind: stamp.label }));
    state.deckRefs.stampLabel.textContent = stamp.label;
  }
  state.deckRefs.back.setAttribute("aria-label", t(lane ? "backToDeck" : "backToList"));
  state.deckRefs.titleSmall.textContent = lane ? t("pilePath", state.pile) : state.pile.project;
  state.deckRefs.titleBig.textContent = lane ? t("laneTitle", { kind: KINDS[lane].label }) : state.pile.session;
  const [before, after] = lane ? countParts("laneCount", { kind: KINDS[lane].label }) : countParts("remaining");
  state.deckRefs.remainLabel.textContent = before.trim();
  state.deckRefs.remainUnit.textContent = after.trim();
  state.deckRefs.remainLabel.hidden = !before.trim();
  state.deckRefs.remainUnit.hidden = !after.trim();
  state.deckRefs.progress.style.visibility = lane ? "hidden" : "visible";
  for (const node of [state.deckRefs.bar, state.deckRefs.remain]) {
    if (lane) {
      node.style.setProperty("--lane-color", destinationStyle(lane).color);
    } else {
      node.style.removeProperty("--lane-color");
    }
    node.classList.toggle("in-lane", Boolean(lane));
  }
  const arrows = { no: "←", direction: "↑", hold: "↓", yes: "→" };
  const hints = [];
  ["no", "direction", "hold", "yes"].forEach(function (kind) {
    const bin = state.deckRefs.bins[kind];
    const destination = tabDestination(kind);
    for (const node of [bin.node, bin.minis]) {
      node.hidden = !destination;
      node.classList.toggle("open-tab", destination === "open");
      node.classList.remove("aim", "pop");
      if (fade && destination && !reducedMotion.matches && typeof node.animate === "function") {
        node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: LANE_TAB_FADE_MS, easing: "ease-out" });
      }
    }
    if (destination) {
      const label = destinationStyle(destination).label;
      bin.label.textContent = label;
      hints.push(kind === "yes" ? label + " →" : arrows[kind] + " " + label);
    }
  });
  state.deckRefs.hint.textContent = hints.join("　　");
}

export function setLane(kind, key) {
  if (!state.deckRefs || state.sheet === "pan" || state.sheet === "stamp" || state.dragging) {
    return;
  }
  if (state.lane === kind) {
    if (key) {
      closeSheet();
      state.laneOrder = [key];
      updateDeck();
    }
    return;
  }
  flushPending();
  closeSheet();
  const entering = Boolean(kind);
  const side = KINDS[kind || state.lane].side;
  const outSide = entering ? opposite(side) : side;
  const inSide = entering ? side : opposite(side);
  const stack = state.deckRefs.stack;
  state.sheet = "pan";
  updateStampTool();
  stack.classList.add("pan-out-" + outSide);
  CardSound.unlock();
  CardSound.play("pan");
  setTimeout(function () {
    if (!state.deckRefs || state.deckRefs.stack !== stack) {
      return;
    }
    stack.classList.remove("pan-out-" + outSide);
    state.lane = kind;
    state.laneOrder = key ? [key] : [];
    state.party = false;
    state.sheet = null;
    state.deckRefs.shown = null;
    paintLane(true);
    emitCardEvent("deck-opened", { ...state.pile, lane: kind });
    updateDeck();
    flushArtifactUpdates();
    if (kind && !key && laneItems().length > 1) {
      openFan(true, inSide);
      return;
    }
    stack.classList.add("pan-in-" + inSide);
    setTimeout(function () {
      stack.classList.remove("pan-in-" + inSide);
    }, PAN_IN_MS);
  }, PAN_OUT_MS);
}

export function lanePanel() {
  const panel = el("div", "cleared");
  panel.style.inset = "0 0 " + CARD_FOOT_PX + "px 0";
  panel.append(el("div", "big", t("laneEmpty", { kind: KINDS[state.lane].label })));
  const back = el("button", "again reload", t("backToDeck"));
  back.addEventListener("click", function () {
    setLane(null);
  });
  panel.append(back);
  return panel;
}

export function returnToOpen(item, kind, node) {
  const { card, version } = item;
  const versions = card.versions.slice(0, card.versions.indexOf(version) + 1);
  versions[versions.length - 1] = { ...version, answer: null };
  const opened = { ...card, versions: versions, status: "open" };
  for (const key of ["regen", "regen_error", "regen_stop", "reopened_at"]) {
    delete opened[key];
  }
  const previous = { card: card, queue: state.queue.slice(), lane: state.lane };
  replaceCard(opened);
  state.queue = [card.id].concat(state.queue.filter(function (id) {
    return id !== card.id;
  }));
  state.party = false;
  const sticky = node.querySelector(".sticky");
  if (sticky) {
    sticky.remove();
    node.classList.remove("has-sticky");
  }
  reportSwipe(kind, "open", state.cards.length, openCards().length);
  CardSound.play("edit");
  fly(node, kind, item);
  updateDeck();
  send({ card: opened, version: version.version, previous: previous, unanswer: true }).catch(function () {});
}

export function stampCard() {
  updateStampTool();
  const refs = state.deckRefs;
  if (!refs || refs.stampTool.disabled) {
    return;
  }
  const node = refs.stack.querySelector(".card.top");
  const turn = node.querySelector(".card-turn");
  if ([node, turn].some(function (part) {
    return typeof part.getAnimations === "function" && part.getAnimations().length > 0;
  })) {
    return;
  }
  const item = laneItems()[0];
  const kind = OPPOSITE_KIND[state.lane];
  const noteBox = node.querySelector(".note");
  const note = noteBox ? noteBox.value.trim() : "";
  const previousStamp = node.querySelector(".answer-stamp");
  const stamp = answerStamp(item.card, kind);
  stamp.classList.add("pressed");
  previousStamp.replaceWith(stamp);
  fitStampGap(stamp.parentElement);
  state.sheet = "stamp";
  node.inert = true;
  refs.tool.disabled = true;
  updateStampTool();
  CardSound.play("stamp");
  emitCardEvent("stamp-pressed", { kind, cardId: item.card.id });
  setTimeout(function () {
    if (refs !== state.deckRefs || state.sheet !== "stamp") {
      return;
    }
    state.sheet = null;
    node.inert = false;
    if (state.offline) {
      stamp.replaceWith(previousStamp);
      updateDeck();
      return;
    }
    toast(t("movedTo", { kind: KINDS[kind].label }));
    recommit(item, kind, node, note, true);
  }, reducedMotion.matches ? 0 : STAMP_MS);
}

export function recommit(item, kind, node, note, stamped = false) {
  const card = item.card;
  const version = item.version;
  const old = version.answer;
  version.answer = { kind: kind, reason: "", note: note, at: nowString(), device: old.device };
  CardSound.play(kind, reportSwipe(kind, kind, state.cards.length, openCards().length));
  fly(node, kind, item, stamped);
  updateDeck();

  const pending = {
    card: card,
    version: version.version,
    kind: kind,
    note: note,
    reason: version.answer.reason,
    previous: { answer: old, status: card.status }
  };
  if (kind === "no" || kind === "direction") {
    askWhy(pending, version.front.reject_reasons || []);
  } else {
    send(pending).catch(function () {});
  }
}
