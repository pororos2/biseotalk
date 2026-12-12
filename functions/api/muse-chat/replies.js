// GET /api/muse-chat/replies — 에이전트 방 화면이 읽는 목록(오래된 것부터).
//   ?meeting_id=  ?since=ISO  ?limit=1..200
//   응답: { ok, items, pending, server_time }
import { guard, ok, HttpError } from '../../_lib/http.js';
import { countPending, listItems } from '../../_lib/muse-chat.js';

export const onRequestGet = guard(async ({ request, env }) => {
  if (!env.DB) throw new HttpError(500, 'no_db', 'D1 바인딩(DB)이 없습니다.');

  const url = new URL(request.url);
  const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || 80, 1), 200);
  const items = await listItems(env, {
    meetingId: String(url.searchParams.get('meeting_id') || '').trim(),
    since: String(url.searchParams.get('since') || '').trim(),
    limit,
  });
  const { total, bySource } = await countPending(env);

  return ok({
    items,
    pending: total,
    by_source: bySource,
    server_time: new Date().toISOString(),
  });
});
