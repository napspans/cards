#!/usr/bin/env node
import fs from "node:fs";
import http from "node:http";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CardConflict, CardError, CardNotFound, RegenUnavailable, isObject, requireText } from "./lib/cards.js";
import { isMain } from "./lib/entry.js";
import { BUILTIN_IDS, installedPacks, isInside, resolvePacksDir } from "./lib/packs.js";
import { CardStore } from "./lib/store.js";

const DEFAULT_WEB = fileURLToPath(new URL("./web", import.meta.url));
const CONTENT_TYPES = new Map([
  [".html", "text/html; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".svg", "image/svg+xml"],
  [".png", "image/png"],
  [".webp", "image/webp"],
  [".webmanifest", "application/manifest+json"],
  [".ico", "image/x-icon"],
  [".woff2", "font/woff2"]
]);
const MAX_BODY_BYTES = 64 * 1024;
const CARD_ACTION_PATH = /^\/api\/cards\/([^/]+)\/(answer|unanswer|retry)$/;
const BAD_REQUEST = "bad_request";
const NOT_FOUND = "not_found";

function publicCard(card) {
  const { discarded, versions, regen_error, ...publicFields } = card;
  return {
    ...publicFields,
    ...(regen_error ? { regen_error: { kind: regen_error.kind, at: regen_error.at } } : {}),
    versions: versions.map(version => ({
      ...version, front: { premise: "", ...version.front }
    }))
  };
}

function deviceFrom(userAgent = "") {
  return ["iPhone", "iPad", "Android"].find(device => userAgent.includes(device)) ?? "PC";
}

function send(response, status, type, body) {
  response.writeHead(status, {
    "Content-Type": type,
    "Content-Length": body.length,
    "Cache-Control": "no-store",
    Connection: "close"
  });
  response.end(body);
}

function json(response, status, value) {
  send(response, status, CONTENT_TYPES.get(".json"), Buffer.from(JSON.stringify(value)));
}

function decodePath(path) {
  return path.replace(/(?:%[0-9a-f]{2})+/gi, encoded =>
    Buffer.from(encoded.replaceAll("%", ""), "hex").toString("utf8")
  );
}

function staticFile(response, path, webDir) {
  const name = decodePath(path).replace(/^\/+/, "") || "index.html";
  if (name.split("/").includes("..") || /[\\:\0]/.test(name)) {
    json(response, 404, { error: NOT_FOUND });
    return;
  }
  let file;
  try {
    const root = fs.realpathSync(webDir);
    file = fs.realpathSync(resolve(root, name));
    if (!isInside(root, file) || !fs.statSync(file).isFile()) {
      json(response, 404, { error: NOT_FOUND });
      return;
    }
  } catch {
    json(response, 404, { error: NOT_FOUND });
    return;
  }
  const contentType = CONTENT_TYPES.get(extname(file).toLowerCase()) ?? "application/octet-stream";
  send(response, 200, contentType, fs.readFileSync(file));
}

function versionWasFloat(source) {
  const tokens = /("(?:[^"\\]|\\.)*")\s*:\s*(-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)|"(?:[^"\\]|\\.)*"|[{}\[\]]/gs;
  let depth = 0;
  let float = false;
  for (const [token, key, number] of source.matchAll(tokens)) {
    if (token === "{" || token === "[") {
      depth += 1;
    } else if (token === "}" || token === "]") {
      depth -= 1;
    } else if (depth === 1 && key && JSON.parse(key) === "version") {
      float = /[.eE]/.test(number);
    }
  }
  return float;
}

async function answerBody(request) {
  const lengths = request.headersDistinct["content-length"] ?? [];
  if (lengths.length !== 1 || request.headers["transfer-encoding"] || !/^[0-9]+$/.test(lengths[0])) {
    throw new CardError(BAD_REQUEST);
  }
  const length = Number(lengths[0]);
  if (length > MAX_BODY_BYTES) {
    throw new CardError(BAD_REQUEST);
  }
  const chunks = [];
  let payload;
  let source;
  try {
    for await (const chunk of request) {
      chunks.push(chunk);
    }
    const bytes = Buffer.concat(chunks);
    if (bytes.length !== length) {
      throw new CardError(BAD_REQUEST);
    }
    source = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
    payload = JSON.parse(source);
  } catch {
    throw new CardError(BAD_REQUEST);
  }
  if (!isObject(payload)) {
    throw new CardError(BAD_REQUEST);
  }
  if (Number.isInteger(payload.version) && versionWasFloat(source)) {
    payload.version = undefined;
  }
  return payload;
}

function requestTarget(url) {
  const target = url.replace(/[\t\r\n]/g, "").replace(/^\/{2,}/, "/").split("#", 1)[0];
  const match = /^(?:[A-Za-z][A-Za-z0-9+.-]*:)?\/\/([^/?]*)/.exec(target);
  if (match) {
    new URL("http://" + match[1]);
  }
  const route = match ? target.slice(match[0].length) : target;
  const index = route.indexOf("?");
  return index === -1 ? [route, ""] : [route.slice(0, index), route.slice(index + 1)];
}

function packFile(response, webDir, catalog, id, path) {
  if (BUILTIN_IDS.includes(id)) {
    staticFile(response, path, join(webDir, "packs", id));
    return;
  }
  if (catalog.ids.has(id)) {
    const root = join(catalog.directory, id);
    if (fs.lstatSync(root, { throwIfNoEntry: false })?.isDirectory()) {
      staticFile(response, path, root);
      return;
    }
  }
  json(response, 404, { error: NOT_FOUND });
}

function get(response, store, webDir, catalog, path, query) {
  if (path === "/api/health") {
    json(response, 200, { ok: true, regen: store.regenAlive() });
  } else if (path === "/api/piles") {
    json(response, 200, { piles: store.listPiles() });
  } else if (path === "/api/cards") {
    const params = new URLSearchParams("?" + query);
    const project = requireText(params.get("project"), "プロジェクト名");
    const session = requireText(params.get("session"), "セッション名");
    const archived = params.getAll("include_archived");
    const cards = store.listCards(project, session, archived.length === 1 && archived[0] === "1");
    json(response, 200, { cards: cards.map(publicCard) });
  } else if (path === "/api/packs") {
    json(response, 200, { packs: catalog.packs });
  } else if (decodePath(path).startsWith("/packs/")) {
    const match = /^\/packs\/([a-z0-9-]+)\/(.+)$/.exec(path);
    if (match) {
      packFile(response, webDir, catalog, match[1], match[2]);
    } else {
      json(response, 404, { error: NOT_FOUND });
    }
  } else {
    staticFile(response, path, webDir);
  }
}

async function post(request, response, store, path) {
  if (path === "/api/shelf") {
    const piles = store.setShelf(await answerBody(request));
    json(response, 200, { piles });
    return;
  }
  if (path === "/api/sample/reload") {
    const { project, session } = await answerBody(request);
    const reloaded = project === undefined && session === undefined
      ? store.resetSample().length
      : store.reloadSample(project, session);
    json(response, 200, { reloaded });
    return;
  }
  const match = CARD_ACTION_PATH.exec(path);
  if (!match) {
    json(response, 404, { error: NOT_FOUND });
    return;
  }
  const id = decodePath(match[1]);
  const regenAlive = card => store.regenAlive(card);
  let card;
  if (match[2] === "retry") {
    card = store.retryRegeneration(id, regenAlive);
  } else {
    const { version, kind, reason, note } = await answerBody(request);
    card = match[2] === "unanswer"
      ? store.unanswer(id, version)
      : store.answer(id, version, kind, { reason, note, device: deviceFrom(request.headers["user-agent"]), regenAlive });
  }
  json(response, 200, { card: publicCard(card) });
}

function requestError(response, error) {
  if (response.destroyed || response.headersSent) {
    return;
  }
  if (error instanceof CardNotFound) {
    json(response, 404, { error: NOT_FOUND });
  } else if (error instanceof RegenUnavailable) {
    json(response, 409, { error: "regen_unavailable" });
  } else if (error instanceof CardConflict) {
    json(response, 409, { error: "conflict" });
  } else if (error instanceof CardError) {
    json(response, 400, { error: BAD_REQUEST });
  } else {
    json(response, 500, { error: "internal_error" });
  }
}

function clientError(_error, socket) {
  if (!socket.writable) {
    socket.destroy();
    return;
  }
  const type = CONTENT_TYPES.get(".json");
  const body = JSON.stringify({ error: BAD_REQUEST });
  socket.end([
    "HTTP/1.1 400 Bad Request",
    "Content-Type: " + type,
    "Content-Length: " + Buffer.byteLength(body),
    "Cache-Control: no-store",
    "Connection: close",
    "",
    body
  ].join("\r\n"));
}

export function createCardsServer(dataDir, webDir = DEFAULT_WEB, packsDir = resolvePacksDir()) {
  const store = new CardStore(dataDir);
  const packs = installedPacks(packsDir);
  const catalog = { directory: packsDir, packs, ids: new Set(packs.map(function (pack) { return pack.id; })) };
  const server = http.createServer(async (request, response) => {
    let target;
    try {
      target = requestTarget(request.url);
    } catch {
      json(response, 400, { error: BAD_REQUEST });
      return;
    }
    const [path, query] = target;
    try {
      if (request.method === "GET") {
        get(response, store, webDir, catalog, path, query);
      } else if (request.method === "POST") {
        await post(request, response, store, path);
      } else {
        json(response, 404, { error: NOT_FOUND });
      }
    } catch (error) {
      requestError(response, error);
    }
  });
  server.on("clientError", clientError);
  return server;
}

function main() {
  const [, , listen = process.env.CARDS_LISTEN ?? "127.0.0.1:8790", dataDir] = process.argv;
  const separator = listen.lastIndexOf(":");
  const host = listen.slice(0, separator);
  const portText = listen.slice(separator + 1).trim();
  const port = Number(portText);
  const addressError = "CARDS_LISTENで指定されたアドレスで待ち受けできません。";
  if (separator <= 0) {
    console.error("CARDS_LISTENをホスト名:ポート番号で指定してください。");
    process.exitCode = 1;
  } else if (host.includes(":") || !/^\+?\d+$/.test(portText) || port > 65_535) {
    console.error(addressError);
    process.exitCode = 1;
  } else {
    const server = createCardsServer(dataDir);
    server.once("error", () => {
      console.error(addressError);
      process.exitCode = 1;
    });
    server.listen(port, host, () => {
      console.log(host + ":" + server.address().port + " で待ち受けています。");
    });
  }
}

if (isMain(import.meta.url)) {
  main();
}
