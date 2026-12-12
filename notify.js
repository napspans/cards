
import fs from "node:fs";
import { runCommand } from "./lib/process.js";

export const QUIET_SEC = 0;
export const SEND_TIMEOUT_SEC = 5;
export const DEFAULT_PUBLIC_URL = "http://127.0.0.1:8790";
export const VOICES = ["新しい山札が届きました。{pile}、{count} 枚。"];

function quoteUrl(value) {
  return encodeURIComponent(value).replace(/[!'()*]/g, char =>
    "%" + char.charCodeAt(0).toString(16).toUpperCase()
  );
}

function quoteShell(value) {
  if (!value) {
    return "''";
  }
  if (!/[^A-Za-z0-9_@%+=:,./-]/.test(value)) {
    return value;
  }
  return "'" + value.replaceAll("'", "'\"'\"'") + "'";
}

function randomVoice(voices) {
  return voices[Math.floor(Math.random() * voices.length)];
}

export function messageFor(notice, publicUrl, { voices = VOICES, pick = randomVoice } = {}) {
  const link = publicUrl.replace(/\/+$/, "") + "/#p=" + quoteUrl(notice.project) + "&s=" + quoteUrl(notice.session);
  const fields = { pile: notice.project + " / " + notice.session, count: String(notice.count) };
  const line = pick(voices).replace(/\{(pile|count)\}/g, (_, key) => fields[key]);
  return line + "\n" + link;
}

export function commandFor(template, message) {
  const quoted = quoteShell(message);
  return template.map(part => part.replaceAll("{message_q}", () => quoted).replaceAll("{message}", () => message));
}

export function readTemplate(env) {
  const raw = env.CARDS_NOTIFY_CMD ?? "";
  if (!raw.trim()) {
    return null;
  }
  const template = JSON.parse(raw);
  if (!Array.isArray(template) || !template.every(part => typeof part === "string")) {
    throw new Error("CARDS_NOTIFY_CMD は文字列の配列で指定してください。");
  }
  return template;
}

function readVoices(path) {
  if (!path) {
    return VOICES;
  }
  const voices = JSON.parse(fs.readFileSync(path, "utf8"));
  if (!Array.isArray(voices) || !voices.length || !voices.every(voice => typeof voice === "string")) {
    throw new Error("CARDS_NOTIFY_VOICES は文字列の配列が入ったファイルで指定してください。");
  }
  return voices;
}

export async function flush(store, { env = process.env, run = runCommand, quietSec = QUIET_SEC } = {}) {
  const due = store.takeDueNotices(quietSec);
  if (!due.length) {
    return [];
  }
  let template;
  let voices;
  try {
    template = readTemplate(env);
    voices = template === null ? VOICES : readVoices(env.CARDS_NOTIFY_VOICES);
  } catch {
    return ["notice config-error"];
  }
  if (template === null) {
    return ["notice skipped " + due.length];
  }
  const publicUrl = env.CARDS_PUBLIC_URL ?? DEFAULT_PUBLIC_URL;
  const lines = [];
  for (const notice of due) {
    let sent = false;
    try {
      const message = messageFor(notice, publicUrl, { voices });
      const result = await run(commandFor(template, message), { timeout: SEND_TIMEOUT_SEC });
      sent = result.code === 0;
    } catch {
      sent = false;
    }
    lines.push("notice " + (sent ? "sent" : "gave-up") + " " + notice.count);
  }
  return lines;
}
