
import {
  CardConflict, CardError, CardNotFound, RegenUnavailable,
  answerCard, cardsFromBatch, completeRegeneration, failRegeneration, isObject,
  reloadCard, requireId, requireText, restoreSampleMark, retryRegeneration, stopRegeneration,
  unanswerCard, validateVersion
} from "../lib/cards.js";
import { listCards, listPiles, pileDecisions, publicCard, samePile, timestamp } from "../lib/card-views.js";
import { shelfRequest, shelve, unshelve, validateShelf } from "../lib/shelf.js";
import { SYSTEM_PROMPT } from "../lib/regen-prompt.js";
import { OUTPUT_SCHEMA, promptFor, resultFromOutput, sampleResult } from "../lib/regeneration.js";
import { SAMPLE_LANGUAGES, sampleCardId } from "../lib/samples.js";
import { withRegenerationClaim } from "./artifact-claim.js";

const CONNECTION_TIMEOUT_MS = 10_000;
const SHELF_PATH = "config/shelf";
const SETTINGS_PATH = "config/settings";
const CARD_ACTION = /^\/api\/cards\/([^/]+)\/(answer|unanswer|retry)$/;
const SYSTEM = SYSTEM_PROMPT;

function documentCard(doc) {
  return restoreSampleMark({ ...doc.data(), id: doc.id });
}

function readSnapshot(snapshot) {
  return snapshot.docs.map(documentCard);
}

function requireFresh(snapshot) {
  if (snapshot.metadata?.fromCache === true || snapshot.metadata?.hasPendingWrites) {
    throw Object.assign(new Error("Artifact database unavailable"), { code: "unavailable" });
  }
  return snapshot;
}

function errorCode(error) {
  if (error instanceof CardNotFound) {
    return "not_found";
  }
  if (error instanceof RegenUnavailable) {
    return "regen_unavailable";
  }
  if (error instanceof CardConflict) {
    return "conflict";
  }
  if (error instanceof CardError || error instanceof SyntaxError || error instanceof URIError ||
      error?.code === "invalid_argument") {
    return "bad_request";
  }
  if (error?.code === "unavailable") {
    return "offline";
  }
  return "internal_error";
}

async function readFile(name) {
  const response = await fetch(new URL("../" + name, import.meta.url));
  if (!response.ok) {
    throw new Error("Artifact file unavailable: " + name);
  }
  return response.json();
}

function answerBody(options) {
  if (typeof options?.body !== "string" || new TextEncoder().encode(options.body).length > 64 * 1024) {
    throw new CardError("Invalid request body");
  }
  const body = JSON.parse(options.body);
  if (!isObject(body)) {
    throw new CardError("Invalid request body");
  }
  return body;
}

function newCardId(card) {
  const id = requireId(card.id);
  if (id.length > 200) {
    throw new CardError("Invalid card ID");
  }
  return id;
}

export function createArtifactBackend(claude) {
  let db;
  const writes = new Map();
  const queued = new Set();
  let queue = Promise.resolve();
  let visibleCards;
  let resolveInitial;
  const initialCards = new Promise(function (resolve) { resolveInitial = resolve; });

  async function database() {
    db ??= Promise.resolve().then(function () { return claude.use("db"); });
    const connection = await db;
    if (!connection) {
      throw Object.assign(new Error("Artifact database unavailable"), { code: "unavailable" });
    }
    return connection;
  }

  async function freshCards(connection) {
    return readSnapshot(requireFresh(await connection.collection("cards").get()));
  }

  async function cardsForView(fresh) {
    if (fresh) {
      const previous = visibleCards;
      const cards = await freshCards(await database());
      if (previous === visibleCards) {
        visibleCards = cards;
      }
      return visibleCards;
    }
    const cards = visibleCards ?? await initialCards;
    if (!cards) {
      throw Object.assign(new Error("Artifact database unavailable"), { code: "unavailable" });
    }
    return cards;
  }

  async function readCard(doc) {
    const snapshot = requireFresh(await doc.get());
    return snapshot.exists ? documentCard(snapshot) : null;
  }

  function write(path, operation) {
    const previous = writes.get(path) ?? Promise.resolve();
    const next = previous.catch(function () {}).then(async function () {
      return operation((await database()).doc(path));
    });
    writes.set(path, next);
    return next.finally(function () {
      if (writes.get(path) === next) {
        writes.delete(path);
      }
    });
  }

  async function saveCard(doc, card) {
    const { id, ...data } = card;
    await doc.set(data);
  }

  function changeCard(id, change) {
    return write("cards/" + newCardId({ id }), async function (doc) {
      const original = await readCard(doc);
      if (!original) {
        throw new CardNotFound();
      }
      const card = change(original);
      if (card && card !== original) {
        await saveCard(doc, card);
      }
      return card;
    });
  }

  async function settings() {
    const doc = await (await database()).doc(SETTINGS_PATH).get();
    return { regen: doc.exists && doc.data().regen === "sample" ? "sample" : "none" };
  }

  async function setSettings(regen) {
    if (regen !== "none" && regen !== "sample") {
      throw new CardError("Invalid regeneration setting");
    }
    return write(SETTINGS_PATH, async function (doc) {
      const current = requireFresh(await doc.get());
      await doc.set({ ...(current.exists ? current.data() : {}), regen });
      return { regen };
    });
  }

  async function readShelf(doc) {
    const snapshot = requireFresh(await doc.get());
    return snapshot.exists ? validateShelf(snapshot.data()) : { piles: [] };
  }

  function setShelf(input) {
    const { piles, shelved } = shelfRequest(input);
    return write(SHELF_PATH, async function (doc) {
      const current = await readShelf(doc);
      const result = shelved
        ? shelve(current, piles, timestamp(), await freshCards(await database()))
        : unshelve(current, piles);
      if (result.changed.length) {
        await doc.set(result.shelf);
      }
      return { piles: result.changed };
    });
  }

  async function loadSamples() {
    return write("config/sampleReload", async function () {
      const connection = await database();
      const all = await freshCards(connection);
      const batches = await Promise.all(SAMPLE_LANGUAGES.map(language => readFile("sample/" + language + ".json")));
      const at = timestamp();
      const missing = batches.flatMap((batch, index) => {
        const existing = all.filter(card => card.sample === true && samePile(card, batch.project, batch.session));
        return cardsFromBatch(batch, at, true).filter(card => !existing.some(current =>
          current.order === card.order && current.versions[0].front.title === card.versions[0].front.title
        )).map(card => ({ ...card, id: sampleCardId(SAMPLE_LANGUAGES[index], card.order) }));
      });
      for (const card of missing) {
        await write("cards/" + card.id, async function (doc) {
          const current = await readCard(doc);
          if (current && (current.sample !== true || !samePile(current, card.project, card.session))) {
            throw new CardConflict();
          }
          if (!current) {
            await saveCard(doc, card);
          }
        });
      }
      await setShelf({ piles: batches, shelved: false });
      return { reloaded: missing.length };
    });
  }

  async function reloadSample(project, session) {
    return write("config/sampleReload", async function () {
      const all = await freshCards(await database());
      const existing = all.filter(card => card.sample === true && samePile(card, project, session));
      if (!existing.length) {
        throw new CardNotFound();
      }
      let reloaded = 0;
      for (const card of existing) {
        const changed = await changeCard(card.id, function (current) {
          return current.sample === true && samePile(current, project, session) ? reloadCard(current) : null;
        });
        reloaded += Number(Boolean(changed));
      }
      return { reloaded };
    });
  }

  async function regenerate(card) {
    const connection = await database();
    const { id, regen: { token } } = card;
    await withRegenerationClaim(connection, card, async function () {
      const current = await readCard(connection.doc("cards/" + id));
      if (current?.status !== "regenerating" || current.regen?.token !== token) {
        return;
      }
      const sampleDeck = current.sample === true;
      if (!sampleDeck && (await settings()).regen !== "sample") {
        await changeCard(id, function (latest) { return stopRegeneration(latest, token); });
        return;
      }
      const previous = current.versions.at(-1);
      const mode = current.regen.mode ?? "remake";
      let result;
      let failure = "error";
      let message = failure;
      try {
        if (sampleDeck) {
          result = sampleResult(current, previous, mode);
        } else {
          const sampler = await claude.use("sample");
          if (!sampler) {
            throw { code: "not_granted" };
          }
          const decided = pileDecisions(await freshCards(connection), current.project, current.session, id);
          const prompt = SYSTEM + "\n\n" + promptFor(current, decided) +
            "\n\nJSON only. Output schema:\n" + JSON.stringify(OUTPUT_SCHEMA);
          result = resultFromOutput(await sampler.json(prompt, { cache: false }), previous, mode);
        }
      } catch (error) {
        if (error?.code === "not_granted") {
          failure = "not_granted";
        } else if (error?.code === "rate_limited") {
          failure = "usage";
        }
        message = error?.code ?? failure;
      }
      if (result && !result.error) {
        await changeCard(id, function (latest) {
          return completeRegeneration(latest, token, result.front, result.candidate,
            sampleDeck ? result.madeBy : "Claude (sample)", timestamp());
        });
        return;
      }
      await changeCard(id, function (latest) {
        return failRegeneration(latest, token, failure, message, timestamp());
      });
    });
  }

  function schedule(card) {
    const token = card?.regen?.token;
    if (card?.status !== "regenerating" || !token || queued.has(token)) {
      return;
    }
    queued.add(token);
    queue = queue.then(function () { return regenerate(card); }).catch(function () {}).finally(function () {
      queued.delete(token);
    });
  }

  async function resumeRegeneration() {
    const connection = await database();
    for (const card of await freshCards(connection)) {
      schedule(card);
    }
  }

  async function observe(onCards, onOffline) {
    let ended = false;
    function offline() {
      onOffline(true);
      resolveInitial(null);
    }
    const timer = setTimeout(offline, CONNECTION_TIMEOUT_MS);
    function end() {
      ended = true;
      clearTimeout(timer);
      offline();
    }
    try {
      const connection = await database();
      connection.collection("config").onSnapshot(function (snapshot) {
        if (!ended && visibleCards && snapshot.metadata?.fromCache === false && !snapshot.metadata.hasPendingWrites) {
          onCards();
        }
      }, end);
      connection.collection("cards").onSnapshot(function (snapshot) {
        if (ended) {
          return;
        }
        if (snapshot.metadata?.fromCache === false) {
          visibleCards = readSnapshot(snapshot);
          resolveInitial(visibleCards);
          clearTimeout(timer);
          onOffline(false);
          onCards();
        }
      }, end);
    } catch {
      end();
    }
  }

  async function request(path, options) {
    const url = new URL(path, "https://cards.invalid");
    const method = options?.method ?? "GET";
    if (method === "GET") {
      if (url.pathname === "/api/packs") {
        return readFile("packs.json");
      }
      if (url.pathname === "/api/health") {
        return { ok: true, regen: (await settings()).regen === "sample" };
      }
      if (url.pathname === "/api/settings") {
        return settings();
      }
      if (url.pathname === "/api/piles") {
        const cards = await cardsForView(options?.fresh);
        const shelf = await readShelf((await database()).doc(SHELF_PATH));
        return { piles: listPiles(cards, shelf) };
      }
      if (url.pathname === "/api/cards") {
        const project = requireText(url.searchParams.get("project"), "project");
        const session = requireText(url.searchParams.get("session"), "session");
        const archived = url.searchParams.getAll("include_archived");
        const cards = listCards(await cardsForView(options?.fresh), project, session, archived.length === 1 && archived[0] === "1");
        return { cards: cards.map(publicCard) };
      }
    } else if (method === "POST") {
      if (url.pathname === "/api/settings") {
        return setSettings(answerBody(options).regen);
      }
      if (url.pathname === "/api/shelf") {
        return setShelf(answerBody(options));
      }
      if (url.pathname === "/api/sample/reload") {
        const { project, session } = answerBody(options);
        return project === undefined && session === undefined
          ? loadSamples()
          : reloadSample(requireText(project, "project"), requireText(session, "session"));
      }
      const match = CARD_ACTION.exec(url.pathname);
      if (match) {
        const id = decodeURIComponent(match[1]);
        const action = match[2];
        const body = action === "retry" ? {} : answerBody(options);
        if (action !== "retry") {
          validateVersion(id, body.version);
        }
        const regen = action === "unanswer" ? "none" : (await settings()).regen;
        const device = ["iPhone", "iPad", "Android"].find(function (name) {
          return navigator.userAgent.includes(name);
        }) ?? "PC";
        const card = await changeCard(id, function (original) {
          const at = timestamp();
          const enabled = original.sample === true || regen === "sample";
          if (action === "retry") {
            return retryRegeneration(original, enabled, at, crypto.randomUUID());
          }
          if (action === "unanswer") {
            return unanswerCard(original, body.version, at);
          }
          return answerCard(original, body.version, {
            kind: body.kind, reason: body.reason ?? "", note: body.note ?? "", at, device
          }, enabled, crypto.randomUUID());
        });
        schedule(card);
        return { card: publicCard(card) };
      }
    }
    throw new CardNotFound();
  }

  return {
    async api(path, options) {
      try {
        return await request(path, options);
      } catch (error) {
        throw new Error(errorCode(error), { cause: error });
      }
    },
    observe,
    resumeRegeneration
  };
}
