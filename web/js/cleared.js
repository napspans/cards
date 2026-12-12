import { countText, t } from "./i18n.js";
import * as CardSound from "../sound.js";
import {
  CLEAR_DELAY_MS, CONFETTI_COUNT, CONFETTI_DELAY_SEC, GATHER_MS, KINDS, KIND_ORDER, MAX_MINI_CARDS,
  reducedMotion, RETURN_MS, SAMPLE_PROJECT, STAMP_IMPACT_MS, STAMP_MS, WRAP_MS
} from "./constants.js";
import { emitCardEvent } from "./events.js";
import { setLane } from "./lane.js";
import { miniCard } from "./stacks.js";
import { answeredEntries, countAnswers, countStatus, state } from "./state.js";
import { el, shortTime } from "./tools.js";

export function renderCleared(stack, reloadButton) {
  const entries = answeredEntries();
  const counts = countAnswers(entries);
  const making = countStatus("regenerating");
  const pending = state.party && (state.pending || state.sending.size > 0);
  const showBundle = entries.length > 0 && making === 0 && state.deckRefs.flights.size === 0 && !pending;
  let panel = stack.querySelector(".cleared.main-cleared");
  if (!panel) {
    panel = el("div", "cleared main-cleared");
    panel.append(el("div", "cleared-details"));
    stack.replaceChildren(panel);
  }
  const details = panel.querySelector(".cleared-details");
  const key = KIND_ORDER.map(function (kind) {
    return counts[kind];
  }).join(":");
  let incoming = null;
  if (state.deckRefs.bundle && (!showBundle || state.deckRefs.bundle.dataset.counts !== key)) {
    state.deckRefs.bundle.remove();
    state.deckRefs.bundle = null;
  }
  if (showBundle && !state.deckRefs.bundle) {
    incoming = wrappedBundle(state.pile, counts);
    incoming.dataset.counts = key;
    state.deckRefs.bundle = incoming;
    panel.prepend(incoming);
  }
  details.replaceChildren();
  if (state.cards.length === 0) {
    details.append(el("div", "big", t("emptyDeck")));
    return;
  }
  if (making > 0) {
    details.append(el("div", "big", t("making")));
    details.append(el("div", "sub", countText("makingDetail", making)));
  } else if (!showBundle && !state.party) {
    details.append(el("div", "big", t("noneToAnswer")));
  }
  const last = entries.reduce(function (latest, entry) {
    const at = entry.version.answer.at;
    return at > latest ? at : latest;
  }, "");
  if (last) {
    details.append(el("div", "sub", t("lastAnswered", { time: shortTime(last) })));
  }
  if (!showBundle && entries.length > 0) {
    details.append(answerTally(counts, "tally"));
  }
  const actions = el("div", "cleared-actions");
  if (counts.hold > 0) {
    const again = el("button", "again", countText("heldCards", counts.hold));
    again.addEventListener("click", function () {
      setLane("hold");
    });
    actions.append(again);
  }
  if (state.pile.project === SAMPLE_PROJECT) {
    actions.append(reloadButton("again reload"));
  }
  if (actions.childElementCount > 0) {
    details.append(actions);
  }
  if (incoming && state.party) {
    state.party = false;
    sealBundle(incoming);
    emitCardEvent("deck-cleared", { ...state.pile, counts });
  }
}

function answerTally(counts, className) {
  const tally = el("div", className);
  KIND_ORDER.forEach(function (kind) {
    if (counts[kind] > 0) {
      tally.append(el("span", kind, countText("tally", counts[kind], { kind: KINDS[kind].label })));
    }
  });
  return tally;
}

export function pileFace(pile, counts, center) {
  const face = el("div", "card pile-face");
  const heading = el("div", "pile-heading");
  heading.append(el("div", "pile-project", pile.project), el("div", "pile-name", pile.session));
  const tally = answerTally(counts, "pile-tally");
  if (counts.regenerating > 0) {
    tally.append(el("span", null, countText("makingTally", counts.regenerating)));
  }
  if (counts.failed > 0) {
    tally.append(el("span", "no", countText("failedTally", counts.failed)));
  }
  face.append(heading, center, tally);
  return face;
}

export function pileSeed(pile) {
  let seed = 7;
  for (const character of pile.project + "/" + pile.session) {
    seed = (seed * 31 + character.codePointAt(0)) % 997;
  }
  return seed;
}

export function wrappedBundle(pile, counts) {
  const bundle = el("div", "wrapped-bundle");
  const cards = el("div", "bundle-cards");
  cards.setAttribute("aria-hidden", "true");
  KIND_ORDER.forEach(function (kind) {
    const length = Math.min(counts[kind], MAX_MINI_CARDS);
    for (let index = 0; index < length; index += 1) {
      const card = el("i", "bundle-card " + kind);
      const depth = cards.childElementCount;
      card.style.setProperty("--x", "0%");
      card.style.setProperty("--y", Math.min(depth, 6) * 1.1 + "%");
      card.style.setProperty("--tilt", "0deg");
      cards.append(card);
    }
  });
  const seal = el("div", "bundle-seal");
  const ink = el("div", "bundle-ink");
  ink.append(el("b", "bundle-stamp", t("complete")));
  seal.append(el("div", "bundle-band"), ink);
  bundle.append(cards, pileFace(pile, counts, seal));
  return bundle;
}

export function bundlePositions(bundle) {
  return KIND_ORDER.map(function (kind) {
    return Array.from(bundle.querySelectorAll(".bundle-card." + kind), function (card) {
      return card.getBoundingClientRect();
    });
  });
}

function travelCard(card, from, duration, easing, fade = false) {
  const to = card.getBoundingClientRect();
  const x = from.left + from.width / 2 - to.left - to.width / 2;
  const y = from.top + from.height / 2 - to.top - to.height / 2;
  return card.animate([
    { translate: x + "px " + y + "px", scale: (from.width / to.width) + " " + (from.height / to.height), opacity: 1 },
    { translate: "0px 0px", scale: "1", opacity: fade ? 0 : 1 }
  ], { duration: duration, easing: easing, fill: "both" });
}

function sealBundle(bundle) {
  const refs = state.deckRefs;
  function stillShowing() {
    return state.deckRefs === refs && refs.bundle === bundle && !state.lane && state.sheet !== "pan";
  }
  function soundStamp() {
    if (!stillShowing()) {
      return;
    }
    CardSound.play("stamp");
    setTimeout(function () {
      if (stillShowing()) {
        CardSound.play("clear");
      }
    }, CLEAR_DELAY_MS);
  }
  if (reducedMotion.matches || typeof bundle.animate !== "function") {
    soundStamp();
    return;
  }
  CardSound.play("sweep", bundle.querySelectorAll(".bundle-card").length);
  setTimeout(function () {
    if (stillShowing()) {
      burstConfetti(bundle);
    }
  }, GATHER_MS + WRAP_MS + STAMP_IMPACT_MS);
  KIND_ORDER.forEach(function (kind) {
    const minis = refs.bins[kind].minis.children;
    bundle.querySelectorAll(".bundle-card." + kind).forEach(function (card, index) {
      travelCard(card, minis[index].getBoundingClientRect(), GATHER_MS, "cubic-bezier(0.2, 0.75, 0.3, 1)");
    });
  });
  bundle.querySelector(".pile-face").animate([
    { opacity: 0 },
    { opacity: 1 }
  ], { delay: GATHER_MS, duration: 0, fill: "backwards" });
  bundle.querySelector(".bundle-band").animate([
    { clipPath: "inset(0 100% 0 0)" },
    { clipPath: "inset(0 0 0 0)" }
  ], { delay: GATHER_MS, duration: WRAP_MS, easing: "ease-in-out", fill: "backwards" });
  const stamp = bundle.querySelector(".bundle-stamp");
  stamp.animate([
    { translate: "0 -38px", scale: "1.24", opacity: 0, offset: 0 },
    { translate: "0 2px", scale: "0.94", opacity: 1, offset: STAMP_IMPACT_MS / STAMP_MS },
    { translate: "0 0", scale: "1", opacity: 1, offset: 1 }
  ], { delay: GATHER_MS + WRAP_MS, duration: STAMP_MS, fill: "backwards" });
  setTimeout(soundStamp, GATHER_MS + WRAP_MS + STAMP_IMPACT_MS);
}

function burstConfetti(bundle) {
  const panel = bundle.parentElement;
  if (!panel) {
    return;
  }
  const panelRect = panel.getBoundingClientRect();
  const seal = (bundle.querySelector(".bundle-stamp") || bundle).getBoundingClientRect();
  const top = seal.top + seal.height / 2 - panelRect.top + "px";
  const left = seal.left + seal.width / 2 - panelRect.left + "px";
  const colors = ["var(--yes)", "var(--direction)", "var(--hold)", "var(--no)"];
  for (let i = 0; i < CONFETTI_COUNT; i += 1) {
    const spark = el("i", "spark");
    const angle = (Math.PI * 2 * i) / CONFETTI_COUNT + Math.random() * 0.3;
    const reach = 90 + Math.random() * 110;
    spark.style.top = top;
    spark.style.left = left;
    spark.style.background = colors[i % colors.length];
    spark.style.setProperty("--dx", Math.cos(angle) * reach + "px");
    spark.style.setProperty("--dy", Math.sin(angle) * reach - 30 + "px");
    spark.style.setProperty("--rot", Math.round(Math.random() * 540) + "deg");
    spark.style.animationDelay = Math.random() * CONFETTI_DELAY_SEC + "s";
    spark.addEventListener("animationend", function () {
      spark.remove();
    });
    panel.append(spark);
  }
}

export function returnMinis(origins) {
  KIND_ORDER.forEach(function (kind, group) {
    const minis = state.deckRefs.bins[kind].minis;
    const overflow = minis.cloneNode(false);
    if (origins[group].length > minis.childElementCount) {
      minis.after(overflow);
    }
    origins[group].forEach(function (rect, index) {
      const existing = minis.children[index];
      const card = existing || miniCard(index);
      if (!existing) {
        overflow.append(card);
      }
      const animation = travelCard(card, rect, RETURN_MS, "ease-out", !existing);
      animation.finished.then(function () {
        if (existing) {
          animation.cancel();
        } else {
          card.remove();
          if (overflow.childElementCount === 0) {
            overflow.remove();
          }
        }
      }, function () {});
    });
  });
}
