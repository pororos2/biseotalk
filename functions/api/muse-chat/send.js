// POST /api/muse-chat/send — 비서톡 화면에서 노이님이 보낸 말을 에이전트 방 큐에 넣는다.
//   본문: { message, mode: 'single' | 'meeting', turns: 1~10, topic }
//   mode='single' 이면 1턴(메타 뮤즈 한 명), 'meeting' 이면 기본 4턴(4·6·8 중 고른 값).
//   기존 비서톡과 같은 출처(같은 앱)에서만 받는다.
import { guard, ok, readJson, requireSameOrigin, HttpError } from '../../_lib/http.js';
import { createMeeting, maxTurnsLabel } from '../../_lib/muse-chat.js';
import { clientKey, rateLimit, tooManyRequests } from '../../_lib/rate-limit.js';

export const onRequestPost = guard(async ({ request, env }) => {
  if (!env.DB) throw new HttpError(500, 'no_db', 'D1 바인딩(DB)이 없습니다.');
  requireSameOrigin(request);

  const limit = rateLimit(`send:${clientKey(request)}`, { limit: 30 });
  if (!limit.ok) return tooManyRequests(limit.retryAfter);

  const payload = await readJson(request);
  const mode = payload.mode === 'single' ? 'single' : 'meeting';
  const { item, meeting } = await createMeeting(env, {
    message: payload.message ?? payload.text,
    turns: payload.turns ?? payload.meeting_turns,
    topic: payload.topic,
    mode,
  });

  return ok({ item, meeting, label: maxTurnsLabel(meeting.max_turns), mode }, 201);
});
