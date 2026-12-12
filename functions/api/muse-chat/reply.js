// POST /api/muse-chat/reply — 릴레이가 답장을 넣는다. X-API-Key(RELAY_SHARED_KEY) 필요.
//   본문: { id, reply }
//   응답: { ok, duplicate, item, next, meeting }
//   · pending→done 으로 실제로 바뀔 때만 다음 턴을 큐에 넣는다(중복 reply 는 아무것도 만들지 않음).
//   · 같은 회의에 pending 턴이 있으면 만들지 않고, turns_left 가 0이면 회의를 끝낸다.
//   · 마지막 턴이 저장돼 회의가 끝나면 턴별 발언 + 결론을 일반 단톡방(messages)에 1건 올린다(2026-12-12).
//     같은 회의는 결과 요약이 한 번만 올라간다(고정 id) — 중복 reply 로 다시 불려도 안전하다.
import { guard, ok, readJson, HttpError } from '../../_lib/http.js';
import { applyReply, meetingSummary, requireRelayKey } from '../../_lib/muse-chat.js';
import { postMeetingDigest } from '../../_lib/meeting-bridge.js';
import { clientKey, rateLimit, tooManyRequests } from '../../_lib/rate-limit.js';

export const onRequestPost = guard(async ({ request, env }) => {
  if (!env.DB) throw new HttpError(500, 'no_db', 'D1 바인딩(DB)이 없습니다.');
  requireRelayKey(request, env);

  const limit = rateLimit(`reply:${clientKey(request)}`, { limit: 40 });
  if (!limit.ok) return tooManyRequests(limit.retryAfter);

  const payload = await readJson(request);
  const result = await applyReply(env, { id: payload.id, reply: payload.reply });

  // 마지막 턴까지 저장됐으면 일반 단톡방에도 회의 결과 한 건을 올린다.
  let digest = null;
  let digestError = false;
  const item = result.item;
  if (item && item.meeting_id && Number(item.max_turns) >= 2 && Number(item.turn_index) >= Number(item.max_turns)) {
    try {
      digest = await postMeetingDigest(env, item);
    } catch (err) {
      // 답장 자체는 이미 저장됐다 — 릴레이가 재시도하면 중복 처리 경로에서 다시 한 번 시도된다.
      digestError = true;
    }
  }

  return ok({
    duplicate: result.duplicate,
    item: result.item,
    next: result.next,
    meeting: meetingSummary(result.next || result.item),
    digest: digest ? { id: digest.id, time: digest.time } : null,
    digest_error: digestError || undefined,
    server_time: new Date().toISOString(),
  });
});
