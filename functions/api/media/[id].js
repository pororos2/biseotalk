// GET /api/media/:id — 올린 사진·영상 내려주기 (Range 지원: 영상 되감기)
import { guard, HttpError } from '../../_lib/http.js';
import { getMediaBytes, getMediaMeta } from '../../_lib/media.js';

export const onRequestGet = guard(async ({ params, request, env }) => {
  if (!env.DB) throw new HttpError(500, 'no_db', 'D1 바인딩(DB)이 없습니다.');
  const id = String((params && params.id) || '').trim();
  if (!id) throw new HttpError(400, 'no_id', '주소가 올바르지 않아요.');

  const meta = await getMediaMeta(env, id);
  if (!meta) throw new HttpError(404, 'not_found', '그 사진·영상을 찾지 못했어요.');

  const bytes = await getMediaBytes(env, id);
  if (!bytes || !bytes.byteLength) throw new HttpError(404, 'not_found', '파일이 비어 있어요.');

  const total = bytes.byteLength;
  const headers = {
    'content-type': meta.mime || 'application/octet-stream',
    'cache-control': 'public, max-age=31536000, immutable',
    'accept-ranges': 'bytes',
    'content-disposition': 'inline',
  };

  const range = request.headers.get('Range') || '';
  const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  if (match) {
    let start = match[1] === '' ? null : Number(match[1]);
    let end = match[2] === '' ? null : Number(match[2]);
    if (start === null && end !== null) {
      start = Math.max(0, total - end);
      end = total - 1;
    }
    if (start !== null) {
      if (end === null || end >= total) end = total - 1;
      if (start > end || start >= total) {
        return new Response(null, { status: 416, headers: { 'content-range': `bytes */${total}` } });
      }
      const slice = bytes.subarray(start, end + 1);
      return new Response(slice, {
        status: 206,
        headers: { ...headers, 'content-range': `bytes ${start}-${end}/${total}`, 'content-length': String(slice.byteLength) },
      });
    }
  }

  return new Response(bytes, { headers: { ...headers, 'content-length': String(total) } });
});
