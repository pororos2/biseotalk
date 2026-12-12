// 🗑️ 휴지통 — 지운 대화·회의를 곧바로 없애지 않고 D1 trash_items 에 담아 둔다.
//
//   1) 지우는 쪽은 먼저 원래 행을 읽어 휴지통에 넣고(archiveRows), 그 다음 원래 표에서 지운다.
//      → 담은 것과 지운 것이 같은 행이라는 보장(지우기는 id 목록으로만 한다).
//   2) 복원은 담아 둔 행을 원래 표에 INSERT OR IGNORE 로 되돌리고 휴지통에서 뺀다.
//      같은 id 가 이미 있으면 그 행은 건너뛴다(중복 복원해도 안전).
//   3) 영구 삭제는 휴지통 행만 지운다. 원래 표는 건드리지 않는다.
//
//   payload 는 38,000자 단위로 조각내고 조각들은 같은 batch_id 로 묶는다 —
//   D1 의 SQL 문 길이 제한(100KB)과 바인딩 개수 제한(100개)을 넘지 않게 하기 위해서다.
import { HttpError } from './http.js';

export const MAX_PAYLOAD_CHARS = 38000;
// D1 은 한 번에 바인딩 100개까지만 받는다 — 한 문장에 넣는 id 는 50개로 묶는다.
const ID_CHUNK = 50;
const STATEMENT_CHUNK = 50;

const MESSAGE_COLUMNS = 'id, kind, sender, title, body, created_at, local_time, media_id';
const MUSE_COLUMNS =
  'id, message, source, status, reply, created_at, replied_at, acked, meeting_id, topic, turn_index, max_turns, turns_left';

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

export function kstStamp(iso) {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '';
  const t = new Date(parsed.getTime() + KST_OFFSET_MS);
  const p = (n) => String(n).padStart(2, '0');
  return `${t.getUTCFullYear()}-${p(t.getUTCMonth() + 1)}-${p(t.getUTCDate())} ${p(t.getUTCHours())}:${p(t.getUTCMinutes())}`;
}

function newToken(len = 16) {
  const raw = (crypto.randomUUID ? crypto.randomUUID() : String(Math.random())).replace(/-/g, '');
  return raw.slice(0, len);
}

export function excerpt(text, limit = 40) {
  const flat = String(text || '').replace(/\s+/g, ' ').trim();
  return flat.length > limit ? flat.slice(0, limit).trim() + '…' : flat;
}

// 삭제 응답·목록에 쓰는 제목 — 안건은 제목이, 말풍선은 본문 앞부분이 제목이 된다.
export function messageTitle(row) {
  const kind = row && row.kind === 'agenda' ? 'agenda' : 'message';
  if (kind === 'agenda') return excerpt(row.title || row.body || '안건', 44) || '안건';
  return excerpt(row.body || '(빈 말풍선)', 44) || '말풍선';
}

// 한 번에 여러 문장을 보낸다 — D1 batch 가 있으면 트랜잭션처럼, 없으면 하나씩.
async function runStatements(env, statements) {
  if (!statements.length) return 0;
  let changed = 0;
  if (typeof env.DB.batch === 'function') {
    for (let i = 0; i < statements.length; i += STATEMENT_CHUNK) {
      const slice = statements.slice(i, i + STATEMENT_CHUNK);
      const results = await env.DB.batch(slice);
      for (const result of results || []) changed += Number(result?.meta?.changes || 0);
    }
    return changed;
  }
  for (const statement of statements) {
    const result = await statement.run();
    changed += Number(result?.meta?.changes || 0);
  }
  return changed;
}

// 원래 표에서 id 목록으로만 지운다 — 휴지통에 담은 바로 그 행만 사라지게.
export async function deleteRowsByIds(env, table, ids) {
  const list = (Array.isArray(ids) ? ids : []).map((id) => String(id == null ? '' : id).trim()).filter(Boolean);
  if (!list.length) return 0;
  if (table !== 'messages' && table !== 'muse_chat_items') {
    throw new HttpError(500, 'bad_table', '지울 표 이름이 올바르지 않습니다.');
  }
  let removed = 0;
  for (let i = 0; i < list.length; i += ID_CHUNK) {
    const slice = list.slice(i, i + ID_CHUNK);
    const marks = slice.map(() => '?').join(', ');
    const result = await env.DB.prepare(`DELETE FROM ${table} WHERE id IN (${marks})`)
      .bind(...slice)
      .run();
    removed += Number(result?.meta?.changes || 0);
  }
  return removed;
}

// 원래 행들을 휴지통에 담는다. 담은 행이 없으면 null.
export async function archiveRows(env, { source, kind = 'batch', title = '', meetingId = '', rows, at = new Date() }) {
  const list = Array.isArray(rows) ? rows.filter(Boolean) : [];
  if (!list.length) return null;

  const batchId = `tb_${newToken(16)}`;
  const deletedAt = at instanceof Date ? at.toISOString() : String(at || new Date().toISOString());
  const cleanTitle = String(title || '').slice(0, 120);
  const cleanMeeting = String(meetingId || '').slice(0, 80);

  const chunks = [];
  let current = [];
  let size = 0;
  for (const row of list) {
    const text = JSON.stringify(row);
    if (current.length && size + text.length > MAX_PAYLOAD_CHARS) {
      chunks.push(current);
      current = [];
      size = 0;
    }
    current.push(row);
    size += text.length;
  }
  if (current.length) chunks.push(current);

  const statements = chunks.map((chunk, index) =>
    env.DB.prepare(
      `INSERT INTO trash_items (id, batch_id, source, kind, title, meeting_id, row_count, payload, deleted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      `${batchId}_${index}`,
      batchId,
      source === 'muse' ? 'muse' : 'chat',
      String(kind || 'batch').slice(0, 24),
      cleanTitle,
      cleanMeeting,
      chunk.length,
      JSON.stringify(chunk),
      deletedAt,
    ),
  );
  await runStatements(env, statements);
  return { batch_id: batchId, count: list.length, chunks: chunks.length };
}

// ── 목록 ──────────────────────────────────────────────
// 같은 batch_id 의 조각들을 한 항목으로 묶어 최신순으로 돌려준다.
export async function listTrash(env, { limit = 120 } = {}) {
  const size = Math.min(Math.max(Number(limit) || 120, 1), 300);
  const { results } = await env.DB.prepare(
    `SELECT id, batch_id, source, kind, title, meeting_id, row_count, deleted_at
       FROM trash_items
      ORDER BY deleted_at DESC, id ASC
      LIMIT ${size}`,
  ).all();

  const groups = new Map();
  for (const row of results || []) {
    const key = row.batch_id || row.id;
    let group = groups.get(key);
    if (!group) {
      group = {
        id: row.id,
        batch_id: key,
        ids: [],
        source: row.source === 'muse' ? 'muse' : 'chat',
        kind: row.kind || 'batch',
        title: row.title || '',
        meeting_id: row.meeting_id || '',
        count: 0,
        deleted_at: row.deleted_at || '',
      };
      groups.set(key, group);
    }
    group.ids.push(row.id);
    group.count += Number(row.row_count) || 0;
    if (!group.title && row.title) group.title = row.title;
  }

  const items = Array.from(groups.values())
    .sort((a, b) => String(b.deleted_at).localeCompare(String(a.deleted_at)))
    .map((item) => ({
      ...item,
      room: item.source === 'muse' ? '🤝 에이전트 방' : '💬 비서톡',
      time: kstStamp(item.deleted_at),
    }));

  return {
    items,
    count: items.length,
    rows: items.reduce((sum, item) => sum + item.count, 0),
  };
}

async function findTrashRows(env, { id, batchId }) {
  const single = String(id == null ? '' : id).trim();
  const batch = String(batchId == null ? '' : batchId).trim();
  if (single) {
    const { results } = await env.DB.prepare('SELECT * FROM trash_items WHERE id = ?').bind(single).all();
    return results || [];
  }
  if (batch) {
    const { results } = await env.DB.prepare('SELECT * FROM trash_items WHERE batch_id = ? ORDER BY id ASC')
      .bind(batch)
      .all();
    return results || [];
  }
  throw new HttpError(400, 'id_required', '어느 항목을 되돌릴지 id 또는 batch_id 가 필요합니다.');
}

// ── 복원 ──────────────────────────────────────────────
export async function restoreTrash(env, { id, batchId } = {}) {
  const rows = await findTrashRows(env, { id, batchId });
  if (!rows.length) throw new HttpError(404, 'not_found', '휴지통에서 그 항목을 찾지 못했습니다.');

  const statements = [];
  let source = rows[0].source === 'muse' ? 'muse' : 'chat';
  for (const entry of rows) {
    let parsed;
    try {
      parsed = JSON.parse(entry.payload || '[]');
    } catch (err) {
      parsed = [];
    }
    for (const row of Array.isArray(parsed) ? parsed : []) {
      if (!row || typeof row !== 'object') continue;
      if (entry.source === 'muse') {
        source = 'muse';
        statements.push(
          env.DB.prepare(
            `INSERT OR IGNORE INTO muse_chat_items (${MUSE_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          ).bind(
            row.id,
            row.message || '',
            row.source || 'web',
            row.status === 'done' ? 'done' : 'pending',
            row.reply || '',
            row.created_at || new Date().toISOString(),
            row.replied_at || null,
            Number(row.acked) === 1 ? 1 : 0,
            row.meeting_id || '',
            row.topic || '',
            Number(row.turn_index) || 0,
            Number(row.max_turns) || 0,
            Number(row.turns_left) || 0,
          ),
        );
      } else {
        statements.push(
          env.DB.prepare(
            `INSERT OR IGNORE INTO messages (${MESSAGE_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          ).bind(
            row.id,
            row.kind === 'agenda' ? 'agenda' : 'message',
            row.sender || '노이님',
            row.title || '',
            row.body || '',
            row.created_at || new Date().toISOString(),
            row.local_time || kstStamp(row.created_at || new Date().toISOString()),
            row.media_id || '',
          ),
        );
      }
    }
  }

  if (!statements.length) {
    // 담긴 내용이 없거나 깨져 있으면 휴지통에서 지우지 않고 그대로 둔다(잃을 것 없이 남긴다).
    throw new HttpError(422, 'empty_payload', '이 항목에는 되살릴 내용이 없습니다.');
  }
  const restored = await runStatements(env, statements);

  // 복원한 항목은 휴지통에서 뺀다.
  const marks = rows.map(() => '?').join(', ');
  await env.DB.prepare(`DELETE FROM trash_items WHERE id IN (${marks})`)
    .bind(...rows.map((row) => row.id))
    .run();

  return { restored, source, batch_id: rows[0].batch_id || rows[0].id, count: rows.reduce((s, r) => s + (Number(r.row_count) || 0), 0) };
}

// ── 영구 삭제(한 항목) ─────────────────────────────────
export async function purgeTrash(env, { id, batchId } = {}) {
  const rows = await findTrashRows(env, { id, batchId });
  if (!rows.length) throw new HttpError(404, 'not_found', '휴지통에서 그 항목을 찾지 못했습니다.');
  const marks = rows.map(() => '?').join(', ');
  const result = await env.DB.prepare(`DELETE FROM trash_items WHERE id IN (${marks})`)
    .bind(...rows.map((row) => row.id))
    .run();
  return {
    removed: Number(result?.meta?.changes || 0),
    rows: rows.reduce((sum, row) => sum + (Number(row.row_count) || 0), 0),
  };
}

// ── 휴지통 비우기 ─────────────────────────────────────
export async function emptyTrash(env) {
  const before = await env.DB.prepare(
    'SELECT COUNT(*) AS chunks, COALESCE(SUM(row_count), 0) AS rows FROM trash_items',
  ).first();
  const result = await env.DB.prepare('DELETE FROM trash_items').run();
  return {
    removed: Number(result?.meta?.changes || 0),
    rows: Number(before?.rows || 0),
  };
}

export { MESSAGE_COLUMNS, MUSE_COLUMNS };
