// ⚙️ 채팅방 설정 화면 계약 (2026-12-11 v29) — 배경 테마 15종 · 글씨체 12종 · 글자 크기 10.5px까지
//   node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const read = (rel) => readFileSync(join(root, rel), 'utf8');

const html = read('public/index.html');
const js = read('public/app.js');
const css = read('public/app.css');
const boot = read('public/theme-boot.js');

const OLD_THEMES = ['cream', 'sky', 'butter', 'sage', 'lavender', 'peach', 'soda'];
const NEW_THEMES = ['vanilla', 'pistachio', 'milktea', 'cloud', 'mint', 'periwinkle'];
// v29 — "배경색도 두개더 추가해 좀 여러색으로" : 맑은 레몬 · 물빛 아쿠아
const V29_THEMES = ['lemon', 'aqua'];
const ALL_THEMES = [...OLD_THEMES, ...NEW_THEMES, ...V29_THEMES];

// ── 배경 테마 ──────────────────────────────────────────
test('배경 테마 — 기존 7종은 그대로 두고 파스텔 6종·v29 2종을 더해 15종이다', () => {
  for (const theme of ALL_THEMES) {
    assert.match(html, new RegExp(`data-theme="${theme}"`), `index.html 에 ${theme} 스와치 없음`);
    // 크림은 :root 기본값이라 따로 html[data-theme="cream"] 블록이 없다
    if (theme !== 'cream') {
      assert.match(css, new RegExp(`html\\[data-theme="${theme}"\\] \\{`), `app.css 에 ${theme} 테마 없음`);
    }
    assert.match(css, new RegExp(`\\.th-swatch\\[data-theme="${theme}"\\] i`), `app.css 에 ${theme} 스와치 없음`);
    assert.match(js, new RegExp(`\\b${theme}:`), `app.js THEME_LABEL 에 ${theme} 없음`);
    assert.match(boot, new RegExp(`\\b${theme}: '#`), `theme-boot.js 에 ${theme} 상태바 색 없음`);
  }
  // 스와치 수 = 테마 수
  const swatches = html.match(/class="th-swatch[^"]*" type="button" data-theme="/g) || [];
  assert.equal(swatches.length, ALL_THEMES.length);
});

test('새 테마는 분홍·로즈 계열이 아니고 파스텔 바탕·상단 띠·입력창 색을 함께 맞춘다', () => {
  const block = (name) => {
    if (name === 'cream') {
      // 크림은 :root 기본값이라 따로 블록이 없다
      return css.slice(css.indexOf(':root {'), css.indexOf('\n}', css.indexOf(':root {')));
    }
    const start = css.indexOf(`html[data-theme="${name}"] {`);
    assert.ok(start >= 0, `${name} 블록 없음`);
    const end = css.indexOf('\n}', start);
    return css.slice(start, end);
  };
  for (const name of [...NEW_THEMES, ...V29_THEMES]) {
    const body = block(name);
    for (const token of ['--bg:', '--bg-grad:', '--topbar-bg:', '--strip-bg:', '--composer-bg:', '--surface:', '--border:', '--accent:', '--user-bg:']) {
      assert.ok(body.includes(token), `${name} 에 ${token} 없음`);
    }
    // 분홍/로즈 계열 색(빨강 계열 hex)이 없어야 한다 — R 이 G·B 보다 크게 튀는 색은 쓰지 않는다
    const hexes = body.match(/#[0-9a-f]{6}/gi) || [];
    for (const hex of hexes) {
      const r = parseInt(hex.slice(1, 3), 16);
      const g = parseInt(hex.slice(3, 5), 16);
      const b = parseInt(hex.slice(5, 7), 16);
      // 분홍/로즈 계열(빨강이 초록·파랑보다 함께 튀는 색)은 쓰지 않는다
      assert.ok(!(r > g + 12 && b > g + 2), `${name} 에 분홍빛 색 ${hex}`);
    }
  }
  // 새 테마 이름에 핑크·로즈 단어를 쓰지 않는다
  assert.equal(/(pink|rose|핑크|로즈)/i.test(html.match(/<div class="th-row"[\s\S]*?<\/div>/)[0]), false);
});

test('v29 — 레몬·아쿠아는 기존 13색과 눈에 띄게 다른 색이고, 스와치·상태바·이름이 함께 맞는다', () => {
  const grab = (name) => {
    if (name === 'cream') {
      const root = css.slice(css.indexOf(':root {'));
      return root.slice(0, root.indexOf('\n}'));
    }
    const start = css.indexOf(`html[data-theme="${name}"] {`);
    return css.slice(start, css.indexOf('\n}', start));
  };
  const token = (body, key) => {
    const m = body.match(new RegExp(`${key}:\\s*(#[0-9a-f]{6})`, 'i'));
    return m ? m[1] : '';
  };
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const dist = (a, b) => {
    const [r1, g1, b1] = rgb(a);
    const [r2, g2, b2] = rgb(b);
    return Math.sqrt((r1 - r2) ** 2 * 2 + (g1 - g2) ** 2 * 4 + (b1 - b2) ** 2 * 3) / 3;
  };
  const others = ALL_THEMES.filter((t) => !V29_THEMES.includes(t));
  for (const name of V29_THEMES) {
    const body = grab(name);
    for (const key of ['--bg', '--accent']) {
      const mine = token(body, key);
      assert.ok(mine, `${name} 에 ${key} 없음`);
      const nearest = Math.min(...others.map((o) => dist(mine, token(grab(o), key))));
      assert.ok(nearest > 6, `${name} 의 ${key}(${mine}) 가 기존 테마와 너무 비슷함 (거리 ${nearest.toFixed(1)})`);
    }
    // 분홍·로즈 계열은 쓰지 않는다 — 붉은 기가 초록·파랑보다 함께 튀지 않게
    for (const hex of body.match(/#[0-9a-f]{6}/gi) || []) {
      const [r, g, b] = rgb(hex);
      assert.ok(!(r > g + 12 && b > g + 2), `${name} 에 분홍빛 색 ${hex}`);
    }
  }
  // 이름표·상태바·CSS 가 같은 값으로 이어진다
  assert.match(js, /lemon: '상큼 레몬', aqua: '물빛 아쿠아'/);
  assert.match(boot, /lemon: '#fbfcde'/);
  assert.match(boot, /aqua: '#e6f8f9'/);
  // 상태바 색은 테마의 --strip-bg 와 같아야 첫 페인트가 어긋나지 않는다
  for (const [name, color] of [['lemon', '#fbfcde'], ['aqua', '#e6f8f9']]) {
    assert.equal(token(grab(name), '--strip-bg').toLowerCase(), color, `${name} 의 --strip-bg 가 ${color} 가 아님`);
  }
});

test('v29 — 여린 고운밤체는 앱이 들고 있는 얇은 손글씨 한 굵기(400) 파일이다', () => {
  assert.match(js, /gounbam: \{ label: '여린 고운밤체'/);
  assert.match(js, /"Cafe24Oneprettynight", "Gowun Dodum"/);
  assert.match(html, /data-font="gounbam">여린 고운밤체 가나다/);
  // 버튼 미리보기도 같은 글꼴로 그린다
  assert.match(css, /\.font-opt\[data-font="gounbam"\] \{ font-family: "Cafe24Oneprettynight"/);
  // 한 굵기뿐인 손글씨라 400 그대로 — 라이트 파일과 달리 굵기 구간을 늘리지 않는다
  const at = css.indexOf("url('/fonts/Cafe24Oneprettynight.woff2')");
  assert.ok(at > 0, '고운밤 @font-face src 없음');
  assert.ok(css.slice(at, at + 120).includes('font-weight: 400;'), '고운밤 font-weight 가 400 이 아님');
  const file = statSync(join(root, 'public/fonts/Cafe24Oneprettynight.woff2'));
  assert.ok(file.size > 200000 && file.size < 500000, `고운밤 파일 크기가 이상함 (${file.size}B)`);
  // 앱이 직접 들고 있는 /fonts/ 파일을 CSP 가 막지 않아야 한다(font-src 'self')
  assert.match(read('public/_headers'), /font-src 'self'/);
  // 글꼴을 바꾸면 뜨는 안내 문구가 '(으)로' 로 어색하지 않게 조사를 골라 쓴다
  assert.match(js, /function roParticle\(word\)/);
  assert.match(js, /글꼴을 '\$\{picked\}'\$\{roParticle\(picked\)\} 바꿨어요\./);
  assert.equal(/toast\(`[^`]*\(으\)로/.test(js), false, '안내 문구에 (으)로 가 남아 있음');
});

test('같은 높이의 화면에서 스와치가 넘치지 않게 줄바꿈 격자를 쓴다', () => {
  assert.match(css, /\.th-row \{[^}]*display: grid/);
  assert.match(css, /\.th-row \{[^}]*repeat\(auto-fill/);
});

// ── 글꼴 ──────────────────────────────────────────────
test('글씨체 — 두꺼운 주아체를 빼고 12종을 모두 얇은 글씨로 불러온다', () => {
  // v28 — 두꺼운 '통통 주아체'(Jua)를 뺐다. v29 — 얇은 손글씨 '여린 고운밤체'를 더해 12종.
  const KEPT_FONTS = ['system', 'gowun-dodum', 'gaegu', 'gamja', 'gowun-batang'];
  const LOCAL_FONTS = ['nanum-round', 'omyu-pretty', 'wooju', 'suite', 'pretendard', 'poor-story', 'gounbam'];
  for (const key of [...KEPT_FONTS, ...LOCAL_FONTS]) {
    assert.match(js, new RegExp(`'?${key}'?: \\{ label:`), `app.js FONTS 에 ${key} 없음`);
    assert.match(html, new RegExp(`data-font="${key}"`), `index.html 에 ${key} 버튼 없음`);
    assert.match(css, new RegExp(`\\.font-opt\\[data-font="${key}"\\]`), `app.css 에 ${key} 미리보기 없음`);
  }
  // v26·v28 에서 빼기로 한 글씨체는 버튼도 정의도 남지 않는다
  for (const gone of ['dongle', 'hi-melody', 'single-day', 'sunflower', 'stylish', 'jua']) {
    assert.equal(html.includes(`data-font="${gone}"`), false, `index.html 에 ${gone} 버튼이 남아 있음`);
    assert.equal(js.includes(`${gone}: { label:`), false, `app.js FONTS 에 ${gone} 가 남아 있음`);
  }
  // 글꼴 버튼 수 = 글꼴 수 (12종)
  const buttons = html.match(/class="font-opt[^"]*" type="button" data-font=/g) || [];
  assert.equal(buttons.length, 12, `글꼴 버튼이 12개가 아님 (${buttons.length})`);

  // 구글폰트 링크 — 남은 패밀리 + 서툰 손글씨 (v28 에서 Jua 제거)
  const links = html.match(/https:\/\/fonts\.googleapis\.com\/css2\?[^"]+/g) || [];
  const joined = links.join('&');
  for (const family of ['Gaegu', 'Gamja\\+Flower', 'Gowun\\+Batang', 'Gowun\\+Dodum', 'Poor\\+Story']) {
    assert.match(joined, new RegExp(`family=${family}`), `구글폰트 ${family} 없음`);
  }
  // 떨어져 나간 구글 패밀리는 더 이상 부르지 않는다 — 두꺼운 Jua 포함
  for (const family of ['Jua', 'Dongle', 'Hi\\+Melody', 'Single\\+Day', 'Sunflower', 'Stylish']) {
    assert.equal(new RegExp(`family=${family}`).test(joined), false, `구글폰트 ${family} 가 아직 링크에 있음`);
  }

  // 웹폰트는 이 앱이 직접 들고 있는 /fonts/ 라이트(Light) 파일로 쓴다 (CDN 의존 없음)
  const faces = [
    ['NanumSquareRound', '/fonts/NanumSquareRoundL.woff2', '300 400'],
    ['omyu_pretty', '/fonts/OmyuPretty-Regular.woff2', '400'],
    ['HakgyoansimWoojuR', '/fonts/HakgyoansimWooju-Regular.woff2', '400'],
    ['SUITE', '/fonts/SUITE-Light.woff2', '300 400'],
    ['Pretendard Variable', '/fonts/Pretendard-Light.woff2', '300 400'],
    ['Cafe24Oneprettynight', '/fonts/Cafe24Oneprettynight.woff2', '400'],
  ];
  for (const [family, url, weight] of faces) {
    assert.match(css, new RegExp(`font-family: '${family}'`), `app.css @font-face 에 ${family} 없음`);
    assert.ok(css.includes(url), `app.css 에 ${url} 없음`);
    const file = statSync(join(root, 'public' + url));
    assert.ok(file.size > 100000, `${url} 파일이 너무 작음 (${file.size}B)`);
    // 글씨가 두꺼워지지 않게 라이트 굵기로 선언한다
    const at = css.indexOf(`url('${url}') format('woff2');`);
    assert.ok(at >= 0, `app.css 에 ${url} src 선언 없음`);
    assert.ok(
      css.slice(at, at + 160).includes(`font-weight: ${weight};`),
      `${url} 의 font-weight 가 ${weight} 가 아님`,
    );
  }
  // 400 굵기로 다시 돌아가지 않았다 — 지운 예전 파일을 가리키는 곳이 없다
  for (const old of ['NanumSquareRound-Regular.woff', 'SUITE-Regular.woff2', 'Pretendard-Regular.woff2']) {
    assert.equal(css.includes(old), false, `app.css 가 예전 ${old} 를 아직 가리킴`);
  }
  assert.match(css, /font-display: swap/);
  // 바깥 CDN 에 기대지 않는다 — 주소가 막혀도 글씨체가 그대로 보여야 한다
  assert.equal(/jsdelivr/.test(html + css), false, 'jsDelivr 주소가 남아 있음');
});

test('v26·v28 에서 빠진 글씨체를 저장한 기기는 가장 비슷한 새 글씨체로 자연스럽게 넘어간다', () => {
  assert.match(js, /const FONT_ALIAS = \{/);
  for (const [old, next] of [
    ['dongle', 'omyu-pretty'],
    ['hi-melody', 'poor-story'],
    ['single-day', 'suite'],
    ['sunflower', 'nanum-round'],
    ['stylish', 'pretendard'],
    ['jua', 'nanum-round'],
  ]) {
    assert.match(js, new RegExp(`'?${old}'?: '${next}'`), `${old} → ${next} 대응 없음`);
  }
  // 모르는 키는 기본 글씨체로 떨어진다
  assert.match(js, /function resolveFontKey\(name\)/);
  assert.match(js, /return alias && FONTS\[alias\] \? alias : 'system'/);
});

test('글꼴 대응표의 목적지가 모두 실제 글꼴 목록에 있다', () => {
  const slice = (start, end) => js.slice(js.indexOf(start), js.indexOf(end, js.indexOf(start)));
  const fontKeys = [...slice('const FONTS = {', '\n  };').matchAll(/^\s*'?([a-z-]+)'?: \{ label:/gm)].map((m) => m[1]);
  const pairs = [...slice('const FONT_ALIAS = {', '\n  };').matchAll(/'?([a-z-]+)'?: '([a-z-]+)'/g)].map((m) => [m[1], m[2]]);
  assert.equal(fontKeys.length, 12, `글꼴이 12종이 아님 (${fontKeys.length})`);
  assert.equal(pairs.length, 6, `대응표가 6쌍이 아님 (${pairs.length})`);
  for (const [from, to] of pairs) {
    assert.ok(fontKeys.includes(to), `${from} → ${to} 인데 ${to} 글꼴이 없음`);
    assert.equal(fontKeys.includes(from), false, `${from} 는 빠진 글꼴인데 FONTS 에 남아 있음`);
  }
});

// ── 글자 크기 ─────────────────────────────────────────
test('글자 크기 — 10.5px 프리셋과 슬라이더 min 10 으로 더 작게 맞출 수 있다', () => {
  assert.match(js, /\{ px: 10\.5, label: '아주 작게' \}/);
  assert.match(js, /\{ px: 11\.5, label: '더 작게' \}/);
  assert.match(js, /\{ px: 13\.5, label: '보통' \}/);
  assert.match(js, /Math\.min\(18, Math\.max\(10, Number\(px\)/);
  assert.match(html, /data-size="10\.5"/);
  assert.match(html, /id="fsSlider"[^>]*min="10"/);
  // 말풍선·미리보기 글자는 고른 값(--fs-bubble)을 그대로 따른다
  assert.match(css, /\.bubble \{[^}]*font-size: var\(--fs-bubble\)/);
  assert.match(css, /\.bubble \{[^}]*line-height: 1\.5/);
  assert.match(css, /\.set-preview \{[^}]*font-size: var\(--fs-bubble\)/);
});

test('기존 설정 키(bt_settings_v1)는 그대로 — 저장된 테마·글꼴·크기가 깨지지 않는다', () => {
  assert.match(js, /const SETTINGS_KEY = 'bt_settings_v1'/);
  assert.match(js, /if \(THEME_LABEL\[raw\.theme\]\) settings\.theme = raw\.theme/);
  assert.match(js, /if \(FONTS\[raw\.font\]\) settings\.font = raw\.font/);
  assert.match(js, /if \(typeof raw\.fs === 'number'\)/);
});
