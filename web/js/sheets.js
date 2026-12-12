import { countText, t } from "./i18n.js";
import * as CardSound from "../sound.js";
import { answeredInfo, appendFront, dressVersion, metaLine, previousVersion } from "./card.js";
import {
  CARD_FOOT_PX, FAN_GATHER_MS, FAN_PEEK, FAN_SCROLL_DELAY_MS, FAN_SCROLL_MS, KINDS, reducedMotion,
  UNCLEAR_REASON, WHY_WAIT_MS
} from "./constants.js";
import { emitCardEvent } from "./events.js";
import { updateDeck } from "./deck-updates.js";
import { api, flushArtifactUpdates, flushPending } from "./network.js";
import { askReasonEnabled, preferencesEvents } from "./preferences.js";
import { renderSettings } from "./settings.js";
import { answerStamp, updateStampTool } from "./stamps.js";
import { app, itemKey, laneItems, lastVersion, replaceCard, state, stopNote } from "./state.js";
import { el, gearIcon, toast } from "./tools.js";

const sheetRoot = document.getElementById("sheet-root");
let fanTimer = null;
let refreshDetail = null;
const WHY_DISMISS_DISTANCE = 64;
const WHY_DISMISS_SPEED = 0.3;
const WHY_DISMISS_SLOPE = 1.5;

for (const type of ["theme", "language"]) {
  preferencesEvents.addEventListener(type, function () {
    refreshDetail?.();
  });
}

export function askWhy(pending, reasons) {
  state.pending = pending;
  if (!askReasonEnabled()) {
    flushPending();
    return;
  }
  const sheet = el("div", "sheet slim");
  const box = el("div", "why");
  box.style.setProperty("--kind", "var(--" + pending.kind + ")");
  box.append(el("p", "lead", t("why", { kind: KINDS[pending.kind].label })));
  const chips = el("div", "chips");
  const choices = reasons.filter(function (reason) {
    return reason !== UNCLEAR_REASON;
  });
  choices.push(UNCLEAR_REASON);
  choices.forEach(function (reason) {
    const chip = el("button", "chip", reason === UNCLEAR_REASON ? t("unclear") : reason);
    chip.addEventListener("click", function () {
      pending.reason = reason;
      flushPending();
    });
    chips.append(chip);
  });
  const skip = el("button", "chip ghost", t("skip"));
  skip.addEventListener("click", flushPending);
  chips.append(skip);
  const hideReason = el("input");
  hideReason.type = "checkbox";
  const preference = el("label", "why-preference");
  preference.append(hideReason, t("hideReason"));
  box.append(chips, preference);
  sheet.append(box);
  document.body.append(sheet);
  pending.sheet = sheet;
  pending.hideReason = hideReason;
  pending.timer = setTimeout(flushPending, WHY_WAIT_MS);
  hideReason.addEventListener("change", function () {
    clearTimeout(pending.timer);
  });
  let gesture;
  sheet.addEventListener("pointerdown", function () {
    clearTimeout(pending.timer);
  });
  box.addEventListener("pointerdown", function (event) {
    const target = event.target;
    if (!event.isPrimary || event.button !== 0 || target.closest("button, label") ||
        (chips.contains(target) && chips.scrollHeight > chips.clientHeight)) {
      return;
    }
    gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, at: event.timeStamp };
    box.setPointerCapture(event.pointerId);
  });
  box.addEventListener("pointerup", function (event) {
    if (gesture?.id !== event.pointerId) {
      return;
    }
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    const elapsed = Math.max(1, event.timeStamp - gesture.at);
    gesture = undefined;
    if (dy >= WHY_DISMISS_DISTANCE && dy >= Math.abs(dx) * WHY_DISMISS_SLOPE &&
        dy / elapsed >= WHY_DISMISS_SPEED) {
      flushPending();
    }
  });
  box.addEventListener("lostpointercapture", function (event) {
    if (gesture?.id === event.pointerId) {
      gesture = undefined;
    }
  });
  updateStampTool();
}

export function closeSheet() {
  const settingsOpen = state.sheet === "settings";
  closeFan();
  state.sheet = null;
  refreshDetail = null;
  sheetRoot.replaceChildren();
  if (settingsOpen) {
    app.inert = false;
    app.querySelector(".settings-button")?.focus();
  }
  updateStampTool();
  flushArtifactUpdates();
}

function openSheet(name, full) {
  state.sheet = name;
  updateStampTool();
  const back = el("div", "sheet-back");
  back.addEventListener("click", closeSheet);
  const sheet = el("div", "sheet" + (full ? " full" : ""));
  sheetRoot.replaceChildren(back, sheet);
  return sheet;
}

function sheetBar(titleText, onBack) {
  const bar = el("header", "bar");
  const back = el("button", "icon", "‹");
  back.setAttribute("aria-label", t("back"));
  back.addEventListener("click", onBack);
  const title = el("div", "title");
  title.append(el("b", null, titleText));
  bar.append(back, title);
  return bar;
}

export function settingsButton() {
  const button = el("button", "icon settings-button");
  button.append(gearIcon());
  button.setAttribute("aria-label", t("settings"));
  button.setAttribute("title", t("settings"));
  button.setAttribute("aria-haspopup", "dialog");
  button.addEventListener("click", function () {
    if (state.sheet || state.dragging) {
      return;
    }
    flushPending();
    const sheet = openSheet("settings", false);
    app.inert = true;
    renderSettings(sheet, closeSheet);
  });
  return button;
}

function closeFan() {
  clearTimeout(fanTimer);
  if (!state.deckRefs) {
    return;
  }
  const fan = state.deckRefs.stage.querySelector(".fan");
  if (fan) {
    fan.remove();
  }
  const backdrop = state.deckRefs.stage.querySelector(".fan-backdrop");
  if (backdrop) {
    backdrop.remove();
  }
  state.deckRefs.stack.classList.remove("fanned");
}

export function openHistory(card, version) {
  const items = card.versions.slice().reverse().map(function (each) {
    return { card: card, version: each };
  });
  const current = items.findIndex(function (item) {
    return item.version === version;
  });
  items.unshift(items.splice(current, 1)[0]);
  openFan(false, null, items);
}

function spreadFan(node) {
  Array.from(node.parentElement.children).forEach(function (other) {
    other.classList.remove("spread");
    if (other.previousElementSibling) {
      other.style.marginTop = FAN_PEEK - other.previousElementSibling.offsetHeight + "px";
    }
  });
  node.classList.add("spread");
  node.nextElementSibling.style.marginTop = "10px";
  CardSound.play("fan");
}

export function openFan(gather, panSide, custom) {
  flushPending();
  const items = custom || laneItems();
  if (items.length < 2) {
    return;
  }
  const cardHeight = Math.max(FAN_PEEK * 2, state.deckRefs.stack.getBoundingClientRect().height - CARD_FOOT_PX);
  state.sheet = "fan";
  updateStampTool();
  const fan = el("div", "fan" + (gather ? " gather" : ""));
  const column = el("div", "fan-column");
  column.style.setProperty("--peek", FAN_PEEK + "px");
  const shown = items.slice().reverse();
  shown.forEach(function (item, row) {
    const card = item.card;
    const version = item.version;
    const isCurrent = row === shown.length - 1;
    const node = el("article", "card fan-card" + (isCurrent ? " current" : ""));
    node.style.setProperty("--i", String(row));
    node.style.minHeight = cardHeight + "px";
    if (gather) {
      node.style.setProperty("--sx", Math.round(Math.random() * 220 - 110) + "px");
      node.style.setProperty("--sy", Math.round(Math.random() * 300 - 60 - row * FAN_PEEK * 0.6) + "px");
      node.style.setProperty("--sr", Math.round(Math.random() * 56 - 28) + "deg");
    }
    dressVersion(node, card, version);
    appendFront(node, version.front, version, custom ? null : previousVersion(card, version));
    if (custom && version.answer) {
      node.append(answeredInfo(card, version));
    }
    node.append(el("div", "spacer"));
    if (!custom && state.lane && version.answer) {
      node.append(answeredInfo(card, version));
    }
    if (version.answer) {
      node.append(answerStamp(card, version.answer.kind));
    }
    node.append(el("div", "meta", metaLine(card, version)));
    node.addEventListener("click", function () {
      if (isCurrent) {
        closeSheet();
        return;
      }
      if (!node.classList.contains("spread")) {
        spreadFan(node);
        return;
      }
      if (custom) {
        node.classList.remove("spread");
        node.nextElementSibling.style.marginTop = FAN_PEEK - node.offsetHeight + "px";
        CardSound.play("peel");
        return;
      }
      if (state.lane) {
        const key = itemKey(card, version);
        state.laneOrder = [key].concat(items.map(function (other) {
          return itemKey(other.card, other.version);
        }).filter(function (other) {
          return other !== key;
        }));
      } else {
        state.queue = [card.id].concat(state.queue.filter(function (id) {
          return id !== card.id;
        }));
      }
      closeSheet();
      CardSound.play("edit");
      updateDeck();
    });
    column.append(node);
  });
  fan.append(column);
  fan.addEventListener("click", function (event) {
    if (event.target === fan || event.target === column) {
      closeSheet();
    }
  });
  const backdrop = el("div", "fan-backdrop");
  backdrop.addEventListener("click", closeSheet);
  state.deckRefs.stack.classList.add("fanned");
  state.deckRefs.stage.append(backdrop, fan);
  Array.from(column.children).forEach(function (node) {
    if (node.previousElementSibling) {
      node.style.marginTop = FAN_PEEK - node.previousElementSibling.offsetHeight + "px";
    }
  });
  fan.classList.add("ready");
  if (panSide) {
    fan.classList.add("pan-in-" + panSide);
  }
  fan.scrollTop = 0;
  const still = reducedMotion.matches;
  let touched = false;
  ["pointerdown", "wheel", "touchstart"].forEach(function (name) {
    fan.addEventListener(name, function () {
      touched = true;
    }, { passive: true });
  });
  fanTimer = setTimeout(function () {
    const distance = fan.scrollHeight - fan.clientHeight;
    if (still || distance <= 0) {
      fan.scrollTop = distance;
      return;
    }
    const begin = performance.now();
    function step(now) {
      if (touched || !fan.isConnected) {
        return;
      }
      const t = Math.min(1, (now - begin) / FAN_SCROLL_MS);
      fan.scrollTop = distance * (1 - Math.pow(1 - t, 3));
      if (t < 1) {
        requestAnimationFrame(step);
      }
    }
    requestAnimationFrame(step);
  }, still ? 0 : gather ? FAN_GATHER_MS : FAN_SCROLL_DELAY_MS);
  CardSound.play(gather ? "gather" : "fan");
  emitCardEvent("fan-opened", { ...state.pile, lane: state.lane, history: Boolean(custom) });
}

async function retry(card) {
  try {
    const data = await api("/api/cards/" + encodeURIComponent(card.id) + "/retry", { method: "POST" });
    replaceCard(data.card);
  } catch (error) {
    toast(error.message || t("retryFailed"));
    return false;
  }
  CardSound.play("edit");
  updateDeck();
  return true;
}

export function openFailed() {
  if (state.sheet === "stamp") {
    return;
  }
  flushPending();
  const sheet = openSheet("failed", true);
  const failed = state.cards.filter(function (card) {
    return card.status === "failed";
  });
  sheet.append(sheetBar(countText("failedHeading", failed.length), closeSheet));
  const body = el("div", "body");
  if (failed.length === 0) {
    body.append(el("div", "bin-empty", t("failedEmpty")));
  }
  failed.forEach(function (card) {
    const version = lastVersion(card);
    const item = el("div", "item");
    item.style.setProperty("--kind", "var(--no)");
    if (version.front.title) {
      item.append(el("div", "card-title", version.front.title));
    }
    item.append(el("div", "q", version.front.question));
    item.append(el("div", "said", stopNote(card, version)));
    const again = el("button", "chip", t("retry"));
    again.style.marginTop = "10px";
    again.addEventListener("click", async function () {
      again.disabled = true;
      if (await retry(card)) {
        openFailed();
      } else {
        again.disabled = false;
      }
    });
    item.append(again);
    body.append(item);
  });
  sheet.append(body);
}

function openOnCard(name) {
  const card = state.deckRefs && state.deckRefs.stack.querySelector(".card.top");
  if (!card) {
    return openSheet(name, true);
  }
  const rect = card.getBoundingClientRect();
  const sheet = openSheet(name, false);
  sheet.classList.add("on-card");
  sheet.style.top = rect.top + "px";
  sheet.style.left = rect.left + "px";
  sheet.style.width = rect.width + "px";
  sheet.style.height = rect.height + "px";
  return sheet;
}

export function openPremise(premise) {
  const sheet = openOnCard("premise");
  sheet.append(sheetBar(t("premise"), closeSheet), el("div", "body premise-body", premise));
}

export function openDetail(front) {
  const sheet = openOnCard("detail");
  sheet.append(sheetBar(t("detail"), closeSheet));
  const frame = el("iframe", "detail-frame");
  frame.setAttribute("sandbox", "");
  refreshDetail = function () {
    const html = document.documentElement;
    const styles = getComputedStyle(html);
    const variables = ["bg", "text", "card", "card-edge", "font-detail", "direction", "radius-4px", "scheme"];
    const tokens = variables.map(function (name) {
      return "--" + name + ":" + styles.getPropertyValue("--" + name);
    }).join(";");
    frame.title = t("detail");
    frame.srcdoc =
      '<!DOCTYPE html><html lang="' + html.lang + '"><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width, initial-scale=1">' +
      '<style>:root{' + tokens + '}</style><link rel="stylesheet" href="detail.css"></head>' +
      '<body>' + front.detail_html + '</body></html>';
  };
  refreshDetail();
  sheet.append(frame);
}
