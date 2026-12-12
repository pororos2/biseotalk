// POST /api/muse-chat/ack — 화면이 이미 보여 준 답장을 확인 처리한다.
//   본문: { ids: [...] } 또는 { id }
import { guard, ok, readJson, requireSameOrigin, HttpError } from '../../_lib/http.js';
import { ackItems } from '../../_lib/muse-chat.js';

export const onRequestPost = guard(async ({ request, env }) => {
  if (!env.DB) throw new HttpError(500, 'no_db', 'D1 바인딩(DB)이 없습니다.');
  requireSameOrigin(request);

  const payload = await readJson(request);
  const ids = Array.isArray(payload.ids) ? payload.ids : payload.id ? [payload.id] : [];
  const updated = await ackItems(env, ids);
  return ok({ updated });
});
