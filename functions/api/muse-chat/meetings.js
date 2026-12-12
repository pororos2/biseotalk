// GET /api/muse-chat/meetings — 🏡 방 관리 메뉴가 읽는 '회의 주제 목록'(최신순).
//   muse_chat_items 를 meeting_id 로 묶어 주제·턴 수·대기 여부를 돌려준다.
//   응답: { ok, meetings: [{ meeting_id, topic, turn_count, done_count, pending_count,
//                            has_pending, last_turn, max_turns, first_at, last_at, time, ids }], count }
//   읽기 전용 — 아무것도 지우지 않는다.
import { guard, ok, HttpError } from '../../_lib/http.js';
import { listMeetings } from '../../_lib/muse-chat.js';

export const onRequestGet = guard(async ({ request, env }) => {
  if (!env.DB) throw new HttpError(500, 'no_db', 'D1 바인딩(DB)이 없습니다.');

  const url = new URL(request.url);
  const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || 60, 1), 200);
  const meetings = await listMeetings(env, { limit });

  return ok({ meetings, count: meetings.length, server_time: new Date().toISOString() });
});
