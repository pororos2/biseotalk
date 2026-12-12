#!/usr/bin/env node
/* ☑️ 말풍선 선택 삭제 — 라이브 화면 점검(읽기 전용).
   라이브 D1 을 건드리지 않는다: 선택 모드에 들어가 말풍선을 골라 보기만 하고 '취소'로 나온다.
   (삭제 요청은 보내지 않는다. 전후 /api/messages · /api/trash 건수가 같은지 확인한다.)
   사용: node tools/check-select-delete-live.mjs [url]
*/
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, mkdtempSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { dirname, join as pathJoin } from 'node:path';
import { fileURLToPath } from 'node:url';

const PROJECT = pathJoin(dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = pathJoin(PROJECT, '..', '..'); // /workspace — downloads/ 가 여기에 있다
const URL_BASE = (process.argv[2] || 'https://ai-meeting-room-db3.pages.dev').replace(/\/$/, '');
const OUT = join(ROOT, 'downloads');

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
    barHidden: bar.hidden,
    count: document.getElementById('selCount').textContent,
    all: document.getElementById('selAll').textContent,
    deleteDisabled: document.getElementById('selDelete').disabled,
    composerHidden: getComputedStyle(document.querySelector('.composer-row')).display === 'none',
    checks: document.querySelectorAll('.sel-check').length,
    selected: document.querySelectorAll('[data-selid].selected').length,
    barBox: { top: Math.round(r.top), h: Math.round(r.height), bottom: Math.round(r.bottom) },
    fits: r.left >= 0 && r.right <= window.innerWidth && r.bottom <= window.innerHeight,
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    topbarH: Math.round(document.querySelector('.topbar').getBoundingClientRect().height),
    version: getComputedStyle(document.documentElement).getPropertyValue('--cache-version').trim(),
    bubbles: document.querySelectorAll('#chatList .msg-wrap').length,
    agentBubbles: document.querySelectorAll('#agentList .msg-wrap').length,
  };
})()`;

async function main() {
  const chrome = spawn(findChrome(), [
    '--remote-debugging-port=0', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
    '--user-data-dir=' + mkdtempSync(join(tmpdir(), 'select-live-')),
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
    await mkdir(OUT, { recursive: true });
    const res = await cdp.send('Page.captureScreenshot', { format: 'png' }, sessionId);
    const path = join(OUT, name);
    await writeFile(path, Buffer.from(res.data, 'base64'));
    return path;
  };
  const counts = () => evaluate(`(async () => {
    const m = await fetch('/api/messages?_=' + Date.now(), { cache: 'no-store' }).then((r) => r.json());
    const t = await fetch('/api/trash?_=' + Date.now(), { cache: 'no-store' }).then((r) => r.json());
    return { messages: m.count, trashItems: t.count, trashRows: t.rows };
  })()`);

  const results = { url: URL_BASE };
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 3, mobile: true }, sessionId);
  await cdp.send('Page.navigate', { url: `${URL_BASE}/?t=${Date.now()}` }, sessionId);
  for (let i = 0; i < 80; i++) {
    await sleep(150);
    try { if ((await evaluate('document.readyState')) === 'complete') break; } catch { /* 준비 전 */ }
  }
  await sleep(2200);
  if (!(await evaluate(`document.querySelectorAll('#chatList .msg-wrap').length`))) await sleep(1800);

  results.before = await counts();
  results.loaded = await evaluate(`({ version: getComputedStyle(document.documentElement).getPropertyValue('--cache-version').trim(), bubbles: document.querySelectorAll('#chatList .msg-wrap').length, agentBubbles: document.querySelectorAll('#agentList .msg-wrap').length })`);

  // 💬 비서톡 — 선택 모드에 들어가 골라 보기만 한다
  await evaluate(`document.getElementById('roomMenuBtn').click()`);
  await sleep(800);
  results.menuEntry = await evaluate(`({
    card: document.getElementById('rmChatCard').className,
    chatBtn: document.getElementById('rmSelectChat')?.textContent.trim(),
    agentBtn: document.getElementById('rmSelectAgent')?.textContent.trim(),
    chatBtnVisible: !!document.getElementById('rmSelectChat')?.getBoundingClientRect().height,
  })`);
  await evaluate(`document.getElementById('rmSelectChat').click()`);
  await sleep(700);
  results.chatEnter = await evaluate(BAR);

  const picked = await evaluate(`(() => {
    const list = [...document.querySelectorAll('#chatList .msg-wrap.selectable, #chatList .agenda-divider.selectable')];
    const picks = list.slice(-2);
    picks.forEach((node) => node.click());
    return picks.map((n) => n.dataset.selid);
  })()`);
  await sleep(400);
  results.chatPicked = await evaluate(BAR);
  results.pickedIds = picked;
  const shotMain = await shot('비서톡_v30_선택삭제.png');

  await evaluate(`document.getElementById('selCancel').click()`);
  await sleep(500);
  results.chatCancelled = await evaluate(BAR);

  // 🤝 에이전트 방 — 턴을 하나 골라 보기만 한다
  await evaluate(`document.getElementById('roomSwitch').click()`);
  await sleep(1500);
  await evaluate(`document.getElementById('roomMenuBtn').click()`);
  await sleep(900);
  await evaluate(`document.getElementById('rmSelectAgent').click()`);
  await sleep(700);
  results.agentEnter = await evaluate(BAR);
  const agentPicked = await evaluate(`(() => {
    const list = [...document.querySelectorAll('#agentList .msg-wrap.selectable')];
    if (!list.length) return null;
    list[list.length - 1].click();
    return list[list.length - 1].dataset.selid;
  })()`);
  await sleep(400);
  results.agentPicked = await evaluate(BAR);
  results.agentPickedId = agentPicked;
  const shotAgent = await shot('비서톡_v30_선택삭제_에이전트.png');
  await evaluate(`document.getElementById('selCancel').click()`);
  await sleep(500);
  results.agentCancelled = await evaluate(BAR);

  // 전후 건수 — 하나도 지우지 않았는지
  await sleep(600);
  results.after = await counts();
  results.unchanged = JSON.stringify(results.before) === JSON.stringify(results.after);
  results.errors = errors;
  results.screenshots = [shotMain, shotAgent];
  console.log(JSON.stringify(results, null, 2));

  ws.close();
  chrome.kill('SIGKILL');
}

main().catch((err) => {
  console.error('실패:', err.message);
  process.exit(1);
});
