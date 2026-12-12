#!/usr/bin/env node
/* ☑️ 말풍선 선택 삭제 화면 점검 — 로컬 정적 서버 + 가짜 API(mock)로 실제 화면을 띄워 잰다.
   라이브 D1 은 절대 건드리지 않는다(지우기는 mock 메모리에서만 일어난다).
   사용: node tools/check-select-delete.mjs [--shots=<dir>]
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
const SHOT_DIR = process.argv.find((a) => a.startsWith('--shots='))?.slice(8) || join(ROOT, 'browser');

function findChrome() {
  if (process.env.CHROME_BIN && existsSync(process.env.CHROME_BIN)) return process.env.CHROME_BIN;
  const home = process.env.HOME || '';
  for (const cache of [join(home, '.cache', 'ms-playwright'), '/workspace/.cache/ms-playwright', join(home, '.cache', 'puppeteer')]) {
    if (!existsSync(cache)) continue;
    for (const dir of readdirSync(cache)) {
      if (!/chromium/.test(dir)) continue;
      for (const rel of ['chrome-headless-shell-linux64/chrome-headless-shell', 'chrome-linux/chrome']) {
        const p = join(cache, dir, rel);
        if (existsSync(p)) return p;
      }
    }
  }
  throw new Error('chrome 실행 파일을 찾지 못했습니다. CHROME_BIN 으로 알려 주세요.');
}

const KST = (iso) => {
  const t = new Date(new Date(iso).getTime() + 9 * 3600000);
  const p = (n) => String(n).padStart(2, '0');
  return `${t.getUTCFullYear()}-${p(t.getUTCMonth() + 1)}-${p(t.getUTCDate())} ${p(t.getUTCHours())}:${p(t.getUTCMinutes())}`;
};

function mockState() {
  const mk = (id, body, sender, at, extra = {}) => ({
    id, kind: extra.kind || 'message', sender, title: extra.title || '', body,
    created_at: at, local_time: KST(at), media_id: '', media: null, ...extra,
  });
  const turn = (meeting, n, { status, reply, topic, source = 'agent-room' }) => ({
    id: `${meeting}_t${n}`,
    message: `[자동 회의 ${n}/4] 주제: ${topic}\n${n === 1 ? topic : '이어서 확인해 주세요.'}`,
    source,
    speaker: source === 'pickle' ? { key: 'pickle', name: '피클 AI' } : { key: 'muse', name: '메타 뮤즈' },
    status,
    reply: reply || '',
    created_at: '2026-12-11T02:00:00.000Z',
    time: KST('2026-12-11T02:00:00.000Z'),
    replied_at: status === 'done' ? '2026-12-11T02:05:00.000Z' : '',
    replied_time: status === 'done' ? KST('2026-12-11T02:05:00.000Z') : '',
    acked: true,
    meeting_id: meeting,
    topic,
    turn_index: n,
    max_turns: 4,
    turns_left: 4 - n,
  });
  return {
    messages: [
      mk('m1', '노이님, 내일 강릉 출발 9시 맞춰 둘게요.', '피클이', '2026-12-11T01:00:00.000Z'),
      mk('m2', '공방 예약은 26일 오후가 좋아 보여요.', '뮤즈', '2026-12-11T01:20:00.000Z'),
      mk('m3', '6인 · 방3 · 욕실2', '노이님', '2026-12-11T01:30:00.000Z', { kind: 'agenda', title: '강릉 숙소 최종 확인' }),
      mk('m4', '선물은 실용템으로 두 개씩 맞춰 둘게요.', '피클이', '2026-12-11T01:40:00.000Z'),
      mk('m5', '택배는 24일 도착으로 맞췄어요.', '뮤즈', '2026-12-11T01:50:00.000Z'),
    ],
    agent: [
      turn('mt_a', 1, { status: 'done', reply: '성수 팝업 동선을 세 시간으로 잡아 봤어요.', topic: '성수 팝업 동선' }),
      turn('mt_a', 2, { status: 'done', reply: '이동 시간까지 넣으면 네 시간이 안전합니다.', topic: '성수 팝업 동선', source: 'pickle' }),
      turn('mt_b', 1, { status: 'pending', reply: '', topic: '강릉 숙소 후보 비교' }),
    ],
    trash: [],
    calls: [],
  };
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.woff': 'font/woff',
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
      if (path === '/api/settings/gemini') return send(200, { ok: true, configured: true });
      if (path === '/api/agent-chat/feed') {
        const pending = state.agent.filter((i) => i.status === 'pending').length;
        return send(200, {
          ok: true, items: state.agent, pending,
          by_source: { web: 0, 'agent-room': pending, pickle: 0 },
          meeting: null, waiting_for: pending ? { key: 'muse', name: '메타 뮤즈' } : null,
          server_time: new Date().toISOString(),
        });
      }
      if (path === '/api/muse-chat/meetings') {
        const groups = new Map();
        state.agent.forEach((item) => {
          if (!groups.has(item.meeting_id)) {
            groups.set(item.meeting_id, {
              meeting_id: item.meeting_id, topic: item.topic, turn_count: 0, done_count: 0,
              pending_count: 0, has_pending: false, last_turn: 0, max_turns: 4,
              first_at: item.created_at, last_at: item.created_at, time: item.time, ids: [],
            });
          }
          const g = groups.get(item.meeting_id);
          g.turn_count += 1;
          g.ids.push(item.id);
          g.last_turn = Math.max(g.last_turn, item.turn_index);
          if (item.status === 'done') g.done_count += 1;
          else { g.pending_count += 1; g.has_pending = true; }
        });
        return send(200, { ok: true, meetings: [...groups.values()], count: groups.size });
      }
      if (path === '/api/messages/delete-batch' && req.method === 'POST') {
        state.calls.push({ path, body });
        const ids = new Set(body.ids || []);
        const rows = state.messages.filter((m) => ids.has(m.id));
        state.messages = state.messages.filter((m) => !ids.has(m.id));
        if (rows.length) {
        state.trash.unshift({
            id: `tb_${Date.now()}`, batch_id: `tb_${Date.now()}`, source: 'chat', kind: 'select',
            title: `${rows[0].body.slice(0, 20)} 외 ${rows.length - 1}건`, meeting_id: '', count: rows.length,
            deleted_at: new Date().toISOString(), time: KST(new Date().toISOString()), room: '💬 비서톡', rows,
          });
        }
        await new Promise((r) => setTimeout(r, 150));
        return send(200, { ok: true, removed: rows.length, trashed: rows.length, ids: rows.map((r) => r.id) });
      }
      if (path === '/api/muse-chat/delete-batch' && req.method === 'POST') {
        state.calls.push({ path, body });
        const ids = new Set(body.ids || []);
        const rows = state.agent.filter((m) => ids.has(m.id));
        state.agent = state.agent.filter((m) => !ids.has(m.id));
        if (rows.length) {
          state.trash.unshift({
            id: `tb_${Date.now()}`, batch_id: `tb_${Date.now()}`, source: 'muse', kind: 'batch',
            title: rows[0].topic, meeting_id: rows[0].meeting_id, count: rows.length,
            deleted_at: new Date().toISOString(), time: KST(new Date().toISOString()), room: '🤝 에이전트 방', rows,
          });
        }
        await new Promise((r) => setTimeout(r, 150));
        return send(200, { ok: true, removed: rows.length, trashed: rows.length, ids: rows.map((r) => r.id) });
      }
      if (path === '/api/trash' && req.method === 'GET') {
        return send(200, {
          ok: true, items: state.trash.map(({ rows, ...rest }) => ({ ...rest, ids: [`${rest.batch_id}_0`] })),
          count: state.trash.length, rows: state.trash.reduce((s, i) => s + i.count, 0),
        });
      }
      if (path === '/api/trash/restore' && req.method === 'POST') {
        state.calls.push({ path, body });
        const key = body.batch_id || body.id;
        const at = state.trash.findIndex((i) => i.batch_id === key || i.id === key);
        if (at < 0) return send(404, { ok: false, message: '휴지통에서 그 항목을 찾지 못했습니다.' });
        const [item] = state.trash.splice(at, 1);
        if (item.source === 'muse') state.agent.push(...item.rows);
        else state.messages.push(...item.rows);
        return send(200, { ok: true, restored: item.count, source: item.source, batch_id: item.batch_id });
      }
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
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port })));
}

class CDP {
  constructor(ws) {
    this.ws = ws; this.id = 0; this.pending = new Map(); this.listeners = [];
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(`${msg.error.message} (${msg.error.code})`));
        else resolve(msg.result);
      } else if (msg.method) for (const fn of this.listeners) fn(msg);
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
        if (this.pending.has(id)) { this.pending.delete(id); reject(new Error(`CDP 시간 초과: ${method}`)); }
      }, 30000);
    });
  }
  on(fn) { this.listeners.push(fn); }
}

const BAR = `(() => {
  const bar = document.getElementById('selectBar');
  const r = bar.getBoundingClientRect();
  return {
    selecting: document.body.classList.contains('selecting'),
    room: document.body.classList.contains('selecting-agent') ? 'agent' : 'chat',
    barHidden: bar.hidden,
    count: document.getElementById('selCount').textContent,
    hint: document.getElementById('selHint').textContent,
    all: document.getElementById('selAll').textContent,
    deleteDisabled: document.getElementById('selDelete').disabled,
    confirmHidden: document.getElementById('selConfirm').hidden,
    confirmText: document.getElementById('selConfirmText').textContent,
    composerHidden: getComputedStyle(document.querySelector('.composer-row')).display === 'none',
    checks: document.querySelectorAll('.sel-check').length,
    selected: document.querySelectorAll('.msg-wrap.selected, .agenda-divider.selected').length,
    barBox: { top: Math.round(r.top), h: Math.round(r.height), w: Math.round(r.width), bottom: Math.round(r.bottom) },
    fits: r.left >= 0 && r.right <= window.innerWidth && r.bottom <= window.innerHeight,
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    topbarH: Math.round(document.querySelector('.topbar').getBoundingClientRect().height),
    version: getComputedStyle(document.documentElement).getPropertyValue('--cache-version').trim(),
    bubbles: document.querySelectorAll('#chatList .msg-wrap').length,
    agentBubbles: document.querySelectorAll('#agentList .msg-wrap').length,
    toast: document.getElementById('toast').textContent,
  };
})()`;

async function main() {
  const state = mockState();
  const { server, port } = await startServer(state);
  const BASE = `http://127.0.0.1:${port}`;
  const chrome = spawn(findChrome(), [
    '--remote-debugging-port=0', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
    '--user-data-dir=' + mkdtempSync(join(tmpdir(), 'select-chrome-')),
    '--disable-application-cache', '--disable-background-networking', 'about:blank',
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
  await new Promise((resolve, reject) => { ws.addEventListener('open', resolve); ws.addEventListener('error', reject); });
  const cdp = new CDP(ws);
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  await cdp.send('Page.enable', {}, sessionId);
  await cdp.send('Runtime.enable', {}, sessionId);

  const errors = [];
  cdp.on((msg) => {
    if (msg.sessionId !== sessionId) return;
    if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails?.exception?.description || 'exception');
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      errors.push((msg.params.args || []).map((a) => a.value || a.description || '').join(' '));
    }
  });
  const evaluate = async (expression) => {
    const res = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId);
    if (res.exceptionDetails) throw new Error(res.exceptionDetails.text + ' / ' + (res.exceptionDetails.exception?.description || ''));
    return res.result.value;
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const shot = async (name) => {
    await mkdir(SHOT_DIR, { recursive: true });
    const res = await cdp.send('Page.captureScreenshot', { format: 'png' }, sessionId);
    const path = join(SHOT_DIR, name);
    await writeFile(path, Buffer.from(res.data, 'base64'));
    return path;
  };

  const results = { base: BASE, steps: {} };
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 3, mobile: true }, sessionId);
  await cdp.send('Page.navigate', { url: `${BASE}/?t=${Date.now()}` }, sessionId);
  for (let i = 0; i < 60; i++) {
    await sleep(150);
    try { if ((await evaluate('document.readyState')) === 'complete') break; } catch { /* 준비 전 */ }
  }
  await sleep(1600);
  if (!(await evaluate(`document.querySelectorAll('#chatList .msg-wrap').length`))) await sleep(1200);
  results.loaded = await evaluate(`({ bubbles: document.querySelectorAll('#chatList .msg-wrap').length, version: getComputedStyle(document.documentElement).getPropertyValue('--cache-version').trim() })`);

  // 1) 방 관리 → 말풍선 선택 삭제
  await evaluate(`document.getElementById('roomMenuBtn').click()`);
  await sleep(700);
  results.menuEntry = await evaluate(`({
    chatBtn: document.getElementById('rmSelectChat')?.textContent.trim(),
    agentBtn: document.getElementById('rmSelectAgent')?.textContent.trim(),
    chatBtnVisible: !!document.getElementById('rmSelectChat')?.getBoundingClientRect().height,
  })`);
  await evaluate(`document.getElementById('rmSelectChat').click()`);
  await sleep(500);
  results.chatEnter = await evaluate(BAR);
  const shotEnter = await shot('select-delete-390x844.png');

  // 2) 말풍선 두 개 + 안건 하나 고르기
  await evaluate(`document.querySelectorAll('#chatList .msg-wrap.selectable')[0].click()`);
  await sleep(200);
  await evaluate(`document.querySelectorAll('#chatList .msg-wrap.selectable')[2].click()`);
  await sleep(200);
  await evaluate(`document.querySelector('#chatList .agenda-divider.selectable').click()`);
  await sleep(300);
  results.chatPicked = await evaluate(BAR);
  results.chatSelectedIds = await evaluate(`[...document.querySelectorAll('#chatList [data-selid].selected')].map((n) => n.dataset.selid)`);
  const shotPicked = await shot('select-delete-picked-390x844.png');

  // 3) 전체 선택 → 전체 해제
  await evaluate(`document.getElementById('selAll').click()`);
  await sleep(250);
  results.chatAll = await evaluate(BAR);
  await evaluate(`document.getElementById('selAll').click()`);
  await sleep(250);
  results.chatAllOff = await evaluate(BAR);

  // 4) 두 개 골라 선택 삭제 → 확인 → 지우기
  await evaluate(`document.querySelectorAll('#chatList .msg-wrap.selectable')[0].click()`);
  await evaluate(`document.querySelectorAll('#chatList .msg-wrap.selectable')[1].click()`);
  await sleep(250);
  await evaluate(`document.getElementById('selDelete').click()`);
  await sleep(250);
  results.chatConfirm = await evaluate(BAR);
  const shotConfirm = await shot('select-delete-confirm-390x844.png');
  await evaluate(`document.getElementById('selConfirmYes').click()`);
  await sleep(900);
  results.chatAfterDelete = await evaluate(BAR);
  results.chatCalls = state.calls.slice();
  results.chatState = await evaluate(`({ bubbles: document.querySelectorAll('#chatList .msg-wrap').length, agenda: document.querySelectorAll('#chatList .agenda-divider').length, toast: document.getElementById('toast').textContent, barHidden: document.getElementById('selectBar').hidden })`);

  // 5) 휴지통에서 복원
  await evaluate(`document.getElementById('roomMenuBtn').click()`);
  await sleep(700);
  results.trashRow = await evaluate(`({
    rows: document.querySelectorAll('#rmTrashList .rm-trash').length,
    title: document.querySelector('#rmTrashList .rt-title')?.textContent || '',
    meta: document.querySelector('#rmTrashList .rt-meta')?.textContent || '',
    tag: document.querySelector('#rmTrashList .rt-tag')?.textContent || '',
  })`);
  await evaluate(`document.querySelector('#rmTrashList .rt-restore')?.click()`);
  await sleep(1000);
  results.afterRestore = await evaluate(`({
    trash: document.querySelectorAll('#rmTrashList .rm-trash').length,
    bubbles: document.querySelectorAll('#chatList .msg-wrap').length,
    toast: document.getElementById('toast').textContent,
  })`);
  await evaluate(`document.getElementById('roomMenuClose').click()`);
  await sleep(300);

  // 6) 에이전트 방 선택 삭제 → 휴지통 복원
  await evaluate(`document.getElementById('roomSwitch').click()`);
  await sleep(1000);
  await evaluate(`document.getElementById('roomMenuBtn').click()`);
  await sleep(800);
  await evaluate(`document.getElementById('rmSelectAgent').click()`);
  await sleep(600);
  results.agentEnter = await evaluate(BAR);
  const shotAgent = await shot('select-delete-agent-390x844.png');
  await evaluate(`document.querySelectorAll('#agentList .msg-wrap.selectable')[0].click()`);
  await sleep(250);
  results.agentPicked = await evaluate(BAR);
  await evaluate(`document.getElementById('selDelete').click()`);
  await sleep(250);
  await evaluate(`document.getElementById('selConfirmYes').click()`);
  await sleep(900);
  results.agentAfterDelete = await evaluate(BAR);
  results.agentCalls = state.calls.filter((c) => c.path.includes('muse-chat'));
  results.agentLeft = await evaluate(`document.querySelectorAll('#agentList .msg-wrap').length`);
  await evaluate(`document.getElementById('roomMenuBtn').click()`);
  await sleep(700);
  results.agentTrash = await evaluate(`({ rows: document.querySelectorAll('#rmTrashList .rm-trash').length, tag: document.querySelector('#rmTrashList .rt-tag')?.textContent || '' })`);
  await evaluate(`document.querySelector('#rmTrashList .rt-restore')?.click()`);
  await sleep(1000);
  results.agentRestored = await evaluate(`({ trash: document.querySelectorAll('#rmTrashList .rm-trash').length, agentBubbles: document.querySelectorAll('#agentList .msg-wrap').length })`);
  await evaluate(`document.getElementById('roomMenuClose').click()`);
  await sleep(300);

  // 7) 360×800 좁은 화면에서도 선택 바가 화면 안에
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 360, height: 800, deviceScaleFactor: 3, mobile: true }, sessionId);
  await sleep(400);
  await evaluate(`document.getElementById('roomMenuBtn').click()`);
  await sleep(600);
  await evaluate(`document.getElementById('rmSelectChat').click()`);
  await sleep(500);
  results.narrow = await evaluate(BAR);
  const shotNarrow = await shot('select-delete-360x800.png');
  await evaluate(`document.getElementById('selCancel').click()`);
  await sleep(300);
  results.cancelled = await evaluate(BAR);

  results.errors = errors;
  results.screenshots = [shotEnter, shotPicked, shotConfirm, shotAgent, shotNarrow];
  console.log(JSON.stringify(results, null, 2));

  ws.close();
  chrome.kill('SIGKILL');
  server.close();
}

main().catch((err) => {
  console.error('실패:', err.message);
  process.exit(1);
});
