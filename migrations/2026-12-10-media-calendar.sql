-- 2026-12-10 · 사진·영상 첨부 + 일정 달력
--  · messages 에 media_id (사진·영상이 붙은 말풍선)
--  · media / media_chunks (파일 본문은 R2 없이 D1 에 조각 저장)
--  · calendar_events (아이폰 캘린더 + 회의실에서 추가한 일정)
ALTER TABLE messages ADD COLUMN media_id TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS media (
  id          TEXT PRIMARY KEY,
  kind        TEXT NOT NULL,
  mime        TEXT NOT NULL,
  byte_size   INTEGER NOT NULL DEFAULT 0,
  width       INTEGER NOT NULL DEFAULT 0,
  height      INTEGER NOT NULL DEFAULT 0,
  duration    REAL NOT NULL DEFAULT 0,
  thumbs      TEXT NOT NULL DEFAULT '[]',
  created_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS media_chunks (
  media_id    TEXT NOT NULL,
  idx         INTEGER NOT NULL,
  data        TEXT NOT NULL,
  PRIMARY KEY (media_id, idx)
);

CREATE TABLE IF NOT EXISTS calendar_events (
  id            TEXT PRIMARY KEY,
  title         TEXT NOT NULL,
  start_at      TEXT NOT NULL,
  end_at        TEXT NOT NULL,
  all_day       INTEGER NOT NULL DEFAULT 0,
  calendar_name TEXT NOT NULL DEFAULT '',
  category      TEXT NOT NULL DEFAULT '',
  location      TEXT NOT NULL DEFAULT '',
  created_at    TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_calendar_start ON calendar_events (start_at);
