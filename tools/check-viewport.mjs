#!/usr/bin/env node
/* 아이폰 크기에서 앱 껍데기가 화면 아래까지 닿는지, 상단 바가 또렷한지 확인한다.
   (playwright 없이 chrome-headless-shell + CDP 로 잰다)

   사용: node tools/check-viewport.mjs
   전제: CHROME_BIN 환경변수 또는 ~/.cache/ms-playwright/chromium_headless_shell-* / chrome-headless-shell-linux64/chrome-headless-shell
*/
import { spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = normalize(join(fileURLToPath(import.meta.url), '..', '..'));
const PUBLIC = join(ROOT, 'public');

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

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

function serveStatic() {
  return new Promise((resolve) => {
    const server = createServer(async (req, res) => {
      const url = new URL(req.url, 'http://127.0.0.1');
      let path = decodeURIComponent(url.pathname);
      if (path === '/' || path.endsWith('/')) path += 'index.html';
      const file = join(PUBLIC, normalize(path).replace(/^(\.\.[/\\])+/, ''));
      try {
        const data = await readFile(file);
        res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' });
        res.end(data);
      } catch {
        res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('not found');
      }
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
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
  const server = await serveStatic();
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}`;
  const chrome = spawn(chromeBin, [
    '--remote-debugging-port=0',
    '--no-sandbox',
    '--disable-gpu',
    '--hide-scrollbars',
    '--user-data-dir=' + join(ROOT, '.chrome-profile'),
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
  });

  async function evaluate(expression) {
    const res = await cdp.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    }, sessionId);
    if (res.exceptionDetails) throw new Error(res.exceptionDetails.text + ' / ' + (res.exceptionDetails.exception?.description || ''));
    return res.result.value;
  }

  let preScriptId = null;
  async function load(width, height, { before, wait = 1200 } = {}) {
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width, height, deviceScaleFactor: 3, mobile: true,
    }, sessionId);
    if (preScriptId) {
      try { await cdp.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: preScriptId }, sessionId); } catch {}
      preScriptId = null;
    }
    if (before) {
      const res = await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: before }, sessionId);
      preScriptId = res.identifier;
    }
    await cdp.send('Page.navigate', { url: `${base}/?v=19&t=${Date.now()}` }, sessionId);
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 150));
      try {
        const st = await evaluate('document.readyState');
        if (st === 'complete') break;
      } catch { /* 아직 문서가 없음 */ }
    }
    await new Promise((r) => setTimeout(r, wait));
  }

  const MEASURE = `(() => {
    const box = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { top: Math.round(b.top), bottom: Math.round(b.bottom), height: Math.round(b.height) };
    };
    const tb = document.querySelector('.topbar');
    const cs = getComputedStyle(tb);
    const title = getComputedStyle(document.querySelector('.title'));
    return {
      innerHeight: window.innerHeight,
      screenHeight: Math.round(window.screen.height),
      htmlHeight: Math.round(document.documentElement.getBoundingClientRect().height),
      bodyHeight: Math.round(document.body.getBoundingClientRect().height),
      htmlMinHeight: getComputedStyle(document.documentElement).minHeight,
      appMinHeightVar: document.documentElement.style.getPropertyValue('--app-min-h').trim(),
      app: box('.app'),
      topbar: box('.topbar'),
      composer: box('.composer'),
      composerBg: getComputedStyle(document.querySelector('.composer')).backgroundColor,
      topbarBg: cs.backgroundColor,
      topbarOpacity: cs.opacity,
      topbarBorder: cs.borderBottomWidth + ' ' + cs.borderBottomStyle + ' ' + cs.borderBottomColor,
      topbarFilter: cs.backdropFilter,
      titleOpacity: title.opacity,
      titleColor: title.color,
      titleSize: title.fontSize,
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      cacheVersion: getComputedStyle(document.documentElement).getPropertyValue('--cache-version').trim(),
      lockShown: document.documentElement.classList.contains('locked'),
      safeTopMin: document.documentElement.style.getPropertyValue('--safe-top-min').trim(),
      topbarPaddingTop: cs.paddingTop,
      titleTop: Math.round(document.querySelector('.title').getBoundingClientRect().top),
      topbarRuleBorder: (() => {
        for (const sheet of document.styleSheets) {
          let rules; try { rules = sheet.cssRules; } catch { continue; }
          for (const rule of rules) {
            if (rule.selectorText === '.topbar' && /border-bottom/.test(rule.cssText)) {
              return rule.cssText.slice(0, 120);
            }
          }
        }
        return 'rule not found';
      })(),
      docScrollable: document.documentElement.scrollHeight - document.documentElement.clientHeight,
    };
  })()`;

  const results = {};

  // 1) 아이폰 15 Pro 크기 — 일반 브라우저(standalone 아님)
  await load(430, 932);
  results.iphone = await evaluate(MEASURE);

  // 2) 홈화면 앱(black-translucent) + 화면 높이가 뷰포트보다 큰 상태
  const standaloneStub = `
    Object.defineProperty(window, 'innerHeight', { get: () => 932, configurable: true });
    Object.defineProperty(window.screen, 'height', { value: 1000, configurable: true });
    Object.defineProperty(navigator, 'standalone', { value: true, configurable: true });
    const _mm = window.matchMedia.bind(window);
    window.matchMedia = (q) => (String(q).includes('display-mode: standalone')
      ? { matches: true, media: q, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent() { return false; } }
      : _mm(q));
  `;
  await load(430, 932, { before: standaloneStub });
  results.standaloneShort = await evaluate(MEASURE);

  // 3) 홈화면 앱 + 상태바 인셋이 0 으로 오는 경우(설치 시점 뷰포트 캐시) — 상단 최소 여백 59px
  const insetZeroStub = `
    Object.defineProperty(window, 'innerHeight', { get: () => 932, configurable: true });
    Object.defineProperty(window.screen, 'height', { value: 932, configurable: true });
    Object.defineProperty(navigator, 'standalone', { value: true, configurable: true });
    const _mm2 = window.matchMedia.bind(window);
    window.matchMedia = (q) => (String(q).includes('display-mode: standalone')
      ? { matches: true, media: q, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent() { return false; } }
      : _mm2(q));
  `;
  await load(430, 932, { before: insetZeroStub });
  results.standaloneInsetZero = await evaluate(MEASURE);

  // 4) 아이폰 14 크기(390x844)
  await load(390, 844);
  results.iphone14 = await evaluate(MEASURE);

  // 5) 서비스워커가 v19 를 잡는지(등록 후 새로고침)
  await load(430, 932, { wait: 2500 });
  await evaluate(`new Promise((r) => setTimeout(r, 800))`);
  await cdp.send('Page.reload', {}, sessionId);
  await new Promise((r) => setTimeout(r, 2500));
  results.serviceWorker = await evaluate(`(() => ({
    controller: navigator.serviceWorker && navigator.serviceWorker.controller
      ? navigator.serviceWorker.controller.scriptURL : null,
    cacheKeys: 'caches' in window ? null : 'unsupported',
  }))()`);

  results.errors = errors;

  // 스크린샷 2장 (430x932)
  await load(430, 932, { wait: 1800 });
  const shot = await cdp.send('Page.captureScreenshot', { format: 'png' }, sessionId);
  const { writeFile, mkdir } = await import('node:fs/promises');
  await mkdir(join(ROOT, 'browser'), { recursive: true });
  const shotPath = join(ROOT, 'browser', 'v19-iphone-430x932.png');
  await writeFile(shotPath, Buffer.from(shot.data, 'base64'));
  results.screenshot = shotPath;

  console.log(JSON.stringify(results, null, 2));

  ws.close();
  chrome.kill('SIGKILL');
  server.close();
}

main().catch((err) => {
  console.error('실패:', err.message);
  process.exit(1);
});
