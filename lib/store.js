
import fs from "node:fs";
import { randomBytes, randomUUID } from "node:crypto";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  CardError, CardNotFound, CardConflict, answerCard, archiveCard,
  cardsFromBatch, completeRegeneration, failRegeneration, reloadCard, requireId, requireText,
  restoreSampleMark, retryRegeneration, stopRegeneration, unanswerCard, validId, validateAnswer, validateVersion
} from "./cards.js";
import { withWriteLock } from "./lock.js";
import { listCards, listPiles, pileDecisions, samePile, timestamp } from "./card-views.js";
import { sessionForPush, shelfRequest, shelve, unshelve, validateShelf } from "./shelf.js";
import { SAMPLE_LANGUAGES } from "./samples.js";

export { timestamp };

const DEFAULT_DATA_DIR = fileURLToPath(new URL("../data", import.meta.url));
const HEARTBEAT_MAX_AGE_MS = 20_000;
function jsonAt(path) {
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  return JSON.parse(decoder.decode(fs.readFileSync(path)));
}

function normcase(name) {
  return process.platform === "win32" ? name.toLowerCase() : name;
}

function removeFile(path) {
  fs.rmSync(path, { force: true });
}

function stageFile(dir, content) {
  const path = join(dir, ".tmp-" + randomUUID());
  try {
    fs.writeFileSync(path, content, { flag: "wx", mode: 0o600 });
  } catch (error) {
    if (error.code !== "EEXIST") {
      removeFile(path);
    }
    throw error;
  }
  return path;
}

function writeAtomic(target, dir, content, checkOwnership = () => {}) {
  const path = stageFile(dir, content);
  try {
    checkOwnership();
    fs.renameSync(path, target);
  } finally {
    removeFile(path);
  }
}

function finiteJson(key, value) {
  if (typeof value === "number" && !Number.isFinite(value)) {
    throw new TypeError("Finite numbers required");
  }
  return value;
}

function regenerationAvailable(capability, card) {
  return typeof capability === "function" ? capability(card) : capability;
}

export class CardStore {
  constructor(dataDir = process.env.CARDS_DATA_DIR || DEFAULT_DATA_DIR, {
    now = () => new Date(),
    replace = fs.renameSync
  } = {}) {
    this.dataDir = resolve(dataDir);
    this.cardsDir = join(this.dataDir, "cards");
    this.heartbeat = join(this.dataDir, "regen.heartbeat");
    this.shelfPath = join(this.dataDir, "shelf.json");
    this.noticesPath = join(this.dataDir, "notices.json");
    this.now = now;
    this.replace = replace;
  }

  regenAlive(card) {
    try {
      const modified = fs.statSync(this.heartbeat).mtimeMs;
      if (Date.now() - modified > HEARTBEAT_MAX_AGE_MS) {
        return false;
      }
      if (card?.sample === true) {
        return true;
      }
      const mode = fs.readFileSync(this.heartbeat, "utf8").split(/\r?\n/)[1];
      return mode !== "none";
    } catch (error) {
      if (error.code === "ENOENT") {
        return false;
      }
      throw error;
    }
  }

  touchHeartbeat(mode) {
    this.writing(checkOwnership => {
      const content = timestamp(this.now()) + "\n" + (mode ? mode + "\n" : "");
      writeAtomic(this.heartbeat, this.dataDir, content, checkOwnership);
    });
  }

  writing(write) {
    return withWriteLock(this.dataDir, checkOwnership => {
      fs.mkdirSync(this.cardsDir, { recursive: true });
      return write(checkOwnership);
    });
  }

  cardPath(id) {
    return join(this.cardsDir, requireId(id) + ".json");
  }

  getCard(id) {
    try {
      return restoreSampleMark(jsonAt(this.cardPath(id)));
    } catch (error) {
      if (error.code === "ENOENT") {
        throw new CardNotFound("カードが見つかりません。");
      }
      throw error;
    }
  }

  *allCards() {
    let paths;
    try {
      paths = fs.readdirSync(this.cardsDir);
    } catch (error) {
      if (error.code === "ENOENT") {
        return;
      }
      throw error;
    }
    for (const name of paths.sort()) {
      const id = name.slice(0, -5);
      if (name.endsWith(".json") && validId(id)) {
        try {
          yield this.getCard(id);
        } catch (error) {
          if (!(error instanceof CardNotFound)) {
            throw error;
          }
        }
      }
    }
  }

  stageCard(card) {
    let json;
    try {
      json = JSON.stringify(card, finiteJson, 2) + "\n";
    } catch {
      throw new CardError("カードに保存できない値が含まれています。");
    }
    return stageFile(this.cardsDir, json);
  }

  writeCards(cards, checkOwnership, { creating = false, replacing = [] } = {}) {
    const staged = [];
    const written = new Set();
    const changed = [];
    const backups = new Map();
    try {
      for (const card of replacing) {
        const target = this.cardPath(card.id);
        backups.set(normcase(target), { target, temporary: this.stageCard(card) });
      }
      for (const card of cards) {
        const target = this.cardPath(card.id);
        staged.push({ temporary: this.stageCard(card), target });
      }
      for (const { temporary, target } of staged) {
        checkOwnership();
        this.replace(temporary, target);
        written.add(normcase(target));
        changed.push(target);
      }
      for (const [key, { target }] of backups) {
        if (!written.has(key)) {
          checkOwnership();
          fs.unlinkSync(target);
          changed.push(target);
        }
      }
    } catch (error) {
      if (creating) {
        for (const target of changed) {
          checkOwnership();
          const backup = backups.get(normcase(target));
          if (backup) {
            this.replace(backup.temporary, backup.target);
          } else {
            removeFile(target);
          }
        }
      }
      throw error;
    } finally {
      for (const { temporary } of [...staged, ...backups.values()]) {
        removeFile(temporary);
      }
    }
  }

  readShelf() {
    try {
      return validateShelf(jsonAt(this.shelfPath));
    } catch (error) {
      if (error.code === "ENOENT") {
        return { piles: [] };
      }
      throw error;
    }
  }

  saveShelf({ shelf, changed }, checkOwnership) {
    if (changed.length) {
      writeAtomic(this.shelfPath, this.dataDir, JSON.stringify(shelf, null, 2) + "\n", checkOwnership);
    }
    return changed;
  }

  setShelf(input) {
    const { piles, shelved } = shelfRequest(input);
    return this.writing(checkOwnership => {
      const shelf = this.readShelf();
      const result = shelved
        ? shelve(shelf, piles, timestamp(this.now()), this.allCards())
        : unshelve(shelf, piles);
      return this.saveShelf(result, checkOwnership);
    });
  }

  addCards(batch, { notice = false } = {}) {
    return this.insertCards([batch], { notice });
  }

  insertCards(batches, { replaceSamples = false, notice = false }) {
    return this.writing(checkOwnership => {
      const at = timestamp(this.now());
      const shelf = this.readShelf();
      const cards = batches.flatMap(batch => {
        if (replaceSamples) {
          return cardsFromBatch(batch, at, true);
        }
        const session = sessionForPush(shelf, batch?.project, batch?.session);
        return cardsFromBatch({ ...batch, session }, at);
      });
      if (!replaceSamples && !cards.length) {
        return [];
      }
      const oldSample = replaceSamples ? [...this.allCards()].filter(card => card.sample === true) : [];
      const newPile = notice && !this.pileExists(cards[0].project, cards[0].session);
      const reusable = new Set(oldSample.map(card => normcase(card.id)));
      const reserved = new Set();
      for (const card of cards) {
        if (card.id === null) {
          continue;
        }
        const key = normcase(card.id);
        if (reserved.has(key) || (!reusable.has(key) && fs.existsSync(this.cardPath(card.id)))) {
          throw new CardConflict("同じIDのカードがすでにあります。");
        }
        reserved.add(key);
      }
      const prefix = "c-" + at.replaceAll(":", "").replaceAll("-", "").replace(" ", "-") + "-";
      for (const card of cards) {
        if (card.id === null) {
          card.id = this.allocateId(prefix, reserved);
        }
      }
      this.writeCards(cards, checkOwnership, { creating: true, replacing: oldSample });
      if (replaceSamples) {
        this.saveShelf(unshelve(shelf, batches), checkOwnership);
      }
      if (notice) {
        this.recordNotice(cards[0].project, cards[0].session, cards.length, newPile, checkOwnership);
      }
      return cards.map(card => card.id);
    });
  }

  allocateId(prefix, reserved) {
    for (let attempt = 0; attempt < 2 ** 16; attempt += 1) {
      const id = prefix + randomBytes(2).toString("hex");
      if (!reserved.has(id) && !fs.existsSync(this.cardPath(id))) {
        reserved.add(id);
        return id;
      }
    }
    throw new CardConflict("カードIDを割り当てられませんでした。");
  }

  resetSample(batch) {
    const batches = batch === undefined ? SAMPLE_LANGUAGES.map(language => {
      return jsonAt(new URL("../sample/" + language + ".json", import.meta.url));
    }) : [batch];
    return this.insertCards(batches, { replaceSamples: true });
  }

  listCards(project, session, includeArchived = false) {
    return listCards(this.allCards(), project, session, includeArchived);
  }

  pileExists(project, session) {
    for (const card of this.allCards()) {
      if (samePile(card, project, session)) {
        return true;
      }
    }
    return false;
  }

  readNotices() {
    try {
      const value = jsonAt(this.noticesPath);
      return Array.isArray(value) ? value : [];
    } catch (error) {
      if (error.code === "ENOENT" || error.code === "ERR_ENCODING_INVALID_ENCODED_DATA" ||
          error instanceof SyntaxError) {
        return [];
      }
      throw error;
    }
  }

  writeNotices(notices, checkOwnership) {
    writeAtomic(this.noticesPath, this.dataDir, JSON.stringify(notices, null, 2) + "\n", checkOwnership);
  }

  recordNotice(project, session, count, newPile, checkOwnership) {
    if (count < 1) {
      return;
    }
    const notices = this.readNotices();
    const existing = notices.find(notice => samePile(notice, project, session));
    const last_at = Date.now() / 1000;
    if (existing) {
      existing.count += count;
      existing.last_at = last_at;
    } else if (newPile) {
      notices.push({ project, session, count, last_at });
    } else {
      return;
    }
    this.writeNotices(notices, checkOwnership);
  }

  notePush(project, session, count, newPile) {
    if (count >= 1) {
      this.writing(checkOwnership => this.recordNotice(project, session, count, newPile, checkOwnership));
    }
  }

  takeDueNotices(quietSec) {
    return this.writing(checkOwnership => {
      const notices = this.readNotices();
      const limit = Date.now() / 1000 - quietSec;
      const due = notices.filter(notice => notice.last_at <= limit);
      if (due.length) {
        this.writeNotices(notices.filter(notice => notice.last_at > limit), checkOwnership);
      }
      return due;
    });
  }

  listRegenerating() {
    return [...this.allCards()].filter(card => card.status === "regenerating");
  }

  pileDecisions(project, session, excludeId) {
    return pileDecisions(this.allCards(), project, session, excludeId);
  }

  listPiles() {
    return listPiles(this.allCards(), this.readShelf());
  }

  answer(id, version, kind, { reason = "", note = "", device = "PC", regenAlive = false } = {}) {
    validateVersion(id, version);
    validateAnswer(kind, reason, note);
    return this.changeCard(id, original => answerCard(original, version, {
      kind, reason, note, at: timestamp(this.now()), device
    }, regenerationAvailable(regenAlive, original), randomBytes(8).toString("hex")));
  }

  unanswer(id, version) {
    validateVersion(id, version);
    return this.changeCard(id, original => unanswerCard(original, version, timestamp(this.now())));
  }

  changeCard(id, change) {
    return this.writing(checkOwnership => {
      const original = this.getCard(id);
      const card = change(original);
      if (card && card !== original) {
        this.writeCards([card], checkOwnership);
      }
      return card;
    });
  }

  finishRegeneration(id, finish) {
    return this.writing(checkOwnership => {
      let original;
      try {
        original = this.getCard(id);
      } catch (error) {
        if (error instanceof CardNotFound) {
          return false;
        }
        throw error;
      }
      const card = finish(original);
      if (!card) {
        return false;
      }
      this.writeCards([card], checkOwnership);
      return true;
    });
  }

  completeRegeneration(id, token, front, candidate, madeBy) {
    return this.finishRegeneration(id, card => completeRegeneration(
      card, token, front, candidate, madeBy, timestamp(this.now())
    ));
  }

  failRegeneration(id, token, kind, message) {
    return this.finishRegeneration(id, card => failRegeneration(
      card, token, kind, message, timestamp(this.now())
    ));
  }

  stopRegeneration(id, token) {
    return this.finishRegeneration(id, card => stopRegeneration(card, token));
  }

  retryRegeneration(id, regenAlive) {
    return this.changeCard(id, card => retryRegeneration(
      card, regenerationAvailable(regenAlive, card), timestamp(this.now()), randomBytes(8).toString("hex")
    ));
  }

  reloadSample(project, session) {
    requireText(project, "プロジェクト名");
    requireText(session, "セッション名");
    return this.writing(checkOwnership => {
      const cards = this.listCards(project, session, true).filter(card => card.sample === true);
      if (!cards.length) {
        throw new CardNotFound("見本の山札が見つかりません。");
      }
      this.writeCards(cards.map(reloadCard), checkOwnership);
      return cards.length;
    });
  }

  archive(ids, { project, session } = {}) {
    return this.writing(checkOwnership => {
      const cards = ids == null
        ? [...this.allCards()].filter(card => samePile(card, project, session) && card.status === "answered")
        : [...new Map(ids.map(id => {
          const card = this.getCard(id);
          return [card.id, card];
        })).values()];
      const at = timestamp(this.now());
      const changed = cards.map(card => archiveCard(card, project, session, at))
        .filter((card, index) => card !== cards[index]);
      this.writeCards(changed, checkOwnership);
      return changed.map(card => card.id);
    });
  }
}
