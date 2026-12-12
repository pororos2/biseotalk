// GET /api/muse-chat/pending — 아직 답하지 않은 항목. X-API-Key(RELAY_SHARED_KEY) 필요.
//   ?source=pickle|agent-room|web  ?limit=1..50
//   응답: { ok, count, items: [...], server_time }
import { guard, ok, HttpError } from '../../_lib/http.js';
import { listItems, requireRelayKey } from '../../_lib/muse-chat.js';
import { clientKey, rateLimit, tooManyRequests } from '../../_lib/rate-limit.js';

const SOURCE_FILTERS = new Set(['web', 'agent-room', 'pickle']);

export const onRequestGet = guard(async ({ request, env }) => {
  if (!env.DB) throw new HttpError(500, 'no_db', 'D1 바인딩(DB)이 없습니다.');
  requireRelayKey(request, env);

  const limit = rateLimit(`pending:${clientKey(request)}`, { limit: 120 });
  if (!limit.ok) return tooManyRequests(limit.retryAfter);

  const url = new URL(request.url);
  const source = String(url.searchParams.get('source') || '').trim();
  const size = Math.min(Math.max(Number(url.searchParams.get('limit')) || 5, 1), 50);

  const items = await listItems(env, {
    status: 'pending',
    source: SOURCE_FILTERS.has(source) ? source : '',
    limit: size,
  });

  return ok({ count: items.length, items, server_time: new Date().toISOString() });
});
