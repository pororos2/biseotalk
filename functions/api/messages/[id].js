// DELETE /api/messages/:id — 안건/메시지 삭제
import { guard, ok, requireSameOrigin, HttpError } from '../../_lib/http.js';
import { deleteMessage } from '../../_lib/messages.js';

export const onRequestDelete = guard(async ({ request, env, params }) => {
  if (!env.DB) throw new HttpError(500, 'no_db', 'D1 바인딩(DB)이 없습니다.');
  requireSameOrigin(request);
  const id = String(params.id || '').trim();
  if (!id) throw new HttpError(400, 'id_required', '삭제할 항목 id 가 없습니다.');
  if (id.length > 64) throw new HttpError(400, 'bad_id', 'id 형식이 올바르지 않습니다.');

  const removed = await deleteMessage(env, id);
  if (!removed) throw new HttpError(404, 'not_found', '이미 없거나 찾을 수 없는 항목입니다.');
  return ok({ deleted: id });
});
