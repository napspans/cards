
export const KINDS = ["yes", "no", "direction", "hold"];
export const UNCLEAR_REASON = "何の話か分からない";
export const MAX_REGENERATIONS = 3;
export const MAX_EXPLANATIONS = 2;

const BACK_FIELDS = {
  purpose: "", candidates: [], rationale: "", constraints: [], sources: [], depends_on: []
};
const FRONT_FIELDS = {
  title: "", question: "", yes_means: "", premise: "", reasons: [], detail_html: "", reject_reasons: []
};
const REGEN_FIELDS = ["regen", "regen_error", "regen_stop"];

export class CardError extends Error {}
export class CardNotFound extends CardError {}
export class CardConflict extends CardError {}
export class RegenUnavailable extends CardConflict {}

export function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function requireText(value, name) {
  if (typeof value !== "string" || !value.trim()) {
    throw new CardError(name + "を入力してください。");
  }
  return value;
}

export function validId(value) {
  return typeof value === "string" && value.length > 0 && !/[^A-Za-z0-9_-]/.test(value);
}

export function requireId(value) {
  if (!validId(value)) {
    throw new CardError("カードIDの形式が正しくありません。");
  }
  return value;
}

function fillFields(value, fields, name) {
  if (!isObject(value)) {
    throw new CardError(name + "をオブジェクトで指定してください。");
  }
  const result = {};
  for (const [key, fallback] of Object.entries(fields)) {
    const field = Object.hasOwn(value, key) ? value[key] : fallback;
    const valid = Array.isArray(fallback) ? Array.isArray(field) : typeof field === "string";
    if (!valid) {
      throw new CardError(name + "." + key + "の型が正しくありません。");
    }
    result[key] = structuredClone(field);
  }
  return result;
}

function fillFront(value) {
  const front = fillFields(value, FRONT_FIELDS, "front");
  requireText(front.question, "問い");
  front.reject_reasons = front.reject_reasons.filter(reason => reason !== UNCLEAR_REASON);
  return front;
}

function newVersion(version, candidate, madeAt, madeBy, front) {
  return {
    version, candidate, made_at: madeAt, made_by: madeBy, front, answer: null, answer_history: []
  };
}

export function restoreSampleMark(card) {
  if (card.project === "見本" && !Object.hasOwn(card, "sample")) {
    return { ...card, sample: true };
  }
  return card;
}

export function cardsFromBatch(batch, at, sample = false) {
  if (!isObject(batch)) {
    throw new CardError("入力をJSONオブジェクトで指定してください。");
  }
  const project = requireText(batch.project, "プロジェクト名");
  const session = requireText(batch.session, "セッション名");
  if (!isObject(batch.origin)) {
    throw new CardError("originをオブジェクトで指定してください。");
  }
  const sibling = requireText(batch.origin.sibling, "兄弟の名前");
  if (!Array.isArray(batch.cards)) {
    throw new CardError("cardsを配列で指定してください。");
  }
  return batch.cards.map((entry, order) => {
    if (!isObject(entry)) {
      throw new CardError("各カードをオブジェクトで指定してください。");
    }
    const { front = {}, back = {}, candidate = "" } = entry;
    const id = Object.hasOwn(entry, "id") ? requireId(entry.id) : null;
    const versionFront = fillFront(front);
    const cardBack = fillFields(back, BACK_FIELDS, "back");
    if (typeof candidate !== "string") {
      throw new CardError("候補を文字列で指定してください。");
    }
    return {
      id, project, session, sample, origin: { sibling, at }, order, status: "open", back: cardBack,
      ...(sample && typeof batch.language === "string" ? { sample_language: batch.language } : {}),
      versions: [newVersion(1, candidate, at, sibling, versionFront)]
    };
  });
}

export function regenerationMode(answer) {
  return answer.reason === UNCLEAR_REASON ? "explain" : "remake";
}

function startRegeneration(card, at, token) {
  card.status = "regenerating";
  card.regen = { token, requested_at: at, mode: regenerationMode(card.versions.at(-1).answer) };
}

export function validateVersion(id, version) {
  requireId(id);
  if (!Number.isInteger(version) || version < 1) {
    throw new CardError("版は正の整数で指定してください。");
  }
}

export function validateAnswer(kind, reason, note) {
  if (!KINDS.includes(kind)) {
    throw new CardError("答えの種類が正しくありません。");
  }
  for (const [value, limit, label] of [[reason, 200, "理由"], [note, 2000, "一言"]]) {
    if (typeof value !== "string" || Array.from(value).length > limit) {
      throw new CardError(label + "は" + limit + "字以内の文字列で入力してください。");
    }
  }
}

function answerableIndex(card, version) {
  if (card.status === "archived") {
    throw new CardConflict("済みのカードには答えられません。");
  }
  const index = card.versions.findIndex(entry => entry.version === version);
  if (index === -1) {
    throw new CardNotFound("指定の版が見つかりません。");
  }
  return index;
}

function discardLaterVersions(card, index, at) {
  const later = card.versions.splice(index + 1);
  if (later.length) {
    card.discarded ??= [];
    card.discarded.push(...later.map(version => ({ ...version, discarded_at: at })));
    delete card.reopened_at;
  }
  for (const key of REGEN_FIELDS) {
    delete card[key];
  }
}

function recordAnswer(entry, answer) {
  if (entry.answer != null) {
    entry.answer_history ??= [];
    entry.answer_history.push(entry.answer);
  }
  entry.answer = answer;
}

export function answerCard(original, version, answer, regenAlive, token) {
  validateAnswer(answer.kind, answer.reason, answer.note);
  const index = answerableIndex(original, version);
  const card = structuredClone(original);
  recordAnswer(card.versions[index], { ...answer });
  discardLaterVersions(card, index, answer.at);

  card.status = answer.kind === "hold" ? "held" : "answered";
  if (answer.kind === "no" || answer.kind === "direction") {
    const explaining = regenerationMode(answer) === "explain";
    const limit = explaining ? MAX_EXPLANATIONS : MAX_REGENERATIONS;
    const count = card.versions.slice(1).filter(entry => Boolean(entry.explain) === explaining).length;
    if (count >= limit) {
      card.regen_stop = "limit";
    } else if (!regenAlive) {
      card.regen_stop = "offline";
    } else {
      startRegeneration(card, answer.at, token);
    }
  }
  return card;
}

export function unanswerCard(original, version, at) {
  const index = answerableIndex(original, version);
  if (original.versions[index].answer == null) {
    return original;
  }
  const card = structuredClone(original);
  recordAnswer(card.versions[index], null);
  discardLaterVersions(card, index, at);
  delete card.reopened_at;
  card.status = "open";
  return card;
}

function isPending(card, token) {
  return card?.status === "regenerating" && card.regen?.token === token;
}

export function completeRegeneration(original, token, front, candidate, madeBy, at) {
  if (!isPending(original, token)) {
    return null;
  }
  const card = structuredClone(original);
  const previous = card.versions.at(-1);
  const nextFront = fillFront(front);
  if (!nextFront.premise.trim()) {
    nextFront.premise = previous.front.premise ?? "";
  }
  const version = newVersion(previous.version + 1, candidate, at, madeBy, nextFront);
  if (card.regen.mode === "explain") {
    version.explain = true;
  }
  card.versions.push(version);
  for (const option of card.back.candidates) {
    if (isObject(option) && option.key === candidate) {
      option.shown = true;
    }
  }
  card.status = "open";
  delete card.regen;
  card.reopened_at = at;
  return card;
}

export function failRegeneration(original, token, kind, message, at) {
  if (!isPending(original, token)) {
    return null;
  }
  const card = { ...original, status: "failed", regen_error: { kind, at, message } };
  delete card.regen;
  return card;
}

export function stopRegeneration(original, token) {
  if (!isPending(original, token)) {
    return null;
  }
  const card = { ...original, status: "answered", regen_stop: "offline" };
  delete card.regen;
  return card;
}

export function retryRegeneration(original, regenAlive, at, token) {
  if (original.status !== "failed") {
    throw new CardConflict("作り直しに失敗したカードだけやり直せます。");
  }
  if (!regenAlive) {
    throw new RegenUnavailable("作り直し係が動いていません。");
  }
  const card = { ...original };
  startRegeneration(card, at, token);
  delete card.regen_error;
  return card;
}

export function reloadCard(original) {
  const first = { ...original.versions[0], answer: null, answer_history: [] };
  delete first.explain;
  const card = { ...original, status: "open", versions: [first] };
  card.back = {
    ...original.back,
    candidates: original.back.candidates.map(option => isObject(option) && typeof option.key === "string"
      ? { ...option, shown: option.key === first.candidate }
      : option)
  };
  for (const key of [...REGEN_FIELDS, "archived_at", "reopened_at", "discarded"]) {
    delete card[key];
  }
  return card;
}

export function archiveCard(card, project, session, at) {
  if (project != null && (card.project !== project || card.session !== session)) {
    throw new CardConflict("指定の山札に属さないカードがあります。");
  }
  if (card.status === "open" || card.status === "regenerating") {
    throw new CardConflict("未回答または作り直し中のカードは済みにできません。");
  }
  return card.status === "archived" ? card : { ...card, status: "archived", archived_at: at };
}
