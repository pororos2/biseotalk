// POST /api/media/cleanup — 어느 말풍선에도 안 붙은 사진·영상 파일(고아 미디어)을 지운다.
import { guard, ok, requireSameOrigin, HttpError } from '../../_lib/http.js';

export const onRequestPost = guard(async ({ request, env }) => {
  if (!env.DB) throw new HttpError(500, 'no_db', 'D1 바인딩(DB)이 없습니다.');
  requireSameOrigin(request);

  const used = await env.DB.prepare(
    "SELECT DISTINCT media_id FROM messages WHERE media_id IS NOT NULL AND media_id != ''",
  ).all();
  const keep = new Set((used.results || []).map((row) => row.media_id));

  const all = await env.DB.prepare('SELECT id FROM media').all();
  const orphans = (all.results || []).map((row) => row.id).filter((id) => !keep.has(id));

  let removed = 0;
  for (const id of orphans) {
    await env.DB.prepare('DELETE FROM media_chunks WHERE media_id = ?').bind(id).run();
    const result = await env.DB.prepare('DELETE FROM media WHERE id = ?').bind(id).run();
    removed += (result && result.meta && result.meta.changes) || 0;
  }

  return ok({ removed, checked: (all.results || []).length });
});
