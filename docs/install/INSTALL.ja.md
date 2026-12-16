# 導入の手順

[English](INSTALL.en.md) | 日本語 | [简体中文](INSTALL.zh-CN.md) | [한국어](INSTALL.ko.md)

形は 3 つです。どれも、はじめは見本の山札(お祭りの準備の 10 枚)で手触りを試せます。

## 1. Node.js で動かす

### npx で 1 行で動かす

Node.js 20 以上が要ります。リポジトリを手元に置かずに動かせます。

```sh
npx -p github:napspans/cards cards --data-dir ./data sample
npx -p github:napspans/cards cards-server 127.0.0.1:8790 ./data
```

- `cards` はカードを入れる・取る CLI、`cards-server` はページのサーバーです。
- カードの置き場(`./data`)は毎回指定してください。省くと npx の一時フォルダに置かれます。
- 見本は `cards --data-dir ./data sample` で入ります。

### リポジトリを手元に置いて動かす

Node.js 20 以上が要ります。外のパッケージは使いません(`npm install` はテストのときだけ要ります)。

```sh
git clone https://github.com/napspans/cards.git
cd cards
node cards.js sample sample/ja.json
node server.js 127.0.0.1:8790 ./data
```

ブラウザで `http://127.0.0.1:8790` を開きます。

- 1 つ目の引数は待ち受けるアドレス、2 つ目はカードの置き場です。省くと環境変数 `CARDS_LISTEN`(既定 `127.0.0.1:8790`)と `CARDS_DATA_DIR` を使います。
- `node cards.js shelve --project P --session S` で山札をアーカイブし、`node cards.js unshelve --project P --session S` で戻します。アーカイブした時刻は `node cards.js piles --json` で見られます。
- DLC を足す: `node cards.js add wood`(`tokyo-pixel`・`super-dopagaki` も同じ)。入っている DLC は `node cards.js packs`、外すのは `node cards.js remove <名前>`。
- スマホから開くときは、同じ LAN の IP で待ち受けるか、Cloudflare Tunnel と Cloudflare Access のような仕組みで、あなただけが開けるようにしてください。カーズ自身にはログインがありません。

### 作り直しを使う

否認と「方向は合ってる」で次の版のカードを作るには、作り直し係を一緒に動かします。

```sh
node regen.js --regen claude-cli --data-dir ./data
```

- `claude-cli`: サーバーに Claude Code を入れてログインしておくと、`claude -p` で作り直します。Claude Code の契約の中で動きます。
- `api`: Claude の API を直接呼びます。環境変数 `ANTHROPIC_API_KEY` が要り、料金は別にかかります。
- `none`(既定): 作り直さず、答えを記録するだけです。

## 2. Docker で動かす

`compose.example.yaml` を見本に使います。

```sh
git clone https://github.com/napspans/cards.git
cd cards
docker compose -f compose.example.yaml up -d cards-full
```

- `cards-full` は DLC が全部入ったイメージで、`127.0.0.1:8790` で開きます。
- `cards-with-mounted-packs` は本体だけのイメージに、手元の `packs/` を読み取り専用で重ねる形です(`127.0.0.1:8791`)。
- カードは名前付きボリューム(`/data`)に残ります。
- イメージにはサーバーだけが入っていて、カードを入れる `cards.js` は入っていません。カードを入れるときは、ボリュームの代わりに手元のフォルダを `/data` にマウントし、手元で `node cards.js --data-dir <そのフォルダ> push <ファイル>`(見本なら `sample` で 4 言語、`sample sample/ja.json` で日本語版だけが入ります)を流します。

## 3. Claude のアーティファクトで動かす

サーバーを持たない人向けの形です。Claude のアプリ(iPhone・PC)で開き、カードは Claude のアーティファクトの保存の機能に、あなただけが読み書きできる形で残ります。

1. Claude Code か、ファイルを扱える Claude に、このリポジトリと [docs/artifact/SETUP.ja.md](../artifact/SETUP.ja.md) を渡して「この説明書のとおりにアーティファクト版を作って」と頼みます。
2. できたアーティファクトを開き、「見本の山札を入れる」を押します。
3. 音は、開いたあとに音のボタンを押すと鳴ります。

カードは、Claude に [docs/guide/GUIDE.ja.md](../guide/GUIDE.ja.md) を渡して作らせ、SETUP の「カードを足す」の形で入れてもらいます。

## 4. Claude Code のスキルで山札を作る

1〜3 のどれかでページを開けるようにしたあと、Claude Code で次を打ちます。

```
/plugin marketplace add napspans/cards
/plugin install cards@napspans
```

新しいセッションで `/cards:add お祭りの屋台` のように話題を添えて打つか、「カードにして」と頼みます。話題を添えなければ、その会話で決めてほしいことがカードになります。

初回だけ入れ先を聞かれ、答えが `~/.claude/cards.json` に残ります。変えるときはこのファイルを直します。

```json
{
  "destination": { "type": "ssh", "host": "my-server", "cards_js": "~/cards/cards.js", "data_dir": "/srv/cards/data" },
  "guide": "/home/me/my-guide.md"
}
```

| 入れ先 | `destination` |
|---|---|
| この PC のフォルダ(Node.js 20 以上が要ります) | `{ "type": "folder", "data_dir": "<絶対パス>" }` |
| ssh で入るサーバー | 上の例の形 |
| Claude のアーティファクト | `{ "type": "artifact", "url": "<リンク>" }` |

`guide` は、カードの書き方を自分用に変えたいときだけ書きます。省くと同梱の [GUIDE](../guide/GUIDE.ja.md) を使います。
