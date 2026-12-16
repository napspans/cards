# 설치 안내

[English](INSTALL.en.md) | [日本語](INSTALL.ja.md) | [简体中文](INSTALL.zh-CN.md) | 한국어

세 가지 방식으로 실행할 수 있습니다. 어느 방식이든 축제 준비 카드 10장으로 구성된 예시 카드 묶음으로 먼저 사용해 볼 수 있습니다.

## 1. Node.js로 실행

### npx로 한 줄에 실행

Node.js 20 이상이 필요합니다. 저장소를 내려받지 않고 실행할 수 있습니다.

```sh
npx -p github:napspans/cards cards --data-dir ./data sample
npx -p github:napspans/cards cards-server 127.0.0.1:8790 ./data
```

- `cards`는 카드를 넣고 가져오는 CLI이고, `cards-server`는 페이지 서버입니다.
- 카드 저장 위치(`./data`)는 매번 지정하세요. 생략하면 npx의 임시 폴더에 저장됩니다.
- `cards --data-dir ./data sample`로 예시 카드 묶음을 넣습니다.

### 저장소를 내려받아 실행

Node.js 20 이상이 필요합니다. 외부 패키지는 사용하지 않으며, `npm install`은 테스트를 실행할 때만 필요합니다.

```sh
git clone https://github.com/napspans/cards.git
cd cards
node cards.js sample sample/ko.json
node server.js 127.0.0.1:8790 ./data
```

브라우저에서 `http://127.0.0.1:8790`을 엽니다.

- 첫 번째 인수는 수신 주소이고, 두 번째는 카드 데이터 디렉터리입니다. 생략하면 환경 변수 `CARDS_LISTEN`(기본값 `127.0.0.1:8790`)과 `CARDS_DATA_DIR`을 사용합니다.
- `node cards.js shelve --project P --session S`로 카드 묶음을 보관하고 `node cards.js unshelve --project P --session S`로 복원합니다. `node cards.js piles --json`으로 보관 시각을 확인할 수 있습니다.
- DLC를 추가하려면 `node cards.js add wood`를 실행합니다. `tokyo-pixel`과 `super-dopagaki`도 같은 방식으로 추가합니다. 설치된 DLC는 `node cards.js packs`로 확인하고, `node cards.js remove <이름>`으로 제거합니다.
- 휴대전화에서 열려면 같은 LAN의 IP 주소에서 연결을 수신하거나, Cloudflare Tunnel과 Cloudflare Access 같은 서비스를 사용해 본인만 열 수 있게 설정합니다. Cards에는 자체 로그인 기능이 없습니다.

### 다시 만들기 사용

반려 또는 ‘방향은 맞아요’로 답한 카드의 다음 버전을 만들려면 다시 만들기 작업 프로세스를 함께 실행합니다.

```sh
node regen.js --regen claude-cli --data-dir ./data
```

- `claude-cli`를 쓰려면 서버에 Claude Code를 설치하고 로그인합니다. Claude Code 구독을 사용해 `claude -p`로 카드를 다시 만듭니다.
- `api`는 Claude API를 직접 호출합니다. 환경 변수 `ANTHROPIC_API_KEY`가 필요하며, API 사용 요금은 별도로 청구됩니다.
- `none`(기본값)은 카드를 다시 만들지 않고 답변만 기록합니다.

## 2. Docker로 실행

`compose.example.yaml`을 예시로 사용합니다.

```sh
git clone https://github.com/napspans/cards.git
cd cards
docker compose -f compose.example.yaml up -d cards-full
```

- `cards-full`은 모든 DLC가 들어 있는 이미지입니다. `127.0.0.1:8790`에서 엽니다.
- `cards-with-mounted-packs`는 기본 이미지에 로컬 `packs/` 디렉터리를 읽기 전용으로 마운트합니다(`127.0.0.1:8791`).
- 카드는 `/data`에 마운트된 이름 있는 볼륨에 저장됩니다.
- 이미지에는 서버만 들어 있으며, 카드 입력에 쓰는 `cards.js`는 포함되지 않습니다. 카드를 넣으려면 이름 있는 볼륨 대신 로컬 디렉터리를 `/data`에 마운트하고, 로컬에서 `node cards.js --data-dir <해당 디렉터리> push <파일>`을 실행합니다. `sample`은 네 언어의 예시 카드 묶음을 모두 불러오고, `sample sample/ko.json`은 한국어 묶음만 불러옵니다.

## 3. Claude 아티팩트로 실행

서버가 없는 사람을 위한 방식입니다. Claude 앱(iPhone 또는 PC)에서 열며, 카드는 본인만 읽고 쓸 수 있는 Claude 아티팩트 저장소에 저장됩니다.

1. Claude Code 또는 파일을 다룰 수 있는 Claude에 이 저장소와 [docs/artifact/SETUP.ko.md](../artifact/SETUP.ko.md)를 주고, 설명서에 따라 아티팩트 버전을 만들어 달라고 요청합니다.
2. 만들어진 아티팩트를 열고 ‘예시 카드 뭉치 불러오기’를 누릅니다.
3. 아티팩트를 연 뒤 소리 버튼을 누르면 소리가 켜집니다.

Claude에 [docs/guide/GUIDE.ko.md](../guide/GUIDE.ko.md)를 주어 카드를 만들게 한 뒤, SETUP의 ‘카드 추가’ 절에 따라 넣어 달라고 합니다.

## 4. Claude Code 스킬로 카드 묶음 만들기

위의 방식 중 하나로 페이지를 열 수 있게 한 뒤, Claude Code에서 다음을 입력합니다.

```
/plugin marketplace add napspans/cards
/plugin install cards@napspans
```

새 세션에서 `/cards:add 축제 노점`처럼 주제를 붙여 입력하거나 “카드로 만들어 줘”라고 부탁합니다. 주제를 붙이지 않으면 그 대화에서 결정이 필요한 항목이 카드가 됩니다.

처음 한 번만 카드를 넣을 위치를 묻고, 답을 `~/.claude/cards.json`에 저장합니다. 바꾸려면 이 파일을 수정합니다.

```json
{
  "destination": { "type": "ssh", "host": "my-server", "cards_js": "~/cards/cards.js", "data_dir": "/srv/cards/data" },
  "guide": "/home/me/my-guide.md"
}
```

| 넣을 위치 | `destination` |
|---|---|
| 이 컴퓨터의 폴더(Node.js 20 이상 필요) | `{ "type": "folder", "data_dir": "<절대 경로>" }` |
| ssh로 접속하는 서버 | 위 예시의 형식 |
| Claude 아티팩트 | `{ "type": "artifact", "url": "<링크>" }` |

`guide`는 카드 작성 규칙을 직접 정하고 싶을 때만 적습니다. 생략하면 함께 제공되는 [GUIDE](../guide/GUIDE.ko.md)를 사용합니다.
