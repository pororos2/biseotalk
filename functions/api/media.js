// POST /api/media — 사진·영상 올리기(multipart/form-data)
//   field file:  파일 본문 (사진 ≤ 6MB, 영상 ≤ 12MB)
//   field kind:  'image' | 'video'
//   field thumbs: 사진이면 [작은 미리보기], 영상이면 [장면 1·2·3] data URL JSON
//   field width, height, duration: 화면비·길이(초)
//   응답: { ok, media: { id, kind, url, ... } }
import { guard, ok, requireSameOrigin, HttpError } from '../_lib/http.js';
import {
  IMAGE_MAX_BYTES,
  VIDEO_MAX_BYTES,
  newMediaId,
  putMediaBytes,
  saveMediaMeta,
  getMediaMeta,
} from '../_lib/media.js';

export const onRequestPost = guard(async ({ request, env }) => {
  if (!env.DB) throw new HttpError(500, 'no_db', 'D1 바인딩(DB)이 없습니다.');
  requireSameOrigin(request);

  const type = request.headers.get('content-type') || '';
  if (!type.includes('multipart/form-data')) {
    throw new HttpError(415, 'unsupported_media_type', 'multipart/form-data 로 보내 주세요.');
  }

  let form;
  try {
    form = await request.formData();
  } catch (err) {
    throw new HttpError(400, 'bad_form', '파일을 읽지 못했어요. 다시 골라 주세요.');
  }

  const file = form.get('file');
  if (!file || typeof file === 'string') throw new HttpError(400, 'no_file', '올릴 파일이 없어요.');

  const mime = String(file.type || form.get('mime') || '').toLowerCase();
  const kindRaw = String(form.get('kind') || '').toLowerCase();
  const kind = kindRaw === 'video' || (!kindRaw && mime.startsWith('video/')) ? 'video' : 'image';
  if (kind === 'image' && !mime.startsWith('image/')) {
    throw new HttpError(415, 'bad_type', '사진 파일(jpg·png·heic 등)만 올릴 수 있어요.');
  }
  if (kind === 'video' && !mime.startsWith('video/')) {
    throw new HttpError(415, 'bad_type', '영상 파일(mp4·mov 등)만 올릴 수 있어요.');
  }

  const size = Number(file.size || 0);
  const limit = kind === 'video' ? VIDEO_MAX_BYTES : IMAGE_MAX_BYTES;
  if (size <= 0) throw new HttpError(400, 'empty_file', '빈 파일이에요.');
  if (size > limit) {
    throw new HttpError(
      413,
      'too_large',
      kind === 'video'
        ? `영상은 ${Math.round(limit / 1024 / 1024)}MB까지 올릴 수 있어요. 조금 짧게 잘라 주세요.`
        : `사진은 ${Math.round(limit / 1024 / 1024)}MB까지 올릴 수 있어요.`,
    );
  }

  let thumbs = [];
  try {
    const parsed = JSON.parse(String(form.get('thumbs') || '[]'));
    if (Array.isArray(parsed)) thumbs = parsed.slice(0, 3);
  } catch (err) {
    thumbs = [];
  }

  const id = newMediaId();
  await putMediaBytes(env, id, await file.arrayBuffer(), mime);
  await saveMediaMeta(env, {
    id,
    kind,
    mime,
    byteSize: size,
    width: Number(form.get('width') || 0) || 0,
    height: Number(form.get('height') || 0) || 0,
    duration: Number(form.get('duration') || 0) || 0,
    thumbs,
  });

  const media = await getMediaMeta(env, id);
  return ok({ media }, 201);
});
