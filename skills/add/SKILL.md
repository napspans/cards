---
name: add
description: Turn the decisions you need from the user into swipeable cards and put them in a Swipe-O-Matic (スワイプ承認君 / カーズ / cards) deck. Use when the user asks for cards or a deck of open questions, e.g. "カードにして", "山札にして", "山札に追加して", "cardsにして", "〇〇の設計を詰める山札を作って", "make this into cards", "add a deck about X", "做成卡片", "加入卡组", "카드로 만들어 줘", "카드 묶음에 추가해 줘". Not for collecting answers, and not for changing the cards app itself.
argument-hint: "[topic]"
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/cards.js" --data-dir *)
---

# Add a deck

Topic from the user: $ARGUMENTS

Being asked to make cards is the go-ahead: run every step through to the report without asking for confirmation in between. Talk to the user, and write the cards, in the user's language.

Plugin folder (contains `cards.js`, `lib/` and `docs/`): `${CLAUDE_PLUGIN_ROOT}`

## 1. Read the settings

Read `~/.claude/cards.json`.

```json
{
  "destination": { "type": "folder", "data_dir": "/home/me/cards/data" },
  "guide": "/home/me/my-guide.md"
}
```

`destination` is one of:

| Where the cards live | Value |
|---|---|
| A folder on this computer | `{ "type": "folder", "data_dir": "<absolute path>" }` |
| A server reached over ssh | `{ "type": "ssh", "host": "<ssh host>", "cards_js": "<path to cards.js there>", "data_dir": "<path there>" }` |
| A Claude artifact | `{ "type": "artifact", "url": "<artifact link>" }` |

`guide` is optional: the user's own card-writing rules, used in place of the bundled guide.

If the file does not exist, ask the user once which of the three they use and for the values in that row, then save the file. Do not guess a destination. Never put passwords or tokens in it.

## 2. Read the guide

Read the whole file at `guide`. Without one, read the bundled guide in the user's language: `docs/guide/GUIDE.ja.md`, `GUIDE.en.md`, `GUIDE.zh-CN.md` or `GUIDE.ko.md` in the plugin folder. The guide decides what becomes a card, how to write both sides, the JSON shape and the final checklist. Follow it over your own habits.

## 3. Find the questions

- With a topic: read the material about it (design documents, TODOs, code, notes) as well as this conversation, and list what is still undecided.
- Without a topic: collect the decisions this conversation is waiting on.

Keep only what the guide allows and what can be answered now. Hold back questions that depend on another card's answer, and mention them in the report. If nothing qualifies, say so and stop without making a deck.

## 4. Write the cards

List the existing decks with `piles` (commands in step 5; no output means there are no decks yet). If one covers the same subject, reuse its exact `project` and `session`; otherwise name a new one as the guide says.

In `origin.sibling`, put the name you go by with this user (`Claude` if they gave you none).

Write the JSON as UTF-8 to a file in your scratch or system temporary folder, never inside a repository, then go through the guide's checklist and fix what fails.

## 5. Put them in

If the requested deck is archived, cards go to the first available numbered name in that project (for example, `Trip 2`). Use the actual destination from the successful push’s stderr or the artifact script’s `destination.session`.

Push once. If a push reports an error, show it and stop; do not switch to another destination. If it is unclear whether a push went through, look at the deck before trying again, because pushing twice duplicates the cards.

**folder** (needs Node.js 20 or later)

```sh
node "${CLAUDE_PLUGIN_ROOT}/cards.js" --data-dir "<data_dir>" piles
node "${CLAUDE_PLUGIN_ROOT}/cards.js" --data-dir "<data_dir>" push "<json file>"
```

**ssh**

```sh
ssh <host> "node <cards_js> --data-dir <data_dir> piles"
ssh <host> "node <cards_js> --data-dir <data_dir> push -" < "<json file>"
```

The file must reach the server byte for byte. Windows PowerShell can corrupt non-ASCII text in a pipe, so on Windows run these from Git Bash, calling `/c/Windows/System32/OpenSSH/ssh.exe` so that the Windows ssh-agent keys are used.

**artifact** (needs the Claude artifact tools that read and write an artifact's database)

Read "Add cards" in `docs/artifact/SETUP.en.md` in the plugin folder and follow it, including the notice. Run its script from the plugin folder, because it imports from `./lib`. List the `cards` collection to see the existing decks.

## 6. Check and report

List the decks again and check the increase in unanswered cards against the number pushed in the actual destination deck. Use that same deck for the readback and report. Read one new card back and confirm that its text is intact (`pull --json --project "<project>" --session "<session>"` for folder and ssh; without `--json` only the headline is shown). Then delete the temporary file.

Tell the user the actual deck name and how many cards went in, plus any questions held back. Do not repeat the questions in the chat, and do not fetch the answers until the user asks.
