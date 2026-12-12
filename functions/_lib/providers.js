// 멤버별 모델 호출 — 기본 Gemini(공용 키), 커스텀 비서는 자기 키로 Gemini/OpenAI/Anthropic 사용 가능.
import { callGemini, friendlyGeminiError } from './gemini.js';
import { customApiKey } from './members.js';

const OPENAI_URL = 'https://api.openai.com/v1/chat/completions';
const ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages';
const DEFAULT_MODELS = { openai: 'gpt-4o-mini', anthropic: 'claude-3-5-haiku-latest' };

const remain = (deadline) => (deadline ? Math.max(1500, deadline - Date.now()) : 12000);

function textOf(contents) {
  return (contents || [])
    .map((turn) => (turn.parts || []).map((part) => part.text || '').join('\n'))
    .filter(Boolean)
    .join('\n');
}

function toChatMessages(contents, { imageSupport }) {
  return (contents || [])
    .map((turn) => {
      const role = turn.role === 'model' ? 'assistant' : 'user';
      const parts = turn.parts || [];
      if (!imageSupport) {
        const text = parts.map((part) => part.text || (part.inlineData ? '(첨부한 사진)' : '')).join('\n').trim();
        return text ? { role, content: text } : null;
      }
      const blocks = parts.map((part) => {
        if (part.inlineData) {
          return { image: part.inlineData };
        }
        return { text: part.text || '' };
      });
      return blocks.length ? { role, blocks } : null;
    })
    .filter(Boolean);
}

async function fetchJson(url, { headers, body, deadline }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), remain(deadline));
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, ok: res.ok, data };
  } catch (err) {
    return { status: 0, ok: false, data: null, error: String((err && err.message) || err) };
  } finally {
    clearTimeout(timer);
  }
}

async function callOpenAI(member, { system, contents, maxTokens, deadline }, apiKey) {
  if (!apiKey) return { ok: false, code: 'NO_KEY', message: `'${member.nick}'의 OpenAI 키가 없어요. 설정에서 키를 넣어 주세요.` };

  const messages = toChatMessages(contents, { imageSupport: true }).map((turn) => ({
    role: turn.role,
    content: turn.blocks.map((block) =>
      block.image
        ? { type: 'image_url', image_url: { url: `data:${block.image.mimeType};base64,${block.image.data}` } }
        : { type: 'text', text: block.text },
    ),
  }));
  if (system) messages.unshift({ role: 'system', content: system });

  const result = await fetchJson(OPENAI_URL, {
    headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
    body: { model: member.model || DEFAULT_MODELS.openai, messages, max_tokens: maxTokens || 400 },
    deadline,
  });
  if (!result.ok) {
    const detail = result.data && result.data.error && result.data.error.message;
    if (result.status === 401) return { ok: false, code: 'UNAUTHENTICATED', message: `'${member.nick}'의 OpenAI 키가 맞지 않는 것 같아요.` };
    if (result.status === 429) return { ok: false, code: 'RESOURCE_EXHAUSTED', message: `'${member.nick}'의 OpenAI 사용 한도에 걸렸어요. 잠시 뒤 다시 말 걸어 주세요.` };
    return { ok: false, code: `HTTP_${result.status}`, message: detail || `'${member.nick}'가 답하지 못했어요(OpenAI ${result.status}).` };
  }
  const text = result.data && result.data.choices && result.data.choices[0] && result.data.choices[0].message
    ? String(result.data.choices[0].message.content || '')
    : '';
  return text.trim() ? { ok: true, text } : { ok: false, code: 'EMPTY_REPLY', message: '빈 답이 왔어요.' };
}

async function callAnthropic(member, { system, contents, maxTokens, deadline }, apiKey) {
  if (!apiKey) return { ok: false, code: 'NO_KEY', message: `'${member.nick}'의 Anthropic 키가 없어요. 설정에서 키를 넣어 주세요.` };

  const messages = toChatMessages(contents, { imageSupport: true }).map((turn) => ({
    role: turn.role === 'assistant' ? 'assistant' : 'user',
    content: turn.blocks.map((block) =>
      block.image
        ? { type: 'image', source: { type: 'base64', media_type: block.image.mimeType, data: block.image.data } }
        : { type: 'text', text: block.text },
    ),
  }));

  const body = { model: member.model || DEFAULT_MODELS.anthropic, max_tokens: maxTokens || 400, messages };
  if (system) body.system = system;

  const result = await fetchJson(ANTHROPIC_URL, {
    headers: {
      'content-type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body,
    deadline,
  });
  if (!result.ok) {
    const detail = result.data && result.data.error && result.data.error.message;
    if (result.status === 401) return { ok: false, code: 'UNAUTHENTICATED', message: `'${member.nick}'의 Anthropic 키가 맞지 않는 것 같아요.` };
    if (result.status === 429) return { ok: false, code: 'RESOURCE_EXHAUSTED', message: `'${member.nick}'의 Anthropic 사용 한도에 걸렸어요.` };
    return { ok: false, code: `HTTP_${result.status}`, message: detail || `'${member.nick}'가 답하지 못했어요(Anthropic ${result.status}).` };
  }
  const blocks = (result.data && result.data.content) || [];
  const text = blocks.filter((block) => block && block.type === 'text').map((block) => block.text).join('').trim();
  return text ? { ok: true, text } : { ok: false, code: 'EMPTY_REPLY', message: '빈 답이 왔어요.' };
}

// 멤버 한 명의 답장을 만든다. 커스텀 멤버가 자기 키를 쓰면 그 키로, 아니면 공용 Gemini 키로.
export async function callMemberModel(env, member, options) {
  const provider = member.provider || 'gemini';
  if (provider === 'gemini') {
    let key = '';
    if (member.custom) {
      const own = await customApiKey(env, member.id);
      if (own.apiKey) key = own.apiKey;
    }
    return callGemini(env, { ...options, key: key || undefined });
  }
  const own = member.custom ? await customApiKey(env, member.id) : { apiKey: '' };
  if (provider === 'openai') return callOpenAI(member, options, own.apiKey);
  if (provider === 'anthropic') return callAnthropic(member, options, own.apiKey);
  return callGemini(env, { ...options, key: own.apiKey || undefined });
}

export { friendlyGeminiError, textOf };
