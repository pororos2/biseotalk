// GET /api/trash — 🗑️ 휴지통 목록(최신순). **읽기 전용** — 아무것도 지우지 않는다.
//   응답: { ok, items: [{ id, batch_id, ids, source, kind, title, meeting_id, count, room, deleted_at, time }],
//           count(항목 수), rows(담긴 원래 행 수), server_time }
//   같은 삭제 동작으로 담긴 조각들은 batch_id 로 묶여 한 항목으로 온다.
import { guard, ok, HttpError } from '../../_lib/http.js';
import { listTrash } from '../../_lib/trash.js';

export const onRequestGet = guard(async ({ request, env }) => {
  if (!env.DB) throw new HttpError(500, 'no_db', 'D1 바인딩(DB)이 없습니다.');

  const url = new URL(request.url);
  const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || 120, 1), 300);
  const { items, count, rows } = await listTrash(env, { limit });

  return ok({ items, count, rows, server_time: new Date().toISOString() });
});
