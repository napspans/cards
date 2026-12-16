import { currentLanguage, t } from "./i18n.js";
import * as CardSound from "../sound.js";
import { JST_OFFSET_MS, TOAST_MS } from "./constants.js";

const toastBox = document.getElementById("toast");
let toastTimer = null;

export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  if (text !== undefined && text !== null) {
    node.textContent = text;
  }
  return node;
}

export function nowString(at = Date.now()) {
  return new Date(at + JST_OFFSET_MS).toISOString().slice(0, 19).replace("T", " ");
}

export function shortTime(at) {
  if (!at || at.length < 16) {
    return "";
  }
  const date = new Date(at.replace(" ", "T") + "+09:00");
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  const time = new Intl.DateTimeFormat(currentLanguage(), {
    timeZone: "Asia/Tokyo", hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  }).format(date);
  return t("timestamp", { date: dateText(at.slice(0, 10)), time });
}

export function dateText(day, withYear = false) {
  return new Intl.DateTimeFormat(currentLanguage(), {
    timeZone: "UTC", month: "numeric", day: "numeric", ...(withYear ? { year: "numeric" } : {})
  }).format(new Date(day + "T00:00:00Z"));
}

export function toast(message, action) {
  toastBox.textContent = message;
  if (action) {
    const button = el("button", "toast-action", action.label);
    button.dataset.testid = "toast-action";
    button.addEventListener("click", function () {
      clearTimeout(toastTimer);
      toastBox.hidden = true;
      action.run();
    }, { once: true });
    toastBox.append(button);
  }
  toastBox.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () {
    toastBox.hidden = true;
  }, action?.duration ?? TOAST_MS);
}

const SVG_NS = "http://www.w3.org/2000/svg";

export function lineIcon(paths, circles = []) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "22");
  svg.setAttribute("height", "22");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  paths.forEach(function (d) {
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", d);
    svg.append(path);
  });
  circles.forEach(function ([cx, cy, r]) {
    const circle = document.createElementNS(SVG_NS, "circle");
    circle.setAttribute("cx", String(cx));
    circle.setAttribute("cy", String(cy));
    circle.setAttribute("r", String(r));
    svg.append(circle);
  });
  return svg;
}

function speakerIcon(on) {
  return lineIcon(["M4 9.5h3.5L12 5.5v13l-4.5-4H4z"].concat(on
    ? ["M15.5 9a4 4 0 0 1 0 6", "M18 6.5a7.5 7.5 0 0 1 0 11"]
    : ["M16 9.5l5 5", "M21 9.5l-5 5"]));
}

export function gearIcon() {
  const teeth = [];
  for (let i = 0; i < 8; i += 1) {
    const angle = i * Math.PI / 4;
    const x1 = 12 + Math.cos(angle) * 6.5;
    const y1 = 12 + Math.sin(angle) * 6.5;
    const x2 = 12 + Math.cos(angle) * 9;
    const y2 = 12 + Math.sin(angle) * 9;
    teeth.push("M" + x1.toFixed(2) + " " + y1.toFixed(2) + "L" + x2.toFixed(2) + " " + y2.toFixed(2));
  }
  return lineIcon(teeth, [[12, 12, 6.5], [12, 12, 2.6]]);
}

function paintSound(button) {
  const on = CardSound.isEnabled();
  const label = t(on ? "soundOn" : "soundOff");
  button.replaceChildren(speakerIcon(on));
  button.setAttribute("aria-label", label);
  button.setAttribute("title", label);
  button.setAttribute("aria-pressed", String(on));
}

export function soundButton() {
  const button = el("button", "icon sound-button");
  paintSound(button);
  button.addEventListener("click", function () {
    CardSound.setEnabled(!CardSound.isEnabled());
    CardSound.play("edit");
  });
  return button;
}

CardSound.soundEvents.addEventListener("change", function () {
  const button = document.querySelector(".sound-button");
  if (button) {
    paintSound(button);
  }
});
