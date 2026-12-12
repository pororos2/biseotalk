#!/usr/bin/env node
/* 🤝 에이전트 방 화면 점검 — 배포된 비서톡(https://ai-meeting-room-db3.pages.dev)을
   아이폰 크기(390×844 · 360×800)로 열어 탭·말풍선·배지가 깨지지 않는지 잰다.
   (playwright 없이 chrome-headless-shell + CDP)

   사용: node tools/check-agent-room.mjs
   전제: CHROME_BIN 또는 ~/.cache/ms-playwright/chromium_headless_shell-*
*/
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, mkdtempSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = normalize(join(fileURLToPath(import.meta.url), '..', '..'));
const BASE = process.env.AGENT_ROOM_URL || 'https://ai-meeting-room-db3.pages.dev';

function findChrome() {
  if (process.env.CHROME_BIN && existsSync(process.env.CHROME_BIN)) return process.env.CHROME_BIN;
  const cache = join(process.env.HOME || '', '.cache', 'ms-playwright');
  if (existsSync(cache)) {
    for (const dir of readdirSync(cache)) {
      if (!dir.startsWith('chromium')) continue;
      for (const rel of ['chrome-headless-shell-linux64/chrome-headless-shell', 'chrome-linux/chrome']) {
        const p = join(cache, dir, rel);
        if (existsSync(p)) return p;
      }
    }
  }
  for (const p of ['/usr/bin/chromium', '/usr/bin/google-chrome', '/usr/bin/chromium-browser']) {
    if (existsSync(p)) return p;
  }
  throw new Error('chrome 실행 파일을 찾지 못했습니다. CHROME_BIN 으로 알려 주세요.');
}

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.listeners = [];
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(`${msg.error.message} (${msg.error.code})`));
        else resolve(msg.result);
      } else if (msg.method) {
        for (const fn of this.listeners) fn(msg);
      }
    });
  }
  send(method, params = {}, sessionId) {
    const id = ++this.id;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    this.ws.send(JSON.stringify(payload));
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`CDP 시간 초과: ${method}`));
        }
      }, 30000);
    });
  }
  on(fn) { this.listeners.push(fn); }
}

async function main() {
  const chromeBin = findChrome();
  const chrome = spawn(chromeBin, [
    '--remote-debugging-port=0',
    '--no-sandbox',
    '--disable-gpu',
    '--hide-scrollbars',
    // 매번 새 프로필 — 예전 서비스워커가 옛 셸을 물고 있으면 새 탭을 못 본다(2026-12-11 실제 발생)
    '--user-data-dir=' + mkdtempSync(join(tmpdir(), 'agent-room-chrome-')),
    '--disable-application-cache',
    '--disable-background-networking',
    'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });

  const wsUrl = await new Promise((resolve, reject) => {
    let buf = '';
    const timer = setTimeout(() => reject(new Error('chrome 디버그 포트를 못 찾았습니다')), 20000);
    chrome.stderr.on('data', (chunk) => {
      buf += chunk.toString();
      const m = buf.match(/ws:\/\/(127\.0\.0\.1|localhost):(\d+)\/devtools\/browser\/[0-9a-f-]+/);
      if (m) { clearTimeout(timer); resolve(m[0]); }
    });
    chrome.on('exit', (code) => reject(new Error(`chrome 종료 (${code}): ${buf.slice(-400)}`)));
  });

  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve);
    ws.addEventListener('error', reject);
  });
  const cdp = new CDP(ws);

  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  await cdp.send('Page.enable', {}, sessionId);
  await cdp.send('Runtime.enable', {}, sessionId);

  const errors = [];
  cdp.on((msg) => {
    if (msg.sessionId !== sessionId) return;
    if (msg.method === 'Runtime.exceptionThrown') {
      errors.push(msg.params.exceptionDetails?.exception?.description || 'exception');
    }
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      errors.push((msg.params.args || []).map((a) => a.value || a.description || '').join(' '));
    }
  });

  async function evaluate(expression) {
    const res = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId);
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.text + ' / ' + (res.exceptionDetails.exception?.description || ''));
    }
    return res.result.value;
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function load(width, height, { path = '/', before, wait = 1600 } = {}) {
    await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 3, mobile: true }, sessionId);
    if (before) {
      await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: before }, sessionId);
    }
    await cdp.send('Page.navigate', { url: `${BASE}${path}?t=${Date.now()}` }, sessionId);
    for (let i = 0; i < 50; i++) {
      await sleep(150);
      try {
        if ((await evaluate('document.readyState')) === 'complete') break;
      } catch { /* 아직 문서 없음 */ }
    }
    await sleep(wait);
  }

  // sessionStorage 로 방을 미리 골라 두고(에이전트 방) 새로 그린다 — 탭 누르기와 같은 효과
  const pickAgentRoom = `try { sessionStorage.setItem('bt_room_v1', 'agent'); sessionStorage.setItem('bt_agent_mode_v1', 'meeting'); sessionStorage.setItem('bt_agent_turns_v1', '4'); } catch (e) {}`;

  const MEASURE = `(() => {
    const box = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { top: Math.round(b.top), bottom: Math.round(b.bottom), width: Math.round(b.width), left: Math.round(b.left), right: Math.round(b.right) };
    };
    const visible = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return false;
      const cs = getComputedStyle(el);
      return cs.display !== 'none' && cs.visibility !== 'hidden' && el.getBoundingClientRect().height > 0;
    };
    const userBubble = document.querySelector('.bubble.agent-user');
    const replyBubbles = [...document.querySelectorAll('.agent-list .bubble.pickle, .agent-list .bubble.muse')];
    return {
      width: window.innerWidth,
      cacheVersion: getComputedStyle(document.documentElement).getPropertyValue('--cache-version').trim(),
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      chatRoomVisible: visible('#loungeCard') || visible('#chatList'),
      agentRoomVisible: visible('#agentRoom'),
      agentControlsVisible: visible('#agentControls'),
      turnsVisible: visible('#acTurns'),
      plusHidden: document.getElementById('newAgendaBtn') ? getComputedStyle(document.getElementById('newAgendaBtn')).display === 'none' : null,
      tab: {
        chatVisible: visible('#loungeCard'),
        chatListVisible: visible('#chatList'),
        switchIcon: document.getElementById('roomSwitch')?.textContent,
        switchClass: document.getElementById('roomSwitch')?.className,
        headerHeight: Math.round(document.querySelector('.topbar').getBoundingClientRect().height),
      },
      room: box('#agentRoom'),
      list: { ...box('#agentList'), count: document.querySelectorAll('#agentList > *').length },
      topics: [...document.querySelectorAll('.agent-topic')].map((n) => n.textContent.slice(0, 40)),
      badges: [...document.querySelectorAll('.agent-badge')].map((n) => ({ text: n.textContent.trim(), pending: n.classList.contains('pending'), w: Math.round(n.getBoundingClientRect().width) })),
      status: document.getElementById('acStatus').textContent,
      statusWaiting: document.getElementById('acStatus').classList.contains('waiting'),
      userBubble: userBubble ? {
        bg: getComputedStyle(userBubble).backgroundColor,
        color: getComputedStyle(userBubble).color,
        text: userBubble.textContent.slice(0, 60),
      } : null,
      replyTones: replyBubbles.slice(0, 4).map((n) => ({ cls: n.className, bg: getComputedStyle(n).backgroundColor })),
      composer: box('.composer'),
      controlsBox: box('#agentControls'),
      statusBox: box('#acStatus'),
      rowBox: box('.composer-row'),
      statusClipped: (() => {
        const s = document.getElementById('acStatus');
        const r = document.querySelector('.composer-row');
        if (!s || !r) return null;
        return Math.round(s.getBoundingClientRect().bottom - r.getBoundingClientRect().top);
      })(),
      composerBottomGap: Math.round(window.innerHeight - (document.querySelector('.composer')?.getBoundingClientRect().bottom || 0)),
      inputFontSize: getComputedStyle(document.getElementById('chatInput')).fontSize,
      placeholder: document.getElementById('chatInput').placeholder,
      docScrollY: document.documentElement.scrollHeight - document.documentElement.clientHeight,
      errors: [],
    };
  })()`;

  const results = {};

  await load(390, 844, { before: pickAgentRoom });
  results.iphone14 = await evaluate(MEASURE);

  // 탭을 실제로 눌러도 같은 방으로 가는지 (비서톡 → 에이전트 방)
  await evaluate(`document.getElementById('roomSwitch').click()`);
  await sleep(400);
  const chatState = await evaluate(`({ room: sessionStorage.getItem('bt_room_v1'), agentVisible: !document.getElementById('agentRoom').hidden, controls: !document.getElementById('agentControls').hidden, icon: document.getElementById('roomSwitch').textContent, dot: document.getElementById('roomSwitch').className })`);
  await evaluate(`document.getElementById('roomSwitch').click()`);
  await sleep(900);
  const agentState = await evaluate(`({ room: sessionStorage.getItem('bt_room_v1'), agentVisible: !document.getElementById('agentRoom').hidden, controls: !document.getElementById('agentControls').hidden, icon: document.getElementById('roomSwitch').textContent })`);
  results.tabSwitch = { chatState, agentState };

  // 6턴 알약도 눌러 본다
  await evaluate(`document.querySelector('.ac-pill[data-turns="6"]').click()`);
  await sleep(250);
  results.turnPill = await evaluate(`({ active: document.querySelector('.ac-pill.active')?.dataset.turns, stored: sessionStorage.getItem('bt_agent_turns_v1') })`);
  await evaluate(`document.querySelector('.ac-pill[data-turns="4"]').click()`);

  // 390 스크린샷 (에이전트 방)
  await mkdir(join(ROOT, 'browser'), { recursive: true });
  const shot390 = await cdp.send('Page.captureScreenshot', { format: 'png' }, sessionId);
  const p390 = join(ROOT, 'browser', 'agent-room-390x844.png');
  await writeFile(p390, Buffer.from(shot390.data, 'base64'));

  // 기존 비서톡 화면이 그대로인지 같은 크기로 한 장 더
  await evaluate(`document.getElementById('roomSwitch').click()`);
  await sleep(900);
  results.chatRoom = await evaluate(MEASURE);
  const shotChat = await cdp.send('Page.captureScreenshot', { format: 'png' }, sessionId);
  const pChat = join(ROOT, 'browser', 'chat-room-390x844.png');
  await writeFile(pChat, Buffer.from(shotChat.data, 'base64'));

  // 360×800 — 아주 좁은 화면
  await load(360, 800, { before: pickAgentRoom, wait: 1200 });
  results.narrow360 = await evaluate(MEASURE);

  results.errors = errors;
  results.screenshots = [p390, pChat];
  console.log(JSON.stringify(results, null, 2));

  ws.close();
  chrome.kill('SIGKILL');
}

main().catch((err) => {
  console.error('실패:', err.message);
  process.exit(1);
});
