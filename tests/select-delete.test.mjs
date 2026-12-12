// ☑️ 말풍선 선택 삭제 (2026-12-11 v30) — 여러 말풍선을 골라 한 번에 휴지통으로 옮기고 되돌린다.
//   node --test tests/
//   · 라이브 D1 은 건드리지 않는다 — 인메모리 SQLite(D1 대역)에서만 움직인다.
//   · 화면 계약(index.html · app.js)도 함께 본다 — 선택 바·체크·두 방 API.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { makeD1 } from './_d1-sqlite.mjs';
import { resetRateLimits } from '../functions/_lib/rate-limit.js';

import { onRequestPost as chatBatchPost } from '../functions/api/messages/delete-batch.js';
import { onRequestPost as agentBatchPost } from '../functions/api/muse-chat/delete-batch.js';
import { onRequestGet as trashGet } from '../functions/api/trash/index.js';
import { onRequestPost as trashRestore } from '../functions/api/trash/restore.js';
import { onRequestPost as trashPurge } from '../functions/api/trash/purge.js';
import { onRequestPost as sendPost } from '../functions/api/muse-chat/send.js';
import { onRequestPost as replyPost } from '../functions/api/muse-chat/reply.js';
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
  const headers = { accept: 'application/json', 'cf-connecting-ip': `10.3.0.${ipSeq % 250}` };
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

const count = (d1, table) => d1.sql(`SELECT COUNT(*) AS n FROM ${table}`)[0].n;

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

async function send(env, body) {
  return call(sendPost, req('/api/muse-chat/send', { method: 'POST', body }), env);
}

async function reply(env, id, text) {
  return call(replyPost, req('/api/muse-chat/reply', { method: 'POST', body: { id, reply: text }, key: KEY }), env);
}

// ── 💬 비서톡 — 선택 삭제 → 휴지통 → 복원 ─────────────────
test('비서톡 선택 삭제는 고른 말풍선만 휴지통에 담고 나머지는 그대로 둔다', async () => {
  const { env, d1 } = freshEnv();
  seedMessages(d1, [
    { id: 'm1', body: '남길 말 처음' },
    { id: 'm2', body: '지울 말 하나' },
    { id: 'm3', kind: 'agenda', title: '강릉 숙소', body: '6인' },
    { id: 'm4', body: '지울 말 둘' },
  ]);
  seedOtherTables(d1);

  const res = await call(
    chatBatchPost,
    req('/api/messages/delete-batch', { method: 'POST', body: { ids: ['m2', 'm4'] } }),
    env,
  );
  assert.equal(res.status, 200);
  assert.equal(res.json.removed, 2);
  assert.equal(res.json.trashed, 2);
  assert.deepEqual(res.json.ids.slice().sort(), ['m2', 'm4']);
  assert.equal(count(d1, 'messages'), 2, '고른 두 개만 사라진다');
  assert.equal(count(d1, 'trash_items'), 1, '한 번의 선택 삭제 = 휴지통 한 항목');
  assert.equal(count(d1, 'calendar_events'), 1);
  assert.equal(count(d1, 'settings'), 1);
  assert.equal(count(d1, 'media'), 1);

  const left = d1.sql('SELECT id FROM messages ORDER BY id').map((row) => row.id);
  assert.deepEqual(left, ['m1', 'm3']);

  const listed = await call(trashGet, req('/api/trash'), env);
  assert.equal(listed.json.count, 1);
  const entry = listed.json.items[0];
  assert.equal(entry.source, 'chat');
  assert.equal(entry.kind, 'select');
  assert.equal(entry.room, '💬 비서톡');
  assert.equal(entry.count, 2);
  assert.match(entry.title, /^지울 말 하나 외 1건$/);

  const restored = await call(
    trashRestore,
    req('/api/trash/restore', { method: 'POST', body: { batch_id: entry.batch_id } }),
    env,
  );
  assert.equal(restored.status, 200);
  assert.equal(restored.json.restored, 2);
  assert.equal(restored.json.source, 'chat');
  assert.equal(count(d1, 'messages'), 4, '복원하면 원래 자리 그대로 돌아온다');
  const bodies = d1.sql('SELECT body FROM messages ORDER BY id').map((row) => row.body);
  assert.deepEqual(bodies, ['남길 말 처음', '지울 말 하나', '6인', '지울 말 둘']);
});

test('비서톡 선택 삭제 — 안건 하나만 골라도 그 행만 담긴다', async () => {
  const { env, d1 } = freshEnv();
  seedMessages(d1, [
    { id: 'a1', kind: 'agenda', title: '성수 팝업', body: '20일' },
    { id: 'a2', body: '남길 말' },
  ]);
  const res = await call(chatBatchPost, req('/api/messages/delete-batch', { method: 'POST', body: { ids: ['a1'] } }), env);
  assert.equal(res.json.removed, 1);
  assert.equal(count(d1, 'messages'), 1);

  const entry = (await call(trashGet, req('/api/trash'), env)).json.items[0];
  assert.match(entry.title, /성수 팝업/);
  await call(trashRestore, req('/api/trash/restore', { method: 'POST', body: { batch_id: entry.batch_id } }), env);
  assert.equal(d1.sql("SELECT kind FROM messages WHERE id = 'a1'")[0].kind, 'agenda');
});

test('비서톡 선택 삭제 — 없는 id 는 0건으로 끝내고, 빈 목록은 400', async () => {
  const { env, d1 } = freshEnv();
  seedMessages(d1, [{ id: 'm1' }]);
  const gone = await call(chatBatchPost, req('/api/messages/delete-batch', { method: 'POST', body: { ids: ['nope', 'm1'] } }), env);
  assert.equal(gone.status, 200);
  assert.equal(gone.json.removed, 1, '있는 것만 지운다');
  assert.equal(count(d1, 'messages'), 0);

  const empty = await call(chatBatchPost, req('/api/messages/delete-batch', { method: 'POST', body: { ids: [] } }), env);
  assert.equal(empty.status, 400);
  assert.equal(empty.json.code, 'ids_required');

  const blank = await call(chatBatchPost, req('/api/messages/delete-batch', { method: 'POST', body: {} }), env);
  assert.equal(blank.status, 400);
});

test('비서톡 선택 삭제 — 다른 출처는 403 이고 아무것도 지우지 않는다', async () => {
  const { env, d1 } = freshEnv();
  seedMessages(d1, [{ id: 'm1' }, { id: 'm2' }]);
  const res = await call(
    chatBatchPost,
    req('/api/messages/delete-batch', { method: 'POST', body: { ids: ['m1', 'm2'] }, origin: 'https://evil.example' }),
    env,
  );
  assert.equal(res.status, 403);
  assert.equal(count(d1, 'messages'), 2);
  assert.equal(count(d1, 'trash_items'), 0);
});

test('비서톡 선택 삭제 — 한 항목이 커도 조각으로 담겨 목록에는 하나로 보인다', async () => {
  const { env, d1 } = freshEnv();
  const big = 'ㄴ'.repeat(2500);
  seedMessages(
    d1,
    Array.from({ length: 30 }, (_, i) => ({ id: `s_${String(i).padStart(2, '0')}`, body: `${i} ${big}` })),
  );
  const ids = Array.from({ length: 30 }, (_, i) => `s_${String(i).padStart(2, '0')}`);
  const res = await call(chatBatchPost, req('/api/messages/delete-batch', { method: 'POST', body: { ids } }), env);
  assert.equal(res.json.removed, 30);
  assert.ok(count(d1, 'trash_items') >= 2, 'payload 는 38,000자 단위로 나뉜다');

  const listed = await call(trashGet, req('/api/trash'), env);
  assert.equal(listed.json.count, 1, '같은 batch_id 는 한 항목');
  assert.equal(listed.json.rows, 30);
  const restored = await call(
    trashRestore,
    req('/api/trash/restore', { method: 'POST', body: { batch_id: listed.json.items[0].batch_id } }),
    env,
  );
  assert.equal(restored.json.restored, 30);
  assert.equal(count(d1, 'messages'), 30);
});

test('비서톡 선택 삭제를 영구 삭제하면 휴지통 행만 사라진다', async () => {
  const { env, d1 } = freshEnv();
  seedMessages(d1, [{ id: 'm1' }, { id: 'm2' }, { id: 'm3' }]);
  await call(chatBatchPost, req('/api/messages/delete-batch', { method: 'POST', body: { ids: ['m1', 'm3'] } }), env);
  const entry = (await call(trashGet, req('/api/trash'), env)).json.items[0];
  const purged = await call(
    trashPurge,
    req('/api/trash/purge', { method: 'POST', body: { batch_id: entry.batch_id } }),
    env,
  );
  assert.equal(purged.status, 200);
  assert.equal(purged.json.rows, 2);
  assert.equal(count(d1, 'trash_items'), 0);
  assert.equal(count(d1, 'messages'), 1, '영구 삭제해도 남긴 말풍선은 그대로');
});

// ── 🤝 에이전트 방 — 고른 턴만 → 휴지통 → 복원 ──────────────
test('에이전트 방 선택 삭제는 고른 턴만 담고 다른 회의는 남긴다', async () => {
  const { env, d1 } = freshEnv();
  const first = (await send(env, { message: '성수 팝업 동선', mode: 'meeting', turns: 4 })).json.item;
  await reply(env, first.id, '첫 답');
  const keep = (await send(env, { message: '남길 회의', mode: 'single' })).json.item;

  const before = d1.sql('SELECT id, turn_index, topic FROM muse_chat_items ORDER BY id');
  const target = before.find((row) => row.turn_index === 2) || before.find((row) => row.turn_index === 1);
  assert.ok(target);

  const res = await call(
    agentBatchPost,
    req('/api/muse-chat/delete-batch', { method: 'POST', body: { ids: [target.id] } }),
    env,
  );
  assert.equal(res.status, 200);
  assert.equal(res.json.removed, 1);
  assert.equal(res.json.trashed, 1);
  assert.equal(count(d1, 'muse_chat_items'), before.length - 1);

  const listed = await call(trashGet, req('/api/trash'), env);
  assert.equal(listed.json.count, 1);
  const entry = listed.json.items[0];
  assert.equal(entry.source, 'muse');
  assert.equal(entry.room, '🤝 에이전트 방');
  assert.equal(entry.kind, 'batch');
  assert.equal(entry.meeting_id, first.meeting_id);
  assert.equal(entry.count, 1);

  const restored = await call(
    trashRestore,
    req('/api/trash/restore', { method: 'POST', body: { batch_id: entry.batch_id } }),
    env,
  );
  assert.equal(restored.json.restored, 1);
  assert.equal(restored.json.source, 'muse');
  assert.equal(count(d1, 'muse_chat_items'), before.length);
  const back = d1.sql('SELECT id FROM muse_chat_items WHERE id = ?', target.id);
  assert.equal(back.length, 1, '같은 id 로 돌아온다');

  const meetings = await call(meetingsGet, req('/api/muse-chat/meetings'), env);
  assert.ok(meetings.json.meetings.find((row) => row.meeting_id === keep.meeting_id));
});

test('에이전트 방 선택 삭제는 여러 턴을 한 번에 담고 0건이면 400', async () => {
  const { env, d1 } = freshEnv();
  const one = (await send(env, { message: '회의 하나', mode: 'meeting', turns: 4 })).json.item;
  await reply(env, one.id, '답 하나');
  const two = (await send(env, { message: '회의 둘', mode: 'meeting', turns: 4 })).json.item;
  await reply(env, two.id, '답 둘');

  const ids = d1.sql('SELECT id FROM muse_chat_items WHERE meeting_id = ?', one.meeting_id).map((row) => row.id);
  const res = await call(agentBatchPost, req('/api/muse-chat/delete-batch', { method: 'POST', body: { ids } }), env);
  assert.equal(res.json.removed, ids.length);
  assert.equal(d1.sql('SELECT COUNT(*) AS n FROM muse_chat_items WHERE meeting_id = ?', one.meeting_id)[0].n, 0);
  assert.ok(d1.sql('SELECT COUNT(*) AS n FROM muse_chat_items WHERE meeting_id = ?', two.meeting_id)[0].n > 0);

  const entry = (await call(trashGet, req('/api/trash'), env)).json.items[0];
  assert.equal(entry.count, ids.length);
  await call(trashRestore, req('/api/trash/restore', { method: 'POST', body: { batch_id: entry.batch_id } }), env);
  assert.equal(d1.sql('SELECT COUNT(*) AS n FROM muse_chat_items WHERE meeting_id = ?', one.meeting_id)[0].n, ids.length);

  const empty = await call(agentBatchPost, req('/api/muse-chat/delete-batch', { method: 'POST', body: { ids: [] } }), env);
  assert.equal(empty.status, 400);
  assert.equal(empty.json.code, 'ids_required');

  const evil = await call(
    agentBatchPost,
    req('/api/muse-chat/delete-batch', { method: 'POST', body: { ids }, origin: 'https://evil.example' }),
    env,
  );
  assert.equal(evil.status, 403);
});

// ── 화면 계약 ───────────────────────────────────────────
const root = new URL('..', import.meta.url).pathname;
const read = (rel) => readFileSync(join(root, rel), 'utf8');

test('index.html — 선택 바와 두 방의 진입 버튼이 있다', () => {
  const html = read('public/index.html');
  for (const id of [
    'selectBar',
    'selCount',
    'selHint',
    'selAll',
    'selCancel',
    'selDelete',
    'selConfirm',
    'selConfirmText',
    'selConfirmNo',
    'selConfirmYes',
    'rmSelectChat',
    'rmSelectAgent',
  ]) {
    assert.match(html, new RegExp(`id="${id}"`), `#${id} 없음`);
  }
  assert.equal((html.match(/말풍선 선택 삭제/g) || []).length >= 2, true, '두 방 모두 진입 버튼');
  assert.match(html, /전체 선택/);
  assert.match(html, /선택 삭제/);
  // 헤더·입력창·기존 모달은 그대로
  assert.match(html, /id="roomSwitch"/);
  assert.match(html, /id="searchToggle"/);
  assert.match(html, /id="drawerToggle"/);
  assert.match(html, /id="chatInput"/);
  assert.match(html, /id="rmClearChat"/);
  assert.match(html, /id="rmClearAgent"/);
  assert.equal(/data-theme="(pink|rose)"/.test(html), false, '분홍 테마는 넣지 않는다');
});

test('app.js — 선택 모드가 두 방 API 로 지우고 휴지통 안내를 한다', () => {
  const js = read('public/app.js');
  for (const fn of ['startSelect(', 'endSelect(', 'toggleSelect(', 'toggleSelectAll(', 'paintSelectBar(', 'deleteSelected(', 'markSelectable(']) {
    assert.ok(js.includes(`function ${fn}`), `${fn} 없음`);
  }
  assert.match(js, /\/api\/messages\/delete-batch/);
  assert.match(js, /\/api\/muse-chat\/delete-batch/);
  assert.ok(js.includes('휴지통에서 되돌릴 수 있어요'), '지운 뒤 휴지통 안내');
  // 지우기 전에 한 번 더 확인한다
  assert.match(js, /selConfirmYes/);
  assert.match(js, /askDeleteSelected/);
  // 선택 중에는 기존 꾹 눌러 삭제가 끼어들지 않는다
  assert.match(js, /function askDelete\(id\) \{\n    if \(isSelecting\(\)\) return;/);
});

test('app.css — 선택 바·체크·선택 상태 스타일이 있고 분홍이 없다', () => {
  const css = read('public/app.css');
  for (const sel of ['.select-bar', '.sel-check', '.sel-act.danger', '.sel-confirm', '.msg-wrap.selected', '.agenda-divider.selected', '.selecting .composer-row']) {
    assert.ok(css.includes(sel), `${sel} 규칙 없음`);
  }
  assert.match(css, /--cache-version:\s*32/);
  assert.match(css, /\.sel-check[\s\S]{0,260}#bfe2d6/, '체크는 파스텔 민트');
});

test('서비스워커·셸 버전 v32 — 아이폰이 바로 새 화면을 받는다', () => {
  const sw = read('public/sw.js');
  const html = read('public/index.html');
  const js = read('public/app.js');
  assert.match(sw, /meeting-room-v32/);
  assert.match(sw, /__bt_shell_v32/);
  assert.match(html, /app\.js\?v=32/);
  assert.match(html, /app\.css\?v=32/);
  assert.match(js, /\/sw\.js\?v=32/);
  assert.match(js, /const VERSION = '32'/);
});
