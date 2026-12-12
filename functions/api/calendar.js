// GET  /api/calendar?from=2026-12-01&to=2027-01-01 — 일정 목록
// POST /api/calendar — 일정 추가  { title, start, end, all_day, category, location }
//   start/end: ISO 8601 (예: 2026-12-25T15:00:00+09:00) 또는 'YYYY-MM-DD'
import { guard, ok, readJson, requireSameOrigin, HttpError } from '../_lib/http.js';

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

function pad(n) {
  return String(n).padStart(2, '0');
}

function kstNowIso() {
  const t = new Date(Date.now() + KST_OFFSET_MS);
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}T${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())}:${pad(t.getUTCSeconds())}+09:00`;
}

export function normalizeWhen(value, { endOfDay = false } = {}) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return `${raw}T${endOfDay ? '23:59:00' : '00:00:00'}+09:00`;
  }
  // 'YYYY-MM-DD HH:MM' 도 받아 준다
  const spaced = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})(:\d{2})?$/.exec(raw);
  if (spaced) return `${spaced[1]}T${spaced[2]}${spaced[3] || ':00'}+09:00`;
  if (/[+-]\d{2}:\d{2}$/.test(raw) || /Z$/.test(raw)) return raw;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? '' : parsed.toISOString();
}

function rowToEvent(row) {
  return {
    id: row.id,
    title: row.title || '',
    start: row.start_at,
    end: row.end_at || row.start_at,
    all_day: !!row.all_day,
    calendar: row.calendar_name || '',
    category: row.category || '',
    location: row.location || '',
  };
}

export const onRequestGet = guard(async ({ request, env }) => {
  if (!env.DB) throw new HttpError(500, 'no_db', 'D1 바인딩(DB)이 없습니다.');
  const url = new URL(request.url);
  const from = String(url.searchParams.get('from') || '').trim();
  const to = String(url.searchParams.get('to') || '').trim();

  let statement;
  if (from && to) {
    statement = env.DB.prepare(
      'SELECT * FROM calendar_events WHERE end_at >= ? AND start_at < ? ORDER BY start_at ASC, id ASC',
    ).bind(from, to);
  } else {
    statement = env.DB.prepare('SELECT * FROM calendar_events ORDER BY start_at ASC, id ASC');
  }
  const { results } = await statement.all();
  return ok({ events: (results || []).map(rowToEvent) });
});

export const onRequestPost = guard(async ({ request, env }) => {
  if (!env.DB) throw new HttpError(500, 'no_db', 'D1 바인딩(DB)이 없습니다.');
  requireSameOrigin(request);
  const payload = await readJson(request);

  const title = String(payload.title || '').trim().slice(0, 120);
  if (!title) throw new HttpError(400, 'empty_title', '일정 이름을 적어 주세요.');

  const allDay = payload.all_day === true || payload.all_day === 'true' || payload.all_day === 1;
  const start = normalizeWhen(payload.start);
  if (!start) throw new HttpError(400, 'bad_start', '시작 날짜를 알려 주세요.');
  const end = normalizeWhen(payload.end || payload.start, { endOfDay: allDay }) || start;

  const id = 'cal_' + crypto.randomUUID().replace(/-/g, '').slice(0, 18);
  await env.DB.prepare(
    `INSERT INTO calendar_events (id, title, start_at, end_at, all_day, calendar_name, category, location, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      id,
      title,
      start,
      end,
      allDay ? 1 : 0,
      String(payload.calendar || '노이 캘린더').slice(0, 40),
      String(payload.category || '').slice(0, 20),
      String(payload.location || '').slice(0, 200),
      kstNowIso(),
    )
    .run();

  return ok(
    {
      event: {
        id,
        title,
        start,
        end,
        all_day: allDay,
        calendar: String(payload.calendar || '노이 캘린더'),
        category: String(payload.category || ''),
        location: String(payload.location || ''),
      },
    },
    201,
  );
});
