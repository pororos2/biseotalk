// 🗑️ 휴지통 (2026-12-11) — 지운 대화·회의가 휴지통에 담기고, 복원·영구 삭제가 되는지
//   node --test tests/
//   · 라이브 D1 은 건드리지 않는다 — 인메모리 SQLite(D1 대역)에서만 움직인다.
import test from 'node:test';
import assert from 'node:assert/strict';

import { makeD1 } from './_d1-sqlite.mjs';
import { resetRateLimits } from '../functions/_lib/rate-limit.js';

import { onRequestGet as trashGet } from '../functions/api/trash/index.js';
import { onRequestPost as trashRestore } from '../functions/api/trash/restore.js';
import { onRequestPost as trashPurge } from '../functions/api/trash/purge.js';
import { onRequestPost as trashEmpty } from '../functions/api/trash/empty.js';
import { onRequestPost as clearChatPost } from '../functions/api/chat/clear.js';
import { onRequestDelete as deleteMessageDelete } from '../functions/api/messages/[id].js';
import { onRequestPost as sendPost } from '../functions/api/muse-chat/send.js';
import { onRequestPost as replyPost } from '../functions/api/muse-chat/reply.js';
import { onRequestPost as deleteMeetingPost } from '../functions/api/muse-chat/delete-meeting.js';
import { onRequestPost as clearAgentPost } from '../functions/api/muse-chat/clear.js';
import { onRequestGet as meetingsGet } from '../functions/api/muse-chat/meetings.js';

const BASE = 'https://ai-meeting-room-db3.pages.dev';
const KEY = 'test-relay-key-0123456789abcdef';
let ipSeq = 0;

function freshEnv() {
  resetRateLimits();
  const d1 = makeD1();
  return { env: { DB: d1.DB, RELAY_SHARED_KEY: KEY }, d1 };
}

function req(path, { method = 'GET', body, origin = BASE, key = null } = {}) {
  ipSeq += 1;
  const headers = { accept: 'application/json', 'cf-connecting-ip': `10.2.0.${ipSeq % 250}` };
  if (origin) headers.origin = origin;
  if (key) headers['x-api-key'] = key;
  if (body !== undefined) headers['content-type'] = 'application/json';
  return new Request(BASE + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function call(handler, request, env, params = {}) {
  const res = await handler({ request, env, params, data: {} });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch (err) {
    json = null;
  }
  return { status: res.status, json };
}

function seedMessages(d1, rows) {
  rows.forEach((row, index) => {
    d1.db
      .prepare(
        'INSERT INTO messages (id, kind, sender, title, body, created_at, local_time, media_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .run(
        row.id,
        row.kind || 'message',
        row.sender || '노이님',
        row.title || '',
        row.body || `본문 ${index}`,
        row.created_at || `2026-12-11T0${index % 10}:00:0${index % 10}.000Z`,
        row.local_time || '2026-12-11 09:00',
        row.media_id || '',
      );
  });
}

function seedOtherTables(d1) {
  d1.db.prepare("INSERT INTO settings (key, value, updated_at) VALUES ('gemini_api_key', 'AQ.test', '2026-12-11')").run();
  d1.db.prepare("INSERT INTO roles (name, tone, description, position) VALUES ('피클이', 'pickle', '일정·메일', 1)").run();
  d1.db
    .prepare(
      "INSERT INTO calendar_events (id, title, start_at, end_at, all_day, calendar_name, category, location, created_at) VALUES ('ev1', '강릉', '2026-12-25T00:00:00+09:00', '2026-12-25T00:00:00+09:00', 1, '노이 캘린더', 'trip', '', '2026-12-11')",
    )
    .run();
  d1.db
    .prepare("INSERT INTO media (id, kind, mime, byte_size, width, height, duration, thumbs, created_at) VALUES ('md1', 'image', 'image/jpeg', 10, 1, 1, 0, '[]', '2026-12-11')")
    .run();
}

const count = (d1, table) => d1.sql(`SELECT COUNT(*) AS n FROM ${table}`)[0].n;

async function send(env, body) {
  return call(sendPost, req('/api/muse-chat/send', { method: 'POST', body }), env);
}

async function reply(env, id, text) {
  return call(replyPost, req('/api/muse-chat/reply', { method: 'POST', body: { id, reply: text }, key: KEY }), env);
}

// ── 기본방: 초기화 → 휴지통 → 복원 ─────────────────────
test('chat/clear 는 messages 를 지우기 전에 휴지통에 담는다', async () => {
  const { env, d1 } = freshEnv();
  seedMessages(d1, [
    { id: 'm1', body: '첫 번째' },
    { id: 'm2', kind: 'agenda', title: '강릉 숙소', body: '6인' },
    { id: 'm3', body: '세 번째' },
  ]);
  seedOtherTables(d1);

  const cleared = await call(clearChatPost, req('/api/chat/clear', { method: 'POST', body: {} }), env);
  assert.equal(cleared.status, 200);
  assert.equal(cleared.json.removed, 3);
  assert.equal(count(d1, 'messages'), 0, 'messages 는 비워진다');
  assert.equal(count(d1, 'trash_items'), 1, '한 번의 초기화 = 휴지통 한 조각');
  assert.equal(count(d1, 'calendar_events'), 1);
  assert.equal(count(d1, 'settings'), 1);
  assert.equal(count(d1, 'media'), 1);

  const listed = await call(trashGet, req('/api/trash'), env);
  assert.equal(listed.status, 200);
  assert.equal(listed.json.count, 1);
  assert.equal(listed.json.rows, 3);
  const entry = listed.json.items[0];
  assert.equal(entry.source, 'chat');
  assert.equal(entry.kind, 'clear');
  assert.equal(entry.count, 3);
  assert.equal(entry.room, '💬 비서톡');
  assert.match(entry.time, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
  assert.match(entry.deleted_at, /^\d{4}-\d{2}-\d{2}T/);
});

test('휴지통의 대화를 복원하면 원래 id·본문 그대로 messages 로 돌아온다', async () => {
  const { env, d1 } = freshEnv();
  seedMessages(d1, [
    { id: 'm1', body: '첫 번째' },
    { id: 'm2', kind: 'agenda', title: '강릉 숙소', body: '6인' },
  ]);
  await call(clearChatPost, req('/api/chat/clear', { method: 'POST', body: {} }), env);
  const listed = await call(trashGet, req('/api/trash'), env);
  const entry = listed.json.items[0];

  const restored = await call(
    trashRestore,
    req('/api/trash/restore', { method: 'POST', body: { batch_id: entry.batch_id } }),
    env,
  );
  assert.equal(restored.status, 200);
  assert.equal(restored.json.restored, 2);
  assert.equal(restored.json.source, 'chat');
  assert.equal(count(d1, 'messages'), 2);
  assert.equal(count(d1, 'trash_items'), 0, '복원한 항목은 휴지통에서 빠진다');

  const rows = d1.sql('SELECT id, kind, title, body FROM messages ORDER BY id');
  assert.equal(rows[0].id, 'm1');
  assert.equal(rows[0].body, '첫 번째');
  assert.equal(rows[1].kind, 'agenda');
  assert.equal(rows[1].title, '강릉 숙소');

  const again = await call(
    trashRestore,
    req('/api/trash/restore', { method: 'POST', body: { batch_id: entry.batch_id } }),
    env,
  );
  assert.equal(again.status, 404, '이미 비운 항목은 다시 복원되지 않는다');
  assert.equal(count(d1, 'messages'), 2, '복원을 두 번 해도 중복되지 않는다');
});

test('개별 메시지 삭제도 휴지통에 담기고 그 하나만 복원된다', async () => {
  const { env, d1 } = freshEnv();
  seedMessages(d1, [{ id: 'keep', body: '남을 말' }, { id: 'gone', body: '지울 말' }]);

  const deleted = await call(deleteMessageDelete, req('/api/messages/gone', { method: 'DELETE' }), env, {
    id: 'gone',
  });
  assert.equal(deleted.status, 200);
  assert.equal(count(d1, 'messages'), 1);

  const listed = await call(trashGet, req('/api/trash'), env);
  assert.equal(listed.json.count, 1);
  const entry = listed.json.items[0];
  assert.equal(entry.kind, 'message');
  assert.equal(entry.title, '지울 말');
  assert.equal(entry.count, 1);

  await call(trashRestore, req('/api/trash/restore', { method: 'POST', body: { batch_id: entry.batch_id } }), env);
  assert.equal(count(d1, 'messages'), 2);
  const bodies = d1.sql('SELECT body FROM messages ORDER BY id').map((row) => row.body);
  assert.deepEqual(bodies, ['지울 말', '남을 말']);
});

test('큰 초기화는 조각으로 나뉘어 담겨도 목록에는 한 항목으로 보이고 한 번에 복원된다', async () => {
  const { env, d1 } = freshEnv();
  const big = 'ㄱ'.repeat(2500); // 30건 ≈ 75KB → 조각 2개 이상
  const rows = Array.from({ length: 30 }, (_, i) => ({ id: `big_${String(i).padStart(2, '0')}`, body: `${i} ${big}` }));
  seedMessages(d1, rows);

  await call(clearChatPost, req('/api/chat/clear', { method: 'POST', body: {} }), env);
  assert.ok(count(d1, 'trash_items') >= 2, 'payload 는 38,000자 단위로 나뉜다');

  const listed = await call(trashGet, req('/api/trash'), env);
  assert.equal(listed.json.count, 1, '같은 batch_id 는 한 항목으로 묶인다');
  assert.equal(listed.json.rows, 30);
  const entry = listed.json.items[0];
  assert.ok(entry.ids.length >= 2);

  const restored = await call(
    trashRestore,
    req('/api/trash/restore', { method: 'POST', body: { batch_id: entry.batch_id } }),
    env,
  );
  assert.equal(restored.json.restored, 30);
  assert.equal(count(d1, 'messages'), 30);
  assert.equal(count(d1, 'trash_items'), 0);
});

// ── 에이전트 방: 주제 삭제 → 휴지통 → 복원 ───────────────
test('에이전트 방 주제 삭제는 source:muse · meeting_id · 주제를 남긴 채 휴지통에 담는다', async () => {
  const { env, d1 } = freshEnv();
  const first = (await send(env, { message: '성수 팝업 동선', mode: 'meeting', turns: 4 })).json.item;
  await reply(env, first.id, '답');
  const keep = (await send(env, { message: '남길 회의', mode: 'single' })).json.item;

  const deleted = await call(
    deleteMeetingPost,
    req('/api/muse-chat/delete-meeting', { method: 'POST', body: { meeting_id: first.meeting_id } }),
    env,
  );
  assert.equal(deleted.json.removed, 2);
  assert.equal(deleted.json.trashed, 2);
  assert.equal(count(d1, 'muse_chat_items'), 1);

  const listed = await call(trashGet, req('/api/trash'), env);
  const entry = listed.json.items[0];
  assert.equal(entry.source, 'muse');
  assert.equal(entry.kind, 'meeting');
  assert.equal(entry.room, '🤝 에이전트 방');
  assert.equal(entry.meeting_id, first.meeting_id);
  assert.equal(entry.title, '성수 팝업 동선');
  assert.equal(entry.count, 2);

  const restored = await call(
    trashRestore,
    req('/api/trash/restore', { method: 'POST', body: { batch_id: entry.batch_id } }),
    env,
  );
  assert.equal(restored.json.restored, 2);
  assert.equal(restored.json.source, 'muse');
  assert.equal(count(d1, 'muse_chat_items'), 3, '남길 회의 1 + 되살린 2');

  const meetings = await call(meetingsGet, req('/api/muse-chat/meetings'), env);
  const back = meetings.json.meetings.find((row) => row.meeting_id === first.meeting_id);
  assert.ok(back, '복원한 회의가 주제 목록에 다시 보인다');
  assert.equal(back.topic, '성수 팝업 동선');
  assert.ok(back.ids.length >= 2);
  assert.ok(keep.meeting_id);
});

test('에이전트 방 전체 비우기도 한 항목으로 담기고 복원된다', async () => {
  const { env, d1 } = freshEnv();
  seedMessages(d1, [{ id: 'm1' }]);
  await send(env, { message: '회의 1', mode: 'single' });
  await send(env, { message: '회의 2', mode: 'meeting', turns: 4 });

  const cleared = await call(clearAgentPost, req('/api/muse-chat/clear', { method: 'POST', body: {} }), env);
  assert.equal(cleared.json.removed, 2);
  assert.equal(count(d1, 'muse_chat_items'), 0);
  assert.equal(count(d1, 'messages'), 1, '기본방 대화는 그대로');

  const listed = await call(trashGet, req('/api/trash'), env);
  assert.equal(listed.json.count, 1);
  assert.equal(listed.json.items[0].source, 'muse');
  assert.equal(listed.json.items[0].kind, 'clear');

  await call(
    trashRestore,
    req('/api/trash/restore', { method: 'POST', body: { batch_id: listed.json.items[0].batch_id } }),
    env,
  );
  assert.equal(count(d1, 'muse_chat_items'), 2);
});

// ── 영구 삭제 · 비우기 ──────────────────────────────────
test('영구 삭제는 휴지통 행만 지우고 원래 표는 건드리지 않는다', async () => {
  const { env, d1 } = freshEnv();
  seedMessages(d1, [{ id: 'm1' }, { id: 'm2' }]);
  await call(clearChatPost, req('/api/chat/clear', { method: 'POST', body: {} }), env);
  const entry = (await call(trashGet, req('/api/trash'), env)).json.items[0];

  const purged = await call(
    trashPurge,
    req('/api/trash/purge', { method: 'POST', body: { batch_id: entry.batch_id } }),
    env,
  );
  assert.equal(purged.status, 200);
  assert.equal(purged.json.removed, 1);
  assert.equal(purged.json.rows, 2);
  assert.equal(count(d1, 'trash_items'), 0);
  assert.equal(count(d1, 'messages'), 0);

  const again = await call(
    trashPurge,
    req('/api/trash/purge', { method: 'POST', body: { batch_id: entry.batch_id } }),
    env,
  );
  assert.equal(again.status, 404);
});

test('휴지통 비우기는 담긴 항목만 모두 지운다', async () => {
  const { env, d1 } = freshEnv();
  seedMessages(d1, [{ id: 'm1' }, { id: 'm2' }]);
  seedOtherTables(d1);
  await call(clearChatPost, req('/api/chat/clear', { method: 'POST', body: {} }), env);
  await send(env, { message: '회의', mode: 'single' });
  await call(clearAgentPost, req('/api/muse-chat/clear', { method: 'POST', body: {} }), env);
  assert.equal(count(d1, 'trash_items'), 2);

  const emptied = await call(trashEmpty, req('/api/trash/empty', { method: 'POST', body: {} }), env);
  assert.equal(emptied.status, 200);
  assert.equal(emptied.json.removed, 2);
  assert.equal(count(d1, 'trash_items'), 0);
  assert.equal(count(d1, 'calendar_events'), 1);
  assert.equal(count(d1, 'roles'), 1);
  assert.equal(count(d1, 'media'), 1);

  const listed = await call(trashGet, req('/api/trash'), env);
  assert.deepEqual(listed.json.items, []);
  assert.equal(listed.json.count, 0);
});

test('빈 휴지통은 200(removed 0)', async () => {
  const { env } = freshEnv();
  const res = await call(trashEmpty, req('/api/trash/empty', { method: 'POST', body: {} }), env);
  assert.equal(res.status, 200);
  assert.equal(res.json.removed, 0);
  assert.equal(res.json.rows, 0);
});

// ── 안전장치 ───────────────────────────────────────────
test('GET /api/trash 는 읽기 전용이다', async () => {
  const { env, d1 } = freshEnv();
  seedMessages(d1, [{ id: 'm1' }]);
  await call(clearChatPost, req('/api/chat/clear', { method: 'POST', body: {} }), env);
  const beforeTrash = count(d1, 'trash_items');
  const beforeMessages = count(d1, 'messages');
  await call(trashGet, req('/api/trash'), env);
  await call(trashGet, req('/api/trash'), env);
  assert.equal(count(d1, 'trash_items'), beforeTrash);
  assert.equal(count(d1, 'messages'), beforeMessages);
});

test('복원·영구삭제·비우기는 다른 출처 요청을 403 으로 막는다', async () => {
  const { env, d1 } = freshEnv();
  seedMessages(d1, [{ id: 'm1' }]);
  await call(clearChatPost, req('/api/chat/clear', { method: 'POST', body: {} }), env);
  const entry = (await call(trashGet, req('/api/trash'), env)).json.items[0];
  const evil = 'https://evil.example';

  const restore = await call(
    trashRestore,
    req('/api/trash/restore', { method: 'POST', body: { batch_id: entry.batch_id }, origin: evil }),
    env,
  );
  assert.equal(restore.status, 403);
  const purge = await call(
    trashPurge,
    req('/api/trash/purge', { method: 'POST', body: { batch_id: entry.batch_id }, origin: evil }),
    env,
  );
  assert.equal(purge.status, 403);
  const empty = await call(trashEmpty, req('/api/trash/empty', { method: 'POST', body: {}, origin: evil }), env);
  assert.equal(empty.status, 403);

  assert.equal(count(d1, 'trash_items'), 1, '거절된 요청은 아무것도 바꾸지 않는다');
  assert.equal(count(d1, 'messages'), 0);
});

test('복원할 대상을 안 주면 400', async () => {
  const { env } = freshEnv();
  const res = await call(trashRestore, req('/api/trash/restore', { method: 'POST', body: {} }), env);
  assert.equal(res.status, 400);
  assert.equal(res.json.code, 'id_required');
});
