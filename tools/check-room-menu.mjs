#!/usr/bin/env node
/* 🏡 방 관리 메뉴 화면 점검 — 로컬 정적 서버 + 가짜 API(mock)로 실제 화면을 띄워 잰다.
   라이브 D1 은 절대 건드리지 않는다(지우기는 mock 메모리에서만 일어난다).

   사용: node tools/check-room-menu.mjs
   전제: CHROME_BIN 또는 ~/.cache/ms-playwright/chromium_headless_shell-*
*/
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, readdirSync, mkdtempSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = normalize(join(fileURLToPath(import.meta.url), '..', '..'));
const PUBLIC = join(ROOT, 'public');

function findChrome() {
  if (process.env.CHROME_BIN && existsSync(process.env.CHROME_BIN)) return process.env.CHROME_BIN;
  const home = process.env.HOME || '';
  const candidates = [
    join(home, '.cache', 'ms-playwright'),
    '/workspace/.cache/ms-playwright',
    join(home, '.cache', 'puppeteer'),
  ];
  for (const cache of candidates) {
    if (!existsSync(cache)) continue;
    for (const dir of readdirSync(cache)) {
      if (!/chromium/.test(dir)) continue;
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

/* ── 가짜 API ─────────────────────────────────────────────── */
const KST = (iso) => {
  const t = new Date(new Date(iso).getTime() + 9 * 3600000);
  const p = (n) => String(n).padStart(2, '0');
  return `${t.getUTCFullYear()}-${p(t.getUTCMonth() + 1)}-${p(t.getUTCDate())} ${p(t.getUTCHours())}:${p(t.getUTCMinutes())}`;
};

function mockState() {
  return {
    messages: [
      { id: 'm1', kind: 'message', sender: '피클이', title: '', body: '노이님, 내일 강릉 출발 9시 맞춰 둘게요.', created_at: '2026-12-11T01:00:00.000Z', local_time: '2026-12-11 10:00', media_id: '', media: null },
      { id: 'm2', kind: 'agenda', sender: '노이님', title: '강릉 숙소 최종 확인', body: '6인 방3 욕실2', created_at: '2026-12-11T01:10:00.000Z', local_time: '2026-12-11 10:10', media_id: '', media: null },
      { id: 'm3', kind: 'message', sender: '뮤즈', title: '', body: '공방 예약은 26일 오후가 좋아 보여요.', created_at: '2026-12-11T01:20:00.000Z', local_time: '2026-12-11 10:20', media_id: '', media: null },
    ],
    meetings: [
      {
        meeting_id: 'mt_a', topic: '성수 팝업 동선 짜줘', turn_count: 4, done_count: 4, pending_count: 0,
        has_pending: false, last_turn: 4, max_turns: 4,
        first_at: '2026-12-11T02:00:00.000Z', last_at: '2026-12-11T02:20:00.000Z', time: KST('2026-12-11T02:20:00.000Z'),
        ids: ['mt_a_t1', 'mt_a_t2', 'mt_a_t3', 'mt_a_t4'],
      },
      {
        meeting_id: 'mt_b', topic: '강릉 숙소 후보 비교해줘 진짜 길게 길게 길게', turn_count: 2, done_count: 1, pending_count: 1,
        has_pending: true, last_turn: 2, max_turns: 6,
        first_at: '2026-12-11T03:00:00.000Z', last_at: '2026-12-11T03:05:00.000Z', time: KST('2026-12-11T03:05:00.000Z'),
        ids: ['mt_b_t1', 'mt_b_t2'],
      },
    ],
    calls: [],
    trash: [],
  };
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function startServer(state) {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const send = (status, body, type = 'application/json; charset=utf-8') => {
      res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
      res.end(typeof body === 'string' ? body : JSON.stringify(body));
    };

    if (url.pathname.startsWith('/api/')) {
      let body = {};
      if (req.method === 'POST') {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const raw = Buffer.concat(chunks).toString('utf8');
        try { body = raw ? JSON.parse(raw) : {}; } catch { body = {}; }
      }
      const path = url.pathname;
      if (path === '/api/messages' && req.method === 'GET') {
        return send(200, { ok: true, items: state.messages, roles: [], count: state.messages.length, key_configured: true, doc_url: '' });
      }
      if (path === '/api/members') return send(200, { ok: true, members: [] });
      if (path === '/api/calendar') return send(200, { ok: true, events: [] });
      if (path === '/api/agent-chat/feed') {
        return send(200, { ok: true, items: [], pending: 0, by_source: { web: 0, 'agent-room': 0, pickle: 0 }, meeting: null, waiting_for: null, server_time: new Date().toISOString() });
      }
      if (path === '/api/muse-chat/meetings' && req.method === 'GET') {
        return send(200, { ok: true, meetings: state.meetings, count: state.meetings.length, server_time: new Date().toISOString() });
      }
      if (path === '/api/muse-chat/delete-meeting' && req.method === 'POST') {
        state.calls.push({ path, body });
        const at = state.meetings.findIndex((m) => m.meeting_id && m.meeting_id === body.meeting_id);
        if (at < 0) return send(200, { ok: true, removed: 0 });
        const [removed] = state.meetings.splice(at, 1);
        state.trash.unshift({
          id: `tb_${Date.now()}`, batch_id: `tb_${Date.now()}`, source: 'muse', kind: 'meeting',
          title: removed.topic, meeting_id: removed.meeting_id, count: removed.turn_count,
          deleted_at: new Date().toISOString(), time: KST(new Date().toISOString()), room: '🤝 에이전트 방',
          rows: [removed],
        });
        await new Promise((r) => setTimeout(r, 120));
        return send(200, { ok: true, removed: removed.turn_count, trashed: removed.turn_count });
      }
      if (path === '/api/muse-chat/clear' && req.method === 'POST') {
        state.calls.push({ path, body });
        const removed = state.meetings.reduce((sum, m) => sum + m.turn_count, 0);
        if (removed) {
          state.trash.unshift({
            id: `tb_${Date.now()}`, batch_id: `tb_${Date.now()}`, source: 'muse', kind: 'clear',
            title: '에이전트 방 전체', meeting_id: '', count: removed,
            deleted_at: new Date().toISOString(), time: KST(new Date().toISOString()), room: '🤝 에이전트 방',
            rows: state.meetings.slice(),
          });
        }
        state.meetings = [];
        return send(200, { ok: true, removed });
      }
      if (path === '/api/chat/clear' && req.method === 'POST') {
        state.calls.push({ path, body });
        const removed = state.messages.length;
        if (removed) {
          state.trash.unshift({
            id: `tb_${Date.now()}`, batch_id: `tb_${Date.now()}`, source: 'chat', kind: 'clear',
            title: '비서톡 대화 전체', meeting_id: '', count: removed,
            deleted_at: new Date().toISOString(), time: KST(new Date().toISOString()), room: '💬 비서톡',
            rows: state.messages.slice(),
          });
        }
        state.messages = [];
        return send(200, { ok: true, removed });
      }
      if (path === '/api/trash' && req.method === 'GET') {
        return send(200, {
          ok: true,
          items: state.trash.map(({ rows, ...rest }) => rest),
          count: state.trash.length,
          rows: state.trash.reduce((sum, item) => sum + item.count, 0),
        });
      }
      if (path === '/api/trash/restore' && req.method === 'POST') {
        state.calls.push({ path, body });
        const key = body.batch_id || body.id;
        const at = state.trash.findIndex((item) => item.batch_id === key || item.id === key);
        if (at < 0) return send(404, { ok: false, message: '휴지통에서 그 항목을 찾지 못했습니다.' });
        const [item] = state.trash.splice(at, 1);
        if (item.source === 'muse') state.meetings.push(...(item.rows || []));
        else state.messages.push(...(item.rows || []));
        return send(200, { ok: true, restored: item.count, source: item.source, batch_id: item.batch_id });
      }
      if (path === '/api/trash/purge' && req.method === 'POST') {
        state.calls.push({ path, body });
        const key = body.batch_id || body.id;
        const at = state.trash.findIndex((item) => item.batch_id === key || item.id === key);
        if (at < 0) return send(404, { ok: false, message: '휴지통에서 그 항목을 찾지 못했습니다.' });
        const [item] = state.trash.splice(at, 1);
        return send(200, { ok: true, removed: 1, rows: item.count });
      }
      if (path === '/api/trash/empty' && req.method === 'POST') {
        state.calls.push({ path, body });
        const rows = state.trash.reduce((sum, item) => sum + item.count, 0);
        const removed = state.trash.length;
        state.trash = [];
        return send(200, { ok: true, removed, rows });
      }
      if (path === '/api/settings/gemini') return send(200, { ok: true, configured: true, last4: 'abcd', model: 'demo' });
      return send(200, { ok: true });
    }

    let file = url.pathname === '/' ? '/index.html' : url.pathname;
    if (!extname(file)) file = '/index.html';
    try {
      const data = await readFile(join(PUBLIC, file));
      res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(data);
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('not found');
    }
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

/* ── CDP ──────────────────────────────────────────────────── */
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
  const state = mockState();
  const { server, port } = await startServer(state);
  const BASE = `http://127.0.0.1:${port}`;
  const chromeBin = findChrome();

  const chrome = spawn(chromeBin, [
    '--remote-debugging-port=0',
    '--no-sandbox',
    '--disable-gpu',
    '--hide-scrollbars',
    '--user-data-dir=' + mkdtempSync(join(tmpdir(), 'room-menu-chrome-')),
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

  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 3, mobile: true }, sessionId);
  await cdp.send('Page.navigate', { url: `${BASE}/?t=${Date.now()}` }, sessionId);
  for (let i = 0; i < 60; i++) {
    await sleep(150);
    try { if ((await evaluate('document.readyState')) === 'complete') break; } catch { /* 문서 준비 전 */ }
  }
  await sleep(1400);
  // 서비스워커·자동 새로고침이 끝난 뒤 한 번 더
  if ((await evaluate(`document.querySelectorAll('#chatList .msg-wrap').length`)) === 0) await sleep(1200);

  const enabled = await evaluate(`({ f: typeof window.fetch, badge: !!document.querySelector('.title-badge'), tag: document.querySelector('.title-badge')?.tagName })`);
  if (!enabled.badge) throw new Error('상단 방 그림(.title-badge)을 찾지 못했습니다');

  const BEFORE = `(() => {
    const b = document.querySelector('.title-badge').getBoundingClientRect();
    const t = document.querySelector('.topbar').getBoundingClientRect();
    return {
      cacheVersion: getComputedStyle(document.documentElement).getPropertyValue('--cache-version').trim(),
      badgeTag: document.querySelector('.title-badge').tagName,
      badge: { w: Math.round(b.width), h: Math.round(b.height), top: Math.round(b.top), left: Math.round(b.left) },
      topbarHeight: Math.round(t.height),
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      menuHidden: document.getElementById('roomMenu').hidden,
      badgeBg: getComputedStyle(document.querySelector('.title-badge')).backgroundColor,
      badgeRadius: getComputedStyle(document.querySelector('.title-badge')).borderRadius,
      messages: document.querySelectorAll('#chatList .msg-wrap').length,
    };
  })()`;

  const MODAL = `(() => {
    const sheet = document.getElementById('roomMenu');
    const r = sheet.getBoundingClientRect();
    const cards = [...sheet.querySelectorAll('.rm-card')].map((c) => c.id);
    const rows = [...sheet.querySelectorAll('.rm-meeting')].map((row) => ({
      topic: row.querySelector('.rmm-topic').textContent,
      meta: row.querySelector('.rmm-meta').textContent,
      pending: row.classList.contains('pending'),
      confirmHidden: row.querySelector('.rmm-confirm').hidden,
      headHidden: row.querySelector('.rmm-row').hidden,
      color: getComputedStyle(row).backgroundColor,
    }));
    const vis = (sel) => {
      const el = sheet.querySelector(sel);
      if (!el) return null;
      const cs = getComputedStyle(el);
      return cs.display !== 'none' && el.getBoundingClientRect().height > 0;
    };
    return {
      open: !sheet.hidden,
      rect: { top: Math.round(r.top), left: Math.round(r.left), w: Math.round(r.width), h: Math.round(r.height) },
      fitsViewport: r.top >= 0 && r.bottom <= window.innerHeight && r.left >= 0 && r.right <= window.innerWidth,
      scrollHeight: sheet.scrollHeight,
      cardOrder: cards,
      chatDesc: document.getElementById('rmChatDesc').textContent,
      agentDesc: document.getElementById('rmAgentDesc').textContent,
      chatNow: !document.getElementById('rmChatNow').hidden,
      agentNow: !document.getElementById('rmAgentNow').hidden,
      chatConfirmVisible: vis('#rmClearChatConfirm') === true,
      agentConfirmVisible: vis('#rmClearAgentConfirm') === true,
      rows,
      emptyText: sheet.querySelector('.rm-empty')?.textContent || '',
      sheetBg: getComputedStyle(sheet).backgroundColor,
      actionColor: getComputedStyle(document.getElementById('rmClearChat')).color,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  })()`;

  const TRASH = `(() => {
    const card = document.getElementById('rmTrashCard');
    if (!card) return null;
    const rows = [...card.querySelectorAll('.rm-trash')].map((row) => ({
      title: row.querySelector('.rt-title').textContent,
      tag: row.querySelector('.rt-tag').textContent,
      meta: row.querySelector('.rt-meta').textContent,
      restore: row.querySelector('.rt-restore').textContent,
    }));
    return {
      badge: document.getElementById('rmTrashBadge').hidden ? '' : document.getElementById('rmTrashBadge').textContent,
      desc: document.getElementById('rmTrashDesc').textContent,
      rows,
      empty: !!card.querySelector('.rm-empty'),
      last: [...card.querySelectorAll('.rm-card, .rm-trash')].length,
    };
  })()`;

  const results = { base: BASE };
  results.before = await evaluate(BEFORE);

  await evaluate(`document.getElementById('roomMenuBtn').click()`);
  await sleep(700);
  results.openChat = await evaluate(MODAL);
  results.badgeExpanded = await evaluate(`document.getElementById('roomMenuBtn').getAttribute('aria-expanded')`);

  await mkdir(join(ROOT, 'browser'), { recursive: true });
  const shot1 = await cdp.send('Page.captureScreenshot', { format: 'png' }, sessionId);
  const p1 = join(ROOT, 'browser', 'room-menu-chat-390x844.png');
  await writeFile(p1, Buffer.from(shot1.data, 'base64'));

  // 확인 단계 — 초기화 버튼을 눌러야 확인 블록이 열린다
  await evaluate(`document.getElementById('rmClearChat').click()`);
  await sleep(250);
  results.chatConfirm = await evaluate(MODAL);
  const shotC = await cdp.send('Page.captureScreenshot', { format: 'png' }, sessionId);
  const pc = join(ROOT, 'browser', 'room-menu-confirm-390x844.png');
  await writeFile(pc, Buffer.from(shotC.data, 'base64'));
  await evaluate(`document.querySelector('[data-rmcancel="chat"]').click()`);
  await sleep(200);
  results.chatConfirmCancelled = await evaluate(`document.getElementById('rmClearChatConfirm').hidden`);

  // 에이전트 방으로 갔다가 다시 열기 — 에이전트 카드가 맨 위로
  await evaluate(`document.getElementById('roomMenuClose').click()`);
  await sleep(200);
  await evaluate(`document.getElementById('roomSwitch').click()`);
  await sleep(900);
  await evaluate(`document.getElementById('roomMenuBtn').click()`);
  await sleep(900);
  results.openAgent = await evaluate(MODAL);
  const shot2 = await cdp.send('Page.captureScreenshot', { format: 'png' }, sessionId);
  const p2 = join(ROOT, 'browser', 'room-menu-agent-390x844.png');
  await writeFile(p2, Buffer.from(shot2.data, 'base64'));

  // 주제 하나 지우기 — 🗑 → 확인 → 삭제
  await evaluate(`document.querySelectorAll('.rmm-del')[0].click()`);
  await sleep(250);
  results.rowConfirm = await evaluate(MODAL);
  const shotR = await cdp.send('Page.captureScreenshot', { format: 'png' }, sessionId);
  const pr = join(ROOT, 'browser', 'room-menu-row-confirm-390x844.png');
  await writeFile(pr, Buffer.from(shotR.data, 'base64'));
  await evaluate(`document.querySelectorAll('.rmm-confirm:not([hidden]) .rmm-btn.yes')[0].click()`);
  await sleep(700);
  results.afterRowDelete = await evaluate(MODAL);
  results.callsAfterRowDelete = state.calls.slice();
  results.trashAfterRowDelete = await evaluate(TRASH);
  const shotT = await cdp.send('Page.captureScreenshot', { format: 'png' }, sessionId);
  const pt = join(ROOT, 'browser', 'room-menu-trash-390x844.png');
  await writeFile(pt, Buffer.from(shotT.data, 'base64'));

  // 🗑️ 휴지통 — ↩️ 복원을 누르면 회의가 되살아나고 휴지통이 비워진다
  await evaluate(`document.querySelector('#rmTrashList .rt-restore').click()`);
  await sleep(900);
  results.afterRestore = await evaluate(`({
    meetings: document.querySelectorAll('.rm-meeting').length,
    trash: document.querySelectorAll('#rmTrashList .rm-trash').length,
    badge: document.getElementById('rmTrashBadge').hidden ? '' : document.getElementById('rmTrashBadge').textContent,
    toast: document.getElementById('toast').textContent,
  })`);
  results.trashAfterRestore = await evaluate(TRASH);

  // 한 번 더 지우고 이번에는 🗑 영구 삭제까지 (확인 단계 → 실행)
  await evaluate(`document.querySelectorAll('.rmm-del')[0].click()`);
  await sleep(200);
  await evaluate(`document.querySelectorAll('.rmm-confirm:not([hidden]) .rmm-btn.yes')[0].click()`);
  await sleep(700);
  await evaluate(`document.querySelector('#rmTrashList .rt-del').click()`);
  await sleep(200);
  results.trashPurgeConfirm = await evaluate(`({
    confirm: !document.querySelector('#rmTrashList .rt-confirm').hidden,
    rowHidden: document.querySelector('#rmTrashList .rt-row').hidden,
  })`);
  await evaluate(`document.querySelector('#rmTrashList .rt-confirm .rmm-btn.yes').click()`);
  await sleep(700);
  results.afterPurge = await evaluate(`({
    trash: document.querySelectorAll('#rmTrashList .rm-trash').length,
    empty: !!document.querySelector('#rmTrashList .rm-empty'),
    toast: document.getElementById('toast').textContent,
  })`);

  // 전체 비우기 — 확인 단계 → 실행
  await evaluate(`document.getElementById('rmClearAgent').click()`);
  await sleep(250);
  results.agentConfirm = await evaluate(MODAL);
  await evaluate(`document.getElementById('rmClearAgentYes').click()`);
  await sleep(700);
  results.afterAgentClear = await evaluate(`({
    sheetHidden: document.getElementById('roomMenu').hidden,
    meetings: document.querySelectorAll('.rm-meeting').length,
    toast: document.getElementById('toast').textContent,
    agentItems: document.querySelectorAll('#agentList > *').length,
  })`);
  results.callsAfterAgentClear = state.calls.slice();

  // 기본방으로 돌아가 대화 전체 초기화
  await evaluate(`document.getElementById('roomSwitch').click()`);
  await sleep(700);
  await evaluate(`document.getElementById('roomMenuBtn').click()`);
  await sleep(600);
  await evaluate(`document.getElementById('rmClearChat').click()`);
  await sleep(200);
  await evaluate(`document.getElementById('rmClearChatYes').click()`);
  await sleep(700);
  results.afterChatClear = await evaluate(`({
    sheetHidden: document.getElementById('roomMenu').hidden,
    bubbles: document.querySelectorAll('#chatList .msg-wrap').length,
    empty: document.querySelector('#chatList .empty-state')?.textContent.slice(0, 30) || '',
    toast: document.getElementById('toast').textContent,
    sync: document.getElementById('syncStatus').textContent,
  })`);
  results.callsAfterChatClear = state.calls.slice();
  const shot3 = await cdp.send('Page.captureScreenshot', { format: 'png' }, sessionId);
  const p3 = join(ROOT, 'browser', 'room-menu-cleared-390x844.png');
  await writeFile(p3, Buffer.from(shot3.data, 'base64'));

  // ⚙️ 채팅방 설정 — 글자 크기(10.5px) · 배경 테마 13종 · 글씨체 12종이 390×844 에서 깨지지 않는지
  await evaluate(`document.getElementById('settingsBtn').click()`);
  await sleep(600);
  results.settings = await evaluate(`({
    open: !document.getElementById('setSheet').hidden,
    swatches: document.querySelectorAll('#thRow .th-swatch').length,
    labels: [...document.querySelectorAll('#thRow .th-swatch')].map((b) => b.textContent),
    fonts: document.querySelectorAll('#fontRow .font-opt').length,
    fsOpts: [...document.querySelectorAll('#fsOpts .fs-opt')].map((b) => b.dataset.size),
    sliderMin: Number(document.getElementById('fsSlider').min),
    fsRows: document.getElementById('fsSlider').closest('.set-group').getBoundingClientRect().height,
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    swatchBox: (() => { const r = document.querySelector('#thRow .th-swatch').getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; })(),
  })`);
  await evaluate(`document.querySelector('#fsOpts .fs-opt[data-size="10.5"]').click()`);
  await sleep(300);
  results.font105 = await evaluate(`({
    bubble: getComputedStyle(document.documentElement).getPropertyValue('--fs-bubble').trim(),
    preview: getComputedStyle(document.getElementById('fsPreview')).fontSize,
    saved: JSON.parse(localStorage.getItem('bt_settings_v1') || '{}').fs,
    value: document.getElementById('fsValue').textContent,
  })`);
  await evaluate(`document.querySelector('#thRow .th-swatch[data-theme="pistachio"]').click()`);
  await sleep(400);
  results.themePistachio = await evaluate(`({
    attr: document.documentElement.getAttribute('data-theme'),
    strip: getComputedStyle(document.documentElement).getPropertyValue('--strip-bg').trim(),
    meta: document.querySelector('meta[name="theme-color"]').content,
    composer: getComputedStyle(document.querySelector('.composer')).backgroundColor,
    saved: JSON.parse(localStorage.getItem('bt_settings_v1') || '{}').theme,
  })`);
  results.themeShot = await cdp.send('Page.captureScreenshot', { format: 'png' }, sessionId);
  const p5 = join(ROOT, 'browser', 'settings-themes-390x844.png');
  await writeFile(p5, Buffer.from(results.themeShot.data, 'base64'));
  delete results.themeShot;
  await evaluate(`document.getElementById('setClose').click()`);
  await sleep(300);

  // 360×800 좁은 화면에서도 모달이 화면 안에 들어오는지
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 360, height: 800, deviceScaleFactor: 3, mobile: true }, sessionId);
  await evaluate(`document.getElementById('roomMenuBtn').click()`);
  await sleep(600);
  results.narrow360 = await evaluate(MODAL);
  const shot4 = await cdp.send('Page.captureScreenshot', { format: 'png' }, sessionId);
  const p4 = join(ROOT, 'browser', 'room-menu-360x800.png');
  await writeFile(p4, Buffer.from(shot4.data, 'base64'));

  results.errors = errors;
  results.screenshots = [p1, pc, p2, pr, pt, p3, p5, p4];
  console.log(JSON.stringify(results, null, 2));

  ws.close();
  chrome.kill('SIGKILL');
  server.close();
}

main().catch((err) => {
  console.error('실패:', err.message);
  process.exit(1);
});
