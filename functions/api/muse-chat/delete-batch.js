// POST /api/muse-chat/delete-batch — 🤝 에이전트 방에서 고른 턴(말풍선)을 한 번에 🗑️ 휴지통으로 옮긴다(2026-12-11 v30).
//   본문: { ids: ['mt_…_t1', …] }  (최대 200개)
//   턴 하나가 곧 노이님 말풍선 + 답 말풍선이므로, 고른 턴 id 의 행을 통째로 담는다.
//   delete-meeting 과 같은 휴지통 담기(archiveRows)를 쓰므로 복원도 같은 길로 된다.
//   응답: { removed, trashed, ids }
import { guard, ok, readJson, requireSameOrigin, HttpError } from '../../_lib/http.js';
import { deleteMeetingRows } from '../../_lib/muse-chat.js';
import { clientKey, rateLimit, tooManyRequests } from '../../_lib/rate-limit.js';

function cleanIds(value) {
  const raw = Array.isArray(value) ? value : value == null ? [] : [value];
  const seen = new Set();
  const list = [];
  for (const entry of raw) {
    const id = String(entry == null ? '' : entry).trim();
    if (!id || id.length > 80 || seen.has(id)) continue;
    seen.add(id);
    list.push(id);
    if (list.length >= 200) break;
  }
  return list;
}

export const onRequestPost = guard(async ({ request, env }) => {
  if (!env.DB) throw new HttpError(500, 'no_db', 'D1 바인딩(DB)이 없습니다.');
  requireSameOrigin(request);

  const limit = rateLimit(`muse-delete-batch:${clientKey(request)}`, { limit: 30 });
  if (!limit.ok) return tooManyRequests(limit.retryAfter);

  const payload = await readJson(request);
  const ids = cleanIds(payload.ids ?? payload.id);
  if (!ids.length) throw new HttpError(400, 'ids_required', '지울 말풍선을 하나 이상 골라 주세요.');

  const { removed, trashed } = await deleteMeetingRows(env, { ids });
  return ok({ removed, trashed: trashed ?? removed, ids });
});
