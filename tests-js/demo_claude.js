
import fs from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { isObject } from "../lib/cards.js";

const request = JSON.parse(fs.readFileSync(0, "utf8"));
await sleep(Number(process.env.DEMO_CLAUDE_SECONDS ?? "4") * 1000);
if (process.env.DEMO_CLAUDE_FAIL) {
  console.log(JSON.stringify({
    type: "result", is_error: true, api_error_status: null, result: "demo failure"
  }));
  process.exitCode = 1;
} else {
  const { answer } = request;
  const last = request.versions.at(-1);
  const option = request.back.candidates.find(candidate => isObject(candidate) && !candidate.shown);
  const front = last.front;
  const hint = answer.note || answer.reason || "付箋なし";
  const output = { title: front.title, premise: front.premise ?? "" };
  if (answer.kind === "no" && option) {
    Object.assign(output, {
      question: option.summary, yes_means: option.summary,
      reasons: ["前の案は否認されたので、別の候補を出した(見本)"],
      reject_reasons: ["これも違う", "前提が違う", "あとで決める"], candidate: option.key
    });
  } else {
    Object.assign(output, {
      question: front.question, yes_means: front.yes_means,
      reasons: ["付箋と理由に合わせて直した版(見本)", "受け取った付箋: " + hint],
      reject_reasons: ["まだ違う", "前提が違う", "あとで決める"], candidate: last.candidate
    });
  }
  console.log(JSON.stringify({
    type: "result", subtype: "success", is_error: false, api_error_status: null,
    result: "", structured_output: output
  }));
}
