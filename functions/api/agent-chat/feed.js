// GET /api/agent-chat/feed — 에이전트 방 화면의 28초 폴링.
//   ?since=ISO 를 주면 그 뒤에 생기거나 답이 달린 항목만, 없으면 최근 항목을 준다.
//   응답: { ok, items, pending, by_source, meeting, waiting_for, server_time }
//   · meeting: 지금 돌고 있는 회의(대기 턴이 있는 가장 최근 회의)
//   · waiting_for: 다음 답을 기다리는 쪽('피클 AI' / '메타 뮤즈') 또는 null
import { guard, ok, HttpError } from '../../_lib/http.js';
import { countPending, listItems, speakerOf, meetingSummary } from '../../_lib/muse-chat.js';

export const onRequestGet = guard(async ({ request, env }) => {
  if (!env.DB) throw new HttpError(500, 'no_db', 'D1 바인딩(DB)이 없습니다.');

  const url = new URL(request.url);
  const since = String(url.searchParams.get('since') || '').trim();
  const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || 80, 1), 200);

  const [items, pending, waiting] = await Promise.all([
    listItems(env, { since, limit }),
    countPending(env),
    listItems(env, { status: 'pending', limit: 1 }),
  ]);

  const first = waiting[0] || null;
  return ok({
    items,
    pending: pending.total,
    by_source: pending.bySource,
    meeting: meetingSummary(first),
    waiting_for: first ? speakerOf(first.source) : null,
    server_time: new Date().toISOString(),
  });
});
