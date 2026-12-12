// 메시지 저장소 — D1 조회·등록·삭제와 시간 표기
import { getMediaMetaMany } from './media.js';
import { HttpError } from './http.js';
import { archiveRows, deleteRowsByIds, messageTitle, MESSAGE_COLUMNS } from './trash.js';

export const DOC_URL =
  'https://docs.google.com/document/d/YOUR_DOC_ID/edit';

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

export function kstStamp(date = new Date()) {
  const t = new Date(date.getTime() + KST_OFFSET_MS);
  const p = (n) => String(n).padStart(2, '0');
  return `${t.getUTCFullYear()}-${p(t.getUTCMonth() + 1)}-${p(t.getUTCDate())} ${p(t.getUTCHours())}:${p(t.getUTCMinutes())}`;
}

function rowToItem(row) {
  return {
    id: row.id,
    kind: row.kind === 'agenda' ? 'agenda' : 'message',
    sender: row.sender,
    title: row.title || '',
    body: row.body || '',
    created_at: row.created_at,
    time: row.local_time || '',
    media_id: row.media_id || '',
    media: null,
  };
}

export async function listMessages(env) {
  const { results } = await env.DB.prepare(
    'SELECT id, kind, sender, title, body, created_at, local_time, media_id FROM messages ORDER BY created_at ASC, rowid ASC',
  ).all();
  const items = (results || []).map(rowToItem);
  // 사진·영상이 붙은 말풍선에는 미리보기·재생에 필요한 메타(종류·유튜브 같은 썸네일)를 함께 실어 준다.
  const ids = items.map((item) => item.media_id).filter(Boolean);
  if (ids.length) {
    const map = await getMediaMetaMany(env, ids);
    for (const item of items) {
      if (item.media_id) item.media = map.get(item.media_id) || null;
    }
  }
  return items;
}

export async function listRoles(env) {
  const { results } = await env.DB.prepare(
    'SELECT name, tone, description FROM roles ORDER BY position ASC, name ASC',
  ).all();
  return (results || []).map((row) => ({
    name: row.name,
    tone: row.tone,
    description: row.description,
  }));
}

const TONES = new Set(['pickle', 'muse', 'keyring', 'user']);

export function normalizeSender(name) {
  const sender = String(name || '').trim().slice(0, 40) || '노이님';
  return sender;
}

export function senderTone(sender) {
  if (sender.includes('노이') || sender.includes('사용자')) return 'user';
  if (sender.includes('피클') || sender.includes('소소')) return 'pickle';
  if (sender.includes('뮤즈') || sender.toLowerCase().includes('muse')) return 'muse';
  if (sender.includes('키링') || sender.toLowerCase().includes('keyring')) return 'keyring';
  return 'other';
}

// id 를 넘기면 그 id 로 저장한다 — 회의 결과 요약처럼 '한 번만' 올라가야 하는 말풍선에 쓴다
// (부르는 쪽이 먼저 SELECT 로 있는지 확인하고 부른다).
export async function insertMessage(env, { kind, sender, title, body, at, mediaId, id: fixedId }) {
  const when = at instanceof Date ? at : new Date();
  const cleanKind = kind === 'agenda' ? 'agenda' : 'message';
  const cleanTitle = cleanKind === 'agenda' ? String(title || '').trim().slice(0, 120) : '';
  const cleanBody = String(body || '').trim().slice(0, 4000);
  const cleanMedia = String(mediaId || '').trim().slice(0, 64);
  const id = String(fixedId || '').trim().slice(0, 64) || 'msg_' + crypto.randomUUID().replace(/-/g, '').slice(0, 20);

  await env.DB.prepare(
    'INSERT INTO messages (id, kind, sender, title, body, created_at, local_time, media_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(
      id,
      cleanKind,
      normalizeSender(sender),
      cleanTitle,
      cleanBody,
      when.toISOString(),
      kstStamp(when),
      cleanMedia,
    )
    .run();

  return {
    id,
    kind: cleanKind,
    sender: normalizeSender(sender),
    title: cleanTitle,
    body: cleanBody,
    created_at: when.toISOString(),
    time: kstStamp(when),
    media_id: cleanMedia,
    media: null,
  };
}

// 한 항목 삭제 — 바로 없애지 않고 휴지통에 담은 뒤 원래 표에서 지운다(2026-12-11).
export async function deleteMessage(env, id) {
  const { results } = await env.DB.prepare(`SELECT ${MESSAGE_COLUMNS} FROM messages WHERE id = ?`)
    .bind(id)
    .all();
  const row = (results || [])[0];
  if (!row) return false;
  await archiveRows(env, {
    source: 'chat',
    kind: 'message',
    title: messageTitle(row),
    rows: [row],
  });
  const removed = await deleteRowsByIds(env, 'messages', [row.id]);
  return removed > 0;
}

// 말풍선 선택 삭제(2026-12-11 v30) — 고른 말풍선·안건을 한 번에 휴지통으로 옮긴다.
//   · 담은 행은 같은 batch_id 로 묶여 🗑️ 휴지통에서 한 항목으로 보이고 한 번에 복원된다.
//   · 지우기는 휴지통에 담은 바로 그 행의 id 로만 한다(그 사이 새로 온 말풍선은 살아남는다).
//   · 없는 id 가 섞여 있어도 있는 것만 처리하고, 하나도 없으면 removed 0 으로 조용히 끝낸다.
export const MAX_BATCH_DELETE = 100;

export function cleanIdList(value, limit = MAX_BATCH_DELETE) {
  const raw = Array.isArray(value) ? value : value == null ? [] : [value];
  const seen = new Set();
  const list = [];
  for (const entry of raw) {
    const id = String(entry == null ? '' : entry).trim();
    if (!id || id.length > 64 || seen.has(id)) continue;
    seen.add(id);
    list.push(id);
    if (list.length >= limit) break;
  }
  return list;
}

export async function deleteMessages(env, ids) {
  const list = cleanIdList(ids);
  if (!list.length) {
    throw new HttpError(400, 'ids_required', '지울 말풍선을 하나 이상 골라 주세요.');
  }

  const rows = [];
  for (let i = 0; i < list.length; i += 50) {
    const slice = list.slice(i, i + 50);
    const marks = slice.map(() => '?').join(', ');
    const { results } = await env.DB.prepare(
      `SELECT ${MESSAGE_COLUMNS} FROM messages WHERE id IN (${marks}) ORDER BY created_at ASC, rowid ASC`,
    )
      .bind(...slice)
      .all();
    rows.push(...(results || []));
  }
  if (!rows.length) return { removed: 0, trashed: 0, ids: [] };

  const first = messageTitle(rows[0]);
  const title = rows.length > 1 ? `${first} 외 ${rows.length - 1}건` : first;
  await archiveRows(env, {
    source: 'chat',
    kind: 'select',
    title,
    rows,
  });
  const removed = await deleteRowsByIds(env, 'messages', rows.map((row) => row.id));
  return { removed, trashed: rows.length, ids: rows.map((row) => row.id) };
}

// 기본방 대화 전체 초기화 — messages(말풍선·안건)만 비운다.
// roles·calendar_events·settings·media 같은 다른 표는 절대 건드리지 않는다.
// 비우기 전에 전부 휴지통에 담아 두므로 [🗑️ 휴지통]에서 통째로 되돌릴 수 있다.
export async function clearMessages(env) {
  const { results } = await env.DB.prepare(
    `SELECT ${MESSAGE_COLUMNS} FROM messages ORDER BY created_at ASC, rowid ASC`,
  ).all();
  const rows = results || [];
  if (!rows.length) return 0;
  await archiveRows(env, {
    source: 'chat',
    kind: 'clear',
    title: '비서톡 대화 전체',
    rows,
  });
  // 담은 바로 그 행만 id 로 지운다 — 그 사이에 새로 온 말풍선은 살린다.
  return deleteRowsByIds(env, 'messages', rows.map((row) => row.id));
}

export { TONES, senderTone as toneOf };
