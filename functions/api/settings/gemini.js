// GET    /api/settings/gemini — { configured, last4, model }  (평문 키는 절대 돌려주지 않는다)
// POST   /api/settings/gemini — { api_key } 저장하고 바로 연결을 확인한다
// DELETE /api/settings/gemini — 키 해제
import { guard, ok, readJson, requireSameOrigin, HttpError } from '../../_lib/http.js';
import {
  GEMINI_MODEL,
  deleteGeminiKey,
  geminiKeyLast4,
  getGeminiKey,
  isValidGeminiKey,
  saveGeminiKey,
  verifyGeminiKey,
} from '../../_lib/gemini.js';

export const onRequestGet = guard(async ({ env }) => {
  if (!env.DB) throw new HttpError(500, 'no_db', 'D1 바인딩(DB)이 없습니다.');
  const key = await getGeminiKey(env);
  return ok({ configured: !!key, last4: key ? geminiKeyLast4(key) : '', model: GEMINI_MODEL });
});

export const onRequestPost = guard(async ({ request, env }) => {
  if (!env.DB) throw new HttpError(500, 'no_db', 'D1 바인딩(DB)이 없습니다.');
  requireSameOrigin(request);
  const body = await readJson(request);
  const raw = body.api_key === undefined ? body.key : body.api_key;
  const key = typeof raw === 'string' ? raw.trim() : '';
  if (!isValidGeminiKey(key)) {
    throw new HttpError(
      400,
      'bad_key',
      'Gemini API 키는 AIza… 또는 AQ.… 로 시작하는 키를 넣어 주세요. (aistudio.google.com 에서 카드 없이 무료로 발급)',
    );
  }
  await saveGeminiKey(env, key);
  const check = await verifyGeminiKey(env, key).catch(() => ({ connected: false, message: '저장은 했지만 연결 확인은 하지 못했어요.' }));
  return ok({
    configured: true,
    last4: geminiKeyLast4(key),
    model: GEMINI_MODEL,
    check,
  });
});

export const onRequestDelete = guard(async ({ request, env }) => {
  if (!env.DB) throw new HttpError(500, 'no_db', 'D1 바인딩(DB)이 없습니다.');
  requireSameOrigin(request);
  await deleteGeminiKey(env);
  return ok({ configured: false, last4: '', model: GEMINI_MODEL });
});
