# 安装指南

[English](INSTALL.en.md) | [日本語](INSTALL.ja.md) | 简体中文 | [한국어](INSTALL.ko.md)

共有三种运行方式。每种方式都可以先用包含 10 张节庆筹备卡片的示例卡组体验操作。

## 1. 用 Node.js 运行

### 用 npx 一行运行

需要 Node.js 20 或更高版本。无需克隆仓库即可运行。

```sh
npx -p github:napspans/cards cards --data-dir ./data sample
npx -p github:napspans/cards cards-server 127.0.0.1:8790 ./data
```

- `cards` 是添加和读取卡片的 CLI，`cards-server` 是页面服务器。
- 每次都要指定卡片的存放位置（`./data`）。省略时会存放在 npx 的临时文件夹中。
- 用 `cards --data-dir ./data sample` 载入示例卡组。

### 克隆仓库后运行

需要 Node.js 20 或更高版本。Cards 不依赖第三方软件包，仅在运行测试时需要执行 `npm install`。

```sh
git clone https://github.com/napspans/cards.git
cd cards
node cards.js sample sample/zh-CN.json
node server.js 127.0.0.1:8790 ./data
```

在浏览器中打开 `http://127.0.0.1:8790`。

- 第一个参数是监听地址，第二个参数是卡片数据目录。省略时，服务器使用环境变量 `CARDS_LISTEN`（默认值为 `127.0.0.1:8790`）和 `CARDS_DATA_DIR`。
- 用 `node cards.js shelve --project P --session S` 归档卡组，用 `node cards.js unshelve --project P --session S` 恢复卡组。运行 `node cards.js piles --json` 可查看归档时间。
- 执行 `node cards.js add wood` 添加 DLC（`tokyo-pixel` 和 `super-dopagaki` 同理）。用 `node cards.js packs` 查看已安装的 DLC，用 `node cards.js remove <名称>` 移除。
- 要从手机打开 Cards，可以监听同一局域网内的 IP 地址，也可以使用 Cloudflare Tunnel 和 Cloudflare Access 等服务，将访问权限限制为你本人。Cards 没有内置登录功能。

### 启用重做

要在收到「驳回」或「方向正确」时生成下一版卡片，请同时运行重做进程。

```sh
node regen.js --regen claude-cli --data-dir ./data
```

- `claude-cli`：在服务器上安装 Claude Code 并登录后，通过 `claude -p` 重做卡片，使用你的 Claude Code 订阅。
- `api`：直接调用 Claude API。需要设置环境变量 `ANTHROPIC_API_KEY`，API 用量单独计费。
- `none`（默认）：只记录回答，不重做卡片。

## 2. 用 Docker 运行

以 `compose.example.yaml` 为例。

```sh
git clone https://github.com/napspans/cards.git
cd cards
docker compose -f compose.example.yaml up -d cards-full
```

- `cards-full` 镜像包含全部 DLC，访问地址为 `127.0.0.1:8790`。
- `cards-with-mounted-packs` 使用仅包含本体的镜像，并以只读方式挂载本地 `packs/` 目录（`127.0.0.1:8791`）。
- 卡片保存在挂载到 `/data` 的命名卷中。
- 镜像只包含服务器，不含用于添加卡片的 `cards.js`。添加卡片时，把本地目录挂载到 `/data` 以替代命名卷，然后在本机运行 `node cards.js --data-dir <该目录> push <文件>`。用 `sample` 载入四种语言的示例牌组，或用 `sample sample/zh-CN.json` 仅载入简体中文版。

## 3. 作为 Claude Artifact 运行

这种方式适合没有服务器的人。在 Claude 应用（iPhone 或 PC）中打开，卡片会保存在 Claude 的 Artifact 存储中，只有你可以读写。

1. 把此仓库和 [docs/artifact/SETUP.zh-CN.md](../artifact/SETUP.zh-CN.md) 交给 Claude Code 或能处理文件的 Claude，请它按照说明制作 Artifact 版。
2. 打开做好的 Artifact，点击「载入示例牌组」。
3. 打开后，点击声音按钮即可启用声音。

把 [docs/guide/GUIDE.zh-CN.md](../guide/GUIDE.zh-CN.md) 交给 Claude，让它创建卡片，再按 SETUP 的「添加卡片」一节加入。

## 4. 用 Claude Code 技能生成卡组

先用上面任一方式让页面可以打开，然后在 Claude Code 中输入以下命令。

```
/plugin marketplace add napspans/cards
/plugin install cards@napspans
```

在新会话中输入 `/cards:add` 并附上主题，例如 `/cards:add 庙会的摊位`，或者对 Claude 说“做成卡片”。不附主题时，该对话中等你决定的事项会变成卡片。

首次使用时会询问卡片放在哪里，并把回答保存到 `~/.claude/cards.json`。需要更改时请编辑此文件。

```json
{
  "destination": { "type": "ssh", "host": "my-server", "cards_js": "~/cards/cards.js", "data_dir": "/srv/cards/data" },
  "guide": "/home/me/my-guide.md"
}
```

| 存放位置 | `destination` |
|---|---|
| 本机文件夹（需要 Node.js 20 或更高版本） | `{ "type": "folder", "data_dir": "<绝对路径>" }` |
| 通过 ssh 连接的服务器 | 如上例 |
| Claude Artifact | `{ "type": "artifact", "url": "<链接>" }` |

只有想使用自己的卡片编写规则时才需要写 `guide`。省略时使用附带的 [GUIDE](../guide/GUIDE.zh-CN.md)。
