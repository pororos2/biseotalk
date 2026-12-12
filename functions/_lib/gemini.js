// Google Gemini 연결 — 키는 D1 settings(gemini_api_key)에만 두고,
// 화면(GET 응답)에는 평문 키를 절대 돌려주지 않는다(끝 4자리만).
// 회의실 멤버(피클이·뮤즈·키링이)는 이 키로 답한다.
export const GEMINI_KEY_SETTING = 'gemini_api_key';
export const GEMINI_MODEL = 'gemini-3.5-flash-lite';
export const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

// 키마다 쓸 수 있는 모델이 다르다(2026-12-10 확인: AQ. 키는 gemini-3.5-flash-lite 만 200,
// 2.5·2.0 계열은 404). 실제로 답하는 모델을 앞에 두고, 전부 404 면 /models 목록에서 다시 찾는다.
export const GEMINI_MODEL_CANDIDATES = [
  'gemini-3.5-flash-lite',
  'gemini-flash-lite-latest',
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
  'gemini-2.0-flash',
];

// AQ. 키 중 generativelanguage 쪽에서 403 이 나는 Vertex AI Express 전용 키는 이 주소로 한 번 더 보낸다.
export const GEMINI_VERTEX_BASE = 'https://aiplatform.googleapis.com/v1beta1';
export const GEMINI_VERTEX_MODEL_CANDIDATES = ['gemini-2.5-flash', 'gemini-2.0-flash'];

export const GEMINI_REQUEST_TIMEOUT_MS = 10000;

const KEY_AIZA = /^AIza[A-Za-z0-9_-]+$/;
const KEY_AQ = /^AQ\.[A-Za-z0-9_.-]+$/;

export function isAqGeminiKey(value) {
  return KEY_AQ.test(String(value || '').trim());
}

export function isValidGeminiKey(value) {
  const key = String(value || '').trim();
  if (key.length < 20 || key.length > 200) return false;
  if (/\s/.test(key)) return false;
  return KEY_AIZA.test(key) || KEY_AQ.test(key);
}

export function geminiKeyLast4(key) {
  const value = String(key || '');
  return value.length >= 4 ? value.slice(-4) : '';
}

/* ── D1 settings ─────────────────────────────────────────── */
async function settingRow(env, key) {
  const row = await env.DB.prepare('SELECT value FROM settings WHERE key = ?').bind(key).first();
  return row || null;
}

export async function getGeminiKey(env) {
  const row = await settingRow(env, GEMINI_KEY_SETTING);
  return row && row.value ? String(row.value).trim() : '';
}

export async function saveGeminiKey(env, key) {
  await env.DB.prepare(
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
  )
    .bind(GEMINI_KEY_SETTING, String(key).trim(), new Date().toISOString())
    .run();
}

export async function deleteGeminiKey(env) {
  await env.DB.prepare('DELETE FROM settings WHERE key = ?').bind(GEMINI_KEY_SETTING).run();
}

/* ── 오류 문구 ───────────────────────────────────────────── */
export function friendlyGeminiError(code, status, detail) {
  const normalized = String(code || '').toUpperCase();
  const text = String(detail || '');
  if (normalized === 'NO_KEY') {
    return 'Gemini 키가 아직 없어요. 위의 🔑 키 설정에서 AIza… 또는 AQ.… 키를 넣어 주세요. (aistudio.google.com 에서 카드 없이 무료 발급)';
  }
  if (normalized === 'API_KEY_INVALID' || normalized === 'UNAUTHENTICATED' || status === 401) {
    return 'Gemini API 키가 올바르지 않아요. 🔑 키 설정에서 키를 다시 넣어 주세요.';
  }
  if (normalized === 'PERMISSION_DENIED' || status === 403) {
    return '이 키로는 Gemini를 쓸 수 없어요. Google AI Studio 에서 키 제한·결제 상태를 확인해 주세요.';
  }
  if (normalized === 'RESOURCE_EXHAUSTED' || status === 429) {
    return 'Gemini 무료 한도를 다 썼거나 요청이 몰렸어요. 조금 뒤 다시 말 걸어 주세요.';
  }
  if (normalized === 'NOT_FOUND' || status === 404) {
    return '이 키로 쓸 수 있는 Gemini 모델을 찾지 못했어요. Google AI Studio 에서 모델 사용 가능 여부를 확인해 주세요.';
  }
  if (normalized === 'UNAVAILABLE' || normalized === 'OVERLOADED' || status === 503 || status === 529) {
    return 'Gemini가 지금 붐벼서 답하지 못했어요. 조금 뒤 다시 말 걸어 주세요.';
  }
  if (normalized === 'INVALID_ARGUMENT' || status === 400) {
    const detailText = text.length > 120 ? `${text.slice(0, 120)}…` : text;
    return `Gemini가 요청을 받아들이지 않았어요. 잠시 뒤 다시 시도해 주세요.${detailText ? ` (${detailText})` : ''}`;
  }
  return 'Gemini가 답하다 문제가 생겼어요. 잠시 뒤 다시 시도해 주세요.';
}

/* ── 호출 ───────────────────────────────────────────────── */
function timeoutSignal(ms) {
  try {
    if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
      return AbortSignal.timeout(Math.max(500, ms));
    }
  } catch (err) {
    // AbortSignal 이 없으면 신호 없이 보낸다.
  }
  return undefined;
}

async function geminiFetch(url, { method = 'POST', payload = null, ms = GEMINI_REQUEST_TIMEOUT_MS, key = '' } = {}) {
  if (typeof fetch !== 'function') return { ok: false, status: 0, data: null, error: 'no_fetch' };
  const headers = { 'content-type': 'application/json' };
  // 키는 주소에 남기지 않고 헤더로만 보낸다. AIza·AQ. 둘 다 x-goog-api-key 를 받는다.
  if (key) headers['x-goog-api-key'] = String(key);
  const init = { method, headers };
  if (payload !== null) init.body = JSON.stringify(payload);
  const signal = timeoutSignal(ms);
  if (signal) init.signal = signal;

  let res;
  try {
    res = await fetch(url, init);
  } catch (err) {
    const name = String((err && err.name) || '');
    const text = String((err && err.message) || '');
    const aborted = name === 'AbortError' || name === 'TimeoutError' || /abort|timed? ?out/i.test(text);
    return { ok: false, status: 0, data: null, error: aborted ? 'timeout' : 'network_error' };
  }
  let data = null;
  try {
    data = await res.json();
  } catch (err) {
    data = null;
  }
  return { ok: !!res.ok, status: res.status, data, error: '' };
}

function remainingMs(deadline) {
  return deadline ? Number(deadline) - Date.now() : GEMINI_REQUEST_TIMEOUT_MS;
}

function timeoutFor(deadline, ms = GEMINI_REQUEST_TIMEOUT_MS) {
  if (!deadline) return ms;
  return Math.max(800, Math.min(ms, remainingMs(deadline)));
}

function errorCode(result) {
  const err = ((result && result.data) || {}).error || {};
  return String(err.status || err.code || `http_${result ? result.status : 0}`);
}

function notFound(result) {
  if (!result) return false;
  if (Number(result.status) === 404) return true;
  return errorCode(result).toUpperCase() === 'NOT_FOUND';
}

function permissionDenied(result) {
  if (!result) return false;
  const err = ((result.data || {}).error) || {};
  return Number(result.status) === 403 || String(err.status || '').toUpperCase() === 'PERMISSION_DENIED';
}

// 503·게이트웨이 오류·타임아웃은 그 모델이 잠깐 막힌 것뿐이라 다음 후보로 넘어간다.
function retryable(result) {
  if (!result) return false;
  if (result.error === 'timeout' || result.error === 'network_error') return true;
  const status = Number(result.status) || 0;
  if (status === 500 || status === 502 || status === 503 || status === 504) return true;
  const code = errorCode(result).toUpperCase();
  return code === 'UNAVAILABLE' || code === 'INTERNAL' || code === 'DEADLINE_EXCEEDED' || code === 'OVERLOADED';
}

// 2.5 계열은 기본으로 '생각(thinking)'을 켜서 답이 느려진다 — 짧은 채팅 답에는 끈다.
// 3.5 계열처럼 2.5 가 아닌 모델에는 이 필드를 붙이지 않는다(모르는 필드면 400).
function supportsThinkingBudget(model) {
  return /gemini-2\.5/i.test(String(model || ''));
}

function withThinking(payload, enabled) {
  const generationConfig = Object.assign({}, payload.generationConfig || {});
  if (enabled) generationConfig.thinkingConfig = { thinkingBudget: 0 };
  else delete generationConfig.thinkingConfig;
  return Object.assign({}, payload, { generationConfig });
}

async function requestModel(url, { payload, key, model, deadline, ms = GEMINI_REQUEST_TIMEOUT_MS }) {
  const useThinking = supportsThinkingBudget(model);
  const base = { key, ms: timeoutFor(deadline, ms) };
  const first = await geminiFetch(url, Object.assign({}, base, { payload: withThinking(payload, useThinking) }));
  if (!useThinking || first.error || Number(first.status) !== 400) return first;
  return geminiFetch(url, Object.assign({}, base, { payload: withThinking(payload, false) }));
}

function generateUrl(model) {
  return `${GEMINI_API_BASE}/models/${model}:generateContent`;
}

// isolate 안에서 키별로 "실제로 답한 모델"을 기억해 두어 매번 404 를 다시 밟지 않게 한다.
const modelMemory = new Map();
const keyTag = (key) => {
  const value = String(key || '');
  return value.length > 12 ? value.slice(-12) : value;
};

function shortModelName(name) {
  const value = String(name || '');
  return value.indexOf('models/') === 0 ? value.slice('models/'.length) : value;
}

function modelUsable(entry) {
  const methods = entry && Array.isArray(entry.supportedGenerationMethods) ? entry.supportedGenerationMethods : null;
  if (!methods || !methods.length) return true;
  return methods.some((m) => String(m || '').toLowerCase() === 'generatecontent');
}

export function rankGeminiModels(models) {
  const names = [];
  for (const entry of models || []) {
    if (!entry) continue;
    const name = shortModelName(entry.name);
    if (!/^gemini[-.]/i.test(name)) continue;
    if (!modelUsable(entry)) continue;
    if (/embedding|aqa|imagen|veo|tts/i.test(name)) continue;
    if (names.indexOf(name) < 0) names.push(name);
  }
  const score = (name) => {
    const lower = name.toLowerCase();
    const rank = GEMINI_MODEL_CANDIDATES.indexOf(lower);
    let value = rank >= 0 ? 100 - rank * 10 : 50;
    if (lower.indexOf('flash') >= 0) value += 5;
    if (lower.indexOf('lite') >= 0) value -= 2;
    if (lower.indexOf('exp') >= 0 || lower.indexOf('preview') >= 0) value -= 3;
    return value;
  };
  return names.sort((a, b) => score(b) - score(a));
}

// GET /v1beta/models — 토큰을 쓰지 않는 목록 조회.
async function fetchModels(key, { deadline } = {}) {
  const models = [];
  let pageToken = '';
  for (let page = 0; page < 2; page += 1) {
    if (deadline && remainingMs(deadline) < 1500) break;
    const query = pageToken ? `?pageSize=200&pageToken=${encodeURIComponent(pageToken)}` : '?pageSize=200';
    const res = await geminiFetch(`${GEMINI_API_BASE}/models${query}`, {
      method: 'GET',
      ms: timeoutFor(deadline, 8000),
      key,
    });
    if (res.error || !res.ok) return { ok: false, result: res, models };
    const data = res.data || {};
    if (Array.isArray(data.models)) models.push(...data.models);
    pageToken = String(data.nextPageToken || '');
    if (!pageToken) break;
  }
  return { ok: true, result: null, models };
}

// 기본 후보 순서대로 → 404 였다면 그 키의 모델 목록에서 찾은 모델로 한 번 더.
async function generateOnApi(payload, key, deadline) {
  const tried = [];
  const candidates = [];
  const remembered = modelMemory.get(keyTag(key));
  if (remembered) candidates.push(remembered);
  for (const model of GEMINI_MODEL_CANDIDATES) if (candidates.indexOf(model) < 0) candidates.push(model);

  let last = null;
  let sawNotFound = false;
  for (const model of candidates) {
    if (last && remainingMs(deadline) < 1500) break;
    tried.push(model);
    const result = await requestModel(generateUrl(model), { payload, key, model, deadline });
    if (result.ok) {
      modelMemory.set(keyTag(key), model);
      return { ...result, model };
    }
    if (notFound(result)) {
      sawNotFound = true;
      last = result;
      continue;
    }
    if (retryable(result)) {
      last = result;
      continue;
    }
    return { ...result, model };
  }

  // 404 를 한 번도 못 봤다면(503·타임아웃) 모델이 없는 게 아니므로 목록은 보지 않는다.
  if (!sawNotFound) return last || { ok: false, status: 503, data: null, error: '' };
  if (remainingMs(deadline) >= 1500) {
    const listed = await fetchModels(key, { deadline });
    if (listed.ok) {
      for (const model of rankGeminiModels(listed.models)) {
        if (tried.indexOf(model) >= 0) continue;
        if (remainingMs(deadline) < 1500) break;
        const result = await requestModel(generateUrl(model), { payload, key, model, deadline });
        if (result.ok) {
          modelMemory.set(keyTag(key), model);
          return { ...result, model };
        }
        last = { ...result, model };
        if (notFound(result) || retryable(result)) continue;
        return last;
      }
    }
  }
  return last || { ok: false, status: 404, data: null, error: '' };
}

async function generateOnVertex(payload, key, deadline) {
  let last = null;
  for (const model of GEMINI_VERTEX_MODEL_CANDIDATES) {
    if (last && remainingMs(deadline) < 1500) break;
    const url = `${GEMINI_VERTEX_BASE}/publishers/google/models/${model}:generateContent`;
    const result = await requestModel(url, { payload, key, model, deadline });
    if (result.ok) return { ...result, model };
    last = { ...result, model };
    if (notFound(result) || retryable(result)) continue;
    return last;
  }
  return last;
}

function interpret(result) {
  const body = (result && result.data) || {};
  if (result && result.ok) {
    const candidate = (Array.isArray(body.candidates) && body.candidates[0]) || null;
    const parts = candidate && candidate.content && Array.isArray(candidate.content.parts) ? candidate.content.parts : [];
    const text = parts
      .filter((p) => p && p.thought !== true && typeof p.text === 'string')
      .map((p) => p.text)
      .join('')
      .trim();
    if (text) return { ok: true, text, model: result.model || GEMINI_MODEL };
    const blocked = (body.promptFeedback && body.promptFeedback.blockReason) || '';
    if (blocked) return { ok: false, code: 'blocked', message: `Gemini가 이 내용에는 답하지 않았어요(${blocked}). 표현을 바꿔 다시 말해 주세요.` };
    return { ok: false, code: 'empty_reply', message: '빈 답이 돌아왔어요. 다시 말 걸어 주세요.' };
  }
  const err = (body && body.error) || {};
  const code = errorCode(result);
  return { ok: false, code, message: friendlyGeminiError(code, result ? result.status : 0, err.message) };
}

// contents: [{ role:'user'|'model', parts:[{text}] }] · system: 문자열
// 성공하면 { ok:true, text, model } / 실패하면 { ok:false, code, message }
export async function callGemini(env, { system = '', contents = [], maxTokens = 700, deadline = 0, key: overrideKey = '' } = {}) {
  const key = String(overrideKey || '').trim() || (await getGeminiKey(env));
  if (!key) return { ok: false, code: 'NO_KEY', message: friendlyGeminiError('NO_KEY') };
  if (!contents.length) return { ok: false, code: 'empty_request', message: '보낼 대화가 없어요.' };

  const payload = {
    contents,
    generationConfig: {
      temperature: 0.75,
      maxOutputTokens: Math.min(1500, Math.max(200, Number(maxTokens) || 700)),
    },
  };
  if (system) payload.systemInstruction = { parts: [{ text: String(system) }] };

  const limit = deadline && remainingMs(deadline) > 1200 ? deadline : Date.now() + GEMINI_REQUEST_TIMEOUT_MS + 3000;
  const primary = await generateOnApi(payload, key, limit);
  const canFallBack =
    isAqGeminiKey(key) && (permissionDenied(primary) || notFound(primary) || retryable(primary));
  if (primary.ok || !canFallBack || remainingMs(limit) < 1500) return interpret(primary);
  const fallback = await generateOnVertex(payload, key, limit);
  return interpret(!fallback || fallback.error || !fallback.ok ? primary : fallback);
}

// 키가 실제로 통하는지 확인한다 — 목록 조회(토큰 0) 뒤 짧은 핑(토큰 16).
// AQ. 키 중 목록 조회가 403 인 키는 Vertex AI Express 로 확인한다.
export async function verifyGeminiKey(env, key) {
  if (!key) return { connected: false, code: 'NO_KEY', message: friendlyGeminiError('NO_KEY') };
  if (typeof fetch !== 'function') return { connected: false, code: 'no_fetch', message: '지금은 확인할 수 없어요.' };

  const deadline = Date.now() + 12000;
  const listed = await fetchModels(key, { deadline });
  if (!listed.ok) {
    const result = listed.result || null;
    if (result && result.error) {
      return { connected: false, code: result.error, message: 'Gemini에 연결하지 못했어요. 잠시 뒤 다시 저장해 주세요.' };
    }
    if (result && isAqGeminiKey(key) && (permissionDenied(result) || notFound(result))) {
      const ping = await generateOnVertex(
        { contents: [{ role: 'user', parts: [{ text: '핑' }] }], generationConfig: { maxOutputTokens: 16 } },
        key,
        deadline,
      );
      if (ping && ping.ok) return { connected: true, model: ping.model, message: `연결됐어요 · ${ping.model} (Vertex AI Express 키)` };
      const code = ping ? errorCode(ping) : 'unknown';
      return { connected: false, code, message: friendlyGeminiError(code, ping ? ping.status : 0) };
    }
    const code = result ? errorCode(result) : 'unknown';
    return { connected: false, code, message: friendlyGeminiError(code, result ? result.status : 0) };
  }

  const ranked = rankGeminiModels(listed.models);
  if (!ranked.length) {
    return { connected: true, message: '키는 통하지만 이 키로 답할 수 있는 Gemini 모델이 목록에 없어요. Google AI Studio 에서 모델 접근을 확인해 주세요.' };
  }
  let last = null;
  for (const model of ranked.slice(0, 3)) {
    const ping = await requestModel(generateUrl(model), {
      key,
      model,
      deadline,
      ms: 8000,
      payload: { contents: [{ role: 'user', parts: [{ text: '핑' }] }], generationConfig: { temperature: 0, maxOutputTokens: 16 } },
    });
    if (ping.ok) {
      modelMemory.set(keyTag(key), model);
      return { connected: true, model, message: `연결됐어요 · ${model} 로 답합니다.` };
    }
    last = { ...ping, model };
    if (notFound(ping) || retryable(ping)) continue;
    break;
  }
  const code = errorCode(last);
  if (Number(last && last.status) === 429 || code.toUpperCase() === 'RESOURCE_EXHAUSTED') {
    return { connected: true, model: last.model, message: `키는 통하고 ${last.model} 모델도 보여요. 지금은 무료 한도가 다 찼으니 조금 뒤 확인해 주세요.` };
  }
  return { connected: false, code, message: friendlyGeminiError(code, last ? last.status : 0) };
}
