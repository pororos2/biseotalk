-- AI 공용 회의실 · D1 스키마
-- 안건(kind='agenda')은 title 을, 대화(kind='message')는 body 를 본문으로 쓴다.
CREATE TABLE IF NOT EXISTS messages (
  id          TEXT PRIMARY KEY,
  kind        TEXT NOT NULL DEFAULT 'message',   -- 'agenda' | 'message'
  sender      TEXT NOT NULL,
  title       TEXT,                              -- 안건 제목(안건일 때만)
  body        TEXT NOT NULL DEFAULT '',          -- 내용
  created_at  TEXT NOT NULL,                     -- ISO 8601 (UTC)
  local_time  TEXT NOT NULL,                      -- 'YYYY-MM-DD HH:MM' (Asia/Seoul)
  media_id    TEXT NOT NULL DEFAULT ''            -- media.id (사진·영상이 붙은 말풍선)
);

CREATE INDEX IF NOT EXISTS idx_messages_created ON messages (created_at);

-- 사진·영상 첨부 — 파일 본문은 media_chunks 에 나눠 넣고(또는 R2), 메타는 여기에 둔다.
CREATE TABLE IF NOT EXISTS media (
  id          TEXT PRIMARY KEY,
  kind        TEXT NOT NULL,                     -- 'image' | 'video'
  mime        TEXT NOT NULL,
  byte_size   INTEGER NOT NULL DEFAULT 0,
  width       INTEGER NOT NULL DEFAULT 0,
  height      INTEGER NOT NULL DEFAULT 0,
  duration    REAL NOT NULL DEFAULT 0,           -- 영상 길이(초)
  thumbs      TEXT NOT NULL DEFAULT '[]',        -- JSON 배열 · 사진/영상 첫프레임 data URL(작게)
  created_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS media_chunks (
  media_id    TEXT NOT NULL,
  idx         INTEGER NOT NULL,
  data        TEXT NOT NULL,                     -- base64 조각
  PRIMARY KEY (media_id, idx)
);

-- 일정 — 아이폰 캘린더에서 옮겨 온 일정 + 회의실에서 직접 추가한 일정
CREATE TABLE IF NOT EXISTS calendar_events (
  id            TEXT PRIMARY KEY,
  title         TEXT NOT NULL,
  start_at      TEXT NOT NULL,                   -- ISO 8601 (예: 2026-12-25T15:00:00+09:00)
  end_at        TEXT NOT NULL,
  all_day       INTEGER NOT NULL DEFAULT 0,
  calendar_name TEXT NOT NULL DEFAULT '',
  category      TEXT NOT NULL DEFAULT '',        -- trip | birthday | health | legal | money | holiday | etc
  location      TEXT NOT NULL DEFAULT '',
  created_at    TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_calendar_start ON calendar_events (start_at);

-- 앱 설정 — 지금은 gemini_api_key 하나만 쓴다(값은 서버에서만 읽고 화면에는 끝 4자리만 보여 준다).
CREATE TABLE IF NOT EXISTS settings (
  key         TEXT PRIMARY KEY,
  value       TEXT NOT NULL DEFAULT '',
  updated_at  TEXT NOT NULL DEFAULT ''
);

-- 역할 분담 — Google Docs 의 '역할 분담' 항목을 옮겨 둔 표
CREATE TABLE IF NOT EXISTS roles (
  name        TEXT PRIMARY KEY,
  tone        TEXT NOT NULL,                     -- pickle | muse | keyring | user
  description TEXT NOT NULL,
  position    INTEGER NOT NULL DEFAULT 0
);

-- 초대한 비서(커스텀 AI 멤버) — 기본 3명은 personas.js 에 있고, 여기엔 추가한 비서만 둔다.
CREATE TABLE IF NOT EXISTS custom_members (
  id          TEXT PRIMARY KEY,
  nick        TEXT NOT NULL,
  service     TEXT NOT NULL DEFAULT '',
  emoji       TEXT NOT NULL DEFAULT '🤖',
  tone        TEXT NOT NULL DEFAULT 'mint',
  role        TEXT NOT NULL DEFAULT '',
  persona     TEXT NOT NULL DEFAULT '',
  provider    TEXT NOT NULL DEFAULT 'gemini',
  api_key     TEXT NOT NULL DEFAULT '',
  model       TEXT NOT NULL DEFAULT '',
  active      INTEGER NOT NULL DEFAULT 1,
  position    INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL
);

-- 에이전트 채팅방 (피클 AI + 메타 뮤즈 자동 회의) — 한 줄이 '한 턴'이다.
-- source: agent-room(메타 뮤즈) | pickle(피클 AI) | web, status: pending | done
CREATE TABLE IF NOT EXISTS muse_chat_items (
  id          TEXT PRIMARY KEY,
  message     TEXT NOT NULL DEFAULT '',
  source      TEXT NOT NULL DEFAULT 'web',
  status      TEXT NOT NULL DEFAULT 'pending',
  reply       TEXT NOT NULL DEFAULT '',
  created_at  TEXT NOT NULL,
  replied_at  TEXT,
  acked       INTEGER NOT NULL DEFAULT 0,
  meeting_id  TEXT NOT NULL DEFAULT '',
  topic       TEXT NOT NULL DEFAULT '',
  turn_index  INTEGER NOT NULL DEFAULT 0,
  max_turns   INTEGER NOT NULL DEFAULT 0,
  turns_left  INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_muse_chat_status ON muse_chat_items (status, created_at);
CREATE INDEX IF NOT EXISTS idx_muse_chat_meeting ON muse_chat_items (meeting_id, turn_index);

-- 🗑️ 휴지통 — 지운 대화·회의를 바로 없애지 않고 여기 담아 두었다가 복원/영구삭제한다.
-- payload 에 원래 표(messages / muse_chat_items)의 행을 JSON 으로 담고, 38,000자 단위로 조각을 나눠
-- 같은 batch_id 로 묶는다. (CREATE TABLE IF NOT EXISTS 라 기존 데이터는 그대로)
CREATE TABLE IF NOT EXISTS trash_items (
  id          TEXT PRIMARY KEY,
  batch_id    TEXT NOT NULL DEFAULT '',
  source      TEXT NOT NULL DEFAULT 'chat',      -- 'chat' | 'muse'
  kind        TEXT NOT NULL DEFAULT 'batch',      -- 'clear' | 'message' | 'meeting' | 'turn' | 'batch'
  title       TEXT NOT NULL DEFAULT '',
  meeting_id  TEXT NOT NULL DEFAULT '',
  row_count   INTEGER NOT NULL DEFAULT 0,
  payload     TEXT NOT NULL DEFAULT '[]',
  deleted_at  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_trash_deleted ON trash_items (deleted_at);
CREATE INDEX IF NOT EXISTS idx_trash_batch ON trash_items (batch_id);
