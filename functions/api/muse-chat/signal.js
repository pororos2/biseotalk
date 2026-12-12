// GET /api/muse-chat/signal — 릴레이용 신호. X-API-Key(RELAY_SHARED_KEY) 필요.
//   응답: { ok, has_pending, pending, by_source: {web, agent-room, pickle}, next, server_time }
//   메타 뮤즈는 60초마다 이걸 먼저 부르고 has_pending=true 일 때만 /pending 을 부른다.
import { guard, ok, HttpError } from '../../_lib/http.js';
import { countPending, listItems, requireRelayKey, speakerOf } from '../../_lib/muse-chat.js';
import { clientKey, rateLimit, tooManyRequests } from '../../_lib/rate-limit.js';

export const onRequestGet = guard(async ({ request, env }) => {
  if (!env.DB) throw new HttpError(500, 'no_db', 'D1 바인딩(DB)이 없습니다.');
  requireRelayKey(request, env);

  const limit = rateLimit(`signal:${clientKey(request)}`, { limit: 120 });
  if (!limit.ok) return tooManyRequests(limit.retryAfter);

  const { total, bySource } = await countPending(env);
  const waiting = await listItems(env, { status: 'pending', limit: 1 });
  const first = waiting[0] || null;

  return ok({
    has_pending: total > 0,
    pending: total,
    by_source: bySource,
    next: first
      ? {
          id: first.id,
          source: first.source,
          speaker: speakerOf(first.source),
          meeting_id: first.meeting_id,
          topic: first.topic,
          turn_index: first.turn_index,
          max_turns: first.max_turns,
          turns_left: first.turns_left,
          created_at: first.created_at,
        }
      : null,
    server_time: new Date().toISOString(),
  });
});
