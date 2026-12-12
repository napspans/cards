# パックの作り方

`packs/<id>/pack.json` に UTF-8 の JSON を置き、CSS・音・フォントなどを同じフォルダに入れる。別の場所に作ったパックは `node cards.js add <id> --from <パックのフォルダ>` で写す。`node cards.js packs` で一覧を出し、`node cards.js remove <id>` で外す。DLC の置き場は `CARDS_PACKS_DIR` で変更できる。CLI では `--packs-dir` を優先し、サーバーは再起動時に一覧を読み直す。

| 項目 | 値 |
|---|---|
| `id` | 必須。フォルダ名と一致する英小文字・数字・ハイフン。本体の `dark` と `light` は予約済み |
| `kind` | 必須。テーマは `theme`、演出は `hype` |
| `names` | 必須。`ja` と `en` を含む言語ごとの表示名 |
| `scheme` | `dark` または `light` |
| `swatch` | 3 桁または 6 桁の 16 進色の配列。最初の色はブラウザーの地色にも使う |
| `css` | スタイルシートへの相対パス。テーマの規則は `[data-theme="<id>"]` の範囲に書く |
| `scene` | テーマ用の任意項目。選択時だけ読む背景モジュールへの相対パス。既定エクスポートの関数は表示を始め、表示を片付ける関数を返す |
| `effect` | 演出用の任意項目。オンのときだけ読む ES モジュールへの相対パス。既定エクスポートの関数は `{ pack, cardEvents, preferencesEvents, read, currentLanguage, sound }` を受け取り、片付ける関数を返す |
| `voices` | 音のモジュールへの相対パス、または `null`。モジュールは音名から関数への表をデフォルトでエクスポートする |
| `fonts` | 言語ごとにフォント名 `name` と相対パス `file` を指定する表 |
| `titles` | 決め文字の表。入れ子にでき、各末端は素材への相対パス |
| `titles.<word>.<theme>.<locale>` | スーパードパガキ仕様の決め文字画像への相対パス。例は `titles.clear.wood.ja`。画像が未指定か読み込めないときは言語・テーマの代替を探し、画像が無ければコードで描画する |
| パスの書き方 | フォルダの区切りは `/`。絶対パス、`.`・`..`、URL のクエリ・フラグメント・パーセント符号化は使えない |

# Creating a pack

Place a UTF-8 JSON manifest at `packs/<id>/pack.json` and keep its CSS, voices, and fonts in the same folder. Run `node cards.js add <id> --from <pack-folder>` to install from another directory, `node cards.js packs` to list installed packs, or `node cards.js remove <id>` to remove a DLC. Set `CARDS_PACKS_DIR` to change the DLC directory. The CLI gives `--packs-dir` priority. Restart the server to refresh its list.

| Field | Value |
|---|---|
| `id` | Required. Must match the folder name and contain only lowercase ASCII letters, digits, or hyphens. `dark` and `light` are reserved |
| `kind` | Required. `theme` for themes or `hype` for effects |
| `names` | Required. Localized display names, including `ja` and `en` |
| `scheme` | `dark` or `light` |
| `swatch` | Array of three- or six-digit hex colors. The first color also sets the browser theme color |
| `css` | Relative stylesheet path. Scope theme rules to `[data-theme="<id>"]` |
| `scene` | Optional theme-only relative path to a background module loaded on selection. The default export mounts the scene and returns its cleanup function |
| `effect` | Optional hype-only relative path to an ES module loaded on enable. The default export receives `{ pack, cardEvents, preferencesEvents, read, currentLanguage, sound }` and returns a cleanup function |
| `voices` | Relative path to a module that default-exports a map of sound names to functions, or `null` |
| `fonts` | Map from language tags to a font `name` and a relative `file` path |
| `titles` | Map of title artwork. Maps may nest, with a relative asset path at each leaf |
| `titles.<word>.<theme>.<locale>` | Super Dopagaki title artwork, for example `titles.clear.wood.ja`. A missing or unreadable image falls back through locale and theme variants, then to a generated title |
| Paths | Use `/` as the separator. Absolute paths, `.` and `..`, URL queries and fragments, and percent encoding are invalid |
