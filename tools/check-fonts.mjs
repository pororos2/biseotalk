#!/usr/bin/env node
/* 🔤 v29 설정 화면 점검 — 라이브(또는 지정 주소)의 설정 → 글꼴·배경 테마 화면을 아이폰 크기로 띄워
   · 글꼴 버튼이 12개(여린 고운밤체 포함)이고 '통통 주아체(Jua)'가 없는지
   · 앱이 들고 있는 웹폰트 6종(카페24 고운밤 포함)이 /fonts/ 파일로 내려오는지
   · 배경 테마 스와치가 15개이고 390px 에서 5개씩 세 줄로 떨어지는지
   · 화면(글꼴 + 배경 테마)을 downloads/비서톡_v29_설정.png 로 저장
   를 확인한다. 읽기만 한다(대화·설정을 바꾸지 않는다).

   사용: node tools/check-fonts.mjs [주소]
   기본 주소: https://ai-meeting-room-db3.pages.dev
   전제: CHROME_BIN 또는 ~/.cache/ms-playwright/chromium_headless_shell-* / chrome-headless-shell-linux64/chrome-headless-shell
*/
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, mkdtempSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = normalize(join(fileURLToPath(import.meta.url), '..', '..'));
const TARGET = (process.argv[2] || 'https://ai-meeting-room-db3.pages.dev').replace(/\/+$/, '');
const OUT = normalize(join(ROOT, '..', '..', 'downloads', '비서톡_v29_설정.png'));

function findChrome() {
  if (process.env.CHROME_BIN && existsSync(process.env.CHROME_BIN)) return process.env.CHROME_BIN;
  for (const cache of [join(process.env.HOME || '', '.cache', 'ms-playwright'), '/workspace/.cache/ms-playwright']) {
    if (!existsSync(cache)) continue;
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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const chrome = spawn(findChrome(), [
    '--remote-debugging-port=0',
    '--no-sandbox',
    '--disable-gpu',
    '--hide-scrollbars',
    '--user-data-dir=' + mkdtempSync(join(tmpdir(), 'fonts-chrome-')),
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
    const res = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId);
    if (res.exceptionDetails) throw new Error(res.exceptionDetails.text + ' / ' + (res.exceptionDetails.exception?.description || ''));
    return res.result.value;
  }

  // 설정 화면(글꼴 6줄 + 배경 테마 3줄)을 한 장에 담으려고 세로만 길게 잡는다
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 2200, deviceScaleFactor: 3, mobile: true }, sessionId);
  await cdp.send('Page.navigate', { url: `${TARGET}/?v=29&t=${Date.now()}` }, sessionId);
  for (let i = 0; i < 60; i++) {
    await sleep(150);
    try { if ((await evaluate('document.readyState')) === 'complete') break; } catch { /* 문서 준비 전 */ }
  }
  await sleep(1600);

  // 새 셸(v28)이 떴는지 — 캐시가 옛 app.js 를 물고 있으면 여기서 걸린다
  const version = await evaluate(`getComputedStyle(document.documentElement).getPropertyValue('--cache-version').trim()`);
  if (version !== '29') throw new Error(`셸 버전이 29 가 아님 (${version})`);

  await evaluate(`document.getElementById('drawerToggle').click()`);
  await sleep(400);
  await evaluate(`document.getElementById('settingsBtn').click()`);
  for (let i = 0; i < 30; i++) {
    await sleep(200);
    if ((await evaluate(`document.getElementById('fontRow') ? document.getElementById('fontRow').children.length : 0`)) > 0) break;
  }
  await sleep(700);

  const info = await evaluate(`(() => {
    const row = document.getElementById('fontRow');
    const opts = [...row.querySelectorAll('.font-opt')];
    const thRow = document.getElementById('thRow');
    const swats = [...thRow.querySelectorAll('.th-swatch')];
    // 스와치가 390px 폭에서 한 줄에 몇 개씩 앉는지(top 좌표로 줄을 센다)
    const rowsOf = (list) => {
      const tops = [...new Set(list.map((el) => Math.round(el.getBoundingClientRect().top)))].sort((a, b) => a - b);
      return tops.map((t) => list.filter((el) => Math.round(el.getBoundingClientRect().top) === t).length);
    };
    const grp = row.closest('.set-group');
    const label = grp ? grp.querySelector('.set-label') : null;
    const top = (label || row).getBoundingClientRect();
    const fontBottom = opts[opts.length - 1].getBoundingClientRect();
    const thTop = thRow.getBoundingClientRect();
    const thBottom = swats[swats.length - 1].getBoundingClientRect();
    const fonts = [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family + ' ' + f.weight);
    const files = performance.getEntriesByType('resource').filter((e) => e.name.includes('/fonts/')).map((e) => e.name.split('/fonts/')[1]);
    return {
      keys: opts.map((b) => b.dataset.font),
      labels: opts.map((b) => b.textContent.trim()),
      swatches: swats.map((b) => b.dataset.theme),
      swatchLabels: swats.map((b) => b.textContent.trim()),
      swatchRows: rowsOf(swats),
      fontRows: rowsOf(opts),
      juaButton: !!document.querySelector('.font-opt[data-font="jua"]'),
      googleLink: (document.querySelector('link[href*="fonts.googleapis.com"]') || {}).href || '',
      files,
      fonts: [...new Set(fonts)],
      clip: {
        x: Math.max(0, Math.min(top.left, thTop.left) - 4),
        y: Math.max(0, top.top - 12),
        width: Math.max(row.getBoundingClientRect().width, thRow.getBoundingClientRect().width) + 8,
        height: (thBottom.bottom > fontBottom.bottom ? thBottom.bottom : fontBottom.bottom) - top.top + 24,
      },
    };
  })()`);

  const shot = await cdp.send('Page.captureScreenshot', {
    format: 'png',
    clip: { ...info.clip, scale: 3 },
  }, sessionId);
  await mkdir(normalize(join(ROOT, '..', '..', 'downloads')), { recursive: true });
  await writeFile(OUT, Buffer.from(shot.data, 'base64'));

  const problems = [];
  if (info.keys.length !== 12) problems.push(`글꼴 버튼이 ${info.keys.length}개 (12 이어야 함)`);
  if (!info.keys.includes('gounbam')) problems.push('여린 고운밤체(gounbam) 버튼이 없음');
  if (info.swatches.length !== 15) problems.push(`배경 스와치가 ${info.swatches.length}개 (15 이어야 함)`);
  if (!info.swatches.includes('lemon') || !info.swatches.includes('aqua')) problems.push('레몬·아쿠아 스와치가 없음');
  if (info.swatchRows.some((n) => n !== 5) || info.swatchRows.length !== 3) {
    problems.push(`390px 에서 스와치 줄이 5개씩 세 줄이 아님 (${info.swatchRows.join('·')})`);
  }
  if (/(pink|rose|핑크|로즈)/i.test(info.swatchLabels.join(' '))) problems.push('분홍 계열 스와치가 있음');
  if (info.juaButton) problems.push('통통 주아체 버튼이 남아 있음');
  if (/family=Jua/.test(info.googleLink)) problems.push('구글폰트 링크에 Jua 가 남아 있음');
  for (const want of ['NanumSquareRoundL.woff2', 'SUITE-Light.woff2', 'Pretendard-Light.woff2', 'OmyuPretty-Regular.woff2', 'HakgyoansimWooju-Regular.woff2', 'Cafe24Oneprettynight.woff2']) {
    if (!info.files.includes(want)) problems.push(`${want} 를 내려받지 않음`);
  }
  if (!info.fonts.some((f) => /NanumSquareRound 300 400|SUITE 300 400|Pretendard Variable 300 400/.test(f))) problems.push('라이트 웨이트 선언이 화면에 없음');

  console.log(JSON.stringify({
    target: TARGET,
    shellVersion: version,
    fontCount: info.keys.length,
    keys: info.keys,
    labels: info.labels,
    swatches: info.swatches,
    swatchLabels: info.swatchLabels,
    swatchRows: info.swatchRows,
    files: info.files,
    fonts: info.fonts,
    screenshot: OUT,
    consoleErrors: errors,
    problems,
  }, null, 2));

  await cdp.send('Browser.close');
  if (problems.length) process.exitCode = 1;
}

main().catch(async (err) => {
  console.error('점검 실패:', err.message);
  process.exitCode = 1;
});
