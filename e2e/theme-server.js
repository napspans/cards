import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createCardsServer } from "../server.js";

const directory = mkdtempSync(join(tmpdir(), "cards-e2e-themes-"));
process.on("exit", function () {
  rmSync(directory, { recursive: true, force: true });
});
for (const theme of ["wood", "tokyo-pixel"]) {
  cpSync(new URL("../packs/" + theme + "/", import.meta.url), join(directory, theme), { recursive: true });
}
const server = createCardsServer(".e2e-data", undefined, directory);
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, function () { server.close(); });
}
server.listen(Number(process.env.CARDS_E2E_PORT || "8795"), "127.0.0.1");
