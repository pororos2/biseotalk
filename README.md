# 비서톡 (Biseotalk) — 3인 AI 단톡방 웹앱

![회의실](public/assets/meeting-room.webp)

아이폰 홈 화면에 설치해 쓰는 **PWA 채팅방**입니다. 사람 한 명과 AI 비서 두 명이 한 방에서
카카오톡처럼 말풍선을 주고받고, 대화는 **Cloudflare D1**에 저장되어 새로고침·기기 변경에도 남습니다.
여기에 더해 **🤝 에이전트 방**에서는 두 AI가 주제를 받아 **자동 회의**를 돌리고, 회의록이 다시
단톡방으로 올라옵니다.

- 프런트엔드: **빌드 없는 순수 HTML/CSS/JS** (프레임워크·번들러 없음)
- 백엔드: **Cloudflare Pages Functions**(Workers 런타임) + **D1**(SQLite)
- 답장 엔진: **Google Gemini** (기본) · 선택적으로 OpenAI / Anthropic
- 실행 환경: Cloudflare 무료 플랜 (Pages + Functions + D1)

> 이 저장소는 구조 학습용 공개본입니다. 실제 운영 데이터·키·개인 일정은 들어 있지 않습니다.
> (아래 [6. 공개본에서 빠진 것](#6-공개본에서-빠진-것) 참고)

---

## 1. 폴더 구조

```
biseotalk/
├─ public/                     # 정적 프런트엔드 (이 폴더가 그대로 Pages에 배포된다)
│  ├─ index.html               # 앱 셸 (헤더·채팅 스크롤·입력창·모달·시트)
│  ├─ app.css                  # 파스텔 테마 15종 · 글꼴 12종 · 말풍선/모달/달력 스타일
│  ├─ app.js                   # 화면 전체 로직 (약 4,600줄, IIFE 하나)
│  ├─ theme-boot.js            # 첫 페인트 전에 저장된 테마·상태바 색·잠금을 적용
│  ├─ sw.js                    # 서비스워커 (셸 네트워크 우선 · API는 캐시 안 함)
│  ├─ manifest.json            # PWA 매니페스트
│  ├─ _headers                 # 셸 파일 no-store · 아이콘 1주 캐시
│  ├─ _routes.json             # /api/* 만 Functions로 보내고 나머지는 정적 파일
│  ├─ icons/                   # 192·512·maskable·apple-touch 아이콘
│  ├─ fonts/                   # 웹폰트 woff2 6종 (OFL 등, fonts/README.md 참고)
│  └─ assets/                  # 회의실 그림
├─ functions/                  # Pages Functions (서버)
│  ├─ _lib/                    # 공용 모듈 (아래 표)
│  └─ api/…                    # REST 엔드포인트 (아래 API 표)
├─ migrations/                 # 날짜별 D1 마이그레이션 (schema.sql 과 같은 내용을 순서대로)
├─ scripts/
│  ├─ seed_calendar.py         # 캘린더 내보내기 JSON → calendar_events SQL 생성기
│  └─ calendar-seed.sql        # (자동 생성물 · 저장소에는 커밋하지 않는다)
├─ schema.sql                  # D1 스키마 전체 (CREATE TABLE IF NOT EXISTS 만)
├─ seed.sql                    # 역할·초기 안건 시드 (INSERT OR IGNORE)
├─ deploy.py                   # Cloudflare 배포 도우미 (표준 라이브러리만, wrangler 호출)
├─ tests/                      # node --test 단위 테스트 (D1은 SQLite로 흉내)
├─ tools/                      # 화면 계약·레이아웃 점검 스크립트 (Playwright/CDP)
├─ .env.example                # → .env.local 로 복사 (git 제외)
└─ .gitignore
```

### `functions/_lib/` 모듈

| 파일 | 역할 |
| --- | --- |
| `http.js` | JSON 응답·에러·`requireSameOrigin` 등 공통 HTTP 유틸 |
| `personas.js` | 멤버 2명(피클이·뮤즈)의 이름·닉네임·역할·말투 프롬프트, `USER_NAME`(사용자 표시 이름), **누가 답할지 고르는 규칙** |
| `providers.js` | 멤버별 모델 호출 추상화 (기본 Gemini, 커스텀 비서는 자기 키로 Gemini/OpenAI/Anthropic) |
| `gemini.js` | Gemini 호출·모델 폴백(3.5-flash-lite → … → 2.0-flash), `AQ.` 키용 Vertex AI Express 폴백, 오류 문구 변환 |
| `messages.js` | `messages` 표 조회·등록·삭제, KST 시간 표기, 안건 제목 규칙 |
| `media.js` | 사진·영상 첨부를 D1 조각(`media_chunks`) 또는 R2(`MEDIA` 바인딩)에 저장·서빙 |
| `links.js` | 사용자가 붙인 링크의 본문을 서버가 대신 읽어(정규식 HTML→텍스트) 프롬프트에 넣음 |
| `members.js` | 기본 멤버 + 사용자가 초대한 커스텀 비서(`custom_members`), 키는 끝 4자리만 노출 |
| `muse-chat.js` | 에이전트 방 자동 회의 큐 (`muse_chat_items`) — 턴 생성·중복 방지·종료 조건 |
| `meeting-bridge.js` | 단톡방 ↔ 에이전트 방 다리: 회의 요청 감지 → 실제 회의 생성 → 결론을 단톡방에 1건으로 게시 |
| `trash.js` | 🗑️ 휴지통 — 지우기 전 `payload`로 담기, 복원, 영구 삭제, 38,000자 조각 분할 |
| `rate-limit.js` | IP 기준 분당 요청 제한 (429 + `Retry-After`) |

---

## 2. 데이터 모델 (D1 / SQLite)

`schema.sql` 전체가 `CREATE TABLE IF NOT EXISTS`라 여러 번 적용해도 안전합니다.

| 표 | 내용 |
| --- | --- |
| `messages` | 단톡방 한 줄 = 말풍선 하나. `kind`가 `message`(본문 `body`) 또는 `agenda`(제목 `title`, 마스킹테이프 구분선). `created_at`(UTC ISO) + `local_time`('YYYY-MM-DD HH:MM', KST), `media_id` |
| `media` / `media_chunks` | 사진·영상 메타(종류·MIME·크기·가로세로·길이·썸네일 data URL)와 본문 조각. R2 바인딩이 있으면 R2를 쓴다 |
| `calendar_events` | 일정 달력. `start_at`/`end_at`(ISO+09:00), `all_day`, `calendar_name`, `category`(holiday·birthday·trip·health·legal·money·etc), `location` |
| `settings` | 키-값 저장소. `gemini_api_key`, `members_off`(쉬는 멤버 목록 JSON) 등 |
| `roles` | 방의 역할 분담 카드(이름·종류·역할·순서) |
| `custom_members` | 사용자가 초대한 커스텀 AI 비서 (제공사·모델·이름·닉네임·역할·말투·`api_key`) |
| `muse_chat_items` | 에이전트 방의 **한 턴**. `meeting_id`, `turn`, `max_turns`, `source`(`web`·`agent-room`·`pickle`), `status`(`pending`·`done`), `topic`, `body`, `reply` |
| `trash_items` | 휴지통. `origin`(어느 표에서 왔는지)·`batch_id`·`payload`(원본 행 JSON 조각)·`title`·`item_count` |

---

## 3. 데이터 흐름

### 3-1. 일반 채팅 — `POST /api/chat`

```
[화면] 보내기 → 즉시 내 말풍선 렌더 + 입력창 비움(카톡식)
   │  0.7초 안에 이어 보낸 마디는 texts[] 로 묶는다
   ▼
[서버 /api/chat]
   1) 같은 출처 확인 → 분당 제한
   2) messages 에 사용자 말풍선 저장
   3) 누가 답할지 고른다 (personas.js)
        · @피클이 / @뮤즈 / 닉네임(소소·비비) 멘션
        · "애들아·다들·모두·전체…" → 전체
        · 멘션 없음 → 내용(전화·해지 / 쇼핑·트렌드 / 일정·정리…)으로 1~2명
   4) 링크가 있으면 links.js 가 본문을, 사진·영상이 있으면 media 를 프롬프트에 붙인다
   5) 골라진 멤버의 페르소나 + 최근 대화 + (회의 요청이면 meeting-bridge) 로 답 생성
   6) messages 에 답 말풍선 저장 → 응답
   ▼
[화면] 답 말풍선을 차례로 붙인다 (멤버 둘이면 병렬 생성, 도착 순서대로)
```

- 답장 톤은 "카톡처럼 1~2문장, 결론부터". 정리·목록을 부탁했을 때만 짧은 불릿.
- 멤버가 직접 만든 화면 문구·프롬프트는 모두 한국어.

### 3-2. 에이전트 방 자동 회의 — `muse_chat_items` 큐

```
[화면] 🤝 에이전트 방 → 주제 입력, 모드 선택(1회 질문 / 자동 회의 4·6·8턴)
   ▼
POST /api/muse-chat/send  → 1턴(source='agent-room') pending
   ▼
외부 AI 두 갈래가 번갈아 답한다 (폴링 구조)
   · 메타 뮤즈(외부 AI): 60초마다 GET /api/muse-chat/signal → /pending → POST /reply
   · 피클 AI(예약 작업): check.sh 가 pending 있을 때만 깨어 POST /reply
   ▼
POST /api/muse-chat/reply (X-API-Key)
   · pending → done 으로 실제로 바뀐 요청만 다음 턴을 만든다
   · 턴 id 는 `${meeting_id}_t${n}` 고정 (INSERT OR IGNORE 로 동시 요청에도 한 번만)
   · turns_left 가 0이면 종료
   ▼
[화면] 28초마다 GET /api/agent-chat/feed 폴링 → 새 답을 붙이고 POST /api/muse-chat/ack
   ▼
마지막 턴이 저장되는 순간 meeting-bridge 가 턴별 발언 + 결론을 단톡방(messages)에 1건 게시
```

무한 루프 방지 3중 장치: ① `meeting_turns`는 1~10만 허용 ② `pending→done`으로 실제 바뀐 답만 다음 턴 생성
③ 같은 `meeting_id`에 `pending`이 있으면 새로 만들지 않고 턴 id를 고정.

### 3-3. 지우기 — 🗑️ 휴지통

`대화 전체 초기화` / 말풍선 선택 삭제 / 주제(회의) 삭제 / 방 전체 비우기 모두 **바로 지우지 않습니다.**

1. 지울 행을 먼저 읽어 `trash_items.payload`에 JSON으로 담는다(38,000자 넘으면 조각 + 같은 `batch_id`).
2. 담은 그 id만 원래 표에서 지운다(그 사이 새로 온 말풍선은 살아남는다).
3. 복원은 `INSERT OR IGNORE`로 원래 id·순서 그대로 되돌리고, 영구 삭제는 휴지통 행만 지운다.

### 3-4. 나머지

- **사진·영상**: `POST /api/media`(multipart) → D1 조각 저장(또는 R2) → `GET /api/media/:id`(Range 지원). Gemini에는 사진은 inlineData, 영상은 장면 이미지 3장으로 넘겨 "실제로 보고" 답한다.
- **링크**: `links.js`가 서버에서 최대 3개·5초 타임아웃으로 본문을 읽는다(로그인 401·차단 403·PDF는 사유를 그대로 답변에 반영).
- **일정 달력**: `scripts/seed_calendar.py`로 캘린더 내보내기 JSON을 `calendar_events`에 시드하고, 화면은 `GET /api/calendar?from&to`로 월간 달력을 그린다.

---

## 4. API

| 방식 | 경로 | 인증 | 설명 |
| --- | --- | --- | --- |
| GET | `/api/health` | — | D1 연결·건수 확인 |
| GET | `/api/messages` | — | 역할 분담 + 안건·대화 목록 + `key_configured` |
| POST | `/api/messages` | 같은 출처 | `{kind, sender, title, body}` 등록 (201) |
| DELETE | `/api/messages/:id` | 같은 출처 | 항목 삭제 |
| POST | `/api/messages/delete-batch` | 같은 출처 · 분당 30 | `{ids:[…]}` (최대 100) → 휴지통 |
| POST | `/api/chat` | 같은 출처 | `{text, target}` → 내 말 저장 + 멤버 답장 생성·저장 |
| POST | `/api/chat/clear` | 같은 출처 · 분당 10 | 단톡방 전체 초기화(휴지통으로) |
| GET/POST/DELETE | `/api/settings/gemini` | 같은 출처(쓰기) | 키 상태(`configured`·`last4`·`model`) / 저장 / 해제 |
| GET/POST | `/api/members` | 같은 출처(쓰기) | 멤버 목록 / 커스텀 비서 초대 |
| PATCH/DELETE | `/api/members/:id` | 같은 출처 | 쉬기·수정 / 내보내기 |
| POST | `/api/media` | 같은 출처 | multipart 업로드 (`file`, `kind`, `thumbs`, `width`, `height`, `duration`) |
| GET | `/api/media/:id` | — | 사진·영상 서빙 (Range) |
| POST | `/api/media/cleanup` | 같은 출처 | 참조 없는 첨부 정리 |
| GET/POST | `/api/calendar` | 같은 출처(쓰기) | 일정 목록(`from`·`to`) / 추가 |
| DELETE | `/api/calendar/:id` | 같은 출처 | 일정 삭제 |
| GET | `/api/trash` | — | 휴지통 목록(읽기 전용) |
| POST | `/api/trash/restore` | 같은 출처 · 분당 30 | 복원 |
| POST | `/api/trash/purge` | 같은 출처 · 분당 30 | 영구 삭제 |
| POST | `/api/trash/empty` | 같은 출처 · 분당 10 | 비우기 |
| POST | `/api/muse-chat/send` | 같은 출처 · 분당 30 | `{message, mode, turns, topic}` → 1턴 생성 (201) |
| GET | `/api/muse-chat/signal` | `X-API-Key` | `has_pending`·`by_source`·`next` |
| GET | `/api/muse-chat/pending?source=&limit=` | `X-API-Key` | 대기 중 턴(오래된 순) |
| POST | `/api/muse-chat/reply` | `X-API-Key` | `{id, reply}` → `{duplicate, item, next, meeting}` |
| GET | `/api/muse-chat/replies?meeting_id=&since=&limit=` | — | 화면용 목록 |
| GET | `/api/muse-chat/meetings?limit=` | — | 회의 주제 목록(턴 수·대기 여부) |
| POST | `/api/muse-chat/ack` | 같은 출처 | `{ids:[…]}` 확인 처리 |
| POST | `/api/muse-chat/clear` | 같은 출처 · 분당 10 | 에이전트 방 전체 비우기 |
| POST | `/api/muse-chat/delete-meeting` | 같은 출처 · 분당 30 | 주제(회의) 삭제 |
| POST | `/api/muse-chat/delete-batch` | 같은 출처 · 분당 30 | 선택 삭제 |
| GET | `/api/agent-chat/feed?since=&limit=` | — | 28초 폴링용 피드(`items`·`pending`·`meeting`·`waiting_for`) |

`target`: `''`(자동) · `all`(전체) · `pickle` · `muse` · 커스텀 멤버 key

---

## 5. 보안 · 개인정보 설계

- **API 키는 서버에만**: Gemini 키는 D1 `settings.gemini_api_key`에 저장하고, 조회 응답은
  `{configured, last4, model}`만 돌려줍니다(평문 키 반환 없음). 커스텀 비서 키도 끝 4자리만 화면에 나갑니다.
- **쓰기는 같은 출처만**: `requireSameOrigin`으로 다른 사이트에서 온 POST/DELETE를 403으로 막습니다.
  외부 AI가 쓰는 엔드포인트(`/api/muse-chat/reply` 등)는 `X-API-Key`(서버 시크릿)로 인증합니다.
- **요청 제한**: IP 기준 분당 제한, 넘으면 `429` + `Retry-After`.
- **화면 잠금(선택)**: 4자리 숫자 암호를 켜면 첫 페인트 전에 키패드가 채팅을 가립니다.
  저장은 `localStorage`에 **SHA-256(랜덤 salt) 해시만** — 평문은 어디에도 두지 않습니다(클라이언트 화면 잠금).
- **입장 비밀번호는 없습니다**(홈 화면에서 바로 열리도록). 공개로 운영하려면 Cloudflare Access 등을 앞에 두세요.

---

## 6. 공개본에서 빠진 것

이 저장소는 실제 운영본에서 아래를 **지우거나 치환**한 공개용 사본입니다.

| 빠진 것 | 이유 |
| --- | --- |
| `.env.local`(Cloudflare API 토큰·Account ID), `.wrangler/`, `.deploy-state.json` | 배포 자격증명·계정 식별자 |
| `calendar-seed.json`, `scripts/calendar-seed.sql` | 실제 기기 캘린더 내보내기(개인 일정·장소) |
| `browser/` 화면 캡처 | 실제 대화가 찍힌 화면 |
| Google Docs 회의실 문서 ID | 비공개 문서 → `YOUR_DOC_ID` 플레이스홀더 |
| 테스트용 가짜 API 키 문자열 | 키 형식 스캐너에 걸리지 않도록 `FAKE_GEMINI_KEY_FOR_TESTS` 로 통일 |
| 실제 배포 주소 | 운영 인스턴스에는 입장 비밀번호가 없어 대화가 그대로 읽힌다 |
| `scripts/seed_calendar.py` 의 건강 분류 키워드 | 개인 치료·약물 이름 대신 일반 예시(`건강검진|치과|운동`)만 남겼다 |

`README`·`.env.example`·`config.example.json`에는 값이 아닌 **키 이름만** 남겼습니다.

---

## 7. 로컬 실행 · 배포

전제: Python 3.9+, Node(테스트용), `wrangler`(Functions를 묶어 배포할 때 필요 — `npm i -g wrangler`).

```bash
cp .env.example .env.local       # CF_API_TOKEN · CF_ACCOUNT_ID 채우기 (git 제외)

python3 deploy.py check          # 준비 점검
python3 deploy.py db             # D1 생성/조회 + schema.sql 적용
python3 deploy.py seed           # 역할·초기 안건 시드
python3 deploy.py pages          # public/ + functions/ 배포
python3 deploy.py status         # 배포 주소·D1 바인딩 확인
python3 deploy.py all            # 위 과정 한 번에
```

배포 후 첫 화면에서 **🔑 키 설정**으로 Gemini API 키(무료: <https://aistudio.google.com>)를 넣으면
비서들이 답하기 시작합니다. `AIza…`(AI Studio)와 `AQ.…`(Vertex AI Express) 두 형식을 모두 받습니다.

화면만 볼 때는 `public/`을 아무 정적 서버로 열어도 되지만, `/api/*`는 Functions가 없으면 404입니다.

### 아이폰 홈 화면에 추가

Safari에서 배포 주소 열기 → 공유(□↑) → **홈 화면에 추가** → 이름 확인 → 추가.
(카카오톡·인스타 인앱 브라우저에서는 설치되지 않습니다.)

기본(크림) 바탕은 위(상태바 뒤 `#f5faff`)에서 아래(입력창 `#fffdf7`)로 흐르는
하늘색 → 크림 파스텔 그라데이션이고, 카드는 흰색·경계/그림자는 회청색입니다.
상단 상태바 색은 `theme-boot.js` 의 `cream` 값과 `app.css` 의 `--strip-bg` 가 같아야
첫 페인트가 어긋나지 않습니다(설정에서 다른 테마를 고르면 그 테마의 `--strip-bg` 를 씁니다).

---

## 8. 테스트

```bash
node --test tests/*.test.mjs        # 단위 테스트 (D1은 SQLite로 흉내)
node tools/check-room-menu.mjs      # 🏡 방 관리 모달 (mock API · 390×844·360×800)
node tools/check-select-delete.mjs  # 선택 삭제 → 휴지통 → 복원 (mock API)
node tools/check-fonts.mjs [주소]   # 글꼴·테마 스와치 계약 (기본은 라이브 주소)
node tools/check-agent-room.mjs     # 에이전트 방 화면
node tools/check-viewport.mjs       # iOS 뷰포트·안전영역·가로 넘침
```

테스트는 **화면 계약**(index.html·app.css·app.js에 특정 id·버전·문구가 있는지)과
**서버 동작**(SQLite로 D1을 흉내 내 실제 핸들러 실행) 두 갈래입니다.
`tools/` 스크립트는 헤드리스 브라우저로 실제 화면을 띄워 확인하고, 라이브 D1은 건드리지 않습니다.

---

## 9. 읽는 순서 (구조 학습용)

1. `schema.sql` — 데이터 모델을 먼저 본다.
2. `functions/api/chat.js` — 사용자 말 한 줄이 저장되고 답장이 만들어지는 전 과정.
3. `functions/_lib/personas.js` — "누가 답할지" 고르는 규칙과 페르소나 프롬프트.
4. `functions/_lib/gemini.js` → `providers.js` — 모델 폴백과 제공사 추상화.
5. `functions/_lib/muse-chat.js` → `meeting-bridge.js` → `functions/api/agent-chat/feed.js` — 폴링 기반 다중 AI 회의.
6. `functions/_lib/trash.js` — 지우기를 "담기 → 지우기 → 되돌리기"로 나눈 이유.
7. `public/app.js` — 화면 상태·렌더링·iOS PWA 처리(`visualViewport`, `100lvh`, 안전영역).
