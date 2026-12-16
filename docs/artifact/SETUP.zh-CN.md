# 准备 Cards 的 Artifact 版

[English](SETUP.en.md) | [日本語](SETUP.ja.md) | 简体中文 | [한국어](SETUP.ko.md)

## 构建并发布

1. 获取 Cards 源代码，在仓库根目录运行 `node build-artifact.js`。
2. 用 `publish_files` 将 `dist/artifact/` 中的**全部内容**上传到新的 Artifact。保留目录结构，并将 `index.html` 设为入口。
3. 对同一个 Artifact 使用 `declare_capabilities` 声明以下能力。仅允许所有者读写数据库。

   ```json
   {
     "db": { "rules": [{ "path": "", "read": "owner", "write": "owner" }] },
     "sample": {},
     "user": {}
   }
   ```

4. 以所有者身份打开 Artifact，点击「载入示例牌组」。系统会从 `sample/ja.json`、`sample/en.json`、`sample/zh-CN.json` 和 `sample/ko.json` 载入四种语言的牌组。
5. 如果所有者想对普通卡片使用重做功能，在设置的「重做方式」中选择「制品（sample）」。首次调用时会弹出授权提示。示例卡组会显示预先设定的下一版。

## 添加卡片

卡组的输入 JSON 需包含 `project`、`session`、`origin: { "sibling": "<创建者姓名>" }` 和 `cards`。每张卡片的正面写在 `front` 中，背面写在 `back` 中。以下代码会将输入转换为用于保存的写入操作，其中包含初始版本和未回答状态。请换成实际使用的输入 JSON 文件名。

先用 `db_get` 读取 `config/shelf`，只把文档正文以 JSON 格式传给以下脚本的标准输入。仅当文档不存在时才传入 `{"piles":[]}`。读取失败时停止操作。如果同一分类下的卡组已归档，脚本会在原名后依次加上 ` 2`、` 3`，直到找到未使用的名称或首页已有的卡组。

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

传给 `db_write` 的单条操作格式为 `{ "op": "set", "path": "cards/<id>", "data": { ... } }`。在负载的 `data` 中原样使用 `cardsFromBatch` 生成的内容，包括 `project`、`session`、`origin`、`order`、`back`、`status` 和 `versions` 等字段。ID 只写在路径中。

- 只添加新卡片。如果输入中指定了 ID，请确认同一个 ID 没有出现在操作列表或数据库中。现有卡片由页面更新。
- 每次调用 `db_write` 最多可提交 50 条操作。分批写入，每次写入后等待 2 秒，再发送下一批。
- 将新增卡组的通知集中存放在 `notices/<键>`。写入成功后，用 `lib/artifact-notices.js` 中的 `noticeKey(destination.project, destination.session)` 取得键，再用 `db_get` 读取已有的通知内容。用 `db_write` 保存 `appendNotice(已有内容, destination.project, destination.session, 卡片数量, Date.now() / 1000)` 的返回值。首次写入时，将 `null` 作为已有内容传入。更新已有通知时，在 `ifVersion` 中指定读到的版本。示例卡组不生成通知。

## 读取回答

- 用 `db_list` 列出 `cards`。
- 已归档卡组的卡片仍保留在 `cards` 中。用 `db_get` 读取 `config/shelf`，在 `piles` 中查找 `project` 和 `session` 都匹配的记录。该记录的 `shelved_at` 是归档时间（日本时间）。卡片的 `archived` 状态需单独查看。
- 用 `db_get` 读取 `cards/<id>`。各版本的回答保存在 `versions[].answer` 中，被替换的回答保存在 `versions[].answer_history` 中。便签保存在回答的 `note` 字段中。
- 用 `db_query` 按 `project`、`session`、`status` 等字段筛选 `cards`。重做会在同一个卡片 ID 的 `versions` 中追加下一版。

## 添加 DLC

指定要包含的所有 DLC 名称，例如 `node build-artifact.js --with wood,tokyo-pixel,super-dopagaki`。重新构建后，用 `publish_files` 将 `dist/artifact/` 的内容重新上传到同一个 Artifact。可在设置中选择可用的主题和特效。

## 升级到新版本

用新版源代码构建，然后用 `publish_files` 将文件重新上传到同一个 Artifact。数据库会保留。只有在也要重置示例卡组中的回答时，才需要重新载入示例卡组。
