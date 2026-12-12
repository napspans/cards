import { STAMP_GAP_PX, STAMP_GAP_TRIES } from "./constants.js";
import { destinationStyle, laneItems, state } from "./state.js";
import { el } from "./tools.js";

export function answerStamp(card, kind) {
  let angle = 0;
  for (const character of card.id) {
    angle = (angle * 31 + character.codePointAt(0)) % 7;
  }
  const style = destinationStyle(kind);
  const stamp = el("div", "answer-stamp");
  const ink = el("div", "answer-stamp-ink", style.label);
  stamp.append(ink);
  stamp.style.setProperty("--ink", style.color);
  stamp.style.setProperty("--angle", (-8 - angle) + "deg");
  stamp.setAttribute("aria-hidden", "true");
  return stamp;
}

export function fitStampGap(face, tries = 0) {
  if (!face) {
    return;
  }
  const stamp = face.querySelector(".answer-stamp");
  if (!stamp) {
    return;
  }
  const sticky = face.querySelector(":scope > .sticky");
  if (!sticky) {
    stamp.style.maskImage = "";
    stamp.style.webkitMaskImage = "";
    return;
  }
  if (!face.isConnected || !sticky.offsetWidth || !stamp.offsetWidth || !stamp.offsetHeight) {
    if (tries < STAMP_GAP_TRIES) {
      requestAnimationFrame(function () {
        fitStampGap(face, tries + 1);
      });
    }
    return;
  }
  const edge = sticky.offsetTop - stamp.offsetTop;
  const left = sticky.offsetLeft - stamp.offsetLeft;
  const right = left + sticky.offsetWidth;
  const height = sticky.offsetHeight;
  const gap = STAMP_GAP_PX;
  const solid = "linear-gradient(var(--mask-ink), var(--mask-ink))";
  const holes = [
    [left, edge - gap, right - left, gap],
    [left - gap, edge, gap, height],
    [right, edge, gap, height]
  ];
  stamp.style.maskImage = [solid].concat(holes.map(function () {
    return solid;
  })).join(", ");
  stamp.style.maskSize = ["100% 100%"].concat(holes.map(function (hole) {
    return hole[2] + "px " + hole[3] + "px";
  })).join(", ");
  stamp.style.maskPosition = ["0 0"].concat(holes.map(function (hole) {
    return hole[0] + "px " + hole[1] + "px";
  })).join(", ");
  stamp.style.maskComposite = ["subtract"].concat(holes.map(function () {
    return "add";
  })).join(", ");
  stamp.style.webkitMaskImage = stamp.style.maskImage;
  stamp.style.webkitMaskSize = stamp.style.maskSize;
  stamp.style.webkitMaskPosition = stamp.style.maskPosition;
  stamp.style.webkitMaskComposite = ["source-out"].concat(holes.map(function () {
    return "source-over";
  })).join(", ");
}

export function updateStampTool() {
  if (!state.deckRefs) {
    return;
  }
  const top = state.deckRefs.stack.querySelector(".card.top");
  const item = state.lane && laneItems()[0];
  state.deckRefs.stampTool.disabled = !item || !top || state.offline || Boolean(state.sheet) ||
    state.dragging || Boolean(state.pending) || state.deckRefs.flights.size > 0 ||
    state.sending.has(item.card.id) || top.classList.contains("flipped");
}
