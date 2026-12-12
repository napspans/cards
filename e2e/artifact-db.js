export function installArtifact({ documents = {}, replies = [], connection = "ready", sound = "on" }) {
  const data = new Map(Object.entries(documents));
  const subscriptions = new Set();
  const sampleCalls = [];
  let writes = 0;
  let cardReads = 0;
  let listening = 0;
  let mode = connection;

  function freeze(value) {
    if (value && typeof value === "object") {
      Object.values(value).forEach(freeze);
      Object.freeze(value);
    }
    return value;
  }

  function metadata() {
    return { fromCache: mode === "cache", hasPendingWrites: false };
  }

  function docSnapshot(path) {
    return {
      id: path.split("/").at(-1),
      exists: data.has(path),
      data: function () { return freeze(structuredClone(data.get(path))); },
      metadata: metadata()
    };
  }

  function collectionSnapshot(path) {
    const prefix = path + "/";
    const docs = [...data.keys()].filter(function (key) {
      return key.startsWith(prefix) && !key.slice(prefix.length).includes("/");
    }).map(docSnapshot);
    return { docs, size: docs.length, empty: docs.length === 0, metadata: metadata() };
  }

  function deliver(subscription) {
    if (mode === "error") {
      subscriptions.delete(subscription);
      subscription.error({ code: "unavailable" });
    } else if (mode !== "silent") {
      subscription.next(collectionSnapshot(subscription.path));
    }
  }

  function notify(path) {
    const parent = path.split("/").slice(0, -1).join("/");
    for (const subscription of subscriptions) {
      if (parent === subscription.path) {
        queueMicrotask(function () { deliver(subscription); });
      }
    }
  }

  const db = {
    doc(path) {
      return {
        async get() { return docSnapshot(path); },
        async set(value) {
          writes += 1;
          data.set(path, structuredClone(value));
          notify(path);
        },
        async delete() {
          writes += 1;
          data.delete(path);
          notify(path);
        }
      };
    },
    collection(path) {
      return {
        doc(id) { return db.doc(path + "/" + id); },
        async get() {
          if (path === "cards") {
            cardReads += 1;
          }
          return collectionSnapshot(path);
        },
        onSnapshot(next, error) {
          const subscription = { path, next, error };
          subscriptions.add(subscription);
          listening += 1;
          queueMicrotask(function () { deliver(subscription); });
          return function () { subscriptions.delete(subscription); };
        }
      };
    }
  };
  localStorage.setItem("cards.sound", sound);
  window.claude = {
    async use(name) {
      await new Promise(function (resolve) { setTimeout(resolve, 0); });
      if (name === "db") {
        return db;
      }
      if (name === "sample") {
        return {
          async json(prompt, options) {
            const reply = replies[sampleCalls.length];
            sampleCalls.push({ prompt, options });
            if (!reply?.output) {
              throw { code: reply?.error ?? "upstream_error" };
            }
            return structuredClone(reply.output);
          }
        };
      }
      return name === "user" ? { async isOwner() { return true; } } : null;
    }
  };
  window.artifactTest = {
    read(path) { return structuredClone(data.get(path)); },
    add(path, value) { return db.doc(path).set(value); },
    cards() { return collectionSnapshot("cards").docs.map(function (doc) {
      return { ...doc.data(), id: doc.id };
    }); },
    stats() { return { writes, listening, sampleCalls, cardReads }; },
    connect(value) {
      mode = value;
      subscriptions.forEach(deliver);
    }
  };
}
