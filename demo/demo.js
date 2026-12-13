// デモ用の実行環境。アーティファクト版の画面に、端末の中だけで動く db と、
// 用意しておいた作り直しの版を返す sample を渡す。サーバーにも外の API にもつながない。
import { cardsFromBatch } from "./lib/cards.js";

const STORAGE_KEY = "cards.demo.db.v2";
const PROJECT = "見本";
const REGEN_DELAY_MS = 2500;
const SCHEMA_MARK = "\n\nJSON only. Output schema:\n";
const FALLBACK_REJECT = ["ほかの案がいい", "あとで決める"];

const data = new Map();
const subscriptions = new Set();
let ready;

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (Array.isArray(saved)) {
      saved.forEach(function ([key, value]) { data.set(key, value); });
      return true;
    }
  } catch {
    localStorage.removeItem(STORAGE_KEY);
  }
  return false;
}

function save() {
  const entries = [...data.entries()].filter(function ([key]) {
    return !key.includes("/regenClaims/");
  });
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // 端末に残せなくても、開いている間は動かす。
  }
}

async function seed() {
  const response = await fetch(new URL("./sample.json", import.meta.url));
  const batch = await response.json();
  const at = new Date().toISOString();
  cardsFromBatch({ ...batch, project: PROJECT }, at, false).forEach(function (card, index) {
    const { id, ...rest } = card;
    data.set("cards/demo-" + (index + 1), rest);
  });
  data.set("config/settings", { regen: "sample" });
  save();
}

function prepare() {
  ready ??= load() ? Promise.resolve() : seed();
  return ready;
}

const metadata = { fromCache: false, hasPendingWrites: false };

function docSnapshot(path) {
  return {
    id: path.split("/").at(-1),
    exists: data.has(path),
    data: function () { return structuredClone(data.get(path)); },
    metadata
  };
}

function collectionSnapshot(path) {
  const prefix = path + "/";
  const docs = [...data.keys()].filter(function (key) {
    return key.startsWith(prefix) && !key.slice(prefix.length).includes("/");
  }).map(docSnapshot);
  return { docs, size: docs.length, empty: docs.length === 0, metadata };
}

function notify(path) {
  const parent = path.split("/").slice(0, -1).join("/");
  for (const subscription of subscriptions) {
    if (subscription.path === parent) {
      queueMicrotask(function () { subscription.next(collectionSnapshot(parent)); });
    }
  }
}

const db = {
  doc(path) {
    return {
      async get() { return docSnapshot(path); },
      async set(value) {
        data.set(path, structuredClone(value));
        save();
        notify(path);
      },
      async delete() {
        data.delete(path);
        save();
        notify(path);
      }
    };
  },
  collection(path) {
    return {
      doc(id) { return db.doc(path + "/" + id); },
      async get() { return collectionSnapshot(path); },
      onSnapshot(next) {
        const subscription = { path, next };
        subscriptions.add(subscription);
        queueMicrotask(function () { next(collectionSnapshot(path)); });
        return function () { subscriptions.delete(subscription); };
      }
    };
  }
};

let reworks;

function loadReworks() {
  reworks ??= fetch(new URL("./reworks.json", import.meta.url)).then(function (response) {
    return response.json();
  });
  return reworks;
}

function requestFrom(prompt) {
  const end = prompt.lastIndexOf(SCHEMA_MARK);
  const start = prompt.lastIndexOf("\n\n", end - 1) + 2;
  return JSON.parse(prompt.slice(start, end));
}

function withNote(reasons, answer) {
  const received = [];
  if (answer?.reason?.trim()) {
    received.push("選んだ理由: " + answer.reason.trim());
  }
  if (answer?.note?.trim()) {
    received.push("受け取った付箋: " + answer.note.trim());
  }
  return received.concat(reasons).slice(0, 3);
}

function output(front, candidate, answer) {
  return {
    title: front.title ?? "",
    question: front.question,
    yes_means: front.yes_means ?? "",
    premise: front.premise ?? "",
    reasons: withNote(front.reasons ?? [], answer),
    reject_reasons: (front.reject_reasons ?? FALLBACK_REJECT).slice(0, 3),
    candidate
  };
}

function remake(request, prepared) {
  const { answer, versions } = request;
  const last = versions.at(-1);
  if (request.mode === "explain") {
    return {
      ...output({ ...last.front, ...prepared?.explain, reject_reasons: FALLBACK_REJECT }, last.candidate, null),
      reasons: last.front.reasons.slice(0, 3)
    };
  }
  const used = new Set(versions.map(function (version) { return version.candidate; }));
  if (answer.kind === "no") {
    const next = ["b", "c"].find(function (key) { return !used.has(key) && prepared?.[key]; });
    if (next) {
      return output(prepared[next], next, answer);
    }
    return output({
      question: "この件は次の集まりで決める",
      yes_means: "今は決めず、次の手伝いの集まりで、出た案を並べて話し合う。",
      reasons: ["3 つの案がどれも合わなかった"]
    }, "later", answer);
  }
  const refined = versions.filter(function (version) { return version.candidate === last.candidate; }).length > 1;
  const next = prepared?.[last.candidate + "2"];
  if (!refined && next) {
    return output(next, last.candidate, answer);
  }
  return output({ ...last.front, reasons: ["付箋に合わせて言い方を直した版"] }, last.candidate, answer);
}

const sampler = {
  async json(prompt) {
    const [table] = await Promise.all([
      loadReworks(),
      new Promise(function (resolve) { setTimeout(resolve, REGEN_DELAY_MS); })
    ]);
    const request = requestFrom(prompt);
    return remake(request, table[request.versions[0].front.title]);
  }
};

window.claude = {
  async use(name) {
    if (name === "db") {
      await prepare();
      return db;
    }
    if (name === "sample") {
      return sampler;
    }
    return name === "user" ? { async isOwner() { return true; } } : null;
  }
};

function label(ja, en) {
  return document.documentElement.lang.startsWith("ja") ? ja : en;
}

function addBar() {
  const bar = document.createElement("div");
  bar.className = "demo-bar";
  const text = document.createElement("span");
  text.textContent = label("デモ: 答えはこの端末の中だけに残ります", "Demo: answers stay on this device");
  const reset = document.createElement("button");
  reset.type = "button";
  reset.textContent = label("最初に戻す", "Reset");
  reset.addEventListener("click", function () {
    localStorage.removeItem(STORAGE_KEY);
    location.hash = "";
    location.reload();
  });
  bar.append(text, reset);
  document.body.append(bar);
  // 山札の画面では下のタブや理由の面と重なるので、ホームにだけ出す。
  function place() {
    bar.hidden = location.hash.includes("p=");
  }
  window.addEventListener("hashchange", place);
  place();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", addBar);
} else {
  addBar();
}
