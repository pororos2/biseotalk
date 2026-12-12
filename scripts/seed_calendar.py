#!/usr/bin/env python3
"""calendar-seed.json(캘린더 내보내기 JSON) → D1 calendar_events 초기 동기화.

    cp calendar-seed.example.json calendar-seed.json   # 형식 예시(가짜 일정)로 시작
    python3 scripts/seed_calendar.py                   # SQL 파일만 만들기
    python3 scripts/seed_calendar.py --apply           # wrangler 로 라이브 D1 에 넣기

calendar-seed.json · scripts/calendar-seed.sql 은 개인 일정이 담기므로 .gitignore 에 있다.
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import sys
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SEED_JSON = ROOT / "calendar-seed.json"
OUT_SQL = ROOT / "scripts" / "calendar-seed.sql"
DB_NAME = "ai-meeting-room-db"

RULES = [
    ("holiday", r"공휴일"),
    ("birthday", r"생일"),
    ("trip", r"여행|놀러|부산|강릉|일본|막콘|속초|제주|출장|캠핑"),
    ("health", r"건강검진|치과|운동"),
    ("legal", r"법원|변론|기일|소송|조정|변호사|민원"),
    ("money", r"예약|결제|송금|환불|청약|월세|이사"),
]


def category_of(event: dict) -> str:
    haystack = " ".join(str(event.get(k, "")) for k in ("calendar", "title"))
    for name, pattern in RULES:
        if re.search(pattern, haystack):
            return name
    return "etc"


def esc(value: str) -> str:
    return str(value).replace("'", "''")


def to_row(event: dict, index: int) -> dict:
    start = str(event.get("start") or "").strip()
    end = str(event.get("end") or start).strip()
    if not start:
        raise ValueError(f"일정에 시작 시간이 없어요: {event}")
    key = str(event.get("event_id") or f"seed{index}")
    return {
        "id": "ev_" + re.sub(r"[^0-9a-zA-Z]", "", key)[:26],
        "title": str(event.get("title") or "(제목 없음)").strip(),
        "start_at": start,
        "end_at": end,
        "all_day": 1 if event.get("all_day") else 0,
        "calendar_name": str(event.get("calendar") or "홈").strip(),
        "category": category_of(event),
        "location": str(event.get("location") or "").strip(),
        "created_at": datetime.now().astimezone().isoformat(timespec="seconds"),
    }


def main() -> None:
    payload = json.loads(SEED_JSON.read_text(encoding="utf-8"))
    events = payload.get("data", {}).get("events", []) if isinstance(payload, dict) else payload
    rows = [to_row(event, i) for i, event in enumerate(events)]

    lines = ["-- calendar-seed.json → calendar_events (자동 생성, 직접 고치지 마세요)"]
    for row in rows:
        lines.append(
            "INSERT OR REPLACE INTO calendar_events "
            "(id, title, start_at, end_at, all_day, calendar_name, category, location, created_at) VALUES "
            f"('{esc(row['id'])}', '{esc(row['title'])}', '{esc(row['start_at'])}', '{esc(row['end_at'])}', "
            f"{row['all_day']}, '{esc(row['calendar_name'])}', '{esc(row['category'])}', "
            f"'{esc(row['location'])}', '{esc(row['created_at'])}');"
        )
    OUT_SQL.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"{len(rows)}개 일정 → {OUT_SQL.relative_to(ROOT)}")

    if "--apply" not in sys.argv:
        return

    wrangler = os.environ.get("WRANGLER_BIN", "wrangler")
    env = dict(os.environ)
    env.setdefault("CLOUDFLARE_API_TOKEN", os.environ.get("CF_API_TOKEN", ""))
    env.setdefault("CLOUDFLARE_ACCOUNT_ID", os.environ.get("CF_ACCOUNT_ID", ""))
    cmd = [wrangler, "d1", "execute", DB_NAME, "--remote", f"--file={OUT_SQL}"]
    print("$", " ".join(cmd))
    subprocess.run(cmd, check=True, env=env)


if __name__ == "__main__":
    main()
