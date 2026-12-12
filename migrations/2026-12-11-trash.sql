-- 🗑️ 휴지통 (2026-12-11) — 지운 대화·회의를 곧바로 없애지 않고 여기에 담아 두었다가
--   복원(원래 표로 되돌리기) 또는 영구 삭제(여기서 지우기)를 고를 수 있게 한다.
--   payload 에는 원래 표(messages / muse_chat_items)의 행을 그대로 JSON 으로 담는다.
--   한 항목이 너무 커지지 않도록 38,000자 단위로 조각을 나누고, 같은 batch_id 로 묶는다.
--   CREATE TABLE IF NOT EXISTS 만 쓰므로 기존 데이터(messages·roles·calendar_events·settings·media)는 건드리지 않는다.
CREATE TABLE IF NOT EXISTS trash_items (
  id          TEXT PRIMARY KEY,
  batch_id    TEXT NOT NULL DEFAULT '',        -- 같은 삭제 동작으로 담긴 조각들의 묶음 id
  source      TEXT NOT NULL DEFAULT 'chat',    -- 'chat'(💬 비서톡) | 'muse'(🤝 에이전트 방)
  kind        TEXT NOT NULL DEFAULT 'batch',   -- 'clear' | 'message' | 'meeting' | 'turn' | 'batch'
  title       TEXT NOT NULL DEFAULT '',        -- 목록에 보여 줄 제목(주제·미리보기)
  meeting_id  TEXT NOT NULL DEFAULT '',        -- 에이전트 방 회의 id(있으면)
  row_count   INTEGER NOT NULL DEFAULT 0,      -- 이 조각에 담긴 원래 행 수
  payload     TEXT NOT NULL DEFAULT '[]',      -- 원래 표 행들(JSON 배열)
  deleted_at  TEXT NOT NULL                    -- ISO 8601 (UTC)
);

CREATE INDEX IF NOT EXISTS idx_trash_deleted ON trash_items (deleted_at);
CREATE INDEX IF NOT EXISTS idx_trash_batch ON trash_items (batch_id);
