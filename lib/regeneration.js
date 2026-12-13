import { isObject } from "./cards.js";

const OUTPUT_PROPERTIES = {
  title: { type: "string" },
  question: { type: "string" },
  yes_means: { type: "string" },
  premise: { type: "string" },
  reasons: { type: "array", items: { type: "string" }, maxItems: 3 },
  reject_reasons: { type: "array", items: { type: "string" }, maxItems: 3 },
  candidate: { type: "string" }
};
export const OUTPUT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: OUTPUT_PROPERTIES,
  required: Object.keys(OUTPUT_PROPERTIES)
};

function fields(object, keys) {
  return Object.fromEntries(keys.map(key => [key, Object.hasOwn(object, key) ? object[key] : ""]));
}

export function promptFor(card, decided) {
  const versions = card.versions.map(version => ({
    version: version.version,
    candidate: version.candidate,
    front: fields(version.front, ["title", "question", "yes_means", "premise", "reasons"]),
    answer: version.answer ? fields(version.answer, ["kind", "reason", "note"]) : null
  }));
  return JSON.stringify({
    mode: card.regen.mode ?? "remake",
    answer: versions.at(-1).answer,
    back: fields(card.back, ["purpose", "candidates", "rationale", "constraints", "sources"]),
    versions,
    decided
  });
}

export function failed(kind = "error") {
  return { error: kind };
}

export function resultFromOutput(output, previous, mode) {
  if (!isObject(output)) {
    return failed();
  }
  for (const [key, spec] of Object.entries(OUTPUT_PROPERTIES)) {
    const value = output[key];
    const valid = spec.type === "string" ? typeof value === "string" :
      Array.isArray(value) && value.every(item => typeof item === "string");
    if (!valid) {
      return failed();
    }
  }
  if (!output.question.trim()) {
    return failed();
  }
  const title = mode === "explain" && output.title.trim() ? output.title.trim() : previous.front.title;
  return {
    front: {
      title,
      question: output.question,
      yes_means: output.yes_means,
      premise: output.premise,
      reasons: output.reasons.slice(0, 3),
      reject_reasons: output.reject_reasons.slice(0, 3),
      detail_html: ""
    },
    candidate: mode === "explain" ? previous.candidate : output.candidate
  };
}

const SAMPLE_TEXT = {
  ja: {
    author: "見本の係",
    explain: "説明を足した版(見本)。",
    alternative: "前の案は否認されたので、別の候補を出した(見本)",
    revised: "付箋と理由に合わせて直した版(見本)",
    note: "受け取った付箋: ",
    noNote: "付箋なし"
  },
  en: {
    author: "Sample editor",
    explain: "More context for this proposal. ",
    alternative: "The previous proposal was rejected, so here’s another option",
    revised: "Updated to reflect your reason and sticky note",
    note: "Sticky note received: ",
    noNote: "No sticky note"
  },
  "zh-CN": {
    author: "示例编辑",
    explain: "补充说明。",
    alternative: "上一方案已驳回，换一个备选方案",
    revised: "已根据理由和便签修改",
    note: "收到的便签：",
    noNote: "无便签"
  },
  ko: {
    author: "예시 편집자",
    explain: "설명을 보충했어요. ",
    alternative: "이전 안이 반려되어 다른 후보를 제안했어요",
    revised: "이유와 메모를 반영해 다듬었어요",
    note: "받은 메모: ",
    noNote: "메모 없음"
  }
};

export function sampleResult(card, previous, mode) {
  const localized = Object.hasOwn(SAMPLE_TEXT, card.sample_language);
  const text = localized ? SAMPLE_TEXT[card.sample_language] : SAMPLE_TEXT.ja;
  const madeBy = text.author;
  const front = { ...previous.front };
  const candidate = previous.candidate;
  if (mode === "explain") {
    const explanation = localized
      ? [card.back.purpose, card.versions[0].front.premise].filter(Boolean).join(" ")
      : front.premise;
    front.premise = text.explain + (explanation ?? "");
    return { front, candidate, madeBy };
  }
  const answer = previous.answer;
  if (answer.kind === "no") {
    for (const option of card.back.candidates) {
      if (isObject(option) && !option.shown && typeof option.summary === "string" &&
          option.summary.trim() && typeof option.key === "string") {
        front.question = option.summary;
        front.yes_means = option.summary;
        front.reasons = [text.alternative];
        return { front, candidate: option.key, madeBy };
      }
    }
  }
  const hint = answer.note || answer.reason || text.noNote;
  front.reasons = [text.revised, text.note + hint];
  if (localized && card.back.rationale) {
    front.reasons.push(card.back.rationale);
  }
  return { front, candidate, madeBy };
}
