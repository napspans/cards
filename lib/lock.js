
import fs from "node:fs";
import { randomUUID } from "node:crypto";
import { join } from "node:path";

const LEASE_MS = 30_000;
const ACQUIRE_TIMEOUT_MS = 60_000;
const POLL_MS = 25;
const waitCell = new Int32Array(new SharedArrayBuffer(4));

function windowsBusy(error) {
  return process.platform === "win32" && ["EACCES", "EPERM", "EBUSY"].includes(error.code);
}

function removeMarker(path) {
  try {
    fs.unlinkSync(path);
  } catch (error) {
    if (error.code !== "ENOENT") {
      throw error;
    }
  }
}

function removeEmptyDirectory(path) {
  try {
    fs.rmdirSync(path);
  } catch (error) {
    if (!["ENOENT", "ENOTEMPTY", "EEXIST"].includes(error.code) && !windowsBusy(error)) {
      throw error;
    }
  }
}

function reapExpiredOwner(lock) {
  let owners;
  try {
    owners = fs.readdirSync(lock);
  } catch (error) {
    if (error.code === "ENOENT" || windowsBusy(error)) {
      return;
    }
    throw error;
  }
  for (const owner of owners) {
    const path = join(lock, owner);
    try {
      const stat = fs.statSync(path, { throwIfNoEntry: false });
      if (stat && Date.now() - stat.mtimeMs <= LEASE_MS) {
        return;
      }
      if (stat) {
        removeMarker(path);
      }
    } catch (error) {
      if (windowsBusy(error)) {
        return;
      }
      throw error;
    }
  }
  removeEmptyDirectory(lock);
}

export function withWriteLock(dir, write) {
  fs.mkdirSync(dir, { recursive: true });
  const lock = join(dir, ".cards-write-lock");
  const owner = randomUUID();
  const staging = fs.mkdtempSync(join(dir, ".cards-lock-"));
  const stagedOwner = join(staging, owner);
  const marker = join(lock, owner);
  const waitUntil = performance.now() + ACQUIRE_TIMEOUT_MS;
  try {
    fs.writeFileSync(stagedOwner, "");
    while (true) {
      const started = Date.now();
      fs.utimesSync(stagedOwner, started / 1000, started / 1000);
      const expires = performance.now() + LEASE_MS;
      try {
        fs.renameSync(staging, lock);
      } catch (error) {
        if (!["EEXIST", "ENOTEMPTY"].includes(error.code) && !windowsBusy(error)) {
          throw error;
        }
        reapExpiredOwner(lock);
        if (performance.now() >= waitUntil) {
          throw new Error("カードの書き込みロックを取得できませんでした。");
        }
        Atomics.wait(waitCell, 0, 0, POLL_MS);
        continue;
      }
      try {
        return write(function checkOwnership() {
          if (performance.now() >= expires || Date.now() - started >= LEASE_MS || !fs.existsSync(marker)) {
            throw new Error("カードの書き込みロックの期限が切れました。");
          }
        });
      } finally {
        removeMarker(marker);
        removeEmptyDirectory(lock);
      }
    }
  } finally {
    removeMarker(stagedOwner);
    removeEmptyDirectory(staging);
  }
}
