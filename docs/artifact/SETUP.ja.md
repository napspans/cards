# カーズのアーティファクト版を用意する

[English](SETUP.en.md) | 日本語 | [简体中文](SETUP.zh-CN.md) | [한국어](SETUP.ko.md)

## 作る

1. カーズのソースを用意し、ルートで `node build-artifact.js` を実行する。
2. `publish_files` で、新しいアーティファクトに `dist/artifact/` の**中身をすべて**載せる。ディレクトリ構成を保ち、入口を `index.html` にする。
3. 同じアーティファクトに対し、`declare_capabilities` で次を宣言する。DB の読み書きは持ち主だけに許可する。

   ```json
   {
     "db": { "rules": [{ "path": "", "read": "owner", "write": "owner" }] },
     "sample": {},
     "user": {}
   }
   ```

4. 持ち主として開き、「見本の山札を入れる」を押す。同梱の `sample/ja.json`・`sample/en.json`・`sample/zh-CN.json`・`sample/ko.json` から 4 言語の山札が入る。
5. 持ち主が通常のカードで作り直しを使いたい場合は、設定の「作り直しの出口」で「アーティファクト(sample)」を選ぶ。初回の呼び出しでは許可の画面が出る。見本の山札では決まった次の版を表示する。

## カードを足す

山札の入力 JSON に `project`、`session`、`origin: { "sibling": "<作成者名>" }`、`cards` を入れる。各カードの表は `front`、裏は `back` に書く。次のコードで、初版や未回答の状態を含む保存用の操作に変換する。入力 JSON のファイル名は読み替える。

まず `db_get` で `config/shelf` を読み、文書の本文だけを JSON で次のコードの標準入力に渡す。文書がないときだけ `{"piles":[]}` を渡す。読み取りに失敗したら中止する。同じカテゴリの山札がアーカイブ済みなら、元の名前に ` 2`、` 3` と付け、最初に空いているかホームにある名前を使う。

```js
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { cardsFromBatch } from "./lib/cards.js";
import { timestamp } from "./lib/card-views.js";
import { sessionForPush, validateShelf } from "./lib/shelf.js";

const shelf = validateShelf(JSON.parse(readFileSync(0, "utf8")));
const batch = JSON.parse(readFileSync("batch.json", "utf8"));
const session = sessionForPush(shelf, batch.project, batch.session);
const destination = { ...batch, session };
const at = timestamp();
const operations = cardsFromBatch(destination, at).map(function ({ id, ...data }) {
  return { op: "set", path: "cards/" + (id ?? "c-" + randomUUID()), data };
});
console.log(JSON.stringify(operations, null, 2));
```

`db_write` に渡す 1 件の形は `{ "op": "set", "path": "cards/<id>", "data": { ... } }`。本文の `data` には `project`、`session`、`origin`、`order`、`back`、`status`、`versions` など、`cardsFromBatch` が組み立てた内容をそのまま使う。ID はパスだけに入れる。

- 新しいカードだけを足す。入力で ID を指定したときは、同じ ID が操作の中や DB に無いことを確かめる。既存のカードはページが書き換える。
- 1 回の `db_write` は 50 件まで。まとめて書き、書いたら 2 秒あけてから次を送る。
- 新しい山札を入れた知らせは `notices/<鍵>` にまとめる。書き込みが成功してから、`lib/artifact-notices.js` の `noticeKey(destination.project, destination.session)` で鍵を求め、既存の本文を `db_get` で読む。 `appendNotice(既存の本文, destination.project, destination.session, 枚数, Date.now() / 1000)` の返り値を `db_write` で保存する。初回は既存の本文に `null` を渡す。既存の知らせを書き換えるときは、読んだ版を `ifVersion` に指定する。見本には知らせを作らない。

## 答えを読む

- `db_list` で `cards` を一覧する。
- アーカイブした山札のカードも `cards` にそのまま残る。`db_get` で `config/shelf` を読み、`piles` に同じ `project` と `session` の組があれば、`shelved_at` がアーカイブした日本時間。カードの「済み」とは別に確認する。
- `db_get` で `cards/<id>` を読む。各版の答えは `versions[].answer`、差し替え前の答えは `versions[].answer_history` に入る。付箋は答えの `note` に入る。
- `db_query` で `cards` の `project`、`session`、`status` などを絞る。作り直したカードは同じ ID の `versions` に次の版が足される。

## DLC を足す

`node build-artifact.js --with wood,tokyo-pixel,super-dopagaki` のように、載せる DLC の名前をすべて指定する。組み立て直した `dist/artifact/` の中身を同じアーティファクトに `publish_files` で載せ直す。使えるテーマと演出は設定から選べる。

## 新しい版に上げる

新しいソースで組み立て、同じアーティファクトに `publish_files` でファイルを載せ直す。DB は引き継がれる。見本を入れ直す操作は、見本の回答もリセットしたいときにだけ行う。
