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

export function sampleResult(card, previous, mode) {
  const front = { ...previous.front };
  const candidate = previous.candidate;
  if (mode === "explain") {
    front.premise = "説明を足した版(見本)。" + (front.premise ?? "");
    return { front, candidate };
  }
  const answer = previous.answer;
  if (answer.kind === "no") {
    for (const option of card.back.candidates) {
      if (isObject(option) && !option.shown && typeof option.summary === "string" &&
          option.summary.trim() && typeof option.key === "string") {
        front.question = option.summary;
        front.yes_means = option.summary;
        front.reasons = ["前の案は否認されたので、別の候補を出した(見本)"];
        return { front, candidate: option.key };
      }
    }
  }
  const hint = answer.note || answer.reason || "付箋なし";
  front.reasons = ["付箋と理由に合わせて直した版(見本)", "受け取った付箋: " + hint];
  return { front, candidate };
}
