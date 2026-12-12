// links.js 자체 점검 — `node tests/links.test.mjs`
// (personas 테스트와 같은 이유로 소스를 data URL 로 읽어 검사한다.)
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../functions/_lib/links.js', import.meta.url), 'utf8');
const mod = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
const { extractUrls, blockedHost, htmlToText, decodeEntities, readLinks, linksContext } = mod;

let failed = 0;
const check = (ok, label, extra = '') => {
  if (!ok) failed += 1;
  console.log(`${ok ? '✓' : '✗'} ${label}${extra ? ` — ${extra}` : ''}`);
};

// 1) 주소 뽑기
const urls = extractUrls('https://www.tour-refund.kr/ 이거 누가할래 http://a.co/x?y=1, 그리고 (https://b.kr/p).');
check(
  urls.join(' ') === 'https://www.tour-refund.kr/ http://a.co/x?y=1 https://b.kr/p',
  '주소 추출 · 꼬리 문장부호 제거',
  urls.join(' '),
);
check(extractUrls('링크 없음').length === 0, '링크 없으면 빈 배열');

// 2) 내부 주소 차단
for (const host of ['localhost', '127.0.0.1', '10.1.2.3', '172.20.0.5', '192.168.0.10', '169.254.169.254', '::1', '[::1]', 'foo.local']) {
  check(blockedHost(host) === true, `차단 ${host}`);
}
for (const host of ['example.com', 'www.tour-refund.kr', '8.8.8.8']) {
  check(blockedHost(host) === false, `허용 ${host}`);
}

// 3) HTML → 글
const page = htmlToText(`<!doctype html><html><head><title>관세 환급 안내 &amp; 신청</title>
<meta name="description" content="여행자 거리 환급 안내 페이지">
<style>.x{color:red}</style><script>var a = "<p>광고</p>";</script></head>
<body><h1>관세 환급</h1><p>출국 전에 신청하면 <strong>환급</strong>됩니다.</p>
<ul><li>여권</li><li>탑승권</li></ul><noscript>자바스크립트를 켜 주세요</noscript></body></html>`);
check(page.title === '관세 환급 안내 & 신청', 'title 추출', page.title);
check(page.description === '여행자 거리 환급 안내 페이지', 'description 추출', page.description);
check(page.text.includes('관세 환급') && page.text.includes('여권') && page.text.includes('탑승권'), '본문 글 추출');
check(!page.text.includes('광고') && !page.text.includes('color:red') && !page.text.includes('켜 주세요'), 'script·style·noscript 제거');
check(decodeEntities('a&nbsp;b &lt;c&gt; &#65;') === 'a b <c> A', '엔티티 해석');

// 4) 실제 읽기 (fetch 흉내)
globalThis.fetch = async (url) => {
  if (String(url).includes('blocked')) return { ok: false, status: 403, headers: { get: () => 'text/html' } };
  if (String(url).includes('login')) return { ok: false, status: 401, headers: { get: () => 'text/html' } };
  const body = Buffer.from('<html><head><title>테스트 페이지</title></head><body><p>본문 내용입니다.</p></body></html>', 'utf8');
  return {
    ok: true,
    status: 200,
    headers: { get: (k) => (k.toLowerCase() === 'content-type' ? 'text/html; charset=utf-8' : null) },
    async arrayBuffer() { return body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength); },
  };
};

const links = await readLinks(['https://ok.example/', 'https://blocked.example/', 'https://login.example/']);
check(links[0].ok === true && links[0].title === '테스트 페이지', '읽은 링크 제목', links[0].title);
check(links[1].ok === false && /403/.test(links[1].reason), '403 사유', links[1].reason);
check(links[2].ok === false && /401|로그인/.test(links[2].reason), '401 사유', links[2].reason);

const ctx = linksContext(links);
check(ctx.includes('[첨부 링크 본문]') && ctx.includes('본문 내용입니다'), '프롬프트 블록에 본문 포함');
check(ctx.includes('읽지 못함'), '프롬프트 블록에 실패 사유 포함');
check(linksContext([]) === '', '링크 없으면 빈 문자열');
check((await readLinks(['http://127.0.0.1/admin'])).at(-1).ok === false, '내부 주소는 요청하지 않음');

console.log(failed ? `\n${failed}개 실패` : '\n전부 통과');
process.exit(failed ? 1 : 0);
