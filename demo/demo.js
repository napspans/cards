// デモ用の実行環境。アーティファクト版の画面に、端末の中だけで動く db と、
// 用意しておいた作り直しの版を返す sample を渡す。サーバーにも外の API にもつながない。
import { cardsFromBatch } from "./lib/cards.js";
import { SAMPLE_LANGUAGES, sampleCardId } from "./lib/samples.js";

const STORAGE_KEY = "cards.demo.db.v3";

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
  const batches = await Promise.all(SAMPLE_LANGUAGES.map(async function (language) {
    const response = await fetch(new URL("./sample/" + language + ".json", import.meta.url));
    if (!response.ok) {
      throw new Error("Demo sample unavailable: " + language);
    }
    return response.json();
  }));
  const at = new Date().toISOString();
  batches.forEach(function (batch, index) {
    for (const { id, ...card } of cardsFromBatch(batch, at, true)) {
      data.set("cards/" + sampleCardId(SAMPLE_LANGUAGES[index], card.order), card);
    }
  });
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

window.claude = {
  async use(name) {
    if (name === "db") {
      await prepare();
      return db;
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
