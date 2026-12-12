import { number } from "./i18n.js";
import {
  CARD_FOOT_PX, FLY_MS, KINDS, KIND_ORDER, MAX_LAYERS, MAX_MINI_CARDS, STACK_DEPTH_PX, STACK_SHRINK
} from "./constants.js";
import { updateDeck } from "./deck-updates.js";
import { updateStampTool } from "./stamps.js";
import {
  answeredEntries, countAnswers, destinationStyle, itemKey, lastVersion, openCards, state,
  tabDestination
} from "./state.js";
import { el } from "./tools.js";

const flyLayer = document.getElementById("fly-layer");

export function updateBins(popDestination) {
  if (!state.deckRefs) {
    return;
  }
  const arrived = answeredEntries().filter(function (entry) {
    return state.deckRefs.flights.get(itemKey(entry.card, entry.version))?.destination !== entry.version.answer.kind;
  });
  const counts = countAnswers(arrived);
  counts.open = openCards().filter(function (card) {
    return state.deckRefs.flights.get(itemKey(card, lastVersion(card)))?.destination !== "open";
  }).length;
  KIND_ORDER.forEach(function (kind) {
    const bin = state.deckRefs.bins[kind];
    const destination = tabDestination(kind);
    const count = counts[destination] || 0;
    bin.count.textContent = number(count);
    const visible = state.deckRefs.bundle ? 0 : Math.min(count, MAX_MINI_CARDS);
    while (bin.minis.childElementCount > visible) {
      bin.minis.lastElementChild.remove();
    }
    while (bin.minis.childElementCount < visible) {
      bin.minis.append(miniCard(bin.minis.childElementCount));
    }
    if (destination && destination === popDestination) {
      bin.node.classList.remove("pop");
      void bin.node.offsetWidth;
      bin.node.classList.add("pop");
    }
  });
}

export function miniCard(index) {
  const mini = el("i", "mini-card");
  mini.style.setProperty("--offset", index);
  mini.style.setProperty("--tilt", (index * 2 - 7) + "deg");
  return mini;
}

export function appendLayers(stack, count, nextCard) {
  let under = null;
  const layers = Math.min(count - 1, MAX_LAYERS + 1);
  function offset(depth) {
    return (depth / Math.max(layers, 1)) * STACK_DEPTH_PX + "px";
  }
  function shrink(depth) {
    return String(1 - (depth / Math.max(layers, 1)) * STACK_SHRINK);
  }
  stack.style.setProperty("--under-ly", offset(1));
  stack.style.setProperty("--under-ls", shrink(1));
  for (let depth = layers; depth >= 1; depth -= 1) {
    const layer = depth === 1 ? nextCard() : el("div", "layer");
    layer.style.setProperty("--depth", depth);
    layer.style.setProperty("--ly", offset(depth));
    layer.style.setProperty("--ls", shrink(depth));
    if (depth === 1) {
      under = layer;
    }
    stack.append(layer);
  }
  return under;
}

export function fly(node, kind, item, out = false) {
  const refs = state.deckRefs;
  const key = itemKey(item.card, item.version);
  const destination = out ? kind : tabDestination(kind);
  const flight = { destination: destination, node: node };
  const stackRect = refs.stack.getBoundingClientRect();
  const width = stackRect.width;
  const height = stackRect.height - CARD_FOOT_PX;
  let tx = 0;
  let ty = 0;
  let scale = 1;
  if (out) {
    const side = KINDS[kind].side;
    tx = { left: -stackRect.right, right: window.innerWidth - stackRect.left }[side] || 0;
    ty = { up: -stackRect.top - height, down: window.innerHeight - stackRect.top }[side] || 0;
  } else {
    const minis = refs.bins[kind].minis;
    const incoming = Array.from(refs.flights.values()).filter(function (other) {
      return other.destination === destination;
    }).length;
    const target = miniCard(Math.min(minis.childElementCount + incoming, MAX_MINI_CARDS - 1));
    minis.append(target);
    const rect = target.getBoundingClientRect();
    target.remove();
    tx = rect.left + rect.width / 2 - (stackRect.left + width / 2);
    ty = rect.top + rect.height / 2 - (stackRect.top + height / 2);
    scale = Math.min(rect.width / width, rect.height / height);
  }
  const from = node.style.transform || "translate(0px,0px)";

  refs.flights.set(key, flight);
  node.classList.remove("top", "settle");
  node.classList.add("flying", "dragging");
  const style = destinationStyle(destination);
  node.style.setProperty("--kind", style.color);
  const stamp = node.querySelector(".stamp");
  stamp.textContent = style.label;
  stamp.style.opacity = out ? "0" : "1";
  node.style.left = stackRect.left + "px";
  node.style.top = stackRect.top + "px";
  node.style.width = width + "px";
  node.style.height = height + "px";
  node.style.transform = from;
  flyLayer.append(node);
  void node.offsetWidth;
  node.style.transition = "transform " + FLY_MS + "ms cubic-bezier(0.5, 0, 0.75, 0.4), opacity " + FLY_MS + "ms ease-in";
  const tilt = out ? 0 : tx > 0 ? 14 : -14;
  node.style.transform = "translate(" + tx + "px," + ty + "px) scale(" + scale + ") rotate(" + tilt + "deg)";
  node.style.opacity = out ? "0" : "0.25";
  setTimeout(function () {
    node.remove();
    if (refs !== state.deckRefs || refs.flights.get(key) !== flight) {
      return;
    }
    refs.flights.delete(key);
    updateBins(destination);
    updateStampTool();
    if (!state.lane && openCards().length === 0) {
      updateDeck();
    }
  }, FLY_MS);
}
