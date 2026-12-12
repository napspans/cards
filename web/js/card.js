import { countText, t } from "./i18n.js";
import * as CardSound from "../sound.js";
import { EDGE_STEP, KINDS, MAX_NOTE_LENGTH, UNCLEAR_REASON, VERSION_STYLES } from "./constants.js";
import { emitCardEvent } from "./events.js";
import { answerStamp, fitStampGap, updateStampTool } from "./stamps.js";
import { itemKey, state, stopNote } from "./state.js";
import { el, shortTime } from "./tools.js";

let cardInteractions;

export function registerCardInteractions(handlers) {
  cardInteractions = handlers;
}

export function dressVersion(node, card, version) {
  const number = Math.min(version.version, VERSION_STYLES);
  node.dataset.v = String(number);
  if (version.version < 2) {
    return;
  }
  const index = card.versions.indexOf(version);
  const allEarlier = card.versions.slice(0, index);
  const earlier = allEarlier.slice(-(VERSION_STYLES - 1));
  const edges = el("div", "edges");
  earlier.forEach(function (old, position) {
    const depth = earlier.length - position;
    const edge = el("i", "edge");
    edge.style.height = depth * EDGE_STEP + "px";
    edge.style.left = depth * 10 + "px";
    edge.style.right = depth * 10 + "px";
    edge.style.setProperty("--kind", "var(--" + (old.answer ? old.answer.kind : "hold") + ")");
    edges.append(edge);
  });
  node.append(edges);
  const hit = el("button", "edges-hit");
  hit.setAttribute("aria-label", t("versions"));
  hit.style.top = -(earlier.length * EDGE_STEP + 10) + "px";
  hit.style.height = earlier.length * EDGE_STEP + 22 + "px";
  hit.addEventListener("click", function (event) {
    event.stopPropagation();
    cardInteractions.openHistory(card, version);
  });
  node.append(hit);

  const noted = allEarlier.filter(function (old) {
    return old.answer && old.answer.note;
  });
  if (noted.length === 0) {
    return;
  }
  const oldNotes = el("div", "old-notes");
  noted.forEach(function (old) {
    const mini = el("button", "mini-note");
    mini.setAttribute("aria-label", countText("oldNote", old.version));
    mini.addEventListener("click", function (event) {
      event.stopPropagation();
      const shown = node.querySelector(".note-pop");
      const same = shown && shown.dataset.version === String(old.version);
      if (shown) {
        shown.remove();
      }
      if (same) {
        CardSound.play("peel");
        return;
      }
      const pop = el("div", "note-pop");
      pop.dataset.version = String(old.version);
      pop.append(el("div", "from", countText("oldNoteFrom", old.version, { kind: KINDS[old.answer.kind].label })));
      pop.append(el("div", "text", old.answer.note));
      pop.addEventListener("click", function (inner) {
        inner.stopPropagation();
        pop.remove();
      });
      node.append(pop);
      CardSound.play("stick");
    });
    oldNotes.append(mini);
  });
  node.append(oldNotes);
}

export function previousVersion(card, version) {
  if (!card || !version || version.version < 2) {
    return null;
  }
  const index = card.versions.indexOf(version);
  return index > 0 ? card.versions[index - 1] : null;
}

function struck(previous, current, key) {
  if (!previous) {
    return null;
  }
  const before = (previous.front[key] || "").trim();
  if (!before || before === (current[key] || "").trim()) {
    return null;
  }
  return el("del", "struck", before);
}

export function appendFront(node, front, version, previous) {
  const head = el("div", "card-head");
  if (front.title) {
    head.append(el("div", "card-title", front.title));
  }
  if (version && version.version > 1) {
    const badge = el("span", "ver", countText("version", version.version));
    const dots = el("span", "dots");
    for (let i = 1; i <= VERSION_STYLES; i += 1) {
      dots.append(el("i", i <= version.version ? "on" : ""));
    }
    head.append(badge, dots);
  }
  if (head.firstChild) {
    node.append(head);
  }
  const body = el("div", "card-body");
  node.append(body);
  const oldQuestion = struck(previous, front, "question");
  if (oldQuestion) {
    oldQuestion.classList.add("struck-q");
    body.append(oldQuestion);
  }
  body.append(el("h2", "q", front.question));
  if (front.yes_means) {
    const yesMeans = el("p", "yes-means");
    yesMeans.append(el("span", null, t("yesMeans")));
    const oldYesMeans = struck(previous, front, "yes_means");
    if (oldYesMeans) {
      yesMeans.append(oldYesMeans);
    }
    yesMeans.append(document.createTextNode(front.yes_means));
    body.append(yesMeans);
  }
  if (front.reasons && front.reasons.length > 0) {
    const list = el("ul", "reasons");
    front.reasons.forEach(function (reason) {
      list.append(el("li", null, reason));
    });
    body.append(list);
  }
}

function watchOverflow(node) {
  const body = node.querySelector(".card-front > .card-body");
  if (!body) {
    return;
  }
  function measure() {
    node.classList.toggle("scrolls", body.scrollHeight > body.clientHeight + 1);
  }
  requestAnimationFrame(measure);
  if (typeof ResizeObserver === "function") {
    const watcher = new ResizeObserver(function () {
      if (!body.isConnected) {
        watcher.disconnect();
        return;
      }
      measure();
    });
    watcher.observe(body);
    Array.prototype.forEach.call(body.children, function (child) {
      watcher.observe(child);
    });
  }
}

export function metaLine(card, version) {
  const origin = card.origin || {};
  const meta = [version.version > 1 ? version.made_by : origin.sibling, shortTime(version.made_at)];
  if (version.version > 1) {
    meta.push(countText("version", version.version));
  }
  return meta.filter(Boolean).join(" · ");
}

function answerLine(answer) {
  return [KINDS[answer.kind].label, shortTime(answer.at), answer.device, answer.reason === UNCLEAR_REASON ? t("unclear") : answer.reason].filter(Boolean).join(" · ");
}

function answerNotes(card, version) {
  const later = card.versions.length - card.versions.indexOf(version) - 1;
  return [
    stopNote(card, version),
    later > 0 ? countText("discardLater", later) : null
  ].filter(Boolean);
}

export function answeredInfo(card, version) {
  const answer = version.answer;
  const box = el("div", "answered-info");
  box.style.setProperty("--kind", "var(--" + answer.kind + ")");
  box.append(el("div", "what", answerLine(answer)));
  if (answer.note) {
    const noted = el("div", "more");
    noted.append(el("span", "sticky-mini", answer.note));
    box.append(noted);
  }
  answerNotes(card, version).forEach(function (line) {
    box.append(el("div", "more", line));
  });
  return box;
}

export function addSticky(node, value, focus, slap) {
  if (node.querySelector(".sticky")) {
    return;
  }
  const sticky = el("div", "sticky" + (slap ? " slap" : ""));
  const note = el("textarea", "note");
  note.rows = 3;
  note.maxLength = MAX_NOTE_LENGTH;
  note.placeholder = t("comment");
  note.value = value;
  function fit() {
    note.style.height = "auto";
    note.style.height = note.scrollHeight + 2 + "px";
    fitStampGap(sticky.parentElement);
  }
  note.addEventListener("input", fit);
  const peel = el("button", "peel", t("peel"));
  peel.addEventListener("click", function () {
    const holder = sticky.parentElement;
    sticky.remove();
    node.classList.remove("has-sticky");
    fitStampGap(holder);
    CardSound.play("peel");
  });
  sticky.append(note, peel);
  const holder = node.querySelector(".card-front") || node;
  holder.append(sticky);
  if (typeof ResizeObserver === "function") {
    const watcher = new ResizeObserver(function () {
      if (!sticky.isConnected) {
        watcher.disconnect();
        return;
      }
      fitStampGap(sticky.parentElement);
    });
    watcher.observe(sticky);
    watcher.observe(holder);
  }
  node.classList.add("has-sticky");
  fit();
  fitStampGap(holder);
  if (slap) {
    CardSound.play("stick");
    emitCardEvent("sticky-added", { item: node.dataset.id });
  }
  if (focus) {
    note.focus();
  }
}

export function cardNode(item, isTop) {
  const card = item.card;
  const version = item.version;
  const front = version.front;
  const node = el("article", "card " + (isTop ? "top" : "under"));
  node.dataset.id = itemKey(card, version);

  const face = isTop ? el("div", "card-face card-front") : node;
  if (isTop) {
    const turn = el("div", "card-turn");
    const back = backFace(card.back || {}, version.candidate);
    const backActions = cardActions(front);
    if (backActions) {
      back.append(backActions);
    }
    turn.append(face, back);
    node.append(turn);
  }
  face.append(el("div", "stamp"));
  dressVersion(face, card, version);
  node.dataset.v = face.dataset.v;
  appendFront(face, front, version, previousVersion(card, version));
  face.append(el("div", "spacer"));
  const answered = state.lane && version.answer;
  if (answered) {
    const more = answerNotes(card, version);
    if (more.length > 0) {
      const box = el("div", "answered-info");
      box.style.setProperty("--kind", "var(--" + version.answer.kind + ")");
      more.forEach(function (line) {
        box.append(el("div", "more", line));
      });
      face.querySelector(".card-body").append(box);
    }
    face.append(answerStamp(card, version.answer.kind));
  }
  const actions = cardActions(front);
  if (actions) {
    face.append(actions);
  }
  const meta = el("div", "meta");
  if (answered) {
    const what = el("span", "meta-answer", answerLine(version.answer));
    what.style.setProperty("--kind", "var(--" + version.answer.kind + ")");
    meta.append(what);
  }
  meta.append(el("span", "meta-origin", metaLine(card, version)));
  face.append(meta);
  if (state.lane && version.answer && version.answer.note) {
    addSticky(node, version.answer.note, false, false);
  }

  if (isTop) {
    cardInteractions.attachDrag(node, item);
    watchOverflow(node);
  }
  return node;
}

function cardActions(front) {
  if (!front.detail_html && !(front.premise || "").trim()) {
    return null;
  }
  const actions = el("div", "card-actions");
  if (front.detail_html) {
    const detail = el("button", "detail-btn", t("detail"));
    detail.addEventListener("click", function () {
      cardInteractions.openDetail(front);
    });
    actions.append(detail);
  }
  if ((front.premise || "").trim()) {
    const premise = el("button", "detail-btn premise-btn", t("premise"));
    premise.addEventListener("click", function () {
      cardInteractions.openPremise(front.premise);
    });
    actions.append(premise);
  }
  return actions;
}

function backFace(back, candidate) {
  const face = el("div", "card-face card-back");
  face.inert = true;
  face.setAttribute("aria-hidden", "true");

  function addSection(title, content) {
    const section = el("section", "back-section");
    section.append(el("h3", null, title), content);
    face.append(section);
  }

  function addList(title, entries) {
    const list = el("ul");
    entries.filter(function (entry) {
      return typeof entry === "string" && entry.trim();
    }).forEach(function (entry) {
      list.append(el("li", null, entry));
    });
    if (list.firstChild) {
      addSection(title, list);
    }
  }

  if (back.purpose && back.purpose.trim()) {
    addSection(t("purpose"), el("p", null, back.purpose));
  }
  const candidates = el("ul", "candidates");
  (back.candidates || []).forEach(function (option) {
    if (!option || typeof option.summary !== "string" || !option.summary.trim()) {
      return;
    }
    const row = el("li");
    row.append(el("span", "candidate-summary", option.summary));
    row.append(el("span", "candidate-badge", t(option.shown ? "shown" : "notShown")));
    if (option.key === candidate) {
      row.append(el("span", "candidate-badge current", t("thisVersion")));
    }
    candidates.append(row);
  });
  if (candidates.firstChild) {
    addSection(t("candidates"), candidates);
  }
  if (back.rationale && back.rationale.trim()) {
    addSection(t("rationale"), el("p", null, back.rationale));
  }
  addList(t("constraints"), back.constraints || []);
  addList(t("sources"), back.sources || []);
  if (!face.firstChild) {
    face.append(el("p", null, t("emptyBack")));
  }
  return face;
}

export function setFlipped(node, flipped, animate = true) {
  const front = node.querySelector(".card-front");
  const back = node.querySelector(".card-back");
  node.classList.toggle("instant-flip", !animate);
  node.classList.toggle("flipped", flipped);
  front.inert = flipped;
  back.inert = !flipped;
  front.setAttribute("aria-hidden", String(flipped));
  back.setAttribute("aria-hidden", String(!flipped));
  state.deckRefs.tool.disabled = flipped;
  updateStampTool();
}
