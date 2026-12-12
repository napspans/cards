# Swipe-O-Matic

English | [日本語](README.ja.md) | [简体中文](README.zh-CN.md) | [한국어](README.ko.md)

Swipe-O-Matic turns each decision an AI asks you to make into a card you can swipe on your phone. An AI such as Claude puts short cards for the decisions it needs from you into a deck, and you can answer them in one sitting when you have time.

- Inspiration comes from Takahiro Ezaki's discussion of an app for narrowing down ideas by swiping, on Yurukon Computer Science Radio's “How Has Infrastructure Reshaped Humans?” (2026-03-08, [around 16:00](https://youtu.be/QVRmQB27I1c?t=956)).
- The project grew out of [a post by StudioYebisu](https://x.com/studio_yebisu/status/2127037196247204347) about breaking decisions into small cards that you can approve or send back on a phone. Only the concept came from that post. The code and visual design are independent.

## What you can do

| Action | Meaning |
|---|---|
| Swipe right | Approve |
| Swipe left | Reject (if rework is enabled, the AI creates the next version of the card) |
| Swipe up | Right direction (creates a new version with the details revised) |
| Swipe down | Hold |

- You can leave a short comment and a note on a card. Answers go into four decks by swipe direction, and you can move them later.
- Dark and light themes are built in. DLC adds Wood, Tokyo Pixel, and Overdrive Effects (pachinko-style effects and background music).
- The interface supports Japanese, English, Simplified Chinese, and Korean.
- On a computer, you can also answer with the arrow keys (←→↑↓).

## How to run it

There are three ways to run it. See the [installation instructions](docs/install/INSTALL.en.md).

| Option | Who it's for |
|---|---|
| Run with Node.js on your own server | You have a computer or server with Node.js 20 or later |
| Run with Docker | You have a server with Docker installed |
| Run as a Claude artifact | You have no server and want to open it in the Claude app |

Cards has no built-in login. If you make it accessible remotely, put a service such as Cloudflare Access in front of it so only you can open it.

## Have an AI create cards

- Card creation rules are in [docs/guide/GUIDE.en.md](docs/guide/GUIDE.en.md). Give this file to your AI and it will follow the rules to create cards and put them in a deck.
- To have an AI set up the artifact version, give it [docs/artifact/SETUP.en.md](docs/artifact/SETUP.en.md).
- To add cards to the server version, run `node cards.js push <file>`. To retrieve answers, run `node cards.js pull --project <name> --session <name>`.

Rework, which creates a new version for Reject and Right direction, is off by default. The server version uses Claude Code's `claude -p` or the Claude API. The artifact version uses Claude's artifact capabilities.

## License

[MIT](LICENSE). DLC fonts follow the SIL Open Font License 1.1 in each pack's `fonts/` directory.
