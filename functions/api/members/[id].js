// PATCH  /api/members/:id  — 참여 ON/OFF { active: true|false }
//   기본 멤버 id 는 'base:pickle' 형태, 초대한 비서는 'mem_…'
// DELETE /api/members/:id  — 초대한 비서 삭제(기본 멤버는 삭제 대신 참여 OFF)
import { guard, ok, readJson, requireSameOrigin, HttpError } from '../../_lib/http.js';
import { deleteMember, listAllMembers, setBaseActive, setCustomActive } from '../../_lib/members.js';

export const onRequestPatch = guard(async ({ params, request, env }) => {
  if (!env.DB) throw new HttpError(500, 'no_db', 'D1 바인딩(DB)이 없습니다.');
  requireSameOrigin(request);

  const id = decodeURIComponent(String((params && params.id) || '')).trim();
  if (!id) throw new HttpError(400, 'no_id', '어느 비서인지 알려 주세요.');

  const payload = await readJson(request);
  const active = payload.active !== false;

  let changed = false;
  if (id.startsWith('base:')) {
    await setBaseActive(env, id.slice(5), active);
    changed = true;
  } else {
    changed = await setCustomActive(env, id, active);
  }
  if (!changed) throw new HttpError(404, 'not_found', '그 비서를 찾지 못했어요.');

  const members = await listAllMembers(env);
  return ok({ id, active, members });
});

export const onRequestDelete = guard(async ({ params, request, env }) => {
  if (!env.DB) throw new HttpError(500, 'no_db', 'D1 바인딩(DB)이 없습니다.');
  requireSameOrigin(request);

  const id = decodeURIComponent(String((params && params.id) || '')).trim();
  if (!id) throw new HttpError(400, 'no_id', '어느 비서인지 알려 주세요.');
  if (id.startsWith('base:')) throw new HttpError(400, 'base_member', '기본 비서는 삭제 대신 참여를 꺼 둘 수 있어요.');

  const deleted = await deleteMember(env, id);
  if (!deleted) throw new HttpError(404, 'not_found', '이미 지워졌거나 없는 비서예요.');

  const members = await listAllMembers(env);
  return ok({ id, members });
});
