// POST /api/chat/clear — 💬 기본방(비서톡) 대화 전체 초기화.
//   D1 messages 표(말풍선·안건)만 비운다. roles·calendar_events·settings·media 는 그대로 둔다.
//   바로 없애지 않고 먼저 🗑️ 휴지통(trash_items)에 담는다 → [🗑️ 휴지통]에서 복원 가능.
//   화면에서 확인 단계를 거친 뒤에만 부른다. 같은 출처에서만 받는다.
import { guard, ok, readJson, requireSameOrigin, HttpError } from '../../_lib/http.js';
import { clearMessages } from '../../_lib/messages.js';
import { clientKey, rateLimit, tooManyRequests } from '../../_lib/rate-limit.js';

export const onRequestPost = guard(async ({ request, env }) => {
  if (!env.DB) throw new HttpError(500, 'no_db', 'D1 바인딩(DB)이 없습니다.');
  requireSameOrigin(request);

  const limit = rateLimit(`chat-clear:${clientKey(request)}`, { limit: 10 });
  if (!limit.ok) return tooManyRequests(limit.retryAfter);

  await readJson(request);
  const removed = await clearMessages(env);
  // 담긴 대화는 [🗑️ 휴지통]에서 통째로 복원할 수 있다.
  return ok({ removed, trashed: removed });
});
