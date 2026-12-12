
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

export function isMain(url) {
  if (!process.argv[1]) {
    return false;
  }
  return realpathSync(fileURLToPath(url)) === realpathSync(process.argv[1]);
}
