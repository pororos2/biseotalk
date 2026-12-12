// POST /api/muse-chat/clear — 에이전트 방(🤝)의 모든 회의 턴을 비운다.
//   muse_chat_items 만 비우고(다른 표는 건드리지 않음), 비우기 전에 전부 🗑️ 휴지통에 담는다.
//   같은 출처에서만 받는다.
import { guard, ok, readJson, requireSameOrigin, HttpError } from '../../_lib/http.js';
import { clearItems } from '../../_lib/muse-chat.js';
import { clientKey, rateLimit, tooManyRequests } from '../../_lib/rate-limit.js';

export const onRequestPost = guard(async ({ request, env }) => {
  if (!env.DB) throw new HttpError(500, 'no_db', 'D1 바인딩(DB)이 없습니다.');
  requireSameOrigin(request);

  const limit = rateLimit(`muse-clear:${clientKey(request)}`, { limit: 10 });
  if (!limit.ok) return tooManyRequests(limit.retryAfter);

  // 본문은 비어 있어도 된다(화면은 {} 를 보낸다). JSON 이 깨졌으면 여기서 400.
  await readJson(request);
  const removed = await clearItems(env);
  return ok({ removed, trashed: removed });
});
