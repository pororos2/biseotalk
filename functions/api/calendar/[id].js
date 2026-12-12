// DELETE /api/calendar/:id — 일정 지우기
import { guard, ok, requireSameOrigin, HttpError } from '../../_lib/http.js';

export const onRequestDelete = guard(async ({ params, request, env }) => {
  if (!env.DB) throw new HttpError(500, 'no_db', 'D1 바인딩(DB)이 없습니다.');
  requireSameOrigin(request);

  const id = String((params && params.id) || '').trim();
  if (!id) throw new HttpError(400, 'no_id', '지울 일정을 찾지 못했어요.');

  const result = await env.DB.prepare('DELETE FROM calendar_events WHERE id = ?').bind(id).run();
  const changed = (result && result.meta && result.meta.changes) || 0;
  if (!changed) throw new HttpError(404, 'not_found', '이미 지워졌거나 없는 일정이에요.');
  return ok({ id });
});
