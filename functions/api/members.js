// GET  /api/members — 기본 3명 + 초대한 비서 전체 목록(쉬는 멤버 포함, 키는 끝 4자리만)
// POST /api/members — 새 비서 초대 { nick, service, persona, role, emoji, tone, provider, api_key, model }
import { guard, ok, readJson, requireSameOrigin, HttpError } from '../_lib/http.js';
import { PROVIDERS, TONES, createMember, listAllMembers } from '../_lib/members.js';

export const onRequestGet = guard(async ({ env }) => {
  if (!env.DB) throw new HttpError(500, 'no_db', 'D1 바인딩(DB)이 없습니다.');
  const members = await listAllMembers(env);
  return ok({ members, providers: PROVIDERS, tones: TONES });
});

export const onRequestPost = guard(async ({ request, env }) => {
  if (!env.DB) throw new HttpError(500, 'no_db', 'D1 바인딩(DB)이 없습니다.');
  requireSameOrigin(request);
  const payload = await readJson(request);

  const nick = String(payload.nick || '').trim();
  if (!nick) throw new HttpError(400, 'empty_nick', '비서 닉네임을 적어 주세요.');
  if (nick.length > 12) throw new HttpError(400, 'long_nick', '닉네임은 12자까지 쓸 수 있어요.');

  const provider = String(payload.provider || 'gemini').toLowerCase();
  if (!PROVIDERS.includes(provider)) throw new HttpError(400, 'bad_provider', '연결 방식이 올바르지 않아요.');
  const apiKey = String(payload.api_key || '').trim();
  if (provider !== 'gemini' && !apiKey) {
    throw new HttpError(400, 'need_key', '별도 연결을 고르면 그 서비스의 API 키를 넣어 주세요.');
  }
  if (apiKey && apiKey.length < 12) throw new HttpError(400, 'short_key', 'API 키가 너무 짧아요. 다시 확인해 주세요.');

  const id = await createMember(env, payload);
  const members = await listAllMembers(env);
  return ok({ id, members }, 201);
});
