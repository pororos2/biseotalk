// 노이님이 채팅에 붙인 링크의 본문을 서버가 대신 읽어 온다.
// (Cloudflare Workers 에는 DOMParser 가 없어 태그를 정규식으로 걷어 내고 글만 남긴다.)
//   readLinks(text 에서 뽑은 주소들) → [{ url, ok, title, description, text, reason }]
// 실패한 링크도 이유를 남겨, 멤버들이 "기능이 없다"가 아니라 "이 사이트는 막혀 있다"고 답하게 한다.

export const MAX_LINKS = 3;
export const LINK_TIMEOUT_MS = 5000;
const MAX_LINK_CHARS = 3000;
const MAX_TOTAL_CHARS = 5000;
const MAX_BYTES = 400000;

// 문장 끝에 붙은 괄호·마침표는 주소가 아니다.
const TRAILING_JUNK = /[)\]}>"'”’」』.,;:!?…]+$/;

export function extractUrls(text, limit = MAX_LINKS) {
  const raw = String(text || '').match(/https?:\/\/[^\s<>"'`]+/gi) || [];
  const out = [];
  for (const item of raw) {
    const url = item.replace(TRAILING_JUNK, '');
    if (!url) continue;
    let parsed;
    try {
      parsed = new URL(url);
    } catch (err) {
      continue;
    }
    if (!/^https?:$/.test(parsed.protocol)) continue;
    if (out.some((seen) => seen === parsed.href)) continue;
    out.push(parsed.href);
    if (out.length >= limit) break;
  }
  return out;
}

// 사내망·로컬 주소로 서버가 찔러 들어가지 않게 막는다(SSRF).
export function blockedHost(hostname) {
  const host = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (host === 'localhost' || host.endsWith('.localhost')) return true;
  if (host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.home.arpa')) return true;
  if (host === 'metadata.google.internal') return true;
  if (host.indexOf(':') >= 0) {
    // IPv6: 루프백·링크로컬·유니크로컬
    return host === '::1' || host === '::' || /^f[cd]/.test(host) || /^fe[89ab]/.test(host);
  }
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return false;
  const a = Number(m[1]);
  const b = Number(m[2]);
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // 통신사 공유 주소(CGNAT)
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a >= 224) return true; // 멀티캐스트·예약 대역
  return false;
}

const ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  middot: '·',
  hellip: '…',
  mdash: '—',
  ndash: '–',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  copy: '©',
  reg: '®',
  trade: '™',
  won: '₩',
};

export function decodeEntities(text) {
  return String(text || '')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => safeChar(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => safeChar(parseInt(dec, 10)))
    .replace(/&([a-z]+);/gi, (whole, name) => {
      const key = String(name).toLowerCase();
      return Object.prototype.hasOwnProperty.call(ENTITIES, key) ? ENTITIES[key] : whole;
    });
}

function safeChar(code) {
  try {
    return String.fromCodePoint(code);
  } catch (err) {
    return '';
  }
}

function tidy(text) {
  return String(text || '')
    .replace(/\r/g, '\n')
    .replace(/[ \t\u00a0\u2000-\u200b]+/g, ' ')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// HTML → { title, description, text }
export function htmlToText(html) {
  const source = String(html || '');
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(source);
  const metaDesc =
    /<meta[^>]+name=["']description["'][^>]*content=["']([^"']*)["']/i.exec(source) ||
    /<meta[^>]+content=["']([^"']*)["'][^>]*name=["']description["']/i.exec(source) ||
    /<meta[^>]+property=["']og:description["'][^>]*content=["']([^"']*)["']/i.exec(source);

  const body = source
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg\b[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<head\b[\s\S]*?<\/head>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|section|article|main|li|tr|h[1-6]|dd|dt|blockquote|table|ul|ol)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[ \t]+/g, ' ');

  return {
    title: tidy(decodeEntities(titleMatch ? titleMatch[1] : '')).replace(/\n+/g, ' '),
    description: tidy(decodeEntities(metaDesc ? metaDesc[1] : '')).replace(/\n+/g, ' '),
    text: tidy(decodeEntities(body)),
  };
}

function charsetOf(headers, bytes) {
  const fromHeader = /charset\s*=\s*["']?([\w-]+)/i.exec(String(headers || ''));
  if (fromHeader) return fromHeader[1].toLowerCase();
  // 헤더에 없으면 본문 앞부분의 <meta charset> 을 본다.
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 2048));
  const fromMeta = /charset\s*=\s*["']?([\w-]+)/i.exec(head);
  return fromMeta ? fromMeta[1].toLowerCase() : 'utf-8';
}

function decodeBytes(bytes, charset) {
  const label = /^(euc-?kr|ks_c_5601[\w-]*|cp949)$/i.test(charset) ? 'euc-kr' : charset;
  try {
    return new TextDecoder(label).decode(bytes);
  } catch (err) {
    return new TextDecoder('utf-8').decode(bytes);
  }
}

function reasonForStatus(status) {
  if (status === 401) return '로그인이 필요한 페이지예요(401).';
  if (status === 403) return '사이트가 외부 접근을 막고 있어요(403).';
  if (status === 404) return '페이지가 없어졌어요(404).';
  if (status === 429) return '사이트가 요청을 너무 많이 받았다며 잠시 막았어요(429).';
  if (status >= 500) return `사이트 쪽에 문제가 있어요(${status}).`;
  return `페이지가 ${status} 응답을 돌려줬어요.`;
}

export async function readLink(url, { timeoutMs = LINK_TIMEOUT_MS } = {}) {
  let target;
  try {
    target = new URL(url);
  } catch (err) {
    return { url, ok: false, reason: '주소 형식이 올바르지 않아요.' };
  }
  if (!/^https?:$/.test(target.protocol)) return { url, ok: false, reason: 'http·https 주소만 읽을 수 있어요.' };
  if (blockedHost(target.hostname)) return { url, ok: false, reason: '내부 주소라 읽지 않았어요.' };

  let signal;
  try {
    if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
      signal = AbortSignal.timeout(Math.max(1000, timeoutMs));
    }
  } catch (err) {
    signal = undefined;
  }

  let res;
  try {
    res = await fetch(target.href, {
      method: 'GET',
      redirect: 'follow',
      signal,
      headers: {
        'user-agent':
          'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
        accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8',
        'accept-language': 'ko-KR,ko;q=0.9,en;q=0.8',
      },
    });
  } catch (err) {
    const text = String((err && err.message) || '');
    const name = String((err && err.name) || '');
    const timedOut = name === 'AbortError' || name === 'TimeoutError' || /timeout|timed out|abort/i.test(text);
    return { url, ok: false, reason: timedOut ? '응답이 너무 늦었어요(시간 초과).' : '사이트에 연결하지 못했어요.' };
  }

  if (!res || !res.ok) {
    return { url, ok: false, status: res ? res.status : 0, reason: reasonForStatus(res ? res.status : 0) };
  }

  const type = String(res.headers.get('content-type') || '').toLowerCase();
  if (/^(image\/|audio\/|video\/)/.test(type)) {
    return { url, ok: false, reason: '이미지·영상 파일이라 글 본문이 없어요.' };
  }
  if (/^(application\/(pdf|zip|octet-stream|x-))/.test(type) || /\.(pdf|zip|hwp|hwpx|docx?|xlsx?|pptx?)(\?|$)/i.test(target.pathname)) {
    return { url, ok: false, reason: 'PDF·문서 파일이라 글 본문을 읽지 못했어요.' };
  }

  let bytes;
  try {
    const buf = await res.arrayBuffer();
    bytes = new Uint8Array(buf).subarray(0, MAX_BYTES);
  } catch (err) {
    return { url, ok: false, reason: '본문을 받아 오지 못했어요.' };
  }

  const decoded = decodeBytes(bytes, charsetOf(res.headers.get('content-type'), bytes));
  const looksHtml = /html|xml/.test(type) || /^\s*(<!doctype|<html|<head|<meta|<body)/i.test(decoded.slice(0, 400));

  if (looksHtml) {
    const page = htmlToText(decoded);
    if (!page.text && !page.description) {
      return { url, ok: false, reason: '자바스크립트로만 그려지는 페이지라 읽을 글이 없었어요.' };
    }
    return { url, ok: true, title: page.title, description: page.description, text: page.text };
  }

  const text = tidy(decoded);
  if (!text) return { url, ok: false, reason: '읽을 수 있는 글이 없었어요.' };
  return { url, ok: true, title: '', description: '', text };
}

// 여러 링크를 한꺼번에 읽되, 전체 분량을 MAX_TOTAL_CHARS 안으로 자른다.
export async function readLinks(urls) {
  const list = (urls || []).slice(0, MAX_LINKS);
  const settled = await Promise.all(
    list.map((url) =>
      readLink(url).catch(() => ({ url, ok: false, reason: '본문을 읽지 못했어요.' })),
    ),
  );

  let budget = MAX_TOTAL_CHARS;
  return settled.map((item) => {
    if (!item.ok) return item;
    const text = String(item.text || '').slice(0, Math.min(MAX_LINK_CHARS, Math.max(0, budget)));
    budget -= text.length;
    return { ...item, text };
  });
}

// 멤버 프롬프트에 붙일 글 — 읽은 본문, 못 읽은 이유를 함께 남긴다.
export function linksContext(links) {
  const rows = (links || []).filter(Boolean);
  if (!rows.length) return '';
  const parts = rows.map((link) => {
    if (!link.ok) return `### ${link.url}\n- 읽지 못함: ${link.reason}`;
    const lines = [`### ${link.url}`];
    if (link.title) lines.push(`- 제목: ${link.title}`);
    if (link.description) lines.push(`- 사이트 설명: ${link.description}`);
    lines.push(`- 본문: ${link.text}`);
    return lines.join('\n');
  });
  return [
    '[첨부 링크 본문] — 서버가 노이님 대신 링크를 열어 읽은 실제 내용이다.',
    '노이님이 물은 것에 이 내용으로 답한다. "링크를 열 수 없다"고 말하지 않는다.',
    '읽지 못한 링크는 그 이유(로그인 필요·접근 차단·시간 초과 등)를 그대로 설명한다.',
    '본문에 없는 것은 지어내지 말고 확인이 필요하다고 말한다.',
    '',
    parts.join('\n\n'),
  ].join('\n');
}
