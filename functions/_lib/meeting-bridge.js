// 일반 단톡방 ↔ 🤝 에이전트 방 다리 (2026-12-12)
//
// 왜 필요한가
//   예전에는 일반 단톡방에서 "뮤즈랑 회의해서 계획표 짜와"라고 해도 Gemini 가 "회의 중이에요"라고
//   말만 하고 muse_chat_items 에는 아무것도 생기지 않았다. 회의가 실제로 돌지 않으니 결과도 오지 않았다.
//
// 지금 흐름
//   1) /api/chat 이 회의 요청 의도를 감지하면 이 모듈이 muse_chat_items 에 **진짜** 자동 회의를 연다
//      (source='agent-room' 1턴, max_turns 4 또는 6). 메타 뮤즈(60초 폴링)와
//      피클 예약 작업(💬-피클-뮤즈-자동회의-응답)이 기존 규격 그대로 이어서 턴을 진행한다.
//   2) 소소(피클) 몫 말풍선으로 "에이전트 방에 '…' 주제로 4턴 자동 회의를 열었어요"를 남긴다.
//   3) 이미 같은 주제 회의가 돌고 있거나 진행 상황을 물으면, 새로 열지 않고 실제 턴 상태를 답한다.
//   4) 마지막 턴 답장이 저장되는 순간(/api/muse-chat/reply) 턴별 발언 + 최종 결론을
//      일반 단톡방(messages)에 1건으로 올린다. 같은 회의는 한 번만 올라간다(고정 id).
import { createMeeting, listItems, speakerOf } from './muse-chat.js';
import { insertMessage } from './messages.js';

// 일반 단톡방에서 소소가 말하는 말풍선의 이름(표시용). toneOf() 가 'pickle' 로 읽는다.
export const CHAT_SENDER = '소소 (피클)';
// 회의 결과 요약을 올리는 이름. toneOf() 는 'other' 로 읽어 기본 말풍선으로 그린다.
export const DIGEST_SENDER = '🤝 자동 회의';

const DETAIL_WORDS = /(자세히|자세하게|자세|깊게|깊이|제대로|꼼꼼|길게|여러\s*관점|다각도|충분히|엄청|아주)/;
const DUPLICATE_WINDOW_MS = 2 * 60 * 60 * 1000;

function flat(text) {
  return String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
}

export function clip(text, limit) {
  const value = flat(text);
  if (!value) return '';
  return value.length > limit ? value.slice(0, limit).trim() + '…' : value;
}

// ── 의도 감지 ────────────────────────────────────────────────
// 회의 자체(진행 상황·결과)를 묻는 말 — 새 회의를 열지 않고 실제 상태를 답한다.
// '회의록'·'회의실'은 앱의 회의 기록·화면을 가리키므로 여기서 뺀다.
const STATUS_QUERY = /(회의(?!록|실)[^\n]{0,8}(내용|결과|요약|중|진행|상태|어때|어땠|끝|됐|왔|있)|몇\s*턴|어디까지|진행\s*상황|진행상황)/;
// 회의를 '시키는' 말 — 회의록·회의실은 빼고 본다.
const MEETING_WORD = /(회의(?!록|실|내용|결과|요약|중|진행|상태)|토론|상의|의논|논의|브레인스토밍|회동|머리\s*맞대)/;
// 시키는 말투 — 명령·부탁·권유
const ASK_VERB = /(해\s*줘|해줘|해\s*볼래|해볼래|하자|하자고|해서|해\s*봐|해봐|해\s*라|열어\s*줘|열어줘|열어|열자|진행해|돌려|돌리|시켜|부탁|가자|모여|불러|소집)/;
const QUESTION = /(어때|어땠|됐어|되었|끝났|중이야|중인가|중이니|있어|있나|없어|언제|몇|어디까지)/;
const MEMBER = /(뮤즈|비비|피클이|피클|소소|키링이|몽이)/;
const TOGETHER = /(랑|이랑|와|과|하고|둘이|둘이서|같이|함께|서로)/;
const PLAN_OBJECT = /(계획표|계획|일정|동선|스케줄|전략|방안|코스|루틴|아이디어|후보|비교|리스트|목록)/;
// "짜와"처럼 '만들어서 가져와'라고 마무리하는 말투 — 혼자 답하지 않고 누군가와 짜 온다는 뜻이다.
const BRING_BACK = /(짜\s*와|짜와|짜서\s*와|짜서|만들어\s*와|만들어와|정리해\s*와|정리해와|뽑아\s*와|뽑아와|가져와|가져\s*와)/;
const AGENT_ROOM = /(에이전트\s*방|에이전트방|🤝)/;

// 요청에서 주제만 남긴다 — "뮤즈랑 둘이서 회의해서 크리스마스 강릉 계획표 짜와" → "크리스마스 강릉 계획표"
export function meetingTopicFrom(text) {
  const raw = flat(text);
  let out = raw
    .replace(AGENT_ROOM, ' ')
    .replace(MEMBER, ' ')
    .replace(/(자동\s*회의|회의록|회의실|회의|토론|상의|의논|논의|브레인스토밍|회동)/g, ' ')
    .replace(/(둘이서|얘기해서|이야기해서|한\s*번|한번)/g, ' ')
    .replace(DETAIL_WORDS, ' ')
    .replace(ASK_VERB, ' ')
    .replace(BRING_BACK, ' ');
  // 앞뒤에 남은 조사·연결어를 걷어 낸다.
  for (let i = 0; i < 3; i += 1) {
    out = out.replace(/^[\s,·.~!?]+/, '').replace(/^(랑|이랑|와|과|하고|에서|에|은|는|이|가|을|를|도|만|좀|서)\s+/u, '');
  }
  out = flat(out)
    .replace(/\s*(줘|주세요|주라|볼래|봐|해)\s*$/u, '')
    .replace(/^[\s,·.~!?]+|[\s,·.~!?]+$/g, '');
  if (out.length < 2) return clip(raw, 60);
  return clip(out, 60);
}

// { action: 'none' | 'create' | 'status', turns, topic }
export function detectMeetingIntent(text) {
  const value = flat(text);
  if (!value) return { action: 'none' };

  const meetingWord = MEETING_WORD.test(value);
  const memberPair = MEMBER.test(value) && TOGETHER.test(value);
  const planBring = PLAN_OBJECT.test(value) && BRING_BACK.test(value);
  const agentRoomAsk = AGENT_ROOM.test(value) && /(열|보내|회의|돌려|진행|시작|만들|해)/.test(value);
  const asks = ASK_VERB.test(value);
  const question = QUESTION.test(value) || /[?？]\s*$/.test(value);

  // "회의 결과 어때"·"회의 진행 상황 알려줘"처럼 회의 자체를 묻는 말은 상태 질문이다.
  // 새 회의를 분명히 시키는 말(계획표 짜와·에이전트 방에 열어)이 같이 있으면 열기를 택한다.
  if (STATUS_QUERY.test(value) && !planBring && !agentRoomAsk) return { action: 'status' };

  const wantsCreate =
    agentRoomAsk ||
    (meetingWord && (asks || memberPair)) ||
    (memberPair && PLAN_OBJECT.test(value) && /(짜|만들|뽑|세워)/.test(value)) ||
    planBring;

  if (!wantsCreate) return { action: 'none' };
  // 물음으로 끝나고 시키는 말투가 없으면 요청이 아니라 질문이다("뮤즈랑 회의할 수 있어?").
  if (question && !asks && !planBring && !agentRoomAsk) return { action: 'status' };

  const turns = DETAIL_WORDS.test(value) || value.length >= 80 ? 6 : 4;
  return { action: 'create', turns, topic: meetingTopicFrom(value), detailed: turns === 6 };
}

// ── 지금 회의 상태 ──────────────────────────────────────────
export async function latestMeeting(env) {
  const row = await env.DB.prepare(
    `SELECT meeting_id,
            COUNT(*) AS turn_count,
            SUM(CASE WHEN status = 'done' THEN 1 ELSE 0 END) AS done_count,
            SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending_count,
            MAX(turn_index) AS last_turn,
            MAX(max_turns) AS max_turns,
            MAX(created_at) AS last_at,
            MAX(rowid) AS last_row
       FROM muse_chat_items
      WHERE meeting_id != ''
      GROUP BY meeting_id
      ORDER BY last_at DESC, last_row DESC
      LIMIT 1`,
  ).first();
  if (!row || !row.meeting_id) return null;

  const turns = await listItems(env, { meetingId: row.meeting_id, limit: 50 });
  const pending = turns.find((turn) => turn.status === 'pending') || null;
  const maxTurns = Number(row.max_turns) || 0;
  const lastTurn = Number(row.last_turn) || 0;
  const pendingCount = Number(row.pending_count) || 0;
  return {
    meeting_id: row.meeting_id,
    topic: (turns[0] && turns[0].topic) || '',
    turn_count: Number(row.turn_count) || 0,
    done_count: Number(row.done_count) || 0,
    pending_count: pendingCount,
    last_turn: lastTurn,
    max_turns: maxTurns,
    last_at: String(row.last_at || ''),
    has_pending: pendingCount > 0,
    finished: pendingCount === 0 && maxTurns > 1 && lastTurn >= maxTurns,
    waiting: pending ? speakerOf(pending.source) : null,
    turns,
  };
}

export function openNotice(topic, maxTurns) {
  const name = topic || '새 회의';
  return `에이전트 방에 '${name}' 주제로 ${maxTurns}턴 자동 회의를 열었어요. 메타 뮤즈가 열고 피클 AI가 이어서 턴마다 진행되고, 끝나면 결과와 대화 내용을 여기에도 올려드릴게요.`;
}

export function statusText(state) {
  if (!state) {
    return '지금 돌고 있는 자동 회의는 없어요. "뮤즈랑 회의해서 … 계획표 짜와"처럼 말해 주시면 🤝 에이전트 방에 회의를 열어 드릴게요.';
  }
  const topic = state.topic || '회의';
  if (state.has_pending) {
    const progress = state.done_count === 0 ? '아직 1턴째예요' : `${state.max_turns}턴 중 ${state.done_count}턴 끝났어요`;
    const waiting = state.waiting ? `지금 ${state.waiting.name} 답을 기다리는 중이에요.` : '다음 답을 기다리는 중이에요.';
    return `'${topic}' 회의가 ${progress}. ${waiting} 끝나면 결과와 대화 내용을 여기에도 올려드릴게요.`;
  }
  if (state.finished) {
    const done = state.turns.filter((turn) => turn.status === 'done' && turn.reply);
    const last = done[done.length - 1];
    const conclusion = last ? clip(last.reply, 220) : '결론이 저장되지 않았어요.';
    return `'${topic}' 회의는 ${state.max_turns}턴으로 끝났어요. 결론: ${conclusion} 전체 대화는 🤝 에이전트 방에서 볼 수 있어요.`;
  }
  return `'${topic}' 회의는 ${state.max_turns}턴 중 ${state.done_count}턴까지 저장돼 있어요. 다음 턴이 아직 큐에 없어요 — 에이전트 방에서 이어갈 수 있어요.`;
}

// ── 일반 단톡방에서 회의 열기 ────────────────────────────────
function tokens(text) {
  return flat(text)
    .replace(/[^0-9A-Za-z\uAC00-\uD7A3]+/g, ' ')
    .toLowerCase()
    .split(' ')
    .filter((word) => word.length >= 2);
}

export function similarTopic(a, b) {
  const left = new Set(tokens(a));
  const right = new Set(tokens(b));
  if (!left.size || !right.size) return false;
  const small = left.size <= right.size ? left : right;
  const big = left.size <= right.size ? right : left;
  let hit = 0;
  for (const word of small) if (big.has(word)) hit += 1;
  return hit / small.size >= 0.6;
}

function recentlyActive(state) {
  if (!state || !state.has_pending) return false;
  const at = Date.parse(state.last_at);
  if (!Number.isFinite(at)) return true;
  return Date.now() - at <= DUPLICATE_WINDOW_MS;
}

// 반환: { created, reply, meeting, item }
export async function openMeetingForChat(env, { text, turns = 4, topic = '' } = {}) {
  const wanted = clip(topic || meetingTopicFrom(text), 80) || '새 회의';
  const state = await latestMeeting(env);

  // 같은 주제 회의가 아직 돌고 있으면 새로 열지 않고 실제 진행 상황을 알려 준다.
  if (state && recentlyActive(state) && (similarTopic(state.topic, wanted) || similarTopic(state.topic, text))) {
    return {
      created: false,
      duplicate: true,
      reply: statusText(state),
      meeting: {
        id: state.meeting_id,
        topic: state.topic,
        turn_index: state.last_turn,
        max_turns: state.max_turns,
        turns_left: Math.max(0, state.max_turns - state.last_turn),
        status: state.has_pending ? 'pending' : 'done',
      },
      item: null,
    };
  }

  const { item, meeting } = await createMeeting(env, {
    message: text,
    turns,
    topic: wanted,
    mode: 'meeting',
  });
  return { created: true, duplicate: false, reply: openNotice(meeting.topic, meeting.max_turns), meeting, item };
}

export async function meetingStatusText(env) {
  return statusText(await latestMeeting(env));
}

// ── 회의가 끝났을 때 일반 단톡방에 결과 올리기 ───────────────
export function digestBody(topic, turns) {
  const list = turns.slice();
  const total = list.length;
  if (!total) return '';
  const last = list[list.length - 1];
  const perTurn = total >= 7 ? 220 : total >= 5 ? 300 : 380;
  const lines = [`🤝 '${clip(topic || '자동 회의', 60)}' 자동 회의 ${total}턴 결과`, ''];
  list.slice(0, -1).forEach((turn, index) => {
    const who = (turn.speaker && turn.speaker.name) || '멤버';
    lines.push(`${index + 1}. ${who} — ${clip(turn.reply, perTurn)}`);
  });
  lines.push('');
  lines.push(`✅ 결론 (${(last.speaker && last.speaker.name) || '마지막 턴'})`);
  // 마지막 답이 이미 "결론:"으로 시작하면 머리말과 겹치지 않게 한 번만 남긴다.
  lines.push(clip(String(last.reply || '').replace(/^\s*결론\s*[:：]\s*/u, ''), 1200));
  lines.push('');
  lines.push('전체 대화는 🤝 에이전트 방에서 볼 수 있어요.');
  return lines.join('\n').slice(0, 3950);
}

function digestId(meetingId) {
  return `msg_digest_${String(meetingId || '').replace(/[^A-Za-z0-9_-]/g, '')}`.slice(0, 64);
}

// 같은 회의는 한 번만 올라간다 — id 를 회의 id 로 고정해 두고, 이미 있으면 아무것도 하지 않는다.
export async function postMeetingDigest(env, item) {
  const meetingId = String((item && item.meeting_id) || '');
  if (!meetingId) return null;
  const maxTurns = Number(item && item.max_turns) || 0;
  if (maxTurns < 2) return null;

  const turns = await listItems(env, { meetingId, limit: 50 });
  if (turns.some((turn) => turn.status !== 'done')) return null;
  const done = turns.filter((turn) => turn.status === 'done' && turn.reply);
  if (done.length < maxTurns) return null;

  const id = digestId(meetingId);
  const existing = await env.DB.prepare('SELECT id FROM messages WHERE id = ?').bind(id).first();
  if (existing) return null;

  const topic = (done[0] && done[0].topic) || String((item && item.topic) || '');
  const body = digestBody(topic, done);
  if (!body) return null;
  return insertMessage(env, { id, kind: 'message', sender: DIGEST_SENDER, body });
}
