// 에이전트 채팅방(피클 AI + 메타 뮤즈 자동 회의) — API 통합 테스트
//   node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';

import { makeD1 } from './_d1-sqlite.mjs';
import { resetRateLimits } from '../functions/_lib/rate-limit.js';

import { onRequestGet as signalGet } from '../functions/api/muse-chat/signal.js';
import { onRequestGet as pendingGet } from '../functions/api/muse-chat/pending.js';
import { onRequestPost as replyPost } from '../functions/api/muse-chat/reply.js';
import { onRequestPost as sendPost } from '../functions/api/muse-chat/send.js';
import { onRequestGet as repliesGet } from '../functions/api/muse-chat/replies.js';
import { onRequestPost as ackPost } from '../functions/api/muse-chat/ack.js';
import { onRequestGet as feedGet } from '../functions/api/agent-chat/feed.js';

const BASE = 'https://ai-meeting-room-db3.pages.dev';
const KEY = 'test-relay-key-0123456789abcdef';
let ipSeq = 0;

function freshEnv() {
  resetRateLimits();
  const d1 = makeD1();
  return { env: { DB: d1.DB, RELAY_SHARED_KEY: KEY }, d1 };
}

function req(path, { method = 'GET', body, key = KEY, ip, origin = BASE, headers = {} } = {}) {
  ipSeq += 1;
  const h = { accept: 'application/json', 'cf-connecting-ip': ip || `10.0.0.${ipSeq % 250}`, ...headers };
  if (key) h['x-api-key'] = key;
  if (origin) h.origin = origin;
  if (body !== undefined) h['content-type'] = 'application/json';
  if (key === null) delete h['x-api-key'];
  return new Request(BASE + path, {
    method,
    headers: h,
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
  return { status: res.status, headers: res.headers, json };
}

async function send(env, body) {
  return call(sendPost, req('/api/muse-chat/send', { method: 'POST', body }), env);
}

async function reply(env, body, opts = {}) {
  return call(replyPost, req('/api/muse-chat/reply', { method: 'POST', body, ...opts }), env);
}

// ── 인증 ────────────────────────────────────────────────────
test('릴레이 API 는 X-API-Key 가 없으면 401', async () => {
  const { env } = freshEnv();
  for (const handler of [signalGet, pendingGet]) {
    const res = await call(handler, req('/api/muse-chat/signal', { key: null }), env);
    assert.equal(res.status, 401);
    assert.equal(res.json.code, 'unauthorized');
  }
  const wrong = await call(signalGet, req('/api/muse-chat/signal', { key: 'nope' }), env);
  assert.equal(wrong.status, 401);
});

test('릴레이 API 는 올바른 키로 200', async () => {
  const { env } = freshEnv();
  const res = await call(signalGet, req('/api/muse-chat/signal'), env);
  assert.equal(res.status, 200);
  assert.equal(res.json.ok, true);
  assert.equal(res.json.has_pending, false);
  assert.deepEqual(res.json.by_source, { web: 0, 'agent-room': 0, pickle: 0 });
});

test('Authorization: Bearer 로도 인증된다', async () => {
  const { env } = freshEnv();
  const request = req('/api/muse-chat/signal', {
    key: null,
    headers: { authorization: `Bearer ${KEY}` },
  });
  const res = await call(signalGet, request, env);
  assert.equal(res.status, 200);
});

test('서버에 RELAY_SHARED_KEY 가 없으면 500 relay_key_missing', async () => {
  const d1 = makeD1();
  const res = await call(signalGet, req('/api/muse-chat/signal'), { DB: d1.DB });
  assert.equal(res.status, 500);
  assert.equal(res.json.code, 'relay_key_missing');
});

// ── 회의 만들기 ─────────────────────────────────────────────
test('새 자동 회의는 1턴을 agent-room(메타 뮤즈)으로 큐에 넣는다', async () => {
  const { env, d1 } = freshEnv();
  const res = await send(env, { message: '성수 팝업 동선 짜줘', mode: 'meeting', turns: 4 });
  assert.equal(res.status, 201);
  const item = res.json.item;
  assert.equal(item.source, 'agent-room');
  assert.equal(item.status, 'pending');
  assert.equal(item.turn_index, 1);
  assert.equal(item.max_turns, 4);
  assert.equal(item.turns_left, 3);
  assert.equal(item.topic, '성수 팝업 동선 짜줘');
  assert.match(item.message, /^\[자동 회의 1\/4\] 주제: 성수 팝업 동선 짜줘/);

  const signal = await call(signalGet, req('/api/muse-chat/signal'), env);
  assert.equal(signal.json.has_pending, true);
  assert.equal(signal.json.by_source['agent-room'], 1);

  const pending = await call(pendingGet, req('/api/muse-chat/pending?source=pickle'), env);
  assert.equal(pending.json.count, 0, '피클 몫은 아직 없다');

  const rows = d1.sql('SELECT COUNT(*) AS n FROM muse_chat_items');
  assert.equal(rows[0].n, 1);
});

test('meeting_turns 가 1~10 밖이면 422', async () => {
  const { env } = freshEnv();
  for (const turns of [0, 11, 2.5, 'abc']) {
    const res = await send(env, { message: '안녕', mode: 'meeting', turns });
    assert.equal(res.status, 422, `turns=${turns}`);
    assert.equal(res.json.code, 'bad_meeting_turns');
  }
});

test('1회 질문은 1턴이고 머리말 없이 원문 그대로 큐에 들어간다', async () => {
  const { env } = freshEnv();
  const res = await send(env, { message: '내일 날씨 알려줘', mode: 'single' });
  assert.equal(res.status, 201);
  assert.equal(res.json.item.max_turns, 1);
  assert.equal(res.json.item.turns_left, 0);
  assert.equal(res.json.item.message, '내일 날씨 알려줘');
  assert.equal(res.json.label, '1회 질문');
});

test('같은 출처가 아닌 곳에서 보낸 웹 요청은 403', async () => {
  const { env } = freshEnv();
  const res = await call(
    sendPost,
    req('/api/muse-chat/send', {
      method: 'POST',
      body: { message: '안녕', mode: 'single' },
      origin: 'https://evil.example',
    }),
    env,
  );
  assert.equal(res.status, 403);
});

// ── 답장 · 턴 넘기기 ────────────────────────────────────────
test('답장이 오면 done 이 되고 다음 턴은 pickle(피클 AI)로 하나 생긴다', async () => {
  const { env, d1 } = freshEnv();
  const first = (await send(env, { message: '크리스마스 강릉 일정', mode: 'meeting', turns: 4 })).json.item;

  const res = await reply(env, { id: first.id, reply: '기획안: 25일 도착, 26일 공방, 27일 복귀' });
  assert.equal(res.status, 200);
  assert.equal(res.json.duplicate, false);
  assert.equal(res.json.item.status, 'done');
  assert.equal(res.json.item.reply, '기획안: 25일 도착, 26일 공방, 27일 복귀');
  assert.ok(res.json.item.replied_at);

  const next = res.json.next;
  assert.equal(next.source, 'pickle');
  assert.equal(next.turn_index, 2);
  assert.equal(next.max_turns, 4);
  assert.equal(next.turns_left, 2);
  assert.match(next.message, /^\[자동 회의 2\/4\] 주제: 크리스마스 강릉 일정/);
  assert.match(next.message, /직전 답변\(메타 뮤즈\) 요약: "기획안/);
  assert.equal(d1.sql('SELECT COUNT(*) AS n FROM muse_chat_items')[0].n, 2);
});

test('이미 done 인 id 에 또 reply 해도 다음 턴을 다시 만들지 않는다', async () => {
  const { env, d1 } = freshEnv();
  const first = (await send(env, { message: '주제', mode: 'meeting', turns: 6 })).json.item;
  await reply(env, { id: first.id, reply: '첫 답' });
  const twice = await reply(env, { id: first.id, reply: '두 번째 답' });
  assert.equal(twice.status, 200);
  assert.equal(twice.json.duplicate, true);
  assert.equal(twice.json.next, null);
  assert.equal(d1.sql('SELECT COUNT(*) AS n FROM muse_chat_items')[0].n, 2, '턴이 늘지 않는다');
});

test('같은 회의에 pending 턴이 있으면 새 턴을 만들지 않는다', async () => {
  const { env, d1 } = freshEnv();
  const first = (await send(env, { message: '중복 방지', mode: 'meeting', turns: 6 })).json.item;
  // 다른 경로(예: 관리자)로 같은 회의에 pending 을 하나 더 넣어 둔 상황
  await d1.DB.prepare(
    'INSERT INTO muse_chat_items (id, message, source, status, created_at, meeting_id, topic, turn_index, max_turns, turns_left) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  )
    .bind('manual_pending', '손으로 넣은 턴', 'pickle', 'pending', new Date().toISOString(), first.meeting_id, first.topic, 2, 6, 4)
    .run();
  const res = await reply(env, { id: first.id, reply: '첫 답' });
  assert.equal(res.json.next, null);
  assert.equal(d1.sql('SELECT COUNT(*) AS n FROM muse_chat_items')[0].n, 2);
});

test('4턴 회의는 4턴에서 끝나고 더 이상 큐가 생기지 않는다', async () => {
  const { env, d1 } = freshEnv();
  let item = (await send(env, { message: '4턴 회의', mode: 'meeting', turns: 4 })).json.item;
  const sources = [item.source];
  for (let turn = 1; turn <= 4; turn += 1) {
    const res = await reply(env, { id: item.id, reply: `${turn}번째 답` });
    assert.equal(res.json.item.turn_index, turn);
    if (turn === 4) {
      assert.equal(res.json.next, null, '마지막 턴 뒤에는 다음 턴이 없다');
      assert.equal(res.json.duplicate, false);
    } else {
      assert.equal(res.json.next.turn_index, turn + 1);
      assert.equal(res.json.next.turns_left, 4 - (turn + 1));
      sources.push(res.json.next.source);
      item = res.json.next;
    }
  }
  assert.deepEqual(sources, ['agent-room', 'pickle', 'agent-room', 'pickle']);
  assert.equal(d1.sql('SELECT COUNT(*) AS n FROM muse_chat_items')[0].n, 4);
  assert.equal(d1.sql("SELECT COUNT(*) AS n FROM muse_chat_items WHERE status = 'pending'")[0].n, 0);
});

test('1턴짜리 1회 질문은 답이 오면 끝난다', async () => {
  const { env } = freshEnv();
  const item = (await send(env, { message: '간단 질문', mode: 'single' })).json.item;
  const res = await reply(env, { id: item.id, reply: '간단 답' });
  assert.equal(res.json.next, null);
  assert.equal(res.json.item.max_turns, 1);
});

test('없는 id 는 404, 빈 답장은 400', async () => {
  const { env } = freshEnv();
  const missing = await reply(env, { id: 'nope_t1', reply: '답' });
  assert.equal(missing.status, 404);
  const item = (await send(env, { message: '질문', mode: 'single' })).json.item;
  const empty = await reply(env, { id: item.id, reply: '   ' });
  assert.equal(empty.status, 400);
  assert.equal(empty.json.code, 'empty_reply');
});

test('동시에 두 번 답해도 다음 턴은 하나만 생긴다', async () => {
  const { env, d1 } = freshEnv();
  const item = (await send(env, { message: '동시 답장', mode: 'meeting', turns: 8 })).json.item;
  const [a, b] = await Promise.all([
    reply(env, { id: item.id, reply: '동시 답 A' }),
    reply(env, { id: item.id, reply: '동시 답 B' }),
  ]);
  assert.equal([a, b].filter((r) => r.json.duplicate === false).length, 1);
  assert.equal(d1.sql('SELECT COUNT(*) AS n FROM muse_chat_items')[0].n, 2);
});

// ── 화면용 목록 · 확인 · 폴링 ────────────────────────────────
test('replies/feed 는 오래된 순으로 주고, ack 로 확인 처리가 된다', async () => {
  const { env } = freshEnv();
  const item = (await send(env, { message: '목록 확인', mode: 'meeting', turns: 4 })).json.item;
  await reply(env, { id: item.id, reply: '첫 답' });

  const replies = await call(repliesGet, req('/api/muse-chat/replies'), env);
  assert.equal(replies.status, 200);
  assert.equal(replies.json.items.length, 2);
  assert.equal(replies.json.items[0].id, item.id);
  assert.equal(replies.json.items[2 - 1].status, 'pending');
  assert.equal(replies.json.pending, 1);

  const feed = await call(feedGet, req('/api/agent-chat/feed'), env);
  assert.equal(feed.status, 200);
  assert.equal(feed.json.pending, 1);
  assert.equal(feed.json.waiting_for.name, '피클 AI');
  assert.equal(feed.json.meeting.turn_index, 2);

  const doneId = replies.json.items[0].id;
  assert.equal(replies.json.items[0].acked, false);
  const ack = await call(ackPost, req('/api/muse-chat/ack', { method: 'POST', body: { ids: [doneId] } }), env);
  assert.equal(ack.status, 200);
  assert.equal(ack.json.updated, 1);

  const after = await call(repliesGet, req('/api/muse-chat/replies'), env);
  assert.equal(after.json.items[0].acked, true);
});

test('pending 은 source 로 걸러 받을 수 있다(피클 5분 폴링용)', async () => {
  const { env } = freshEnv();
  const item = (await send(env, { message: '피클 몫', mode: 'meeting', turns: 4 })).json.item;
  await reply(env, { id: item.id, reply: '뮤즈 답' });

  const pickleOnly = await call(pendingGet, req('/api/muse-chat/pending?source=pickle'), env);
  assert.equal(pickleOnly.json.count, 1);
  assert.equal(pickleOnly.json.items[0].source, 'pickle');

  const museOnly = await call(pendingGet, req('/api/muse-chat/pending?source=agent-room'), env);
  assert.equal(museOnly.json.count, 0);
});

// ── 요청 제한 ───────────────────────────────────────────────
test('분당 제한을 넘으면 429 와 Retry-After 를 준다', async () => {
  const { env } = freshEnv();
  const ip = '203.0.113.9';
  let last = null;
  for (let i = 0; i < 42; i += 1) {
    last = await reply(env, { id: 'nope_t1', reply: '답' }, { ip });
  }
  assert.equal(last.status, 429);
  const retryAfter = Number(last.headers.get('retry-after'));
  assert.ok(retryAfter >= 1 && retryAfter <= 60, `retry-after=${retryAfter}`);
  assert.equal(last.json.code, 'rate_limited');
});
