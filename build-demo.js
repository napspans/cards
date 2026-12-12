// デモのページ(dist/demo/)を組み立てる。アーティファクト版を DLC 込みで組み、
// 端末の中だけで動く実行環境(demo/demo.js)を差し込む。GitHub Pages に置くための静的ファイルになる。
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fs.realpathSync(fileURLToPath(new URL("./", import.meta.url)));
const DIST = join(ROOT, "dist");
const ARTIFACT = join(DIST, "artifact");
const TARGET = join(DIST, "demo");
const DLC = ["super-dopagaki", "tokyo-pixel", "wood"];
const DEMO_FILES = ["demo.js", "demo.css", "reworks.json"];

function build() {
  execFileSync(process.execPath, [join(ROOT, "build-artifact.js"), "--with", DLC.join(",")], { stdio: "inherit" });
  fs.rmSync(TARGET, { recursive: true, force: true });
  fs.cpSync(ARTIFACT, TARGET, { recursive: true });
  for (const name of DEMO_FILES) {
    fs.copyFileSync(join(ROOT, "demo", name), join(TARGET, name));
  }
  const indexPath = join(TARGET, "index.html");
  const html = fs.readFileSync(indexPath, "utf8");
  const appScript = '<script type="module" src="app.js"></script>';
  if (!html.includes(appScript) || !html.includes("</head>")) {
    throw new Error("index.html の形が変わっています。build-demo.js を直してください。");
  }
  const next = html
    .replace("</head>", '  <link rel="stylesheet" href="demo.css">\n</head>')
    .replace(appScript, '<script type="module" src="demo.js"></script>\n  ' + appScript);
  fs.writeFileSync(indexPath, next);
  fs.writeFileSync(join(TARGET, ".nojekyll"), "");
}

try {
  build();
  console.log("dist/demo/ を作りました。");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
