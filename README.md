# スワイプ承認君 / Swipe-O-Matic / 审批小能手 / 승인돌이

[日本語](#日本語) | [English](#english) | [简体中文](#简体中文) | [한국어](#한국어)

## 日本語

AI に聞かれる確認を 1 枚ずつのカードにして、スマホでスワイプして答える仕組みです。Claude などの AI が、あなたに決めてほしいことを短いカードにして山札に入れ、あなたは手が空いたときにまとめて答えます。

- 着想: ゆるコンピュータ科学ラジオ「インフラは人間をどう改造したか？」(2026-03-08)で江崎貴裕さんが話した、アイデアをスワイプして厳選するアプリの話([16:00 前後](https://youtu.be/QVRmQB27I1c?t=956))。
- デモ: [ブラウザで試す](https://napspans.github.io/cards/)(見本の山札を、インストールなしで流せます)

![スワイプ承認君の画面(ホーム、スワイプ、ウッド、Tokyo Pixel、スーパードパガキ仕様)](docs/images/screens-ja.png)

### できること

| 操作 | 意味 |
|---|---|
| 右へスワイプ | 承認 |
| 左へスワイプ | 否認(作り直しをオンにしていれば、AI が次の版のカードを作る) |
| 上へスワイプ | 方向は合ってる(細部を直した次の版を作る) |
| 下へスワイプ | 保留 |

- カードには一言と付箋を残せます。答えは 4 つの向きの山札に分かれ、あとから振り分け直せます。
- テーマはダークとライトが本体に入っています。DLC でウッド、Tokyo Pixel、スーパードパガキ仕様(パチンコのような派手な演出と BGM)を足せます。
- 画面は日本語・英語・中国語(簡体字)・韓国語に対応します。
- PC では矢印キー(←→↑↓)でも答えられます。

### 動かし方

3 つの形があります。手順は [導入の手順](docs/install/INSTALL.ja.md) にあります。

| 形 | 向いている人 |
|---|---|
| 自分のサーバーで Node.js で動かす | Node.js 20 以上が入った PC やサーバーがある |
| Docker で動かす | Docker が入ったサーバーがある |
| Claude のアーティファクトで動かす | サーバーを持っていない。Claude のアプリで開く |

カーズはログインの仕組みを持ちません。外から開けるようにするときは、Cloudflare Access のような前段の仕組みで、あなただけが開けるようにしてください。

### AI にカードを作らせる

Claude Code では、同梱のスキルを入れると、頼むだけで山札ができます。

```
/plugin marketplace add napspans/cards
/plugin install cards@napspans
```

入れたら `/cards:add 決めたい話` と打つか、「カードにして」と頼みます。初回だけ、カードを入れる場所を聞かれます。詳しくは[導入の手順](docs/install/INSTALL.ja.md#4-claude-code-のスキルで山札を作る)へ。

スキルを使わないとき:

- カードの作り方の決まり: [docs/guide/GUIDE.ja.md](docs/guide/GUIDE.ja.md)。AI にこのファイルを渡すと、そのとおりにカードを作って山札に入れます。
- アーティファクト版を AI に用意させる説明書: [docs/artifact/SETUP.ja.md](docs/artifact/SETUP.ja.md)。
- サーバー版にカードを入れる: `node cards.js push <ファイル>`、答えを取る: `node cards.js pull --project <名前> --session <名前>`。

否認と「方向は合ってる」で次の版を作る機能(作り直し)は、既定では切ってあります。サーバー版は Claude Code の `claude -p` か Claude の API、アーティファクト版は Claude のアーティファクトの機能で動きます。

### ライセンス

[MIT](LICENSE)。DLC のフォントは各フォルダの `fonts/` にあるライセンス(SIL Open Font License 1.1)に従います。



## English

Swipe-O-Matic turns each decision an AI asks you to make into a card you can swipe on your phone. An AI such as Claude puts short cards for the decisions it needs from you into a deck, and you can answer them in one sitting when you have time.

- Inspiration comes from Takahiro Ezaki's discussion of an app for narrowing down ideas by swiping, on Yurukon Computer Science Radio's “How Has Infrastructure Reshaped Humans?” (2026-03-08, [around 16:00](https://youtu.be/QVRmQB27I1c?t=956)).
- Demo: [Try it in your browser](https://napspans.github.io/cards/) (swipe the sample deck without installing anything)

![Swipe-O-Matic screens (home, swipe, Wood, Tokyo Pixel, Overdrive Effects)](docs/images/screens-en.png)

### What you can do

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

### How to run it

There are three ways to run it. See the [installation instructions](docs/install/INSTALL.en.md).

| Option | Who it's for |
|---|---|
| Run with Node.js on your own server | You have a computer or server with Node.js 20 or later |
| Run with Docker | You have a server with Docker installed |
| Run as a Claude artifact | You have no server and want to open it in the Claude app |

Cards has no built-in login. If you make it accessible remotely, put a service such as Cloudflare Access in front of it so only you can open it.

### Have an AI create cards

In Claude Code, install the bundled skill and you can get a deck just by asking.

```
/plugin marketplace add napspans/cards
/plugin install cards@napspans
```

Then type `/cards:add <what you want to decide>`, or ask Claude to “make this into cards”. The first time, it asks where your cards are kept. See the [installation instructions](docs/install/INSTALL.en.md#4-create-decks-with-the-claude-code-skill).

Without the skill:

- Card creation rules are in [docs/guide/GUIDE.en.md](docs/guide/GUIDE.en.md). Give this file to your AI and it will follow the rules to create cards and put them in a deck.
- To have an AI set up the artifact version, give it [docs/artifact/SETUP.en.md](docs/artifact/SETUP.en.md).
- To add cards to the server version, run `node cards.js push <file>`. To retrieve answers, run `node cards.js pull --project <name> --session <name>`.

Rework, which creates a new version for Reject and Right direction, is off by default. The server version uses Claude Code's `claude -p` or the Claude API. The artifact version uses Claude's artifact capabilities.

### License

[MIT](LICENSE). DLC fonts follow the SIL Open Font License 1.1 in each pack's `fonts/` directory.



## 简体中文

审批小能手把 AI 请你确认的事项逐一变成卡片，让你在手机上滑动回答。Claude 等 AI 会把需要你决定的事项写成简短的卡片，放入卡组，你可以有空时集中处理。

- 灵感来自「ゆるコンピュータ科学ラジオ」（轻松聊计算机科学的电台）的节目「インフラは人間をどう改造したか？」（基础设施如何改变了人类？）。江崎貴裕（江崎贵裕）在节目中聊到一款通过滑动来筛选点子的应用（2026-03-08，[约 16:00](https://youtu.be/QVRmQB27I1c?t=956)）。
- 演示:[在浏览器中试用](https://napspans.github.io/cards/)(无需安装即可滑动示例卡组)

![审批小能手的界面(首页、滑动、木纹、Tokyo Pixel、超燃特效)](docs/images/screens-zh-CN.png)

### 可以做什么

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

### 运行方式

有三种运行方式，具体步骤见[安装指南](docs/install/INSTALL.zh-CN.md)。

| 方式 | 适用对象 |
|---|---|
| 在自己的服务器上用 Node.js 运行 | 有安装了 Node.js 20 或更高版本的电脑或服务器 |
| 用 Docker 运行 | 有安装了 Docker 的服务器 |
| 作为 Claude Artifact 运行 | 没有服务器，通过 Claude 应用打开 |

Cards 没有内置登录功能。开放外部访问时，请在前面加上 Cloudflare Access 等访问控制服务，确保只有你能打开。

### 让 AI 创建卡片

在 Claude Code 中安装附带的技能后，只要提出请求就能生成卡组。

```
/plugin marketplace add napspans/cards
/plugin install cards@napspans
```

安装后输入 `/cards:add 想决定的事`，或者对 Claude 说“做成卡片”。首次使用时会询问卡片存放在哪里。详见[安装指南](docs/install/INSTALL.zh-CN.md#4-用-claude-code-技能生成卡组)。

不使用技能时：

- 卡片编写规则见 [docs/guide/GUIDE.zh-CN.md](docs/guide/GUIDE.zh-CN.md)。把这个文件交给 AI，它就会按规则创建卡片并加入卡组。
- 要让 AI 准备 Artifact 版，请把 [docs/artifact/SETUP.zh-CN.md](docs/artifact/SETUP.zh-CN.md) 交给它。
- 向服务器版添加卡片用 `node cards.js push <文件>`，读取回答用 `node cards.js pull --project <名称> --session <名称>`。

重做功能会在收到「驳回」或「方向正确」的回答时生成下一版，默认关闭。服务器版通过 Claude Code 的 `claude -p` 或 Claude API 运行，Artifact 版则使用 Claude 的 Artifact 功能。

### 许可证

[MIT](LICENSE)。DLC 字体遵循各自目录下 `fonts/` 中的 SIL Open Font License 1.1。



## 한국어

승인돌이는 AI가 확인을 요청하는 항목을 카드 한 장씩으로 만들어 휴대전화에서 밀어서 답할 수 있게 합니다. Claude 같은 AI가 결정이 필요한 항목을 짧은 카드로 만들어 카드 묶음에 넣으면, 시간이 날 때 한꺼번에 답할 수 있습니다.

- 아이디어는 「ゆるコンピュータ科学ラジオ」(편하게 듣는 컴퓨터 과학 라디오)의 「インフラは人間をどう改造したか？」(인프라는 인간을 어떻게 바꾸었나?) 편에서 얻었습니다. 江崎貴裕(에자키 다카히로)가 아이디어를 밀어서 추려 내는 앱을 이야기했습니다(2026-03-08, [16:00 전후](https://youtu.be/QVRmQB27I1c?t=956)).
- 데모: [브라우저에서 사용해 보기](https://napspans.github.io/cards/) (설치 없이 예시 카드 묶음을 넘겨 볼 수 있습니다)

![승인돌이 화면(홈, 스와이프, 우드, Tokyo Pixel, 초강력 연출)](docs/images/screens-ko.png)

### 할 수 있는 일

| 동작 | 의미 |
|---|---|
| 오른쪽으로 밀기 | 승인 |
| 왼쪽으로 밀기 | 반려(다시 만들기를 켜 두면 AI가 카드의 다음 버전을 만듭니다) |
| 위로 밀기 | 방향은 맞아요(세부 내용을 고쳐 다음 버전을 만듭니다) |
| 아래로 밀기 | 보류 |

- 카드에 짧은 한마디와 메모를 남길 수 있습니다. 답변은 밀어 보낸 방향에 따라 네 카드 묶음으로 나뉘며, 나중에 옮길 수 있습니다.
- 다크 테마와 라이트 테마가 기본으로 들어 있습니다. DLC로 우드, Tokyo Pixel, 초강력 연출(파친코처럼 화려한 효과와 배경 음악)을 추가할 수 있습니다.
- 화면은 일본어, 영어, 중국어 간체, 한국어를 지원합니다.
- PC에서는 방향키(←→↑↓)로도 답할 수 있습니다.

### 실행 방법

세 가지 방식으로 실행할 수 있습니다. 자세한 절차는 [설치 안내](docs/install/INSTALL.ko.md)에 있습니다.

| 방식 | 이런 경우에 적합합니다 |
|---|---|
| 자신의 서버에서 Node.js로 실행 | Node.js 20 이상이 설치된 PC나 서버가 있습니다 |
| Docker로 실행 | Docker가 설치된 서버가 있습니다 |
| Claude 아티팩트로 실행 | 서버가 없고 Claude 앱에서 열고 싶습니다 |

Cards에는 자체 로그인 기능이 없습니다. 외부에서 접속할 수 있게 하려면 Cloudflare Access 같은 서비스를 앞단에 두어 본인만 열 수 있도록 설정합니다.

### AI에게 카드 만들기 맡기기

Claude Code에서는 함께 제공되는 스킬을 설치하면 부탁만 해도 카드 묶음이 만들어집니다.

```
/plugin marketplace add napspans/cards
/plugin install cards@napspans
```

설치한 뒤 `/cards:add 정하고 싶은 내용`을 입력하거나 “카드로 만들어 줘”라고 부탁합니다. 처음 한 번만 카드를 넣을 위치를 묻습니다. 자세한 내용은 [설치 안내](docs/install/INSTALL.ko.md#4-claude-code-스킬로-카드-묶음-만들기)를 참고하세요.

스킬을 쓰지 않을 때:

- 카드 작성 규칙은 [docs/guide/GUIDE.ko.md](docs/guide/GUIDE.ko.md)에 있습니다. AI에게 이 파일을 주면 규칙에 따라 카드를 만들어 카드 묶음에 넣습니다.
- AI에게 아티팩트 버전의 준비를 맡기려면 [docs/artifact/SETUP.ko.md](docs/artifact/SETUP.ko.md)를 전달합니다.
- 서버 버전에 카드를 넣으려면 `node cards.js push <파일>`을, 답변을 가져오려면 `node cards.js pull --project <이름> --session <이름>`을 실행합니다.

반려와 ‘방향은 맞아요’에 대해 다음 버전을 만드는 다시 만들기 기능은 기본적으로 꺼져 있습니다. 서버 버전은 Claude Code의 `claude -p` 또는 Claude API를 사용하고, 아티팩트 버전은 Claude의 아티팩트 기능을 사용합니다.

### 라이선스

[MIT](LICENSE). DLC 글꼴은 각 폴더의 `fonts/`에 있는 SIL Open Font License 1.1을 따릅니다.
