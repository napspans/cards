
import fs from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const call = {
  argv: process.argv.slice(2),
  stdin: fs.readFileSync(0, "utf8"),
  cwd: process.cwd(),
  cwd_entries: fs.readdirSync(".").sort()
};
fs.appendFileSync(process.env.FAKE_CLAUDE_LOG, JSON.stringify(call) + "\n");

const mode = process.env.FAKE_CLAUDE_MODE;
if (mode === "slow") {
  await sleep(10_000);
}
if (mode === "badjson") {
  console.log("JSONでない出力");
} else {
  const envelope = {
    type: "result", subtype: "success", is_error: false, api_error_status: null, result: ""
  };
  if (mode === "error" || mode === "usage") {
    envelope.subtype = "error";
    envelope.is_error = true;
    if (mode === "usage") {
      envelope.api_error_status = 429;
    }
  } else {
    envelope.structured_output = {
      title: "", question: "次の案で進める", yes_means: "別案を使う",
      premise: mode === "empty-premise" ? "" : "説明を追加する。",
      reasons: ["理由一", "理由二", "理由三", "理由四"],
      reject_reasons: ["別案", "前提", "後で", "他"],
      candidate: "b"
    };
  }
  console.log(JSON.stringify(envelope));
  process.exitCode = Number(mode === "error");
}
