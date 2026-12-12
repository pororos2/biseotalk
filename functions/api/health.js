// GET /api/health — 배포 확인용
import { guard, ok } from '../_lib/http.js';

export const onRequestGet = guard(async ({ env }) => {
  const db = Boolean(env.DB);
  let count = null;
  if (db) {
    const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM messages').first();
    count = row ? row.n : null;
  }
  return ok({ db, count: count, at: new Date().toISOString() });
});
