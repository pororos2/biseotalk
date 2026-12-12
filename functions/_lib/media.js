// 사진·영상 저장소
//  · 파일 본문: R2 바인딩(env.MEDIA)이 있으면 R2, 없으면 D1 media_chunks 에 조각내어 저장.
//    (이 계정의 API 토큰은 R2 권한이 없어 2026-12-10 기준 D1 경로로 동작한다 — R2 를 붙이면 자동 전환.)
//  · 메타(종류·크기·썸네일 data URL): D1 media 표.
const CHUNK_CHARS = 460000; // base64 조각 하나 — D1 행 1MB 제한 안쪽
export const IMAGE_MAX_BYTES = 6 * 1024 * 1024;
export const VIDEO_MAX_BYTES = 12 * 1024 * 1024;
export const MAX_THUMBS = 3;

export function newMediaId() {
  return 'med_' + crypto.randomUUID().replace(/-/g, '').slice(0, 20);
}

export function hasR2(env) {
  return !!(env && env.MEDIA && typeof env.MEDIA.put === 'function');
}

export function bytesToBase64(bytes) {
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

export function base64ToBytes(text) {
  const binary = atob(String(text || ''));
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

function toBytes(value) {
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  return new Uint8Array(0);
}

function cleanThumbs(value) {
  const list = Array.isArray(value) ? value : [];
  return list
    .filter((src) => typeof src === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(src))
    .slice(0, MAX_THUMBS)
    .map((src) => src);
}

export async function saveMediaMeta(env, meta) {
  await env.DB.prepare(
    `INSERT INTO media (id, kind, mime, byte_size, width, height, duration, thumbs, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      meta.id,
      meta.kind,
      meta.mime,
      meta.byteSize || 0,
      meta.width || 0,
      meta.height || 0,
      meta.duration || 0,
      JSON.stringify(cleanThumbs(meta.thumbs)),
      new Date().toISOString(),
    )
    .run();
}

export async function putMediaBytes(env, id, value, contentType) {
  const bytes = toBytes(value);
  if (hasR2(env)) {
    await env.MEDIA.put(id, bytes, { httpMetadata: { contentType: contentType || 'application/octet-stream' } });
    return 'r2';
  }
  const base64 = bytesToBase64(bytes);
  const total = Math.max(1, Math.ceil(base64.length / CHUNK_CHARS));
  for (let i = 0; i < total; i += 1) {
    const part = base64.slice(i * CHUNK_CHARS, (i + 1) * CHUNK_CHARS);
    await env.DB.prepare('INSERT OR REPLACE INTO media_chunks (media_id, idx, data) VALUES (?, ?, ?)')
      .bind(id, i, part)
      .run();
  }
  return 'd1';
}

export function rowToMedia(row) {
  if (!row) return null;
  let thumbs = [];
  try {
    thumbs = JSON.parse(row.thumbs || '[]');
  } catch (err) {
    thumbs = [];
  }
  return {
    id: row.id,
    kind: row.kind === 'video' ? 'video' : 'image',
    mime: row.mime || '',
    byte_size: row.byte_size || 0,
    width: row.width || 0,
    height: row.height || 0,
    duration: row.duration || 0,
    thumbs: Array.isArray(thumbs) ? thumbs : [],
    url: '/api/media/' + row.id,
  };
}

export async function getMediaMeta(env, id) {
  const row = await env.DB.prepare('SELECT * FROM media WHERE id = ?').bind(id).first();
  return rowToMedia(row);
}

export async function getMediaMetaMany(env, ids) {
  const unique = Array.from(new Set((ids || []).filter(Boolean)));
  const map = new Map();
  if (!unique.length) return map;
  const placeholders = unique.map(() => '?').join(',');
  const { results } = await env.DB.prepare(`SELECT * FROM media WHERE id IN (${placeholders})`)
    .bind(...unique)
    .all();
  for (const row of results || []) map.set(row.id, rowToMedia(row));
  return map;
}

export async function getMediaBytes(env, id) {
  if (hasR2(env)) {
    const object = await env.MEDIA.get(id);
    if (!object) return null;
    return toBytes(await object.arrayBuffer());
  }
  const { results } = await env.DB.prepare('SELECT data FROM media_chunks WHERE media_id = ? ORDER BY idx ASC')
    .bind(id)
    .all();
  const rows = results || [];
  if (!rows.length) return null;
  return base64ToBytes(rows.map((row) => row.data).join(''));
}

export async function getMediaBase64(env, id) {
  const bytes = await getMediaBytes(env, id);
  if (!bytes) return null;
  return bytesToBase64(bytes);
}
