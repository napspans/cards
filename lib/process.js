
import { spawn } from "node:child_process";

export function runCommand([command, ...args], { cwd, input, timeout, env } = {}) {
  return new Promise((resolve, reject) => {
    const options = {
      cwd, env, windowsHide: true, stdio: ["pipe", "pipe", "pipe"], killSignal: "SIGKILL"
    };
    if (timeout !== undefined) {
      options.timeout = Math.max(1, Math.min(2 ** 31 - 1, Math.ceil(timeout * 1000)));
    }
    const child = spawn(command, args, options);
    const stdout = [];
    const stderr = [];
    child.stdout.on("data", chunk => stdout.push(chunk));
    child.stderr.on("data", chunk => stderr.push(chunk));
    child.on("error", reject);
    child.stdin.on("error", error => {
      if (!["EPIPE", "ERR_STREAM_DESTROYED"].includes(error.code)) {
        reject(error);
      }
    });
    child.on("close", (code, signal) => {
      if (signal) {
        reject(new Error("コマンドが中断されました。"));
      } else {
        resolve({
          code, stdout: Buffer.concat(stdout).toString("utf8"), stderr: Buffer.concat(stderr).toString("utf8")
        });
      }
    });
    child.stdin.end(input);
  });
}
