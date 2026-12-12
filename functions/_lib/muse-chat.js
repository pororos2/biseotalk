// 에이전트 채팅방 — 피클 AI + 메타 뮤즈 자동 회의 큐 (D1 muse_chat_items)
//
// 흐름
//   노이님(웹) → POST /api/muse-chat/send → 1턴(source='agent-room') 대기
//   메타 뮤즈가 60초마다 signal→pending→reply 로 'web'/'agent-room' 만 답한다
//   피클 AI 는 5분마다 check.sh → pending(source='pickle') 이 있을 때만 깨어 답한다
//   턴이 남아 있으면 다음 턴을 반대편(source)으로 하나만 큐에 넣는다.
//
// 무한 루프를 막는 세 가지
//   1) meeting_turns 는 1~10 (2 이상이면 자동 회의), turns_left 가 0이면 끝.
//   2) pending→done 으로 '실제로 바뀐' 요청만 다음 턴을 만든다(중복 reply 는 아무것도 안 만든다).
//   3) 같은 meeting_id 에 pending 턴이 있으면 새로 만들지 않고,
//      턴 id 를 `${meeting_id}_t${n}` 으로 고정해 INSERT OR IGNORE 로도 한 번만 들어가게 한다.
import { HttpError } from './http.js';
import { archiveRows, deleteRowsByIds, excerpt as trashExcerpt, MUSE_COLUMNS } from './trash.js';

export const SOURCES = ['web', 'agent-room', 'pickle'];
export const MAX_TURNS = 10;
export const DEFAULT_MEETING_TURNS = 4;
export const MAX_MESSAGE = 2000;
export const MAX_REPLY = 4000;

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

export function kstStamp(iso) {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '';
  const t = new Date(parsed.getTime() + KST_OFFSET_MS);
  const p = (n) => String(n).padStart(2, '0');
  return `${t.getUTCFullYear()}-${p(t.getUTCMonth() + 1)}-${p(t.getUTCDate())} ${p(t.getUTCHours())}:${p(t.getUTCMinutes())}`;
}

// 턴을 맡는 쪽 — agent-room(웹 요청·메타 뮤즈) / pickle(피클 AI)
export function speakerOf(source) {
  return source === 'pickle'
    ? { key: 'pickle', name: '피클 AI' }
    : { key: 'muse', name: '메타 뮤즈' };
}

export function maxTurnsLabel(maxTurns) {
  const n = Number(maxTurns) || 0;
  return n <= 1 ? '1회 질문' : `자동 회의 ${n}턴`;
}

export function parseTurns(value, fallback = DEFAULT_MEETING_TURNS) {
  if (value === undefined || value === null || value === '') return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > MAX_TURNS) {
    throw new HttpError(422, 'bad_meeting_turns', `meeting_turns 는 1~${MAX_TURNS} 사이의 정수여야 합니다.`);
  }
  return n;
}

function excerpt(text, limit) {
  const flat = String(text || '').replace(/\s+/g, ' ').trim();
  return flat.length > limit ? flat.slice(0, limit).trim() + '…' : flat;
}

export function topicOf(message) {
  const first = String(message || '')
    .split(/\r?\n/)[0]
    .replace(/^\[자동 회의[^\]]*\]\s*/u, '')
    .replace(/^주제\s*[:：]\s*/u, '')
    .trim();
  return excerpt(first || message, 60);
}

function turnHeader(index, maxTurns, topic) {
  return `[자동 회의 ${index}/${maxTurns}] 주제: ${topic}`;
}

// 다음 턴 본문 — 머리말(자동 회의 n/N · 주제) + 직전 답변 인용 + 이번 턴에 할 일
export function buildTurnMessage({ index, maxTurns, topic, userMessage, prev }) {
  if (index <= 1) {
    const text = String(userMessage || '').trim();
    if (maxTurns <= 1) return text;
    return `${turnHeader(1, maxTurns, topic)}\n${text}`;
  }
  const source = index % 2 === 1 ? 'agent-room' : 'pickle';
  const header = turnHeader(index, maxTurns, topic);
  const quote = prev
    ? `직전 답변(${prev.speaker || speakerOf(prev.source).name}) 요약: "${excerpt(prev.reply, 220)}"`
    : '';
  const ask =
    index >= maxTurns
      ? '마지막 턴입니다. 앞선 의견을 종합해 결론과 노이님이 바로 할 일 2~3가지를 3~6문장으로 정리하고 멈춰 주세요.'
      : source === 'pickle'
        ? '이 기획안을 실행 가능성·일정·비용 기준으로 확인하고, 현실적으로 조정할 점을 3~5문장으로 보태 주세요.'
        : '피클의 확인 내용을 반영해 빠진 부분을 보완하고, 다음에 판단할 거리를 3~5문장으로 정리해 주세요.';
  return [header, quote, ask].filter(Boolean).join('\n');
}

export function rowToItem(row) {
  const created = String(row.created_at || '');
  const replied = String(row.replied_at || '');
  return {
    id: row.id,
    message: row.message || '',
    source: SOURCES.includes(row.source) ? row.source : 'web',
    speaker: speakerOf(row.source),
    status: row.status === 'done' ? 'done' : 'pending',
    reply: row.reply || '',
    created_at: created,
    time: kstStamp(created),
    replied_at: replied,
    replied_time: replied ? kstStamp(replied) : '',
    acked: Number(row.acked) === 1,
    meeting_id: row.meeting_id || '',
    topic: row.topic || '',
    turn_index: Number(row.turn_index) || 0,
    max_turns: Number(row.max_turns) || 0,
    turns_left: Number(row.turns_left) || 0,
  };
}

const COLUMNS =
  'id, message, source, status, reply, created_at, replied_at, acked, meeting_id, topic, turn_index, max_turns, turns_left';

function newToken(len = 12) {
  const raw = crypto.randomUUID().replace(/-/g, '');
  return raw.slice(0, len);
}

async function insertItem(env, item) {
  const result = await env.DB.prepare(
    `INSERT OR IGNORE INTO muse_chat_items (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      item.id,
      item.message,
      item.source,
      item.status,
      item.reply || '',
      item.created_at,
      item.replied_at || null,
      item.acked ? 1 : 0,
      item.meeting_id,
      item.topic,
      item.turn_index,
      item.max_turns,
      item.turns_left,
    )
    .run();
  return Number(result?.meta?.changes || 0) > 0;
}

// 새 회의(또는 1회 질문)를 큐에 넣는다. 첫 턴은 늘 agent-room(메타 뮤즈)이 맡는다.
export async function createMeeting(env, { message, turns, topic, mode = 'meeting' }) {
  const text = String(message == null ? '' : message).trim();
  if (!text) throw new HttpError(400, 'empty_message', '보낼 말을 적어 주세요.');
  if (text.length > MAX_MESSAGE) {
    throw new HttpError(400, 'too_long', `한 번에 ${MAX_MESSAGE}자까지 보낼 수 있어요.`);
  }
  const fallback = mode === 'single' ? 1 : DEFAULT_MEETING_TURNS;
  const maxTurns = parseTurns(turns, fallback);
  const cleanTopic = (String(topic || '').trim() || topicOf(text)).slice(0, 80);
  const meetingId = `mt_${newToken(12)}`;
  const now = new Date().toISOString();

  const item = {
    id: `${meetingId}_t1`,
    message: buildTurnMessage({ index: 1, maxTurns, topic: cleanTopic, userMessage: text }),
    source: 'agent-room',
    status: 'pending',
    reply: '',
    created_at: now,
    replied_at: null,
    acked: false,
    meeting_id: meetingId,
    topic: cleanTopic,
    turn_index: 1,
    max_turns: maxTurns,
    turns_left: maxTurns - 1,
  };
  await insertItem(env, item);
  return { item: rowToItem(item), meeting: meetingSummary(rowToItem(item)) };
}

export function meetingSummary(item) {
  if (!item || !item.meeting_id) return null;
  return {
    id: item.meeting_id,
    topic: item.topic,
    turn_index: item.turn_index,
    max_turns: item.max_turns,
    turns_left: item.turns_left,
    source: item.source,
    status: item.status,
  };
}

// 다음 턴을 큐에 넣는다 — 조건을 모두 통과할 때만.
export async function enqueueNextTurn(env, row, replyText) {
  const maxTurns = Number(row.max_turns) || 0;
  const index = Number(row.turn_index) || 0;
  if (maxTurns < 2 || index < 1 || index >= maxTurns) return null;
  const meetingId = String(row.meeting_id || '');
  if (!meetingId) return null;

  const pending = await env.DB.prepare(
    "SELECT id FROM muse_chat_items WHERE meeting_id = ? AND status = 'pending' LIMIT 1",
  )
    .bind(meetingId)
    .first();
  if (pending) return null;

  const nextIndex = index + 1;
  const source = row.source === 'pickle' ? 'agent-room' : 'pickle';
  const item = {
    id: `${meetingId}_t${nextIndex}`,
    message: buildTurnMessage({
      index: nextIndex,
      maxTurns,
      topic: row.topic || '',
      prev: { speaker: speakerOf(row.source).name, source: row.source, reply: replyText || row.reply || '' },
    }),
    source,
    status: 'pending',
    reply: '',
    created_at: new Date().toISOString(),
    replied_at: null,
    acked: false,
    meeting_id: meetingId,
    topic: row.topic || '',
    turn_index: nextIndex,
    max_turns: maxTurns,
    turns_left: Math.max(0, maxTurns - nextIndex),
  };
  // 턴 번호가 정해져 있으니 같은 회의의 같은 턴은 두 번 들어가지 않는다(동시 요청 대비).
  const added = await insertItem(env, item);
  return added ? rowToItem(item) : null;
}

// 답장 저장 — pending→done 으로 '실제로 바뀐' 경우에만 다음 턴을 만든다.
export async function applyReply(env, { id, reply }) {
  const cleanId = String(id == null ? '' : id).trim();
  if (!cleanId) throw new HttpError(400, 'id_required', '어느 항목에 답하는지 id 가 필요합니다.');
  const text = String(reply == null ? '' : reply).trim();
  if (!text) throw new HttpError(400, 'empty_reply', '답장 내용이 비어 있습니다.');
  if (text.length > MAX_REPLY) {
    throw new HttpError(400, 'reply_too_long', `답장은 ${MAX_REPLY}자까지 저장합니다.`);
  }

  const row = await env.DB.prepare(`SELECT ${COLUMNS} FROM muse_chat_items WHERE id = ?`).bind(cleanId).first();
  if (!row) throw new HttpError(404, 'not_found', '그 id 의 항목이 없습니다.');

  // 이미 답한 항목에 또 답해도 다음 턴을 다시 만들지 않는다.
  if (row.status === 'done') {
    return { duplicate: true, item: rowToItem(row), next: null };
  }

  const now = new Date().toISOString();
  const result = await env.DB.prepare(
    "UPDATE muse_chat_items SET status = 'done', reply = ?, replied_at = ? WHERE id = ? AND status = 'pending'",
  )
    .bind(text, now, cleanId)
    .run();

  if (!(Number(result?.meta?.changes || 0) > 0)) {
    const fresh = await env.DB.prepare(`SELECT ${COLUMNS} FROM muse_chat_items WHERE id = ?`).bind(cleanId).first();
    return { duplicate: true, item: rowToItem(fresh || row), next: null };
  }

  const merged = { ...row, status: 'done', reply: text, replied_at: now };
  const next = await enqueueNextTurn(env, merged, text);
  return { duplicate: false, item: rowToItem(merged), next };
}

export async function listItems(env, { status = '', source = '', meetingId = '', since = '', limit = 60 } = {}) {
  const where = [];
  const params = [];
  if (status) {
    where.push('status = ?');
    params.push(status);
  }
  if (source) {
    where.push('source = ?');
    params.push(source);
  }
  if (meetingId) {
    where.push('meeting_id = ?');
    params.push(meetingId);
  }
  if (since) {
    where.push('(created_at > ? OR (replied_at IS NOT NULL AND replied_at > ?))');
    params.push(since, since);
  }
  const size = Math.min(Math.max(Number(limit) || 60, 1), 200);
  const sql = `SELECT ${COLUMNS} FROM muse_chat_items${where.length ? ' WHERE ' + where.join(' AND ') : ''} ORDER BY created_at DESC, rowid DESC LIMIT ${size}`;
  const { results } = await env.DB.prepare(sql).bind(...params).all();
  // 화면·릴레이 모두 시간 순서대로 읽으므로 오래된 것부터 돌려준다.
  return (results || []).map(rowToItem).reverse();
}

export async function countPending(env) {
  const { results } = await env.DB.prepare(
    "SELECT source, COUNT(*) AS n FROM muse_chat_items WHERE status = 'pending' GROUP BY source",
  ).all();
  const bySource = { web: 0, 'agent-room': 0, pickle: 0 };
  let total = 0;
  for (const row of results || []) {
    const n = Number(row.n) || 0;
    if (Object.prototype.hasOwnProperty.call(bySource, row.source)) bySource[row.source] = n;
    total += n;
  }
  return { total, bySource };
}

export async function ackItems(env, ids) {
  const list = (Array.isArray(ids) ? ids : [ids])
    .map((value) => String(value == null ? '' : value).trim())
    .filter(Boolean)
    .slice(0, 200);
  if (!list.length) return 0;
  const marks = list.map(() => '?').join(', ');
  const result = await env.DB.prepare(
    `UPDATE muse_chat_items SET acked = 1 WHERE status = 'done' AND id IN (${marks})`,
  )
    .bind(...list)
    .run();
  return Number(result?.meta?.changes || 0);
}

// ── 회의 주제 목록 · 주제별 삭제 · 전체 비우기 (2026-12-11 🏡 방 관리 메뉴) ──
// muse_chat_items 한 줄이 한 턴이므로, 화면에 보여 줄 '회의 주제 목록'은 meeting_id 로 묶어 만든다.
// topic 은 그 회의의 첫 턴(1번) 주제를 쓴다 — 이후 턴도 같은 주제를 들고 있지만 1턴이 원문이다.
export async function listMeetings(env, { limit = 60 } = {}) {
  const size = Math.min(Math.max(Number(limit) || 60, 1), 200);
  const { results } = await env.DB.prepare(
    `SELECT meeting_id,
            COUNT(*) AS turn_count,
            SUM(CASE WHEN status = 'done' THEN 1 ELSE 0 END) AS done_count,
            SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending_count,
            MAX(created_at) AS last_at,
            MAX(rowid) AS last_row,
            MIN(created_at) AS first_at,
            MAX(turn_index) AS last_turn,
            MAX(max_turns) AS max_turns,
            GROUP_CONCAT(id) AS ids,
            (SELECT topic FROM muse_chat_items AS t2
              WHERE t2.meeting_id = muse_chat_items.meeting_id
              ORDER BY t2.turn_index ASC, t2.created_at ASC LIMIT 1) AS topic
       FROM muse_chat_items
      GROUP BY meeting_id
      ORDER BY last_at DESC, last_row DESC
      LIMIT ${size}`,
  ).all();

  return (results || []).map((row) => {
    const pending = Number(row.pending_count) || 0;
    return {
      meeting_id: row.meeting_id || '',
      topic: row.topic || '',
      turn_count: Number(row.turn_count) || 0,
      done_count: Number(row.done_count) || 0,
      pending_count: pending,
      has_pending: pending > 0,
      last_turn: Number(row.last_turn) || 0,
      max_turns: Number(row.max_turns) || 0,
      first_at: String(row.first_at || ''),
      last_at: String(row.last_at || ''),
      time: kstStamp(String(row.last_at || '')),
      ids: String(row.ids || '').split(',').filter(Boolean),
    };
  });
}

// 주제 하나(meeting_id) 또는 한 턴(id) 또는 고른 id 들을 **휴지통으로 옮긴 뒤** 지운다.
// 지운 턴이 pending 이었다면 그 회의는 그 자리에서 멈춘다(다음 턴을 만들 답장이 사라지므로).
// 담아 둔 행은 🗑️ 휴지통에서 ↩️ 복원할 수 있다.
async function rowsForIds(env, ids) {
  const rows = [];
  for (let i = 0; i < ids.length; i += 50) {
    const slice = ids.slice(i, i + 50);
    const marks = slice.map(() => '?').join(', ');
    const { results } = await env.DB.prepare(
      `SELECT ${MUSE_COLUMNS} FROM muse_chat_items WHERE id IN (${marks}) ORDER BY created_at ASC, rowid ASC`,
    )
      .bind(...slice)
      .all();
    rows.push(...(results || []));
  }
  return rows;
}

function topicTitle(rows) {
  const first = rows[0] || {};
  return trashExcerpt(first.topic || first.message || '에이전트 방 대화', 44);
}

export async function deleteMeetingRows(env, { meetingId, id, ids } = {}) {
  const single = String(id == null ? '' : id).trim();
  if (single) {
    const rows = await rowsForIds(env, [single]);
    if (!rows.length) return { removed: 0, target: single, trashed: 0 };
    await archiveRows(env, {
      source: 'muse',
      kind: 'turn',
      title: topicTitle(rows),
      meetingId: rows[0].meeting_id || '',
      rows,
    });
    const removed = await deleteRowsByIds(env, 'muse_chat_items', rows.map((row) => row.id));
    return { removed, target: single, trashed: rows.length };
  }

  const list = Array.isArray(ids)
    ? ids.map((value) => String(value == null ? '' : value).trim()).filter(Boolean).slice(0, 200)
    : [];
  if (list.length) {
    const rows = await rowsForIds(env, list);
    if (!rows.length) return { removed: 0, target: 'ids', trashed: 0 };
    await archiveRows(env, {
      source: 'muse',
      kind: 'batch',
      title: topicTitle(rows),
      meetingId: rows[0].meeting_id || '',
      rows,
    });
    const removed = await deleteRowsByIds(env, 'muse_chat_items', rows.map((row) => row.id));
    return { removed, target: 'ids', trashed: rows.length };
  }

  const meeting = String(meetingId == null ? '' : meetingId).trim();
  if (!meeting) {
    throw new HttpError(400, 'meeting_id_required', '어느 회의를 지울지 meeting_id 가 필요합니다.');
  }
  const { results } = await env.DB.prepare(
    `SELECT ${MUSE_COLUMNS} FROM muse_chat_items WHERE meeting_id = ? ORDER BY created_at ASC, rowid ASC`,
  )
    .bind(meeting)
    .all();
  const rows = results || [];
  if (!rows.length) return { removed: 0, target: meeting, trashed: 0 };
  await archiveRows(env, {
    source: 'muse',
    kind: 'meeting',
    title: topicTitle(rows),
    meetingId: meeting,
    rows,
  });
  const removed = await deleteRowsByIds(env, 'muse_chat_items', rows.map((row) => row.id));
  return { removed, target: meeting, trashed: rows.length };
}

// 에이전트 방 전체 비우기 — muse_chat_items 의 모든 턴을 휴지통에 담은 뒤 지운다.
export async function clearItems(env) {
  const { results } = await env.DB.prepare(
    `SELECT ${MUSE_COLUMNS} FROM muse_chat_items ORDER BY created_at ASC, rowid ASC`,
  ).all();
  const rows = results || [];
  if (!rows.length) return 0;
  await archiveRows(env, {
    source: 'muse',
    kind: 'clear',
    title: '에이전트 방 전체',
    rows,
  });
  return deleteRowsByIds(env, 'muse_chat_items', rows.map((row) => row.id));
}

// ── 릴레이 인증 ─────────────────────────────────────────────
function safeEqual(a, b) {
  const left = String(a);
  const right = String(b);
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return diff === 0;
}

export function relayKeyFrom(request) {
  const header = String(request.headers.get('x-api-key') || '').trim();
  if (header) return header;
  const auth = String(request.headers.get('authorization') || '').trim();
  const match = /^Bearer\s+(.+)$/i.exec(auth);
  return match ? match[1].trim() : '';
}

export function requireRelayKey(request, env) {
  const expected = String(env.RELAY_SHARED_KEY || '').trim();
  if (!expected) {
    throw new HttpError(500, 'relay_key_missing', '서버에 RELAY_SHARED_KEY 가 설정되지 않았습니다.');
  }
  const provided = relayKeyFrom(request);
  if (!provided || !safeEqual(provided, expected)) {
    throw new HttpError(401, 'unauthorized', 'X-API-Key 가 올바르지 않습니다.');
  }
}
