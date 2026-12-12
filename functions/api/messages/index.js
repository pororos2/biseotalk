// GET  /api/messages — 역할 분담 + 안건·대화 목록
// POST /api/messages — 새 안건/메시지 등록
import { guard, ok, readJson, requireSameOrigin, HttpError } from '../../_lib/http.js';
import { DOC_URL, listMessages, listRoles, insertMessage } from '../../_lib/messages.js';
import { getGeminiKey } from '../../_lib/gemini.js';

export const onRequestGet = guard(async ({ env }) => {
  if (!env.DB) throw new HttpError(500, 'no_db', 'D1 바인딩(DB)이 없습니다.');
  const [items, roles, key] = await Promise.all([listMessages(env), listRoles(env), getGeminiKey(env)]);
  return ok({
    items,
    roles,
    count: items.length,
    key_configured: !!key,
    doc_url: DOC_URL,
    server_time: new Date().toISOString(),
  });
});

export const onRequestPost = guard(async ({ request, env }) => {
  if (!env.DB) throw new HttpError(500, 'no_db', 'D1 바인딩(DB)이 없습니다.');
  requireSameOrigin(request);
  const payload = await readJson(request);

  const kind = payload.kind === 'agenda' ? 'agenda' : 'message';
  const sender = String(payload.sender || '노이님').trim();
  const title = String(payload.title || '').trim();
  const body = String(payload.body || '').trim();

  if (!sender) throw new HttpError(400, 'sender_required', '작성자를 골라 주세요.');
  if (sender.length > 40) throw new HttpError(400, 'sender_too_long', '작성자 이름이 너무 깁니다.');
  if (kind === 'agenda' && !title && !body) {
    throw new HttpError(400, 'empty_agenda', '안건 제목을 적어 주세요.');
  }
  if (kind === 'message' && !body) {
    throw new HttpError(400, 'empty_message', '내용을 적어 주세요.');
  }
  if (title.length > 120) throw new HttpError(400, 'title_too_long', '제목은 120자까지 됩니다.');
  if (body.length > 4000) throw new HttpError(400, 'body_too_long', '내용은 4000자까지 됩니다.');

  const item = await insertMessage(env, { kind, sender, title, body });
  return ok({ item }, 201);
});
