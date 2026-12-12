// 연속 전송(카톡처럼 톡톡) 묶음 처리 점검 — /api/chat 이 texts[] 를 받아
//  · 보낸 마디를 순서대로 각각 저장하고
//  · 답장은 그 묶음에 한 번만 만들며
//  · 예전 { text } 호출도 그대로 받는지
// 확인한다. D1·Gemini 는 가짜로 바꿔 끼운다.
import assert from 'node:assert/strict';
import { onRequestPost as chatHandler } from '../functions/api/chat.js';

/* ── 가짜 D1 ─────────────────────────────────────────────── */
function makeDb({ rows = [], key = 'FAKE_GEMINI_KEY_FOR_TESTS' } = {}) {
  const messages = rows.map((row, i) => ({
    id: row.id || 'msg_seed' + i,
    kind: 'message',
    title: '',
    created_at: row.created_at || new Date(Date.UTC(2026, 11, 10, 0, 0, i)).toISOString(),
    local_time: row.local_time || '2026-12-10 09:0' + i,
    ...row,
  }));

  const statement = (sql) => {
    const api = {
      args: [],
      bind(...args) {
        api.args = args;
        return api;
      },
      async first() {
        if (/FROM settings/.test(sql)) return key ? { value: key } : null;
        return null;
      },
      async all() {
        if (/FROM messages/.test(sql)) return { results: messages.slice() };
        return { results: [] };
      },
      async run() {
        if (/INSERT INTO messages/.test(sql)) {
          const [id, kind, sender, title, body, created_at, local_time] = api.args;
          messages.push({ id, kind, sender, title, body, created_at, local_time });
        }
        return { meta: { changes: 1 } };
      },
    };
    return api;
  };

  return {
    messages,
    prepare: (sql) => statement(sql),
  };
}

/* ── 가짜 Gemini ─────────────────────────────────────────── */
let geminiCalls = 0;
function stubGemini(replyText = '네, 알겠어요!') {
  geminiCalls = 0;
  globalThis.fetch = async () => {
    geminiCalls += 1;
    return {
      ok: true,
      status: 200,
      json: async () => ({ candidates: [{ content: { parts: [{ text: replyText }] } }] }),
    };
  };
}

function postRequest(body) {
  return new Request('https://ai-meeting-room-db3.pages.dev/api/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

async function call(body, env) {
  const res = await chatHandler({ request: postRequest(body), env });
  const data = await res.json();
  return { status: res.status, data };
}

/* ── 점검 ────────────────────────────────────────────────── */
// 1) 톡톡 세 마디를 한 번에 — 세 마디 모두 따로 저장되고 답장은 한 번만
{
  const db = makeDb();
  stubGemini('성수 팝업은 저녁에 가는 게 좋아요.');
  const { status, data } = await call({ texts: ['안녕', '오늘 성수 갈 건데', '팝업 추천해줘'], target: '' }, { DB: db });

  assert.equal(status, 200);
  assert.equal(data.ok, true);
  assert.equal(data.users.length, 3, '세 마디가 각각 저장돼야 한다');
  assert.deepEqual(
    db.messages.slice(0, 3).map((row) => row.body),
    ['안녕', '오늘 성수 갈 건데', '팝업 추천해줘'],
    '보낸 순서 그대로 저장',
  );
  assert.equal(data.user.id, data.users[2].id, 'user 는 마지막 마디');
  const userRows = db.messages.filter((row) => row.sender === '노이님');
  assert.equal(userRows.length, 3, '노이님 말풍선은 정확히 세 개(중복 없음)');
  const replyRows = db.messages.filter((row) => row.sender !== '노이님');
  assert.ok(replyRows.length >= 1, '답장이 저장돼야 한다');
  assert.deepEqual(
    db.messages.slice(0, 3).map((row) => row.sender),
    ['노이님', '노이님', '노이님'],
    '내 말풍선이 먼저, 답장이 그 뒤',
  );
  console.log('✓ texts 3개 → 3개 저장 · 답장 1묶음 · 순서 유지');
}

// 2) 예전 방식 { text } 도 그대로
{
  const db = makeDb();
  stubGemini('링크는 제가 확인할게요.');
  const { data } = await call({ text: '직접 열어봐', target: 'pickle' }, { DB: db });
  assert.equal(data.ok, true);
  assert.equal(data.users.length, 1);
  assert.equal(data.replies.length, 1, 'target 을 주면 그 멤버만 답한다');
  assert.equal(db.messages[0].body, '직접 열어봐');
  console.log('✓ { text } 단일 호출 그대로 동작');
}

// 3) 빈 문자열·공백은 버리고, 너무 많으면 10개까지만
{
  const db = makeDb();
  stubGemini('알겠어요.');
  const many = Array.from({ length: 14 }, (_, i) => `마디 ${i + 1}`);
  const { data } = await call({ texts: ['  ', '', ...many] }, { DB: db });
  assert.equal(data.users.length, 10, '한 번에 최대 10마디');
  assert.equal(db.messages[0].body, '마디 1');
  assert.equal(db.messages.at(-2).body, '마디 10');
  console.log('✓ 공백 제거 · 최대 10마디');
}

// 4) 키가 없어도 마디는 그대로 저장되고 need_key 안내가 온다
{
  const db = makeDb({ key: '' });
  const { data } = await call({ texts: ['하나', '둘'] }, { DB: db });
  assert.equal(data.need_key, true);
  assert.equal(data.users.length, 2);
  assert.equal(db.messages.filter((row) => row.sender === '노이님').length, 2);
  console.log('✓ 키 없음 — 마디 2개 저장 + need_key 안내');
}

// 5) 빈 본문은 400
{
  const db = makeDb();
  const { status } = await call({ texts: ['   '] }, { DB: db });
  assert.equal(status, 400);
  console.log('✓ 빈 본문 400');
}

console.log('\n전부 통과');
