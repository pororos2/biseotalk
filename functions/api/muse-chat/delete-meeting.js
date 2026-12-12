// POST /api/muse-chat/delete-meeting — 회의 주제 하나를 지운다.
//   본문: { meeting_id }  (그 회의의 모든 턴) · { id } (한 턴만) · { ids: [...] } (고른 턴들)
//   바로 없애지 않고 🗑️ 휴지통에 담은 뒤 지운다(source:'muse' · meeting_id·topic 유지) → 복원 가능.
//   같은 출처(비서톡 화면)에서만 받는다. 지운 턴 수를 돌려준다.
import { guard, ok, readJson, requireSameOrigin, HttpError } from '../../_lib/http.js';
import { deleteMeetingRows } from '../../_lib/muse-chat.js';
import { clientKey, rateLimit, tooManyRequests } from '../../_lib/rate-limit.js';

export const onRequestPost = guard(async ({ request, env }) => {
  if (!env.DB) throw new HttpError(500, 'no_db', 'D1 바인딩(DB)이 없습니다.');
  requireSameOrigin(request);

  const limit = rateLimit(`delete-meeting:${clientKey(request)}`, { limit: 30 });
  if (!limit.ok) return tooManyRequests(limit.retryAfter);

  const payload = await readJson(request);
  const { removed, target, trashed } = await deleteMeetingRows(env, {
    meetingId: payload.meeting_id ?? payload.meetingId,
    id: payload.id,
    ids: payload.ids,
  });

  return ok({ removed, target, trashed: trashed ?? removed });
});
