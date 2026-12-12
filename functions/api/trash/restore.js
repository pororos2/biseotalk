// POST /api/trash/restore — ↩️ 휴지통 항목을 원래 방(messages / muse_chat_items)으로 되돌린다.
//   본문: { id } (휴지통 조각 하나) 또는 { batch_id } (한 삭제 동작으로 담긴 묶음 전체)
//   같은 출처에서만 받는다. 되돌린 행 수를 돌려준다.
import { guard, ok, readJson, requireSameOrigin, HttpError } from '../../_lib/http.js';
import { restoreTrash } from '../../_lib/trash.js';
import { clientKey, rateLimit, tooManyRequests } from '../../_lib/rate-limit.js';

export const onRequestPost = guard(async ({ request, env }) => {
  if (!env.DB) throw new HttpError(500, 'no_db', 'D1 바인딩(DB)이 없습니다.');
  requireSameOrigin(request);

  const limit = rateLimit(`trash-restore:${clientKey(request)}`, { limit: 30 });
  if (!limit.ok) return tooManyRequests(limit.retryAfter);

  const payload = await readJson(request);
  const result = await restoreTrash(env, {
    id: payload.id,
    batchId: payload.batch_id ?? payload.batchId,
  });

  return ok({
    restored: result.restored,
    source: result.source,
    batch_id: result.batch_id,
    trashed: result.count,
  });
});
