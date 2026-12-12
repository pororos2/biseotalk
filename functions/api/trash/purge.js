// POST /api/trash/purge — 🗑️ 휴지통 항목 하나를 DB 에서 **완전히** 지운다.
//   본문: { id } 또는 { batch_id }. 화면에서 확인 단계를 거친 뒤에만 부른다.
//   원래 표(messages / muse_chat_items)는 건드리지 않는다 — 휴지통 행만 지운다.
import { guard, ok, readJson, requireSameOrigin, HttpError } from '../../_lib/http.js';
import { purgeTrash } from '../../_lib/trash.js';
import { clientKey, rateLimit, tooManyRequests } from '../../_lib/rate-limit.js';

export const onRequestPost = guard(async ({ request, env }) => {
  if (!env.DB) throw new HttpError(500, 'no_db', 'D1 바인딩(DB)이 없습니다.');
  requireSameOrigin(request);

  const limit = rateLimit(`trash-purge:${clientKey(request)}`, { limit: 30 });
  if (!limit.ok) return tooManyRequests(limit.retryAfter);

  const payload = await readJson(request);
  const { removed, rows } = await purgeTrash(env, {
    id: payload.id,
    batchId: payload.batch_id ?? payload.batchId,
  });

  return ok({ removed, rows });
});
