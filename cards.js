#!/usr/bin/env node
import fs from "node:fs";
import { CardError, MAX_EXPLANATIONS, MAX_REGENERATIONS, regenerationMode, requireText } from "./lib/cards.js";
import { isMain } from "./lib/entry.js";
import { addPack, installedPacks, removePack, resolvePacksDir } from "./lib/packs.js";
import { CardStore } from "./lib/store.js";

const ANSWER_LABELS = new Map([
  ["yes", "承認"], ["direction", "方向は合ってる"], ["no", "否認"],
  ["hold", "保留"], [null, "未回答"]
]);
const STATUS_LABELS = {
  regenerating: "作り直し中", failed: "作り直しに失敗", archived: "済み"
};
const REGEN_STOP_LABELS = {
  limit: MAX_REGENERATIONS + " 回で止めた", offline: "係が動いていなかった"
};
const PILE_OPTIONS = { "--project": "text", "--session": "text" };
const PACK_COMMANDS = new Set(["add", "remove", "packs"]);
const COMMAND_OPTIONS = {
  push: {},
  sample: {},
  piles: { "--json": "flag" },
  shelve: PILE_OPTIONS,
  unshelve: PILE_OPTIONS,
  pull: { ...PILE_OPTIONS, "--json": "flag", "--include-archived": "flag" },
  archive: { ...PILE_OPTIONS, "--ids": "list" },
  add: { "--packs-dir": "text", "--from": "text", "--force": "flag" },
  remove: { "--packs-dir": "text" },
  packs: { "--packs-dir": "text" }
};
const ARG_ERROR = "コマンドと引数を確認してください。使い方は --help で表示できます。";

const HELP = {
  add: "usage: cards.js add 名前 [--from フォルダ] [--force] [--packs-dir フォルダ]",
  remove: "usage: cards.js remove 名前 [--packs-dir フォルダ]",
  packs: "usage: cards.js packs [--packs-dir フォルダ]",
  root: `usage: cards.js [-h] [--data-dir フォルダ] {push,sample,piles,pull,archive,shelve,unshelve} ...

positional arguments:
  {push,sample,piles,pull,archive,shelve,unshelve}

options:
  -h, --help            show this help message and exit
  --data-dir フォルダ`,
  push: `usage: cards.js push [-h] [--data-dir フォルダ] ファイル

positional arguments:
  ファイル

options:
  -h, --help       show this help message and exit
  --data-dir フォルダ`,
  pull: `usage: cards.js pull [-h] [--json] [--include-archived] [--data-dir フォルダ]
                     --project PROJECT --session SESSION

options:
  -h, --help          show this help message and exit
  --json
  --include-archived
  --data-dir フォルダ
  --project PROJECT
  --session SESSION`,
  archive: `usage: cards.js archive [-h] [--ids ID [ID ...]] [--data-dir フォルダ] --project
                        PROJECT --session SESSION

options:
  -h, --help         show this help message and exit
  --ids ID [ID ...]
  --data-dir フォルダ
  --project PROJECT
  --session SESSION`,
  sample: `usage: cards.js sample [-h] [--data-dir フォルダ] [ファイル]

positional arguments:
  ファイル           指定した山札だけを入れる。省くと同梱の4言語の山札を入れる。

options:
  -h, --help       show this help message and exit
  --data-dir フォルダ`,
  shelve: "usage: cards.js shelve [-h] [--data-dir フォルダ] --project PROJECT --session SESSION",
  unshelve: "usage: cards.js unshelve [-h] [--data-dir フォルダ] --project PROJECT --session SESSION",
  piles: `usage: cards.js piles [-h] [--json] [--data-dir フォルダ]

options:
  -h, --help       show this help message and exit
  --json
  --data-dir フォルダ`
};

function optionLike(value) {
  return value?.startsWith("-") && value !== "-" && !/^-(?:\d+|\d*\.\d+)$/.test(value);
}

function optionFor(arg, options) {
  const equals = arg.indexOf("=");
  const name = equals === -1 ? arg : arg.slice(0, equals);
  const inline = equals === -1 ? undefined : arg.slice(equals + 1);
  const matches = Object.keys(options).filter(key => key.startsWith(name));
  const key = Object.hasOwn(options, name) ? name : name.startsWith("--") && matches.length === 1 ? matches[0] : null;
  return { key, inline };
}

function parse(argv) {
  const values = {};
  const positionals = [];
  let command;
  let options = { "--data-dir": "text", "--help": "flag", "-h": "flag" };
  let literal = false;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (!literal && arg === "--") {
      literal = true;
      continue;
    }
    if (!literal && optionLike(arg)) {
      const { key, inline } = optionFor(arg, options);
      if (!key) {
        throw new CardError(ARG_ERROR);
      }
      const type = options[key];
      if (type === "flag") {
        if (inline !== undefined) {
          throw new CardError(ARG_ERROR);
        }
        if (key === "-h" || key === "--help") {
          return { help: HELP[command ?? "root"] };
        }
        values[key] = true;
      } else if (type === "list") {
        const list = inline === undefined ? [] : [inline];
        while (inline === undefined && index + 1 < argv.length && !optionLike(argv[index + 1])) {
          list.push(argv[++index]);
        }
        if (!list.length) {
          throw new CardError(ARG_ERROR);
        }
        values[key] = list;
      } else if (inline !== undefined) {
        values[key] = inline;
      } else if (index + 1 < argv.length && !optionLike(argv[index + 1])) {
        values[key] = argv[++index];
      } else {
        throw new CardError(ARG_ERROR);
      }
    } else if (!command) {
      if (!Object.hasOwn(COMMAND_OPTIONS, arg)) {
        throw new CardError(ARG_ERROR);
      }
      command = arg;
      options = { ...options, ...COMMAND_OPTIONS[command] };
      literal = false;
    } else {
      positionals.push(arg);
    }
  }
  const needsPositional = ["push", "add", "remove"].includes(command);
  const allowed = command === "sample" ? positionals.length <= 1 : positionals.length === Number(needsPositional);
  if (!command || !allowed ||
      (Object.hasOwn(COMMAND_OPTIONS[command], "--project") &&
       (!Object.hasOwn(values, "--project") || !Object.hasOwn(values, "--session")))) {
    throw new CardError(ARG_ERROR);
  }
  return { command, file: positionals[0], values };
}

function readBatch(file) {
  let bytes;
  try {
    bytes = fs.readFileSync(file === "-" ? 0 : file);
  } catch {
    throw new CardError("入力を読み込めませんでした。");
  }
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new CardError("入力をUTF-8のJSONで指定してください。");
  }
}

function printPiles(piles) {
  for (const pile of piles) {
    const suffix = pile.shelved_at ? " [アーカイブ " + pile.shelved_at + "]" : "";
    console.log(pile.project + " / " + pile.session + suffix);
    console.log(
      "  未回答 " + pile.open + " / 承認 " + pile.yes + " / 方向は合ってる " + pile.direction +
      " / 否認 " + pile.no + " / 保留 " + pile.hold + " / 作り直し中 " + pile.regenerating +
      " / 失敗 " + pile.failed + " / 済み " + pile.archived
    );
  }
}

function printCards(cards) {
  const groups = new Map([...ANSWER_LABELS.keys()].map(kind => [kind, []]));
  for (const card of cards) {
    const version = card.versions.at(-1);
    groups.get(version.answer?.kind ?? null).push([card, version]);
  }
  for (const [kind, label] of ANSWER_LABELS) {
    console.log("## " + label);
    for (const [card, version] of groups.get(kind)) {
      const { answer, front } = version;
      const heading = front.title ? "【" + front.title + "】" : "";
      console.log("- " + card.id + " " + heading + front.question);
      if (card.versions.length > 1) {
        console.log("  版 第 " + version.version + " 版");
      }
      const status = STATUS_LABELS[card.status];
      if (status) {
        console.log("  状態 " + status);
      }
      const regenStop = card.regen_stop === "limit" && answer && regenerationMode(answer) === "explain"
        ? "説明を " + MAX_EXPLANATIONS + " 回作り直したので止めた"
        : REGEN_STOP_LABELS[card.regen_stop];
      if (regenStop) {
        console.log("  作り直し " + regenStop);
      }
      if (answer) {
        console.log("  回答 " + answer.at + " / " + answer.device);
        console.log("  理由 " + answer.reason);
        console.log("  一言 " + answer.note);
      }
    }
  }
}

function runPackCommand(command, id, values) {
  const directory = resolvePacksDir(values["--packs-dir"]);
  if (command === "add") {
    addPack(directory, id, values["--from"], values["--force"]);
    console.log(id);
  } else if (command === "remove") {
    removePack(directory, id);
    console.log(id);
  } else {
    for (const pack of installedPacks(directory)) {
      console.log(pack.id);
    }
  }
}

function run({ command, file, values }) {
  if (PACK_COMMANDS.has(command)) {
    try {
      runPackCommand(command, file, values);
    } catch (error) {
      if (error instanceof CardError) {
        throw error;
      }
      throw new CardError("パックを操作できませんでした。フォルダと pack.json を確認してください。");
    }
    return;
  }
  const store = new CardStore(values["--data-dir"]);
  if (command === "push" || command === "sample") {
    const batch = file === undefined ? undefined : readBatch(file);
    const ids = command === "push"
      ? store.addCards(batch, { notice: true })
      : store.resetSample(batch);
    if (command === "push" && ids.length) {
      const { session } = store.getCard(ids[0]);
      if (session !== batch.session) {
        console.error("「" + batch.session + "」はアーカイブ済みのため、「" + session + "」に入れました。");
      }
    }
    for (const id of ids) {
      console.log(id);
    }
  } else if (command === "piles") {
    const piles = store.listPiles();
    if (values["--json"]) {
      console.log(JSON.stringify({ piles }, null, 2));
    } else {
      printPiles(piles);
    }
  } else {
    const project = requireText(values["--project"], "プロジェクト名");
    const session = requireText(values["--session"], "セッション名");
    if (command === "shelve" || command === "unshelve") {
      const changed = store.setShelf({ piles: [{ project, session }], shelved: command === "shelve" });
      for (const pile of changed) {
        console.log(pile.project + " / " + pile.session);
      }
    } else if (command === "pull") {
      const cards = store.listCards(project, session, values["--include-archived"]);
      if (values["--json"]) {
        console.log(JSON.stringify({ cards }, null, 2));
      } else {
        printCards(cards);
      }
    } else {
      for (const id of store.archive(values["--ids"], { project, session })) {
        console.log(id);
      }
    }
  }
}

function main(argv) {
  try {
    const args = parse(argv);
    if (args.help) {
      console.log(args.help);
    } else {
      run(args);
    }
  } catch (error) {
    console.error(error instanceof CardError ? error.message : "カードの読み書きを完了できませんでした。");
    process.exitCode = 1;
  }
}

if (isMain(import.meta.url)) {
  main(process.argv.slice(2));
}
