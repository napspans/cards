import * as CardSound from "../sound.js";
import { setFlipped } from "./card.js";
import {
  FLICK_DISTANCE, FLICK_SAMPLE_COUNT, FLICK_SPEED, KINDS, SELECTABLE_TEXT, SWIPE_DISTANCE,
  SWIPE_PREVIEW_DISTANCE, TAP_DISTANCE, TEXT_ARM_DISTANCE, TEXT_HOLD_MS
} from "./constants.js";
import { reportSwipe } from "./events.js";
import { updateDeck } from "./deck-updates.js";
import { recommit, returnToOpen } from "./lane.js";
import { flushArtifactUpdates, flushPending, send } from "./network.js";
import { askWhy, openFan } from "./sheets.js";
import { fly } from "./stacks.js";
import { updateStampTool } from "./stamps.js";
import {
  destinationStyle, itemKey, laneItems, openCards, state, tabDestination, willRegenerate
} from "./state.js";
import { nowString } from "./tools.js";

function pickKind(dx, dy) {
  if (Math.abs(dx) > Math.abs(dy)) {
    return dx > 0 ? "yes" : "no";
  }
  return dy < 0 ? "direction" : "hold";
}

function aimBins(kind) {
  Object.keys(KINDS).forEach(function (name) {
    state.deckRefs.bins[name].node.classList.toggle("aim", name === kind);
  });
}

function hasSelection() {
  const selection = window.getSelection();
  return Boolean(selection && !selection.isCollapsed && selection.toString().trim());
}

function clearSelection() {
  const selection = window.getSelection();
  if (selection && !selection.isCollapsed) {
    selection.removeAllRanges();
  }
}

export function attachDrag(node, item) {
  const stamp = node.querySelector(".stamp");
  let start = null;
  let samples = [];
  let onHead = false;
  let tap = null;
  let holdTimer = null;

  node.addEventListener("click", function () {
    const action = tap;
    tap = null;
    if (hasSelection()) {
      return;
    }
    if (action === "head") {
      openFan(false);
    } else if (action === "flip") {
      setFlipped(node, !node.classList.contains("flipped"));
    }
  });

  function paint(dx, dy) {
    const distance = Math.hypot(dx, dy);
    const kind = distance > SWIPE_PREVIEW_DISTANCE ? pickKind(dx, dy) : null;
    const destination = kind && tabDestination(kind);
    node.style.transform = "translate(" + dx + "px," + dy + "px) rotate(" + dx * 0.045 + "deg)";
    node.style.setProperty("--sheen", Math.max(0, Math.min(100, 28 - dx * 0.1 - dy * 0.04)) + "%");
    if (destination) {
      const style = destinationStyle(destination);
      node.style.setProperty("--kind", style.color);
      stamp.textContent = style.label;
      stamp.style.opacity = String(Math.min(1, distance / SWIPE_DISTANCE));
    } else {
      node.style.setProperty("--kind", "var(--transparent)");
      stamp.style.opacity = "0";
    }
    aimBins(destination && distance >= SWIPE_DISTANCE ? kind : null);
  }

  node.addEventListener("pointerdown", function (event) {
    tap = null;
    if (state.sheet || start || event.button !== 0) {
      return;
    }
    if (event.target.closest(".sticky, .note-pop, button")) {
      return;
    }
    CardSound.unlock();
    if (document.activeElement && document.activeElement.blur) {
      document.activeElement.blur();
    }
    const back = node.classList.contains("flipped");
    const scroll = !back && node.classList.contains("scrolls") && Boolean(event.target.closest(".card-body"));
    const onText = Boolean(event.target.closest(SELECTABLE_TEXT));
    start = {
      x: event.clientX,
      y: event.clientY,
      id: event.pointerId,
      back: back,
      scroll: scroll,
      distance: 0,
      hadSelection: hasSelection(),
      pending: !back && !scroll && onText,
      holding: false
    };
    const question = node.querySelector(".q");
    onHead = !back && event.clientY <= question.getBoundingClientRect().bottom;
    if (onText) {
      const pressed = start;
      clearTimeout(holdTimer);
      holdTimer = setTimeout(function () {
        if (start === pressed && (pressed.pending || pressed.back || pressed.scroll) && pressed.distance < TAP_DISTANCE) {
          pressed.holding = true;
        }
      }, TEXT_HOLD_MS);
    }
    if (back || scroll) {
      return;
    }
    samples = [{ x: event.clientX, y: event.clientY, t: event.timeStamp }];
    if (start.pending) {
      return;
    }
    beginDrag(event.pointerId);
  });

  function beginDrag(pointerId) {
    clearTimeout(holdTimer);
    clearSelection();
    state.dragging = true;
    updateStampTool();
    node.classList.remove("settle");
    node.classList.add("dragging");
    try {
      node.setPointerCapture(pointerId);
    } catch (error) {
    }
  }

  node.addEventListener("pointermove", function (event) {
    if (!start || event.pointerId !== start.id) {
      return;
    }
    samples.push({ x: event.clientX, y: event.clientY, t: event.timeStamp });
    if (samples.length > FLICK_SAMPLE_COUNT) {
      samples.shift();
    }
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    start.distance = Math.max(start.distance, Math.hypot(dx, dy));
    if (start.pending) {
      if (start.holding || hasSelection()) {
        return;
      }
      if (start.distance < TEXT_ARM_DISTANCE) {
        return;
      }
      start.pending = false;
      beginDrag(event.pointerId);
    }
    if (!start.back && !start.scroll && !state.offline) {
      paint(dx, dy);
    }
  });

  function finish(event, cancelled) {
    if (!start || event.pointerId !== start.id) {
      return;
    }
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    const distance = Math.hypot(dx, dy);
    const first = samples[0] || { t: event.timeStamp, x: start.x, y: start.y };
    const elapsed = Math.max(1, event.timeStamp - first.t);
    const speed = Math.hypot(event.clientX - first.x, event.clientY - first.y) / elapsed;
    const back = start.back || start.scroll;
    const pending = start.pending;
    const quiet = !start.holding && !start.hadSelection;
    clearTimeout(holdTimer);
    if (!cancelled && quiet && Math.max(start.distance, distance) < TAP_DISTANCE && !hasSelection()) {
      tap = onHead ? "head" : "flip";
    }
    if (!cancelled && start.hadSelection && Math.max(start.distance, distance) < TAP_DISTANCE) {
      clearSelection();
    }
    start = null;
    if (back || pending) {
      return;
    }
    state.dragging = false;
    updateStampTool();
    flushArtifactUpdates();
    aimBins(null);
    const flicked = speed > FLICK_SPEED && distance > FLICK_DISTANCE;
    if (!cancelled && !state.offline && (distance >= SWIPE_DISTANCE || flicked)) {
      if (commit(item, pickKind(dx, dy), node)) {
        return;
      }
    }
    node.classList.remove("dragging");
    node.classList.add("settle");
    node.style.transform = "";
    node.style.removeProperty("--sheen");
    node.style.setProperty("--kind", "var(--transparent)");
    stamp.style.opacity = "0";
    if (state.deckRefs.needsRefresh) {
      const refs = state.deckRefs;
      setTimeout(function () {
        if (refs === state.deckRefs && refs.needsRefresh) {
          updateDeck();
        }
      }, 0);
    }
  }

  node.addEventListener("pointerleave", function (event) {
    if (start && (start.back || start.scroll || start.pending)) {
      finish(event, true);
    }
  });
  node.addEventListener("pointerup", function (event) {
    finish(event, false);
  });
  node.addEventListener("pointercancel", function (event) {
    finish(event, true);
  });
}

export function commit(item, kind, node) {
  const destination = tabDestination(kind);
  if (!destination) {
    return false;
  }
  flushPending();
  const current = laneItems()[0];
  if (!current || itemKey(current.card, current.version) !== itemKey(item.card, item.version)) {
    return false;
  }
  item = current;
  const card = item.card;
  const version = item.version;
  if (state.sending.has(card.id) || state.deckRefs.flights.has(itemKey(card, version))) {
    return false;
  }
  const noteBox = node.querySelector(".note");
  const note = noteBox ? noteBox.value.trim() : "";
  if (destination === "open") {
    returnToOpen(item, kind, node);
    return true;
  }
  if (state.lane) {
    recommit(item, kind, node, note);
    return true;
  }
  version.answer = { kind: kind, reason: "", note: note, at: nowString(), device: "" };
  card.status = kind === "hold" ? "held" : willRegenerate(card, kind) ? "regenerating" : "answered";
  state.queue = state.queue.filter(function (id) {
    return id !== card.id;
  });

  CardSound.play(kind, reportSwipe(kind, kind, state.cards.length, openCards().length));
  fly(node, kind, item);
  state.party = openCards().length === 0;
  updateDeck();

  const pending = { card: card, version: version.version, kind: kind, note: note, reason: "" };
  if (kind === "no" || kind === "direction") {
    askWhy(pending, version.front.reject_reasons || []);
  } else {
    send(pending).catch(function () {});
  }
  return true;
}
