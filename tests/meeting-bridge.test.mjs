// 일반 단톡방 → 🤝 에이전트 방 회의 연동 점검 (2026-12-12)
//   1) 회의 요청 의도 감지 (시키는 말 / 상태 질문 / 그냥 잡담)
//   2) /api/chat 이 실제 muse_chat_items 에 1턴 회의를 열고, 소소(피클) 말풍선으로 안내하는지
//   3) 같은 요청이 또 오면 새 회의를 만들지 않고 실제 진행 턴을 답하는지
//   4) 마지막 턴이 저장되면 턴별 발언 + 결론이 messages 에 딱 1건 올라가는지
//   node --test tests/meeting-bridge.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

import { makeD1 } from './_d1-sqlite.mjs';
import { resetRateLimits } from '../functions/_lib/rate-limit.js';
import { onRequestPost as chatPost } from '../functions/api/chat.js';
import { onRequestPost as replyPost } from '../functions/api/muse-chat/reply.js';
import { onRequestPost as sendPost } from '../functions/api/muse-chat/send.js';
import { onRequestGet as meetingsGet } from '../functions/api/muse-chat/meetings.js';
import { onRequestGet as feedGet } from '../functions/api/agent-chat/feed.js';
import {
  detectMeetingIntent,
  meetingTopicFrom,
  digestBody,
} from '../functions/_lib/meeting-bridge.js';

const BASE = 'https://ai-meeting-room-db3.pages.dev';
const KEY = 'test-relay-key-0123456789abcdef';
let ipSeq = 0;

function freshEnv() {
  resetRateLimits();
  const d1 = makeD1();
  return { env: { DB: d1.DB, RELAY_SHARED_KEY: KEY }, d1 };
}

function req(path, { method = 'GET', body, key = KEY, origin = BASE } = {}) {
  ipSeq += 1;
  const headers = { accept: 'application/json', 'cf-connecting-ip': `10.1.0.${ipSeq % 250}` };
  if (key) headers['x-api-key'] = key;
  if (origin) headers.origin = origin;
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

const chat = (env, body) => call(chatPost, req('/api/chat', { method: 'POST', body }), env);
const reply = (env, body) => call(replyPost, req('/api/muse-chat/reply', { method: 'POST', body }), env);
const send = (env, body) => call(sendPost, req('/api/muse-chat/send', { method: 'POST', body }), env);

function messageRows(d1) {
  return d1.sql('SELECT * FROM messages ORDER BY created_at ASC, rowid ASC');
}

// ── 1. 의도 감지 ────────────────────────────────────────────
test('회의를 시키는 말은 create 로 잡힌다', () => {
  const cases = [
    '뮤즈랑 둘이서 회의해서 크리스마스 강릉 계획표 짜와',
    '뮤즈랑 회의',
    '회의해서 계획표 짜와',
    '에이전트 방에 회의 열어',
    '애들아 회의 시작하자',
    '뮤즈랑 계획표 짜줘',
  ];
  for (const text of cases) {
    const intent = detectMeetingIntent(text);
    assert.equal(intent.action, 'create', text);
    assert.ok([4, 6].includes(intent.turns), text);
    assert.ok(intent.topic.length >= 2, text);
  }
});

test('회의 진행 상황·결과를 묻는 말은 status 로 잡힌다', () => {
  for (const text of [
    '회의 진행 상황 알려줘',
    '회의 결과 어때',
    '어제 회의 어땠어?',
    '회의 끝났어?',
    '지금 몇 턴이야',
  ]) {
    assert.equal(detectMeetingIntent(text).action, 'status', text);
  }
});

test('회의와 상관없는 말은 아무것도 열지 않는다', () => {
  for (const text of [
    '오늘 날씨 알려줘',
    '안녕',
    '회의록 정리해줘',
    '일정 정리해줘',
    '뮤즈랑 쇼핑 리스트 정리해줘',
    '향수 최저가 비교해줘',
    '뮤즈 추천해줘',
  ]) {
    assert.equal(detectMeetingIntent(text).action, 'none', text);
  }
});

test('주제는 회의 부탁 말투를 걷어 내고 남긴다', () => {
  assert.equal(meetingTopicFrom('뮤즈랑 둘이서 회의해서 크리스마스 강릉 계획표 짜와'), '크리스마스 강릉 계획표');
  assert.equal(meetingTopicFrom('에이전트 방에 성수 팝업 동선 회의 열어줘'), '성수 팝업 동선');
  assert.match(meetingTopicFrom('회의해'), /회의해|회의/);
});

test('자세히 하라고 하면 6턴, 보통은 4턴', () => {
  assert.equal(detectMeetingIntent('뮤즈랑 회의해서 계획표 짜와').turns, 4);
  assert.equal(detectMeetingIntent('뮤즈랑 회의해서 계획표 자세히 짜와').turns, 6);
});

// ── 2. 단톡방에서 회의 열기 ─────────────────────────────────
test('/api/chat 회의 요청 → muse_chat_items 1턴 + 소소 안내 말풍선', async () => {
  const { env, d1 } = freshEnv();
  const res = await chat(env, { text: '뮤즈랑 둘이서 회의해서 크리스마스 강릉 계획표 짜와' });
  assert.equal(res.status, 200);
  assert.equal(res.json.ok, true);
  assert.equal(res.json.meeting_reply, true);
  assert.equal(res.json.replies.length, 1);
  assert.equal(res.json.replies[0].sender, '소소 (피클)');
  assert.match(res.json.replies[0].body, /에이전트 방에 '.*크리스마스 강릉 계획표.*' 주제로 4턴 자동 회의를 열었어요/);
  assert.match(res.json.replies[0].body, /끝나면 결과와 대화 내용을 여기에도/);

  const rows = d1.sql('SELECT * FROM muse_chat_items');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].source, 'agent-room');
  assert.equal(rows[0].status, 'pending');
  assert.equal(rows[0].turn_index, 1);
  assert.equal(rows[0].max_turns, 4);
  assert.equal(rows[0].turns_left, 3);
  assert.match(rows[0].topic, /크리스마스 강릉 계획표/);
  assert.match(rows[0].message, /^\[자동 회의 1\/4\] 주제: 크리스마스 강릉 계획표/);

  // 일반 단톡방에도 노이님 말 + 소소 안내 두 줄
  const messages = messageRows(d1);
  assert.equal(messages.length, 2);
  assert.equal(messages[1].sender, '소소 (피클)');

  // 🤝 에이전트 방 회의 목록에 바로 보인다
  const meetings = await call(meetingsGet, req('/api/muse-chat/meetings'), env);
  assert.equal(meetings.json.count, 1);
  assert.equal(meetings.json.meetings[0].has_pending, true);
  assert.equal(meetings.json.meetings[0].max_turns, 4);

  const feed = await call(feedGet, req('/api/agent-chat/feed'), env);
  assert.equal(feed.json.pending, 1);
  assert.equal(feed.json.waiting_for.name, '메타 뮤즈');
});

test('같은 요청이 또 오면 새 회의를 만들지 않고 진행 턴을 답한다', async () => {
  const { env, d1 } = freshEnv();
  const first = await chat(env, { text: '뮤즈랑 회의해서 성수 팝업 동선 짜와' });
  assert.equal(first.json.meeting_created, true);

  const again = await chat(env, { text: '뮤즈랑 회의해서 성수 팝업 동선 짜와' });
  assert.equal(again.status, 200);
  assert.equal(again.json.meeting_created, false);
  assert.match(again.json.replies[0].body, /성수 팝업 동선/);
  assert.match(again.json.replies[0].body, /1턴째|턴/);
  assert.equal(d1.sql('SELECT COUNT(*) AS n FROM muse_chat_items')[0].n, 1, '회의는 하나만');
});

test('진행 상황 질문은 실제 턴 상태를 답한다', async () => {
  const { env, d1 } = freshEnv();
  const opened = await chat(env, { text: '뮤즈랑 회의해서 강릉 숙소 후보 정리해 와' });
  assert.equal(opened.json.meeting_created, true);
  const meetingId = d1.sql('SELECT meeting_id FROM muse_chat_items')[0].meeting_id;

  // 1턴 답이 저장된 뒤
  const item = d1.sql('SELECT id FROM muse_chat_items')[0].id;
  await reply(env, { id: item, reply: '25일 도착안, 26일 체험안' });

  const status = await chat(env, { text: '회의 진행 상황 알려줘' });
  assert.equal(status.status, 200);
  assert.equal(status.json.meeting_reply, true);
  assert.match(status.json.replies[0].body, /강릉 숙소 후보/);
  assert.match(status.json.replies[0].body, /4턴 중 1턴 끝났어요/);
  assert.match(status.json.replies[0].body, /피클 AI 답을 기다리는 중/);

  // 다음 턴은 피클 몫으로 하나만 생긴다
  const rows = d1.sql('SELECT * FROM muse_chat_items WHERE meeting_id = ? ORDER BY turn_index', meetingId);
  assert.equal(rows.length, 2);
  assert.equal(rows[1].source, 'pickle');
});

test('돌고 있는 회의가 없을 때 진행 상황을 물으면 없다고 답한다', async () => {
  const { env } = freshEnv();
  const res = await chat(env, { text: '회의 진행 상황 알려줘' });
  assert.equal(res.json.meeting_reply, true);
  assert.match(res.json.replies[0].body, /돌고 있는 자동 회의는 없어요/);
});

test('회의와 상관없는 말은 예전처럼 멤버 답장 경로로 간다', async () => {
  const { env, d1 } = freshEnv();
  const res = await chat(env, { text: '오늘 날씨 알려줘' });
  assert.equal(res.status, 200);
  assert.equal(res.json.meeting_reply, undefined);
  assert.equal(d1.sql('SELECT COUNT(*) AS n FROM muse_chat_items')[0].n, 0);
});

// ── 3. 회의가 끝나면 단톡방에 결과 한 건 ─────────────────────
test('마지막 턴이 저장되면 턴별 발언 + 결론이 단톡방에 1건 올라간다', async () => {
  const { env, d1 } = freshEnv();
  const opened = await chat(env, { text: '뮤즈랑 회의해서 크리스마스 강릉 계획표 짜와' });
  assert.equal(opened.json.meeting_created, true);

  const said = ['1턴 기획안', '2턴 실행 확인', '3턴 보완안', '4턴 최종 결론'];
  let id = d1.sql('SELECT id FROM muse_chat_items')[0].id;
  for (let i = 0; i < 3; i += 1) {
    const res = await reply(env, { id, reply: said[i] });
    assert.equal(res.status, 200);
    assert.equal(res.json.digest, null, '중간 턴에는 결과 요약이 없다');
    id = res.json.next.id;
  }
  const before = messageRows(d1).length;
  const last = await reply(env, { id, reply: said[3] });
  assert.equal(last.json.next, null);
  assert.ok(last.json.digest && last.json.digest.id, '마지막 턴이면 결과 요약 id 가 온다');

  const messages = messageRows(d1);
  assert.equal(messages.length, before + 1, '결과 요약은 딱 1건');
  const digest = messages[messages.length - 1];
  assert.equal(digest.sender, '🤝 자동 회의');
  assert.match(digest.body, /'크리스마스 강릉 계획표' 자동 회의 4턴 결과/);
  for (const line of said) assert.ok(digest.body.includes(line), line);
  assert.match(digest.body, /✅ 결론/);
  assert.match(digest.body, /에이전트 방에서 볼 수 있어요/);
  assert.ok(digest.body.length <= 4000);

  // 같은 마지막 턴에 또 답해도 결과가 두 번 올라가지 않는다
  const again = await reply(env, { id, reply: '중복 답' });
  assert.equal(again.json.duplicate, true);
  assert.equal(messageRows(d1).length, messages.length);
});

test('1회 질문(1턴)에는 결과 요약을 올리지 않는다', async () => {
  const { env, d1 } = freshEnv();
  const item = (await send(env, { message: '강릉 날씨 어때', mode: 'single' })).json.item;
  const res = await reply(env, { id: item.id, reply: '맑음' });
  assert.equal(res.json.next, null);
  assert.equal(res.json.digest, null);
  assert.equal(messageRows(d1).length, 0);
});

test('결과 요약 본문은 8턴 회의도 4000자 안에 들어간다', () => {
  const turns = Array.from({ length: 8 }, (_, i) => ({
    speaker: { name: i % 2 === 0 ? '메타 뮤즈' : '피클 AI' },
    reply: '가'.repeat(3000),
  }));
  const body = digestBody('아주 긴 주제', turns);
  assert.ok(body.length <= 4000, `body=${body.length}`);
  assert.match(body, /8턴 결과/);
});

test('결과 요약 id 는 회의마다 고정이라 두 번 불러도 한 번만 들어간다', async () => {
  const { env, d1 } = freshEnv();
  const opened = await chat(env, { text: '뮤즈랑 회의해서 성수 팝업 동선 짜와' });
  assert.equal(opened.json.meeting_created, true);
  let id = d1.sql('SELECT id FROM muse_chat_items')[0].id;
  for (let i = 0; i < 4; i += 1) {
    const res = await reply(env, { id, reply: `${i + 1}번 답` });
    if (res.json.next) id = res.json.next.id;
  }
  const rows = messageRows(d1).filter((row) => row.sender === '🤝 자동 회의');
  assert.equal(rows.length, 1);
  assert.match(rows[0].id, /^msg_digest_mt_/);
  assert.ok(rows[0].id.length <= 64);
});
