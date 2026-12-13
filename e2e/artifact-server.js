import fs from "node:fs";
import http from "node:http";
import { extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isInside } from "../lib/packs.js";

await import("../build-demo.js");
if (!process.exitCode) {
  await import("../build-artifact.js");
}
if (process.exitCode) {
  process.exit(process.exitCode);
}

const root = fileURLToPath(new URL("../dist/artifact/", import.meta.url));
const prefix = "/published/cards/";
const demoRoot = fileURLToPath(new URL("../dist/demo/", import.meta.url));
const demoPrefix = "/published/demo/";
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
    const isDemo = pathname.startsWith(demoPrefix);
    if (!isDemo && !pathname.startsWith(prefix)) {
      throw new Error("Not found");
    }
    const directory = isDemo ? demoRoot : root;
    const mount = isDemo ? demoPrefix : prefix;
    const file = resolve(directory, decodeURIComponent(pathname.slice(mount.length)) || "index.html");
    if (!isInside(directory, file)) {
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
