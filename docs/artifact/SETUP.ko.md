# Cards 아티팩트 버전 준비

[English](SETUP.en.md) | [日本語](SETUP.ja.md) | [简体中文](SETUP.zh-CN.md) | 한국어

## 빌드 및 게시

1. Cards 소스 코드를 준비하고 저장소 루트에서 `node build-artifact.js`를 실행합니다.
2. `publish_files`로 `dist/artifact/`의 **모든 내용**을 새 아티팩트에 업로드합니다. 디렉터리 구조를 유지하고 진입점을 `index.html`로 설정합니다.
3. 같은 아티팩트에 `declare_capabilities`로 다음 기능을 선언합니다. 데이터베이스 읽기와 쓰기는 소유자에게만 허용합니다.

   ```json
   {
     "db": { "rules": [{ "path": "", "read": "owner", "write": "owner" }] },
     "sample": {},
     "user": {}
   }
   ```

4. 소유자로 아티팩트를 열고 ‘예시 카드 뭉치 불러오기’를 누릅니다. `sample/ja.json`, `sample/en.json`, `sample/zh-CN.json`, `sample/ko.json`에서 네 언어의 카드 뭉치를 불러옵니다.
5. 소유자가 일반 카드에서 다시 만들기를 사용하려면 설정의 ‘다시 만들기 방식’에서 ‘아티팩트(sample)’를 선택합니다. 처음 호출할 때 권한 요청 화면이 표시됩니다. 예시 카드 묶음에는 미리 정해진 다음 버전이 표시됩니다.

## 카드 추가

카드 묶음의 입력 JSON에 `project`, `session`, `origin: { "sibling": "<작성자 이름>" }`, `cards`를 넣습니다. 각 카드의 앞면은 `front`에, 뒷면은 `back`에 작성합니다. 다음 코드는 입력을 초판과 미응답 상태가 포함된 저장용 쓰기 작업으로 변환합니다. 입력 JSON 파일 이름은 실제 이름으로 바꿉니다.

먼저 `db_get`으로 `config/shelf`를 읽고 문서 본문만 JSON으로 아래 스크립트의 표준 입력에 전달합니다. 문서가 없을 때만 `{"piles":[]}`를 전달합니다. 읽기에 실패하면 중단합니다. 같은 카테고리의 카드 묶음이 보관 중이면 원래 이름 뒤에 ` 2`, ` 3`을 차례로 붙여 사용하지 않는 이름이나 홈에 있는 묶음을 찾습니다.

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

`db_write`에 전달하는 작업 한 건의 형식은 `{ "op": "set", "path": "cards/<id>", "data": { ... } }`입니다. 본문의 `data`에는 `project`, `session`, `origin`, `order`, `back`, `status`, `versions` 등 `cardsFromBatch`가 구성한 내용을 그대로 사용합니다. ID는 경로에만 넣습니다.

- 새 카드만 추가합니다. 입력에서 ID를 지정했다면 작업 목록이나 데이터베이스에 같은 ID가 없는지 확인합니다. 기존 카드는 페이지에서 갱신합니다.
- `db_write`는 한 번에 최대 50건을 처리합니다. 묶어서 쓰고, 쓰기를 마친 뒤 2초를 기다렸다가 다음 묶음을 보냅니다.
- 새 카드 묶음을 추가했다는 알림은 `notices/<키>`에 모읍니다. 쓰기가 성공하면 `lib/artifact-notices.js`의 `noticeKey(destination.project, destination.session)`으로 키를 구하고, `db_get`으로 기존 본문을 읽습니다. `appendNotice(기존본문, destination.project, destination.session, 카드수, Date.now() / 1000)`의 반환값을 `db_write`로 저장합니다. 처음 쓸 때는 기존 본문으로 `null`을 전달합니다. 기존 알림을 갱신할 때는 읽은 버전을 `ifVersion`에 지정합니다. 예시 카드 묶음에는 알림을 만들지 않습니다.

## 답변 읽기

- `db_list`로 `cards` 목록을 조회합니다.
- 보관한 묶음의 카드도 `cards`에 그대로 남습니다. `db_get`으로 `config/shelf`를 읽고 `piles`에서 `project`와 `session`이 모두 일치하는 항목을 찾습니다. 해당 항목의 `shelved_at`이 보관 시각(일본 시간)입니다. 카드의 `archived` 상태는 별도로 확인합니다.
- `db_get`으로 `cards/<id>`를 읽습니다. 각 버전의 답변은 `versions[].answer`에, 교체되기 전 답변은 `versions[].answer_history`에 들어 있습니다. 메모는 답변의 `note` 필드에 저장됩니다.
- `db_query`로 `cards`를 `project`, `session`, `status` 등의 필드로 필터링합니다. 다시 만든 카드는 같은 ID의 `versions`에 다음 버전이 추가됩니다.

## DLC 추가

`node build-artifact.js --with wood,tokyo-pixel,super-dopagaki`처럼 포함할 DLC 이름을 모두 지정합니다. 다시 빌드한 `dist/artifact/`의 내용을 `publish_files`로 같은 아티팩트에 다시 업로드합니다. 사용할 수 있는 테마와 연출은 설정에서 선택합니다.

## 새 버전으로 업그레이드

새 소스로 빌드한 뒤 `publish_files`로 같은 아티팩트에 파일을 다시 업로드합니다. 데이터베이스는 유지됩니다. 예시 카드 묶음의 답변도 초기화할 때만 예시를 다시 불러옵니다.
