# Set up the Cards artifact

English | [日本語](SETUP.ja.md) | [简体中文](SETUP.zh-CN.md) | [한국어](SETUP.ko.md)

## Build and publish

1. Get the Cards source and run `node build-artifact.js` from the repository root.
2. Use `publish_files` to upload **all contents** of `dist/artifact/` to a new artifact. Preserve the directory structure and set `index.html` as the entry point.
3. On the same artifact, use `declare_capabilities` to declare the following capabilities. Allow only the owner to read and write the database.

   ```json
   {
     "db": { "rules": [{ "path": "", "read": "owner", "write": "owner" }] },
     "sample": {},
     "user": {}
   }
   ```

4. Open the artifact as the owner and select “Load sample deck” to add all four decks from `sample/ja.json`, `sample/en.json`, `sample/zh-CN.json`, and `sample/ko.json`.
5. If the owner wants to enable rework for regular cards, select “Artifact (sample)” under “Regeneration backend” in Settings. The first call shows a permission prompt. The sample deck displays a predefined next version.

## Add cards

Include `project`, `session`, `origin: { "sibling": "<creator name>" }`, and `cards` in the deck's input JSON. Write each card's front in `front` and its back in `back`. The following code converts the input to write operations that include the initial version and unanswered state. Substitute the name of your input JSON file.

First read `config/shelf` with `db_get` and pass just the document data as JSON on standard input to the script below. Use `{"piles":[]}` only if the document is absent. Stop if the read fails. For an archived deck in the same category, the script appends ` 2`, ` 3`, and so on to the original name until it finds an unused name or a deck on Home.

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

Each operation passed to `db_write` has the form `{ "op": "set", "path": "cards/<id>", "data": { ... } }`. Use the values that `cardsFromBatch` builds as-is in the `data` payload, including `project`, `session`, `origin`, `order`, `back`, `status`, and `versions`. Put the ID only in the path.

- Add only new cards. If the input supplies an ID, check that it does not already appear in the operations or the database. The page updates existing cards.
- Each `db_write` call accepts up to 50 operations. Write them in batches and wait two seconds after each write before sending the next one.
- Store notices for a new deck together under `notices/<key>`. After the write succeeds, get the key with `noticeKey(destination.project, destination.session)` from `lib/artifact-notices.js` and read the existing payload with `db_get`. Save the return value of `appendNotice(existingPayload, destination.project, destination.session, cardCount, Date.now() / 1000)` with `db_write`. On the first write, pass `null` as the existing payload. When updating a notice, set `ifVersion` to the version you read. Skip notices for the sample deck.

## Read answers

- List `cards` with `db_list`.
- Cards in archived decks stay in `cards`. Read `config/shelf` with `db_get` and look for the same `project` and `session` in `piles`. The matching entry's `shelved_at` gives the archive time in Japan. Check this separately from the card's `archived` status.
- Read `cards/<id>` with `db_get`. Each version's answer is in `versions[].answer`, and previous answers are in `versions[].answer_history`. A note is stored in the answer's `note` field.
- Use `db_query` to filter `cards` by `project`, `session`, `status`, or other fields. Rework appends the next version to `versions` under the same card ID.

## Add DLC

List every DLC pack to include, as in `node build-artifact.js --with wood,tokyo-pixel,super-dopagaki`. Use `publish_files` to upload the rebuilt contents of `dist/artifact/` to the same artifact. Choose available themes and effects in Settings.

## Upgrade to a new version

Build from the new source and upload the files again to the same artifact with `publish_files`. The database carries over. Reload the sample deck only if you also want to reset its answers.
