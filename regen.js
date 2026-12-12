
import fs from "node:fs";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";
import { isObject, SAMPLE_PROJECT } from "./lib/cards.js";
import { isMain } from "./lib/entry.js";
import { runCommand } from "./lib/process.js";
import { SYSTEM_PROMPT } from "./lib/regen-prompt.js";
import { failed, OUTPUT_SCHEMA, promptFor, resultFromOutput, sampleResult } from "./lib/regeneration.js";
import { CardStore, timestamp } from "./lib/store.js";
import { flush } from "./notify.js";

const POLL_INTERVAL_MS = 1000;
const HEARTBEAT_INTERVAL_MS = 5000;
const MAX_WORKERS = 2;
const SAMPLE_DELAY_MS = 7000;
const DEFAULT_TIMEOUT = 30;
const CLI_MODEL = "sonnet";
const API_MODEL = "claude-sonnet-5-5";
const API_URL = "https://api.anthropic.com/v1/messages";
const API_MAX_TOKENS = 2048;
const TOOL_NAME = "next_card";
const ERROR_MESSAGES = {
  usage: "利用上限のため、今は作り直せません。",
  error: "作り直せませんでした。"
};

function cliCommand(command, model, system) {
  const extension = command.toLowerCase();
  let prefix;
  if (/\.(?:c|m)?js$/.test(extension)) {
    prefix = [process.execPath, resolve(command)];
  } else if (extension.endsWith(".py")) {
    prefix = [process.platform === "win32" ? "python" : "python3", resolve(command)];
  } else {
    const executable = isAbsolute(command) || dirname(command) !== "." || /^[.][/\\]/.test(command)
      ? resolve(command) : command;
    prefix = [executable];
  }
  return [
    ...prefix, "-p", "--model", model, "--tools", "", "--no-session-persistence",
    "--output-format", "json", "--json-schema", JSON.stringify(OUTPUT_SCHEMA), "--system-prompt", system
  ];
}

async function cliResult(prompt, previous, mode, { command, timeout, run }) {
  const cwd = fs.mkdtempSync(join(tmpdir(), "cards-regen-"));
  try {
    const process = await run(command, { cwd, input: prompt, timeout });
    const envelope = JSON.parse(process.stdout);
    if (!isObject(envelope)) {
      return failed();
    }
    const error = envelope.api_error_status === 429 ||
      (typeof envelope.result === "string" && envelope.result.toLowerCase().includes("limit")) ? "usage" : "error";
    if (process.code !== 0 || envelope.is_error) {
      return failed(error);
    }
    const result = resultFromOutput(envelope.structured_output, previous, mode);
    return result.error ? failed(error) : result;
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true });
  }
}

async function apiResult(prompt, previous, mode, { fetch, model, system, key, timeout }) {
  if (!key) {
    return failed();
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.min(2 ** 31 - 1, timeout * 1000));
  try {
    const response = await fetch(API_URL, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "anthropic-version": "2023-06-01",
        "x-api-key": key
      },
      body: JSON.stringify({
        model,
        max_tokens: API_MAX_TOKENS,
        system,
        messages: [{ role: "user", content: prompt }],
        tools: [{ name: TOOL_NAME, input_schema: OUTPUT_SCHEMA }],
        tool_choice: { type: "tool", name: TOOL_NAME }
      }),
      signal: controller.signal,
      redirect: "error"
    });
    if (response.status === 429 || response.status === 529) {
      return failed("usage");
    }
    if (!response.ok) {
      return failed();
    }
    const envelope = await response.json();
    if (!Array.isArray(envelope?.content)) {
      return failed();
    }
    const toolCalls = envelope.content.filter(block => block?.type === "tool_use");
    if (toolCalls.length !== 1 || toolCalls[0].name !== TOOL_NAME) {
      return failed();
    }
    return resultFromOutput(toolCalls[0].input, previous, mode);
  } finally {
    clearTimeout(timer);
  }
}

export function systemPrompt(env) {
  if (env.CARDS_REGEN_PROMPT) {
    return fs.readFileSync(env.CARDS_REGEN_PROMPT, "utf8");
  }
  const owner = env.CARDS_OWNER_NAME;
  if (!owner) {
    return SYSTEM_PROMPT;
  }
  const [first, ...rest] = SYSTEM_PROMPT.split("持ち主");
  return first + "持ち主(" + owner + ")" + rest.join(owner);
}

export function regenerationOptions({
  backend = "none", claude = "claude", model = backend === "api" ? API_MODEL : CLI_MODEL,
  timeout = DEFAULT_TIMEOUT, env = process.env, fetch = globalThis.fetch, run = runCommand,
  waitForSample = () => sleep(SAMPLE_DELAY_MS), log = console.log
} = {}) {
  const system = systemPrompt(env);
  return {
    backend, model, timeout, fetch, run, waitForSample, log, env, system,
    key: env.ANTHROPIC_API_KEY,
    command: backend === "claude-cli" ? cliCommand(claude, model, system) : undefined
  };
}

export async function regenerate(store, card, options) {
  const started = performance.now();
  const { id, regen: { token, mode = "remake" } } = card;
  const previous = card.versions.at(-1);
  if (card.project !== SAMPLE_PROJECT && options.backend === "none") {
    store.stopRegeneration(id, token);
    return;
  }
  let error;
  let outcome;
  try {
    let result;
    let madeBy;
    if (card.project === SAMPLE_PROJECT) {
      await options.waitForSample();
      result = sampleResult(card, previous, mode);
      madeBy = "見本の係";
    } else {
      const prompt = promptFor(card, store.pileDecisions(card.project, card.session, card.id));
      if (options.backend === "api") {
        result = await apiResult(prompt, previous, mode, options);
        madeBy = "Claude API (" + options.model + ")";
      } else {
        result = await cliResult(prompt, previous, mode, options);
        madeBy = "claude -p (" + options.model + ")";
      }
    }
    error = result.error;
    if (!error) {
      const saved = store.completeRegeneration(id, token, result.front, result.candidate, madeBy);
      outcome = saved ? "ok" : "stale";
    }
  } catch {
    error = "error";
  }
  if (error) {
    try {
      const saved = store.failRegeneration(id, token, error, ERROR_MESSAGES[error]);
      outcome = saved ? error : "stale";
    } catch {
      outcome = "error";
    }
  }
  const elapsed = ((performance.now() - started) / 1000).toFixed(2);
  options.log(timestamp() + " " + id + " " + outcome + " " + elapsed);
}

async function runOnce(store, options) {
  const tokens = new Set();
  const queue = store.listRegenerating().filter(card => {
    const { token } = card.regen;
    if (tokens.has(token)) {
      return false;
    }
    tokens.add(token);
    return true;
  });
  async function drain() {
    while (queue.length) {
      await regenerate(store, queue.shift(), options);
    }
  }
  await Promise.all(Array.from({ length: MAX_WORKERS }, drain));
}

export async function runWorker(store, options, { once = false, signal } = {}) {
  store.touchHeartbeat(options.backend);
  if (once) {
    await runOnce(store, options);
    return;
  }

  const heartbeat = setInterval(() => {
    try {
      store.touchHeartbeat(options.backend);
    } catch {
      return;
    }
  }, HEARTBEAT_INTERVAL_MS);
  const pending = new Map();
  try {
    while (!signal?.aborted) {
      for (const card of store.listRegenerating()) {
        if (pending.size === MAX_WORKERS) {
          break;
        }
        const { token } = card.regen;
        if (!pending.has(token)) {
          const task = regenerate(store, card, options)
            .catch(() => options.log(timestamp() + " " + card.id + " error"))
            .finally(() => pending.delete(token));
          pending.set(token, task);
        }
      }
      for (const line of await flush(store, { env: options.env, run: options.run })) {
        options.log(timestamp() + " " + line);
      }
      await sleep(POLL_INTERVAL_MS, undefined, { signal });
    }
  } catch (error) {
    if (!signal?.aborted || error.name !== "AbortError") {
      throw error;
    }
  } finally {
    clearInterval(heartbeat);
    await Promise.all(pending.values());
  }
}

const WORKER_USAGE = "usage: regen.js [-h] [--data-dir DATA_DIR] [--claude CLAUDE] [--model MODEL]" +
  "\n                [--timeout TIMEOUT] [--once] [--regen {none,claude-cli,api}]";

async function main(argv) {
  let values;
  try {
    ({ values } = parseArgs({
      args: argv,
      options: {
        "data-dir": { type: "string" },
        claude: { type: "string" },
        model: { type: "string" },
        timeout: { type: "string" },
        once: { type: "boolean" },
        regen: { type: "string", default: "none" },
        help: { type: "boolean", short: "h" }
      }
    }));
    if (values.help) {
      console.log(WORKER_USAGE + "\n\noptions:\n  -h, --help           show this help message and exit" +
        "\n  --data-dir DATA_DIR\n  --claude CLAUDE\n  --model MODEL\n  --timeout TIMEOUT" +
        "\n  --once\n  --regen {none,claude-cli,api}");
      return;
    }
    const timeout = Number(values.timeout ?? DEFAULT_TIMEOUT);
    if (!Number.isFinite(timeout) || timeout <= 0) {
      throw new Error("--timeout には正の秒数を指定してください。");
    }
    if (!["none", "claude-cli", "api"].includes(values.regen)) {
      throw new Error("--regen は none、claude-cli、api のいずれかを指定してください。");
    }
    const options = regenerationOptions({
      backend: values.regen, claude: values.claude, model: values.model, timeout
    });
    const controller = new AbortController();
    const stop = () => controller.abort();
    process.once("SIGINT", stop);
    try {
      await runWorker(new CardStore(values["data-dir"]), options, { once: values.once, signal: controller.signal });
    } catch {
      console.error("作り直し係の処理を完了できませんでした。");
      process.exitCode = 1;
    } finally {
      process.off("SIGINT", stop);
    }
  } catch (error) {
    console.error(WORKER_USAGE + "\nregen.js: error: " + error.message);
    process.exitCode = 2;
  }
}

if (isMain(import.meta.url)) {
  await main(process.argv.slice(2));
}
