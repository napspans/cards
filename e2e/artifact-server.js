import fs from "node:fs";
import http from "node:http";
import { extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isInside } from "../lib/packs.js";

await import("../build-artifact.js");
if (process.exitCode) {
  process.exit(process.exitCode);
}

const root = fileURLToPath(new URL("../dist/artifact/", import.meta.url));
const prefix = "/published/cards/";
const contentTypes = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2"
};

const server = http.createServer(function (request, response) {
  const { pathname } = new URL(request.url, "http://127.0.0.1");
  try {
    if (!pathname.startsWith(prefix)) {
      throw new Error("Not found");
    }
    const file = resolve(root, decodeURIComponent(pathname.slice(prefix.length)) || "index.html");
    if (!isInside(root, file)) {
      throw new Error("Not found");
    }
    const data = fs.readFileSync(file);
    response.writeHead(200, {
      "Content-Type": contentTypes[extname(file)] ?? "application/octet-stream",
      "Cache-Control": "no-store"
    });
    response.end(data);
  } catch {
    response.writeHead(404).end();
  }
});
server.listen(Number(process.env.CARDS_ARTIFACT_E2E_PORT || "8796"), "127.0.0.1");
