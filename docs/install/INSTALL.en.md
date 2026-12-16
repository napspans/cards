# Installation instructions

English | [日本語](INSTALL.ja.md) | [简体中文](INSTALL.zh-CN.md) | [한국어](INSTALL.ko.md)

There are three ways to run Cards. Each lets you try it with a sample deck of 10 cards about planning a festival.

## 1. Run with Node.js

### Run in one line with npx

You need Node.js 20 or later. You can run it without cloning the repository.

```sh
npx -p github:napspans/cards cards --data-dir ./data sample
npx -p github:napspans/cards cards-server 127.0.0.1:8790 ./data
```

- `cards` is the CLI for adding and retrieving cards, and `cards-server` is the page server.
- Always specify the card folder (`./data`). If you omit it, cards are stored in npx's temporary folder.
- `cards --data-dir ./data sample` loads the sample deck.

### Run from a local clone

You need Node.js 20 or later. Cards uses no external packages. You only need `npm install` to run the tests.

```sh
git clone https://github.com/napspans/cards.git
cd cards
node cards.js sample sample/en.json
node server.js 127.0.0.1:8790 ./data
```

Open `http://127.0.0.1:8790` in your browser.

- The first argument is the listen address, and the second is the card data directory. If you omit them, the server uses the environment variables `CARDS_LISTEN` (default `127.0.0.1:8790`) and `CARDS_DATA_DIR`.
- Archive a deck with `node cards.js shelve --project P --session S` and restore it with `node cards.js unshelve --project P --session S`. Run `node cards.js piles --json` to see archive times.
- Run `node cards.js add wood` to add DLC. The same command works with `tokyo-pixel` or `super-dopagaki`. List installed DLC with `node cards.js packs` and remove it with `node cards.js remove <name>`.
- To open Cards from your phone, listen on an IP address on the same LAN, or use services such as Cloudflare Tunnel and Cloudflare Access to limit access to yourself. Cards has no built-in login.

### Enable rework

Run the rework worker alongside the server to create the next version of a card when you answer Reject or Right direction.

```sh
node regen.js --regen claude-cli --data-dir ./data
```

- With `claude-cli`, install Claude Code on the server and sign in first. The worker uses `claude -p` under your Claude Code subscription.
- With `api`, the worker calls the Claude API directly. Set the `ANTHROPIC_API_KEY` environment variable. API usage is billed separately.
- With `none` (the default), Cards only records answers.

## 2. Run with Docker

Use `compose.example.yaml` as a starting point.

```sh
git clone https://github.com/napspans/cards.git
cd cards
docker compose -f compose.example.yaml up -d cards-full
```

- `cards-full` is an image with all DLC included. Open it at `127.0.0.1:8790`.
- `cards-with-mounted-packs` uses the base image with your local `packs/` directory mounted read-only (`127.0.0.1:8791`).
- Cards persist in the named volume mounted at `/data`.
- The image contains only the server. To add cards with `cards.js`, mount a local directory at `/data` in place of the volume and run `node cards.js --data-dir <that directory> push <file>` on your machine. Use `sample` to load all four sample decks, or `sample sample/en.json` to load just the English deck.

## 3. Run as a Claude artifact

This option is for people without a server. Open it in the Claude app on iPhone or PC. The cards persist in Claude's artifact storage, where only you can read and write them.

1. Give this repository and [docs/artifact/SETUP.en.md](../artifact/SETUP.en.md) to Claude Code or a version of Claude that can work with files. Ask it to build the artifact version by following the instructions.
2. Open the resulting artifact and select “Load sample deck”.
3. After opening the artifact, select the sound button to enable sound.

Give Claude [docs/guide/GUIDE.en.md](../guide/GUIDE.en.md) to create cards, then have it add them as described in “Add cards” in SETUP.

## 4. Create decks with the Claude Code skill

Once the page opens with one of the options above, run these in Claude Code.

```
/plugin marketplace add napspans/cards
/plugin install cards@napspans
```

In a new session, type `/cards:add` with a topic, such as `/cards:add festival stalls`, or ask Claude to “make this into cards”. Without a topic, the decisions that conversation is waiting on become cards.

The first time, it asks where to put the cards and saves the answer in `~/.claude/cards.json`. Edit this file to change it.

```json
{
  "destination": { "type": "ssh", "host": "my-server", "cards_js": "~/cards/cards.js", "data_dir": "/srv/cards/data" },
  "guide": "/home/me/my-guide.md"
}
```

| Where the cards go | `destination` |
|---|---|
| A folder on this computer (requires Node.js 20 or later) | `{ "type": "folder", "data_dir": "<absolute path>" }` |
| A server you reach over ssh | As in the example above |
| A Claude artifact | `{ "type": "artifact", "url": "<link>" }` |

Set `guide` only if you want your own card-writing rules. Without it, the bundled [GUIDE](../guide/GUIDE.en.md) is used.
