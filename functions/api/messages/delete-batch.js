// POST /api/messages/delete-batch — 고른 말풍선·안건을 한 번에 🗑️ 휴지통으로 옮긴다(2026-12-11 v30).
//   본문: { ids: ['msg_…', …] }  (최대 100개)
//   바로 없애지 않고 휴지통에 담은 뒤 원래 표에서 지운다 → 🗑️ 휴지통에서 통째로 복원 가능.
//   응답: { removed, trashed, ids }
//   같은 출처(비서톡 화면)에서만 받는다. 여러 개를 지워도 rate limit 은 한 번만 센다.
import { guard, ok, readJson, requireSameOrigin, HttpError } from '../../_lib/http.js';
import { cleanIdList, deleteMessages } from '../../_lib/messages.js';
import { clientKey, rateLimit, tooManyRequests } from '../../_lib/rate-limit.js';

export const onRequestPost = guard(async ({ request, env }) => {
  if (!env.DB) throw new HttpError(500, 'no_db', 'D1 바인딩(DB)이 없습니다.');
  requireSameOrigin(request);

  const limit = rateLimit(`messages-delete-batch:${clientKey(request)}`, { limit: 30 });
  if (!limit.ok) return tooManyRequests(limit.retryAfter);

  const payload = await readJson(request);
  const ids = cleanIdList(payload.ids ?? payload.id);
  if (!ids.length) throw new HttpError(400, 'ids_required', '지울 말풍선을 하나 이상 골라 주세요.');

  const { removed, trashed, ids: done } = await deleteMessages(env, ids);
  return ok({ removed, trashed, ids: done });
});
