# 审批小能手

[English](README.md) | [日本語](README.ja.md) | 简体中文 | [한국어](README.ko.md)

审批小能手把 AI 请你确认的事项逐一变成卡片，让你在手机上滑动回答。Claude 等 AI 会把需要你决定的事项写成简短的卡片，放入卡组，你可以有空时集中处理。

- 灵感来自「ゆるコンピュータ科学ラジオ」（轻松聊计算机科学的电台）的节目「インフラは人間をどう改造したか？」（基础设施如何改变了人类？）。江崎貴裕（江崎贵裕）在节目中聊到一款通过滑动来筛选点子的应用（2026-03-08，[约 16:00](https://youtu.be/QVRmQB27I1c?t=956)）。
- 项目起因是 [StudioYebisu（惠比寿工作室）的帖子](https://x.com/studio_yebisu/status/2127037196247204347)，其中提到把确认事项拆成小卡片，在手机上批准或退回。本项目只借鉴了这个想法，代码和界面均为独立制作。

## 可以做什么

| 操作 | 含义 |
|---|---|
| 向右滑 | 批准 |
| 向左滑 | 驳回（启用重做后，AI 会生成下一版卡片） |
| 向上滑 | 方向正确（生成调整细节后的下一版） |
| 向下滑 | 暂缓 |

- 可以在卡片上留一句简短的话和一张便签。回答按滑动方向归入四个卡组，之后可以重新归类。
- 内置深色和浅色主题。可通过 DLC 添加木纹、Tokyo Pixel 和超燃特效（类似弹珠机的炫目特效和背景音乐）。
- 界面支持日语、英语、简体中文和韩语。
- 在电脑上也可以用方向键（←→↑↓）回答。

## 运行方式

有三种运行方式，具体步骤见[安装指南](docs/install/INSTALL.zh-CN.md)。

| 方式 | 适用对象 |
|---|---|
| 在自己的服务器上用 Node.js 运行 | 有安装了 Node.js 20 或更高版本的电脑或服务器 |
| 用 Docker 运行 | 有安装了 Docker 的服务器 |
| 作为 Claude Artifact 运行 | 没有服务器，通过 Claude 应用打开 |

Cards 没有内置登录功能。开放外部访问时，请在前面加上 Cloudflare Access 等访问控制服务，确保只有你能打开。

## 让 AI 创建卡片

- 卡片编写规则见 [docs/guide/GUIDE.zh-CN.md](docs/guide/GUIDE.zh-CN.md)。把这个文件交给 AI，它就会按规则创建卡片并加入卡组。
- 要让 AI 准备 Artifact 版，请把 [docs/artifact/SETUP.zh-CN.md](docs/artifact/SETUP.zh-CN.md) 交给它。
- 向服务器版添加卡片用 `node cards.js push <文件>`，读取回答用 `node cards.js pull --project <名称> --session <名称>`。

重做功能会在收到「驳回」或「方向正确」的回答时生成下一版，默认关闭。服务器版通过 Claude Code 的 `claude -p` 或 Claude API 运行，Artifact 版则使用 Claude 的 Artifact 功能。

## 许可证

[MIT](LICENSE)。DLC 字体遵循各自目录下 `fonts/` 中的 SIL Open Font License 1.1。
