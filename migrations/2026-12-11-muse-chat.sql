-- 에이전트 채팅방 (피클 AI + 메타 뮤즈 자동 회의) — 2026-12-11
-- 한 줄이 '한 턴'이다. source 는 그 턴을 누가 답하는지(agent-room=메타 뮤즈, pickle=피클 AI),
-- meeting_id 로 회의를 묶고 turn_index/max_turns/turns_left 로 턴 수를 센다.
CREATE TABLE IF NOT EXISTS muse_chat_items (
  id          TEXT PRIMARY KEY,
  message     TEXT NOT NULL DEFAULT '',           -- 그 턴에 건넨 말(자동 회의면 '[자동 회의 n/N] 주제: …' 머리말 포함)
  source      TEXT NOT NULL DEFAULT 'web',        -- 'web' | 'agent-room' | 'pickle'
  status      TEXT NOT NULL DEFAULT 'pending',    -- 'pending' | 'done'
  reply       TEXT NOT NULL DEFAULT '',
  created_at  TEXT NOT NULL,                      -- ISO 8601 (UTC)
  replied_at  TEXT,                               -- ISO 8601 (UTC)
  acked       INTEGER NOT NULL DEFAULT 0,         -- 화면이 답장을 보여 줬으면 1
  meeting_id  TEXT NOT NULL DEFAULT '',
  topic       TEXT NOT NULL DEFAULT '',
  turn_index  INTEGER NOT NULL DEFAULT 0,
  max_turns   INTEGER NOT NULL DEFAULT 0,
  turns_left  INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_muse_chat_status ON muse_chat_items (status, created_at);
CREATE INDEX IF NOT EXISTS idx_muse_chat_meeting ON muse_chat_items (meeting_id, turn_index);
