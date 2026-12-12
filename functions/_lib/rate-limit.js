// 간단한 분당 요청 제한 — 워커 인스턴스 안에서만 세므로 아주 정확하진 않지만,
// 릴레이가 폭주해 D1 을 두들기는 일은 막는다(넘으면 429 + Retry-After).
const buckets = new Map();

export function clientKey(request) {
  const ip =
    request.headers.get('cf-connecting-ip') ||
    request.headers.get('x-real-ip') ||
    request.headers.get('x-forwarded-for') ||
    'local';
  return String(ip).split(',')[0].trim();
}

export function rateLimit(bucket, { limit = 60, windowMs = 60000, now = Date.now() } = {}) {
  const key = String(bucket);
  const current = buckets.get(key);
  if (!current || now >= current.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, remaining: Math.max(0, limit - 1), retryAfter: 0 };
  }
  current.count += 1;
  if (current.count > limit) {
    return { ok: false, remaining: 0, retryAfter: Math.max(1, Math.ceil((current.resetAt - now) / 1000)) };
  }
  return { ok: true, remaining: Math.max(0, limit - current.count), retryAfter: 0 };
}

export function tooManyRequests(retryAfter, message = '요청이 너무 잦아요. 잠시 뒤 다시 시도해 주세요.') {
  return new Response(
    JSON.stringify({ ok: false, code: 'rate_limited', message, retry_after: retryAfter }),
    {
      status: 429,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
        'retry-after': String(retryAfter),
      },
    },
  );
}

// 테스트에서 초기화할 때만 쓴다.
export function resetRateLimits() {
  buckets.clear();
}
