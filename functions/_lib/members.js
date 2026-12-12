// 단톡방 멤버 목록 — 기본 2명(피클이·뮤즈, 2026-12-11 키링이 내보냄) + 사용자가 초대한 커스텀 비서.
//  · 기본 멤버의 쉼(off) 표시는 settings 표의 'members_off' (JSON 배열)에 둔다.
//  · 커스텀 멤버는 custom_members 표. api_key 는 서버만 읽고 화면에는 끝 4자리만 준다.
import { MEMBERS } from './personas.js';

const OFF_KEY = 'members_off';
export const TONES = ['mint', 'lavender', 'sky', 'peach', 'lemon', 'rose'];
export const PROVIDERS = ['gemini', 'openai', 'anthropic'];
export const BASE_AVATARS = { pickle: '🐣', muse: '🐱', keyring: '🐥' };

async function readOff(env) {
  try {
    const row = await env.DB.prepare('SELECT value FROM settings WHERE key = ?').bind(OFF_KEY).first();
    const list = row && row.value ? JSON.parse(row.value) : [];
    return Array.isArray(list) ? list.filter((v) => typeof v === 'string') : [];
  } catch (err) {
    return [];
  }
}

async function writeOff(env, list) {
  const value = JSON.stringify(Array.from(new Set(list)));
  await env.DB.prepare(
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
  )
    .bind(OFF_KEY, value, new Date().toISOString())
    .run();
}

export function keyLast4(key) {
  const value = String(key || '');
  return value.length >= 4 ? value.slice(-4) : '';
}

// 화면·설정용 — 지금 방에 있는 기본 멤버 + 커스텀 전체(쉬는 멤버 포함). 키는 끝 4자리만.
// 내보낸(retired) 기본 멤버는 목록에서 뺀다(지난 말풍선 표시는 화면 쪽에서 따로 처리).
export async function listAllMembers(env) {
  const off = await readOff(env);
  const base = MEMBERS.filter((member) => !member.retired).map((member, index) => ({
    id: `base:${member.key}`,
    kind: 'base',
    key: member.key,
    nick: member.nick,
    service: member.service || member.name,
    sender: member.name,
    emoji: BASE_AVATARS[member.key] || '🙂',
    tone: member.tone,
    role: member.role,
    provider: 'gemini',
    active: !off.includes(member.key),
    position: index,
    key_last4: '',
  }));

  let custom = [];
  try {
    const { results } = await env.DB.prepare(
      'SELECT * FROM custom_members ORDER BY position ASC, created_at ASC',
    ).all();
    custom = (results || []).map((row) => ({
      id: row.id,
      kind: 'custom',
      key: row.id,
      nick: row.nick,
      service: row.service,
      sender: row.nick,
      emoji: row.emoji,
      tone: TONES.includes(row.tone) ? row.tone : 'mint',
      role: row.role,
      persona: row.persona,
      provider: PROVIDERS.includes(row.provider) ? row.provider : 'gemini',
      model: row.model || '',
      active: !!row.active,
      position: 100 + (row.position || 0),
      key_last4: keyLast4(row.api_key),
    }));
  } catch (err) {
    custom = [];
  }

  return [...base, ...custom];
}

// 키워드 매칭용 — 역할 설명에서 낱말을 뽑는다.
function keywordsOf(text) {
  const words = String(text || '')
    .split(/[\s,./·|()\[\]{}'"!?~-]+/)
    .map((word) => word.replace(/[^0-9A-Za-z\uAC00-\uD7A3]/g, ''))
    .filter((word) => word.length >= 2);
  return Array.from(new Set(words)).slice(0, 18);
}

// 채팅·답장용 — 지금 답할 수 있는(활성) 멤버만, personas 가 쓰는 모양으로.
export function toChatMember(member) {
  if (member.kind === 'base') {
    const base = MEMBERS.find((m) => m.key === member.key);
    return {
      ...base,
      id: member.id,
      service: base.service || base.name,
      emoji: member.emoji,
      provider: 'gemini',
      apiKey: '',
      model: '',
      sender: base.name,
    };
  }
  const lines = [];
  if (member.persona) lines.push(`너의 성격·말투: ${member.persona}`);
  if (member.role) lines.push(`너의 담당: ${member.role}`);
  return {
    key: member.id,
    id: member.id,
    name: member.nick,
    nick: member.nick,
    service: member.service || '',
    tone: member.tone,
    emoji: member.emoji,
    role: member.role || '새로 초대된 비서',
    labels: [member.nick, member.service].filter(Boolean),
    lines: lines.length ? lines : ['너는 노이님이 새로 초대한 비서다. 맡은 역할 안에서 카톡처럼 짧게 답한다.'],
    keywords: keywordsOf(`${member.role} ${member.service}`),
    provider: member.provider,
    apiKey: '',
    model: member.model || '',
    sender: member.nick,
    custom: true,
  };
}

export async function activeMembers(env) {
  const all = await listAllMembers(env);
  return all.filter((member) => member.active).map(toChatMember);
}

// 커스텀 멤버의 별도 키는 서버에서만 읽는다.
export async function customApiKey(env, id) {
  try {
    const row = await env.DB.prepare('SELECT api_key, provider FROM custom_members WHERE id = ?').bind(id).first();
    return row ? { apiKey: row.api_key || '', provider: row.provider || 'gemini' } : { apiKey: '', provider: 'gemini' };
  } catch (err) {
    return { apiKey: '', provider: 'gemini' };
  }
}

export async function setBaseActive(env, key, active) {
  const off = await readOff(env);
  const next = active ? off.filter((item) => item !== key) : Array.from(new Set([...off, key]));
  await writeOff(env, next);
}

export async function createMember(env, payload) {
  const nick = String(payload.nick || '').trim().slice(0, 12);
  const service = String(payload.service || '').trim().slice(0, 12);
  if (!nick) throw new Error('닉네임을 적어 주세요.');
  const id = 'mem_' + crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  const tone = TONES.includes(String(payload.tone)) ? String(payload.tone) : 'mint';
  const provider = PROVIDERS.includes(String(payload.provider)) ? String(payload.provider) : 'gemini';
  const apiKey = String(payload.api_key || '').trim().slice(0, 300);

  const { results } = await env.DB.prepare('SELECT MAX(position) AS pos FROM custom_members').all();
  const position = ((results && results[0] && results[0].pos) || 0) + 1;

  await env.DB.prepare(
    `INSERT INTO custom_members (id, nick, service, emoji, tone, role, persona, provider, api_key, model, active, position, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
  )
    .bind(
      id,
      nick,
      service,
      String(payload.emoji || '🤖').slice(0, 4),
      tone,
      String(payload.role || '').slice(0, 200),
      String(payload.persona || '').slice(0, 600),
      provider,
      apiKey,
      String(payload.model || '').slice(0, 60),
      position,
      new Date().toISOString(),
    )
    .run();

  return id;
}

export async function updateMember(env, id, payload) {
  const row = await env.DB.prepare('SELECT * FROM custom_members WHERE id = ?').bind(id).first();
  if (!row) return false;
  const next = {
    nick: payload.nick != null ? String(payload.nick).trim().slice(0, 12) || row.nick : row.nick,
    service: payload.service != null ? String(payload.service).trim().slice(0, 12) : row.service,
    emoji: payload.emoji != null ? String(payload.emoji).slice(0, 4) || row.emoji : row.emoji,
    tone: TONES.includes(String(payload.tone)) ? String(payload.tone) : row.tone,
    role: payload.role != null ? String(payload.role).slice(0, 200) : row.role,
    persona: payload.persona != null ? String(payload.persona).slice(0, 600) : row.persona,
    provider: PROVIDERS.includes(String(payload.provider)) ? String(payload.provider) : row.provider,
    api_key: payload.api_key != null ? String(payload.api_key).trim().slice(0, 300) : row.api_key,
    model: payload.model != null ? String(payload.model).slice(0, 60) : row.model,
  };
  await env.DB.prepare(
    `UPDATE custom_members SET nick = ?, service = ?, emoji = ?, tone = ?, role = ?, persona = ?, provider = ?, api_key = ?, model = ? WHERE id = ?`,
  )
    .bind(next.nick, next.service, next.emoji, next.tone, next.role, next.persona, next.provider, next.api_key, next.model, id)
    .run();
  return true;
}

export async function setCustomActive(env, id, active) {
  const result = await env.DB.prepare('UPDATE custom_members SET active = ? WHERE id = ?').bind(active ? 1 : 0, id).run();
  return ((result && result.meta && result.meta.changes) || 0) > 0;
}

export async function deleteMember(env, id) {
  const result = await env.DB.prepare('DELETE FROM custom_members WHERE id = ?').bind(id).run();
  return ((result && result.meta && result.meta.changes) || 0) > 0;
}
