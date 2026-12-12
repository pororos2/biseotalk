// HTTP 도우미 — JSON 응답, 오류, 본문 파싱, 예외 처리
export class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

export function fail(status, code, message) {
  return json({ ok: false, code, message }, status);
}

export function ok(data = {}, status = 200) {
  return json({ ok: true, ...data }, status);
}

export async function readJson(request) {
  const type = request.headers.get('content-type') || '';
  if (type && !type.includes('application/json')) {
    throw new HttpError(415, 'unsupported_media_type', 'JSON 본문만 받습니다.');
  }
  const text = await request.text();
  if (!text) return {};
  if (text.length > 200000) throw new HttpError(413, 'too_large', '요청 본문이 너무 큽니다.');
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new HttpError(400, 'invalid_json', '요청 본문이 올바른 JSON이 아닙니다.');
  }
}

// 다른 사이트의 폼 전송으로 글·삭제가 이뤄지지 않게 같은 출처만 허용한다.
export function requireSameOrigin(request) {
  const origin = request.headers.get('Origin');
  if (!origin) return; // 앱 안의 fetch, curl, 서버 간 호출
  try {
    if (new URL(origin).host !== new URL(request.url).host) {
      throw new HttpError(403, 'bad_origin', '다른 곳에서 보낸 요청은 받지 않습니다.');
    }
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(403, 'bad_origin', '출처를 확인할 수 없습니다.');
  }
}

export function guard(handler) {
  return async (context) => {
    try {
      return await handler(context);
    } catch (err) {
      if (err instanceof HttpError) return fail(err.status, err.code, err.message);
      console.error('[meeting-room]', err && err.stack ? err.stack : err);
      return fail(500, 'server_error', '서버에서 문제가 생겼습니다. 잠시 뒤 다시 시도해 주세요.');
    }
  };
}

export function methodNotAllowed(allow = []) {
  return new Response(
    JSON.stringify({ ok: false, code: 'method_not_allowed', message: '지원하지 않는 방식입니다.' }),
    {
      status: 405,
      headers: { 'content-type': 'application/json; charset=utf-8', allow: allow.join(', ') },
    },
  );
}
