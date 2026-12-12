// 에이전트 방 화면 계약 + 비밀값 노출 점검 — 배포 전에 도는 정적 검사
//   node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const read = (rel) => readFileSync(join(root, rel), 'utf8');

test('index.html 에 에이전트 방 화면 요소가 모두 있다', () => {
  const html = read('public/index.html');
  for (const id of [
    'roomSwitch',
    'loungeCard',
    'agentRoom',
    'agentList',
    'agentControls',
    'acTurns',
    'acStatus',
    'arLive',
  ]) {
    assert.match(html, new RegExp(`id="${id}"`), `#${id} 없음`);
  }
  assert.match(html, /4턴/);
  assert.match(html, /6턴/);
  assert.match(html, /8턴/);
  assert.match(html, /1회 질문/);
  assert.match(html, /자동 회의/);
  // 기존 헤더·입력창은 그대로 — 버튼 하나만 더했다
  assert.match(html, /id="searchToggle"/);
  assert.match(html, /id="drawerToggle"/);
  assert.match(html, /id="chatInput"/);
  assert.match(html, /placeholder="노이님, 무슨 이야기 할까요\?"/);
  // 2026-12-11 키링이 내보냄 — 화면 어디에도 남지 않는다
  assert.equal(/키링/.test(html), false, 'index.html 에 키링이 남아 있음');
  assert.equal(/몽이/.test(html), false, 'index.html 에 몽이가 남아 있음');
  // 셸 버전이 한 값으로 맞아야 캐시가 옛 화면을 물지 않는다
  assert.match(html, /app\.js\?v=32/);
  assert.match(html, /app\.css\?v=32/);
});

test('app.css 에 카톡 노랑·중계 배지·390px 대응이 있다', () => {
  const css = read('public/app.css');
  assert.match(css, /--cache-version:\s*32/);
  assert.match(css, /\.bubble\.agent-user[\s\S]{0,160}#fee500/i);
  assert.match(css, /\.agent-badge\.pending/);
  assert.match(css, /\.btn-chip\.room-has-new/);
  assert.match(css, /\.ac-pill\.active/);
  assert.match(css, /@media \(max-width: 380px\)/);
});

test('app.js 가 28초 폴링과 자동 ack 를 쓴다', () => {
  const js = read('public/app.js');
  assert.match(js, /AGENT_POLL_MS = 28000/);
  assert.match(js, /\/api\/agent-chat\/feed/);
  assert.match(js, /\/api\/muse-chat\/send/);
  assert.match(js, /\/api\/muse-chat\/ack/);
  assert.match(js, /bt_agent_mode_v1/);
  assert.match(js, /bt_agent_turns_v1/);
});

test('방은 피클이·뮤즈 둘 — 키링이는 활성 목록에서 빠지고 기록용으로만 남는다', () => {
  const js = read('public/app.js');
  assert.match(js, /const BASE_MEMBERS = \[/);
  assert.match(js, /HISTORY_MEMBERS/);
  const base = js.slice(js.indexOf('const BASE_MEMBERS'), js.indexOf('const HISTORY_MEMBERS'));
  assert.equal(/keyring/.test(base), false, '활성 멤버 목록에 keyring 이 남아 있음');
  assert.match(js, /key: 'keyring'[^}]*retired: true/);
  const personas = read('functions/_lib/personas.js');
  assert.match(personas, /ACTIVE_MEMBERS = MEMBERS\.filter/);
  assert.match(personas, /retired: true/);
});

test('프런트엔드·함수 코드에 비밀값이나 64자리 키가 박혀 있지 않다', () => {
  const targets = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.(js|mjs|css|html|json|sql|md)$/.test(name)) targets.push(full);
    }
  };
  walk(join(root, 'public'));
  walk(join(root, 'functions'));

  const hex64 = /(?<![0-9a-f])[0-9a-f]{64}(?![0-9a-f])/i;
  const assignedKey = /RELAY_SHARED_KEY\s*[:=]\s*['"`][^'"`\s]{8,}/;
  for (const file of targets) {
    const body = readFileSync(file, 'utf8');
    assert.equal(hex64.test(body), false, `${file} 에 64자리 16진수 값이 보임`);
    assert.equal(assignedKey.test(body), false, `${file} 에 RELAY_SHARED_KEY 평문 대입이 보임`);
  }
  // 키는 서버 환경변수로만 읽는다
  const lib = read('functions/_lib/muse-chat.js');
  assert.match(lib, /env\.RELAY_SHARED_KEY/);
});
