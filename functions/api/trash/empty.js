// POST /api/trash/empty — 🗑️ 휴지통 비우기. 담긴 항목을 모두 DB 에서 지운다(원래 표는 그대로).
//   화면에서 확인 단계를 거친 뒤에만 부른다. 같은 출처에서만 받는다.
import { guard, ok, readJson, requireSameOrigin, HttpError } from '../../_lib/http.js';
import { emptyTrash } from '../../_lib/trash.js';
import { clientKey, rateLimit, tooManyRequests } from '../../_lib/rate-limit.js';

export const onRequestPost = guard(async ({ request, env }) => {
  if (!env.DB) throw new HttpError(500, 'no_db', 'D1 바인딩(DB)이 없습니다.');
  requireSameOrigin(request);

  const limit = rateLimit(`trash-empty:${clientKey(request)}`, { limit: 10 });
  if (!limit.ok) return tooManyRequests(limit.retryAfter);

  await readJson(request);
  const { removed, rows } = await emptyTrash(env);
  return ok({ removed, rows });
});
