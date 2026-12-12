-- 2026-12-10 · 새 비서(커스텀 AI 멤버) 추가
CREATE TABLE IF NOT EXISTS custom_members (
  id          TEXT PRIMARY KEY,
  nick        TEXT NOT NULL,                     -- 화면에 보이는 이름 (예: 큐이)
  service     TEXT NOT NULL DEFAULT '',          -- 괄호 안 서비스명 (예: Cue)
  emoji       TEXT NOT NULL DEFAULT '🤖',
  tone        TEXT NOT NULL DEFAULT 'mint',      -- 파스텔 색 (mint|lavender|sky|peach|lemon|rose)
  role        TEXT NOT NULL DEFAULT '',          -- 담당 역할 한 줄
  persona     TEXT NOT NULL DEFAULT '',          -- 성격·말투 설명(프롬프트)
  provider    TEXT NOT NULL DEFAULT 'gemini',    -- gemini|openai|anthropic
  api_key     TEXT NOT NULL DEFAULT '',          -- 별도 키(비우면 공용 Gemini 키)
  model       TEXT NOT NULL DEFAULT '',
  active      INTEGER NOT NULL DEFAULT 1,
  position    INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_custom_members_pos ON custom_members (position, created_at);
