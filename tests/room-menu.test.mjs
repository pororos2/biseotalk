// 🏡 방 관리 메뉴 (2026-12-11) — 대화 전체 초기화 · 에이전트 방 주제 목록/삭제
//   node --test tests/
//   · 라이브 D1 은 건드리지 않는다 — 인메모리 SQLite(D1 대역)에서만 지운다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { makeD1 } from './_d1-sqlite.mjs';
import { resetRateLimits } from '../functions/_lib/rate-limit.js';

import { onRequestPost as sendPost } from '../functions/api/muse-chat/send.js';
import { onRequestPost as replyPost } from '../functions/api/muse-chat/reply.js';
import { onRequestGet as meetingsGet } from '../functions/api/muse-chat/meetings.js';
import { onRequestPost as deleteMeetingPost } from '../functions/api/muse-chat/delete-meeting.js';
import { onRequestPost as clearAgentPost } from '../functions/api/muse-chat/clear.js';
import { onRequestPost as clearChatPost } from '../functions/api/chat/clear.js';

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
  const headers = { accept: 'application/json', 'cf-connecting-ip': `10.1.0.${ipSeq % 250}` };
  if (origin) headers.origin = origin;
  if (key) headers['x-api-key'] = key;
  if (body !== undefined) headers['content-type'] = 'application/json';
  return new Request(BASE + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function call(handler, request, env) {
  const res = await handler({ request, env, params: {}, data: {} });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch (err) {
    json = null;
  }
  return { status: res.status, json };
}

async function send(env, body) {
  return call(sendPost, req('/api/muse-chat/send', { method: 'POST', body }), env);
}

async function reply(env, id, text) {
  return call(replyPost, req('/api/muse-chat/reply', { method: 'POST', body: { id, reply: text }, key: KEY }), env);
}

function seedMessages(d1, rows) {
  rows.forEach((row, index) => {
    d1.db
      .prepare(
        'INSERT INTO messages (id, kind, sender, title, body, created_at, local_time, media_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .run(
        row.id || `msg_${index}`,
        row.kind || 'message',
        row.sender || '노이님',
        row.title || '',
        row.body || '안녕',
        row.created_at || `2026-12-11T0${index}:00:00.000Z`,
        row.local_time || `2026-12-11 0${index}:00`,
        '',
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

// ── 회의 주제 목록 ─────────────────────────────────────────
test('meetings 는 meeting_id 로 묶어 최신순 주제 목록을 준다', async () => {
  const { env, d1 } = freshEnv();
  const first = (await send(env, { message: '성수 팝업 동선', mode: 'meeting', turns: 4 })).json.item;
  await reply(env, first.id, '첫 답');
  const second = (await send(env, { message: '강릉 숙소 후보', mode: 'single' })).json.item;

  const res = await call(meetingsGet, req('/api/muse-chat/meetings'), env);
  assert.equal(res.status, 200);
  assert.equal(res.json.ok, true);
  assert.equal(res.json.count, 2);

  const [newest, older] = res.json.meetings;
  assert.equal(newest.meeting_id, second.meeting_id, '나중에 만든 회의가 먼저');
  assert.equal(newest.topic, '강릉 숙소 후보');
  assert.equal(newest.turn_count, 1);
  assert.equal(newest.has_pending, true);
  assert.equal(newest.pending_count, 1);
  assert.equal(newest.ids.length, 1);

  assert.equal(older.meeting_id, first.meeting_id);
  assert.equal(older.topic, '성수 팝업 동선');
  assert.equal(older.turn_count, 2, '답이 와서 다음 턴까지 생겼다');
  assert.equal(older.done_count, 1);
  assert.equal(older.has_pending, true);
  assert.equal(older.max_turns, 4);
  assert.match(older.time, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
});

test('meetings 는 아무것도 지우지 않는다(읽기 전용)', async () => {
  const { env, d1 } = freshEnv();
  await send(env, { message: '읽기만', mode: 'single' });
  const before = count(d1, 'muse_chat_items');
  await call(meetingsGet, req('/api/muse-chat/meetings'), env);
  await call(meetingsGet, req('/api/muse-chat/meetings'), env);
  assert.equal(count(d1, 'muse_chat_items'), before);
});

test('회의가 없으면 빈 목록', async () => {
  const { env } = freshEnv();
  const res = await call(meetingsGet, req('/api/muse-chat/meetings'), env);
  assert.equal(res.status, 200);
  assert.deepEqual(res.json.meetings, []);
  assert.equal(res.json.count, 0);
});

// ── 주제별 삭제 ────────────────────────────────────────────
test('delete-meeting 은 고른 회의의 턴만 지우고 다른 회의는 남긴다', async () => {
  const { env, d1 } = freshEnv();
  const a = (await send(env, { message: '지울 회의', mode: 'meeting', turns: 4 })).json.item;
  await reply(env, a.id, '답');
  const b = (await send(env, { message: '남길 회의', mode: 'single' })).json.item;

  const res = await call(
    deleteMeetingPost,
    req('/api/muse-chat/delete-meeting', { method: 'POST', body: { meeting_id: a.meeting_id } }),
    env,
  );
  assert.equal(res.status, 200);
  assert.equal(res.json.removed, 2, '턴 2개(1턴+다음 턴)가 사라진다');
  assert.equal(count(d1, 'muse_chat_items'), 1);

  const left = await call(meetingsGet, req('/api/muse-chat/meetings'), env);
  assert.equal(left.json.count, 1);
  assert.equal(left.json.meetings[0].meeting_id, b.meeting_id);
});

test('delete-meeting 은 id 하나로 한 턴만 지울 수도 있다', async () => {
  const { env, d1 } = freshEnv();
  const item = (await send(env, { message: '한 턴만', mode: 'meeting', turns: 4 })).json.item;
  const res = await call(deleteMeetingPost, req('/api/muse-chat/delete-meeting', { method: 'POST', body: { id: item.id } }), env);
  assert.equal(res.json.removed, 1);
  assert.equal(count(d1, 'muse_chat_items'), 0);
});

test('delete-meeting 은 ids 배열도 받는다(주제 없는 옛 행 정리용)', async () => {
  const { env, d1 } = freshEnv();
  await d1.DB.prepare(
    'INSERT INTO muse_chat_items (id, message, source, status, created_at, meeting_id, topic, turn_index, max_turns, turns_left) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  )
    .bind('legacy_1', '옛 1', 'web', 'done', '2026-12-10T01:00:00.000Z', '', '', 0, 0, 0)
    .run();
  await d1.DB.prepare(
    'INSERT INTO muse_chat_items (id, message, source, status, created_at, meeting_id, topic, turn_index, max_turns, turns_left) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  )
    .bind('legacy_2', '옛 2', 'web', 'done', '2026-12-10T02:00:00.000Z', '', '', 0, 0, 0)
    .run();

  const listed = await call(meetingsGet, req('/api/muse-chat/meetings'), env);
  const group = listed.json.meetings.find((m) => m.meeting_id === '');
  assert.ok(group, 'meeting_id 가 빈 행도 한 묶음으로 보인다');
  assert.equal(group.turn_count, 2);

  const res = await call(deleteMeetingPost, req('/api/muse-chat/delete-meeting', { method: 'POST', body: { ids: group.ids } }), env);
  assert.equal(res.json.removed, 2);
  assert.equal(count(d1, 'muse_chat_items'), 0);
});

test('지울 대상을 안 주면 400, 다른 출처면 403', async () => {
  const { env, d1 } = freshEnv();
  const item = (await send(env, { message: '보호', mode: 'single' })).json.item;

  const bad = await call(deleteMeetingPost, req('/api/muse-chat/delete-meeting', { method: 'POST', body: {} }), env);
  assert.equal(bad.status, 400);
  assert.equal(bad.json.code, 'meeting_id_required');

  const evil = await call(
    deleteMeetingPost,
    req('/api/muse-chat/delete-meeting', { method: 'POST', body: { meeting_id: item.meeting_id }, origin: 'https://evil.example' }),
    env,
  );
  assert.equal(evil.status, 403);
  assert.equal(count(d1, 'muse_chat_items'), 1, '거절된 요청은 아무것도 지우지 않는다');
});

test('지운 뒤 도착한 답장은 404 로만 끝나고 새 턴을 만들지 않는다', async () => {
  const { env, d1 } = freshEnv();
  const item = (await send(env, { message: '지우고 답장', mode: 'meeting', turns: 4 })).json.item;
  await call(deleteMeetingPost, req('/api/muse-chat/delete-meeting', { method: 'POST', body: { meeting_id: item.meeting_id } }), env);

  const late = await reply(env, item.id, '늦게 온 답');
  assert.equal(late.status, 404);
  assert.equal(count(d1, 'muse_chat_items'), 0);
});

// ── 에이전트 방 전체 비우기 ─────────────────────────────────
test('muse-chat/clear 는 에이전트 방만 비우고 기본방·설정은 남긴다', async () => {
  const { env, d1 } = freshEnv();
  seedMessages(d1, [{ id: 'm1' }, { id: 'm2' }]);
  seedOtherTables(d1);
  await send(env, { message: '회의 1', mode: 'single' });
  await send(env, { message: '회의 2', mode: 'meeting', turns: 4 });

  const res = await call(clearAgentPost, req('/api/muse-chat/clear', { method: 'POST', body: {} }), env);
  assert.equal(res.status, 200);
  assert.equal(res.json.removed, 2);
  assert.equal(count(d1, 'muse_chat_items'), 0);
  assert.equal(count(d1, 'messages'), 2, '기본방 대화는 그대로');
  assert.equal(count(d1, 'settings'), 1);
  assert.equal(count(d1, 'roles'), 1);
  assert.equal(count(d1, 'calendar_events'), 1);
  assert.equal(count(d1, 'media'), 1);
});

// ── 기본방 대화 전체 초기화 ─────────────────────────────────
test('chat/clear 는 messages 만 비우고 settings·roles·calendar·media·에이전트 방은 그대로', async () => {
  const { env, d1 } = freshEnv();
  seedMessages(d1, [
    { id: 'm1', kind: 'message' },
    { id: 'm2', kind: 'agenda', title: '강릉 숙소', body: '6인' },
    { id: 'm3', kind: 'message' },
  ]);
  seedOtherTables(d1);
  await send(env, { message: '남아야 할 회의', mode: 'single' });

  const res = await call(clearChatPost, req('/api/chat/clear', { method: 'POST', body: {} }), env);
  assert.equal(res.status, 200);
  assert.equal(res.json.ok, true);
  assert.equal(res.json.removed, 3);
  assert.equal(count(d1, 'messages'), 0);
  assert.equal(count(d1, 'settings'), 1);
  assert.equal(count(d1, 'roles'), 1);
  assert.equal(count(d1, 'calendar_events'), 1);
  assert.equal(count(d1, 'media'), 1);
  assert.equal(count(d1, 'muse_chat_items'), 1, '에이전트 방 기록은 건드리지 않는다');
});

test('chat/clear 는 빈 방에서도 200(removed 0)', async () => {
  const { env } = freshEnv();
  const res = await call(clearChatPost, req('/api/chat/clear', { method: 'POST', body: {} }), env);
  assert.equal(res.status, 200);
  assert.equal(res.json.removed, 0);
});

test('chat/clear 도 다른 출처 요청은 403 이며 아무것도 지우지 않는다', async () => {
  const { env, d1 } = freshEnv();
  seedMessages(d1, [{ id: 'm1' }]);
  const res = await call(clearChatPost, req('/api/chat/clear', { method: 'POST', body: {}, origin: 'https://evil.example' }), env);
  assert.equal(res.status, 403);
  assert.equal(count(d1, 'messages'), 1);
});

// ── 화면 계약 ───────────────────────────────────────────────
const root = new URL('..', import.meta.url).pathname;
const read = (rel) => readFileSync(join(root, rel), 'utf8');

test('index.html — 방 그림이 버튼이고 방 관리 모달 요소가 다 있다', () => {
  const html = read('public/index.html');
  assert.match(html, /<button class="title-badge" id="roomMenuBtn"[^>]*>🏡<\/button>/);
  assert.match(html, /aria-controls="roomMenu"/);
  for (const id of [
    'roomMenu',
    'roomMenuBackdrop',
    'roomMenuClose',
    'rmChatCard',
    'rmChatDesc',
    'rmClearChat',
    'rmClearChatConfirm',
    'rmClearChatYes',
    'rmAgentCard',
    'rmAgentDesc',
    'rmMeetings',
    'rmAgentRefresh',
    'rmClearAgent',
    'rmClearAgentConfirm',
    'rmClearAgentYes',
  ]) {
    assert.match(html, new RegExp(`id="${id}"`), `#${id} 없음`);
  }
  assert.match(html, /대화 전체 초기화/);
  assert.match(html, /에이전트 방 전체 비우기/);
  // 기존 외관은 그대로 — 방 그림 모양·헤더 버튼·입력창
  assert.match(html, /id="roomSwitch"/);
  assert.match(html, /id="searchToggle"/);
  assert.match(html, /id="drawerToggle"/);
  assert.match(html, /placeholder="노이님, 무슨 이야기 할까요\?"/);
  assert.match(html, /\/assets\/meeting-room\.(png|webp)/);
  // 비비 프사는 app.js 아바타에서 쓴다
  assert.match(read('public/app.js'), /\/assets\/bibi-usagi\.png/);
  assert.equal(/키링/.test(html), false);
});

test('app.js — 방 관리 흐름이 새 API 를 쓴다', () => {
  const js = read('public/app.js');
  assert.match(js, /\/api\/muse-chat\/meetings/);
  assert.match(js, /\/api\/muse-chat\/delete-meeting/);
  assert.match(js, /\/api\/muse-chat\/clear/);
  assert.match(js, /\/api\/chat\/clear/);
  assert.match(js, /function openRoomMenu\(/);
  assert.match(js, /function closeRoomMenu\(/);
  assert.match(js, /function deleteMeetingFromMenu\(/);
  assert.match(js, /function clearBasicRoom\(/);
  assert.match(js, /function clearAgentRoom\(/);
  assert.match(js, /function paintMeetings\(/);
  // 확인 단계 없이 바로 지우지 않는다 — 확인 블록을 거친 뒤에만 실행
  assert.match(js, /rmClearChatConfirm/);
  assert.match(js, /id="rmClearChatYes"|rmClearChatYes/);
});

test('app.css — 방 관리 모달 스타일과 파스텔 변수 사용', () => {
  const css = read('public/app.css');
  for (const sel of ['.rm-backdrop', '.rm-sheet', '.rm-card', '.rm-action.danger', '.rm-confirm', '.rm-meeting', '.rmm-del']) {
    assert.ok(css.includes(sel), `${sel} 규칙 없음`);
  }
  assert.match(css, /button\.title-badge\s*\{/);
  assert.match(css, /--cache-version:\s*32/);
});

test('셸 버전 v32 로 맞춰져 있다(서비스워커·index·app.js·app.css)', () => {
  const sw = read('public/sw.js');
  const html = read('public/index.html');
  const js = read('public/app.js');
  const css = read('public/app.css');
  assert.match(sw, /meeting-room-v32/);
  assert.match(sw, /__bt_shell_v32/);
  assert.match(html, /app\.css\?v=32/);
  assert.match(html, /app\.js\?v=32/);
  assert.match(html, /theme-boot\.js\?v=32/);
  assert.match(js, /\/sw\.js\?v=32/);
  assert.match(js, /const VERSION = '32'/);
  assert.match(css, /--cache-version:\s*32/);
  // 새 서비스워커가 잡은 뒤 한 번 새로 그리는 표시도 v29 로 올라야 이번 셸이 확실히 뜬다
  assert.match(js, /bt_sw_reloaded', '32'/);
});

test('새 엔드포인트는 라이브 데이터를 함부로 지우지 않는다 — 같은 출처 확인을 쓴다', () => {
  for (const rel of [
    'functions/api/chat/clear.js',
    'functions/api/muse-chat/clear.js',
    'functions/api/muse-chat/delete-meeting.js',
  ]) {
    const code = read(rel);
    assert.match(code, /requireSameOrigin\(request\)/, `${rel} 에 같은 출처 확인 없음`);
  }
  const meetings = read('functions/api/muse-chat/meetings.js');
  assert.equal(/DELETE|INSERT|UPDATE/.test(meetings), false, 'meetings 는 읽기 전용이어야 한다');
});
