#!/usr/bin/env python3
"""AI 공용 회의실 · Cloudflare Pages 배포 도우미

Cloudflare REST API(Python 표준 라이브러리) + wrangler로:
  1) D1 데이터베이스 생성·조회 (기본 이름 ai-meeting-room-db)
  2) schema.sql 적용
  3) 역할 분담·회의 로그 시드
  4) Pages 프로젝트 생성 + D1 바인딩
  5) public/ + functions/ 를 Pages로 배포 (wrangler 필요)

준비물(환경변수 또는 .env.local 파일):
  CF_API_TOKEN   Cloudflare API 토큰 (Pages:Edit, D1:Edit 권한)
  CF_ACCOUNT_ID  Cloudflare 계정 ID
선택:
  CF_PAGES_PROJECT (기본 ai-meeting-room)
  CF_D1_NAME       (기본 ai-meeting-room-db)
  CF_D1_ID         이미 만든 D1 id가 있으면 지정
  WRANGLER_BIN     wrangler 실행 파일 경로 (PATH에 없을 때)

사용 예:
  python3 deploy.py check
  python3 deploy.py db
  python3 deploy.py seed
  python3 deploy.py pages
  python3 deploy.py all
  python3 deploy.py status
"""
from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import sqlite3
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
API_BASE = "https://api.cloudflare.com/client/v4"
STATE_FILE = ROOT / ".deploy-state.json"
ENV_FILE = ROOT / ".env.local"
PUBLIC_DIR = ROOT / "public"
SCHEMA_FILE = ROOT / "schema.sql"
SEED_FILE = ROOT / "seed.sql"
DEFAULT_COMPAT_DATE = "2026-11-01"


# --------------------------------------------------------------------------- #
# 콘솔 도우미
# --------------------------------------------------------------------------- #
def say(msg: str = "") -> None:
    print(msg, flush=True)


def step(n: str, msg: str) -> None:
    say(f"\n[{n}] {msg}")


def warn(msg: str) -> None:
    say(f"  ⚠ {msg}")


def done(msg: str) -> None:
    say(f"  ✓ {msg}")


def die(msg: str, code: int = 1) -> "None":
    say(f"\n✗ {msg}")
    sys.exit(code)


# --------------------------------------------------------------------------- #
# 환경변수 / 상태 파일
# --------------------------------------------------------------------------- #
def load_env_file() -> dict:
    values: dict[str, str] = {}
    if ENV_FILE.exists():
        for line in ENV_FILE.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, _, value = line.partition("=")
            values[key.strip()] = value.strip().strip('"').strip("'")
    return values


ENV_FILE_VALUES = load_env_file()


def env(key: str, default: str = "") -> str:
    return os.environ.get(key) or ENV_FILE_VALUES.get(key) or default


def load_state() -> dict:
    if STATE_FILE.exists():
        try:
            return json.loads(STATE_FILE.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            return {}
    return {}


def save_state(state: dict) -> None:
    STATE_FILE.write_text(json.dumps(state, indent=2, ensure_ascii=False), encoding="utf-8")


def require_cloudflare() -> tuple[str, str]:
    token = env("CF_API_TOKEN")
    account = env("CF_ACCOUNT_ID")
    if not token:
        die("CF_API_TOKEN 이 없습니다. .env.local 에 넣거나 환경변수로 지정해 주세요.")
    if not account:
        die("CF_ACCOUNT_ID 가 없습니다.")
    return token, account


def project_name() -> str:
    return env("CF_PAGES_PROJECT", "ai-meeting-room")


def d1_name() -> str:
    return env("CF_D1_NAME", "ai-meeting-room-db")


# --------------------------------------------------------------------------- #
# Cloudflare REST
# --------------------------------------------------------------------------- #
class CloudflareError(RuntimeError):
    pass


def cf(method: str, path: str, payload=None, ok=(200, 201, 204), retries: int = 3):
    token, _ = require_cloudflare()
    url = API_BASE + path
    data = None
    headers = {"Authorization": f"Bearer {token}", "Accept": "application/json"}
    if payload is not None:
        data = json.dumps(payload).encode("utf-8")
        headers["Content-Type"] = "application/json"

    last_error = ""
    for attempt in range(retries):
        req = urllib.request.Request(url, data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=120) as res:
                raw = res.read()
                status = res.status
        except urllib.error.HTTPError as exc:
            raw = exc.read()
            status = exc.code
        except urllib.error.URLError as exc:
            last_error = f"네트워크 오류: {exc.reason}"
            if attempt < retries - 1:
                time.sleep(2 * (attempt + 1))
                continue
            raise CloudflareError(last_error) from exc

        parsed = {}
        if raw:
            try:
                parsed = json.loads(raw.decode("utf-8", "replace"))
            except json.JSONDecodeError:
                parsed = {"raw": raw.decode("utf-8", "replace")[:500]}

        if status in (429, 500, 502, 503, 504) and attempt < retries - 1:
            time.sleep(2 * (attempt + 1))
            continue

        if status not in ok or (isinstance(parsed, dict) and parsed.get("success") is False):
            messages = []
            if isinstance(parsed, dict):
                for err in parsed.get("errors") or []:
                    messages.append(err.get("message") or str(err))
            detail = " / ".join(messages) or (parsed.get("raw", "") if isinstance(parsed, dict) else "")
            raise CloudflareError(f"{method} {path} → HTTP {status}: {detail or '알 수 없는 오류'}")
        return parsed
    raise CloudflareError(last_error or "요청 실패")


def account_path(suffix: str) -> str:
    _, account = require_cloudflare()
    return f"/accounts/{account}{suffix}"


# --------------------------------------------------------------------------- #
# D1
# --------------------------------------------------------------------------- #
def list_d1() -> list:
    data = cf("GET", account_path("/d1/database"))
    return data.get("result") or []


def find_d1_id() -> str | None:
    explicit = env("CF_D1_ID") or load_state().get("d1_id")
    if explicit:
        return explicit
    if not env("CF_API_TOKEN") or not env("CF_ACCOUNT_ID"):
        return None
    name = d1_name()
    for db in list_d1():
        if db.get("name") == name:
            return db.get("uuid") or db.get("id")
    return None


def ensure_d1() -> str:
    existing = find_d1_id()
    if existing:
        done(f"D1 재사용: {d1_name()} ({existing})")
        state = load_state()
        state["d1_id"] = existing
        save_state(state)
        return existing
    step("D1", f"데이터베이스 '{d1_name()}' 생성")
    data = cf("POST", account_path("/d1/database"), {"name": d1_name()})
    result = data.get("result") or {}
    db_id = result.get("uuid") or result.get("id")
    if not db_id:
        die("D1 생성 응답에서 id를 찾지 못했습니다.")
    done(f"생성됨: {db_id}")
    state = load_state()
    state["d1_id"] = db_id
    save_state(state)
    return db_id


def d1_query(db_id: str, sql: str, params: list | None = None):
    data = cf(
        "POST",
        account_path(f"/d1/database/{db_id}/query"),
        {"sql": sql, "params": params or []},
    )
    return data.get("result") or []


def split_sql(sql: str) -> list[str]:
    statements: list[str] = []
    buffer = ""
    for line in sql.splitlines():
        stripped = line.strip()
        if not buffer and (not stripped or stripped.startswith("--")):
            continue
        buffer += line + "\n"
        if sqlite3.complete_statement(buffer):
            statements.append(buffer.strip())
            buffer = ""
    if buffer.strip():
        statements.append(buffer.strip())
    return statements


def validate_schema_locally(sql: str) -> None:
    conn = sqlite3.connect(":memory:")
    try:
        for statement in split_sql(sql):
            conn.execute(statement)
        conn.commit()
    finally:
        conn.close()


def apply_file(db_id: str, path: Path, label: str) -> None:
    if not path.exists():
        warn(f"{path.name} 이 없습니다.")
        return
    statements = split_sql(path.read_text(encoding="utf-8"))
    step(label, f"{path.name} 적용 ({len(statements)}개 문)")
    for idx, statement in enumerate(statements, 1):
        try:
            d1_query(db_id, statement)
        except CloudflareError as exc:
            warn(f"{idx}번째 문 실패: {exc}")
            raise
    done(f"{path.name} 적용 완료")


def cmd_db(args) -> None:
    if not SCHEMA_FILE.exists():
        die("schema.sql 이 없습니다.")
    sql = SCHEMA_FILE.read_text(encoding="utf-8")
    try:
        validate_schema_locally(sql)
        done("schema.sql 문법 검사 통과 (SQLite 기준)")
    except sqlite3.Error as exc:
        die(f"schema.sql 문법 오류: {exc}")
    db_id = ensure_d1()
    apply_file(db_id, SCHEMA_FILE, "DB")


def cmd_seed(args) -> None:
    db_id = find_d1_id()
    if not db_id:
        die("D1이 없습니다. `python3 deploy.py db` 를 먼저 실행해 주세요.")
    apply_file(db_id, SEED_FILE, "SEED")
    rows = d1_query(db_id, "SELECT COUNT(*) AS n FROM messages")
    count = (rows[0].get("results") or [{}])[0].get("n") if rows else "?"
    done(f"현재 메시지 {count}건")


# --------------------------------------------------------------------------- #
# Pages
# --------------------------------------------------------------------------- #
def get_project() -> dict | None:
    try:
        data = cf(
            "GET",
            account_path(f"/pages/projects/{urllib.parse.quote(project_name())}"),
            ok=(200, 404),
        )
    except CloudflareError:
        return None
    if data.get("success") is False:
        return None
    return data.get("result")


def ensure_project() -> dict:
    project = get_project()
    if project:
        done(f"Pages 프로젝트 재사용: {project_name()}")
        return project
    step("PAGES", f"프로젝트 '{project_name()}' 생성")
    data = cf(
        "POST",
        account_path("/pages/projects"),
        {"name": project_name(), "production_branch": "main"},
    )
    done("생성됨")
    return data.get("result") or {}


def patch_configuration(d1_bindings: dict | None = None, compat_date: str | None = None) -> None:
    project = get_project()
    if not project:
        die("Pages 프로젝트가 없습니다. 먼저 `python3 deploy.py pages`로 만들어 주세요.")
    cfg = (project.get("deployment_configs") or {}).get("production") or {}
    merged_d1 = dict(cfg.get("d1_databases") or {})
    for key, value in (d1_bindings or {}).items():
        merged_d1[key] = {"id": value}

    body = {
        "deployment_configs": {
            "production": {
                # env_vars 는 보내지 않는다 — PATCH 로 {type: secret_text} 만 다시 보내면
                # 값이 빈 채로 덮여 RELAY_SHARED_KEY 같은 시크릿이 사라진다(2026-12-11 실제 발생).
                # 환경변수·시크릿은 `wrangler pages secret put NAME` 으로 따로 넣는다.
                "d1_databases": merged_d1,
                "compatibility_date": compat_date or cfg.get("compatibility_date") or DEFAULT_COMPAT_DATE,
            }
        }
    }
    cf("PATCH", account_path(f"/pages/projects/{urllib.parse.quote(project_name())}"), body)
    done("프로젝트 설정 반영(D1 바인딩)")


def collect_files() -> list[tuple[str, bytes]]:
    if not PUBLIC_DIR.exists():
        die("public/ 폴더가 없습니다.")
    files: list[tuple[str, bytes]] = []
    for path in sorted(PUBLIC_DIR.rglob("*")):
        if path.is_dir():
            continue
        rel = path.relative_to(PUBLIC_DIR).as_posix()
        if any(part.startswith(".") for part in rel.split("/")):
            continue
        files.append((rel, path.read_bytes()))
    if not files:
        die("public/ 에 배포할 파일이 없습니다.")
    return files


def find_wrangler() -> str | None:
    candidates: list[str] = []
    explicit = env("WRANGLER_BIN")
    if explicit:
        candidates.append(explicit)
    found = shutil.which("wrangler")
    if found:
        candidates.append(found)
    candidates += [
        str(ROOT / "node_modules" / ".bin" / "wrangler"),
        "/workspace/.tools/node_modules/.bin/wrangler",
    ]
    for item in candidates:
        if item and Path(item).exists():
            return item
    return None


def deploy_with_wrangler() -> dict:
    wrangler = find_wrangler()
    if not wrangler:
        raise CloudflareError(
            "wrangler 실행 파일을 찾지 못했습니다. WRANGLER_BIN=/경로/wrangler 로 알려 주세요."
        )
    step("DEPLOY", "wrangler로 배포 (Pages Functions 포함)")

    proc_env = os.environ.copy()
    proc_env.update(
        {
            "CLOUDFLARE_API_TOKEN": env("CF_API_TOKEN"),
            "CLOUDFLARE_ACCOUNT_ID": env("CF_ACCOUNT_ID"),
            "WRANGLER_SEND_METRICS": "false",
            "CI": "1",
        }
    )
    path_items = [proc_env.get("PATH", "")]
    wrangler_path = Path(wrangler).absolute()
    tool_root = wrangler_path.parent.parent.parent  # .bin → node_modules → 도구 폴더
    for node_dir in (tool_root / "node" / "bin", tool_root / "bin"):
        if (node_dir / "node").exists():
            path_items.insert(0, str(node_dir))
            break
    proc_env["PATH"] = os.pathsep.join([p for p in path_items if p])

    cmd = [
        wrangler,
        "pages",
        "deploy",
        str(PUBLIC_DIR),
        "--project-name",
        project_name(),
        "--branch",
        "main",
        "--commit-dirty=true",
    ]
    try:
        proc = subprocess.run(
            cmd, cwd=str(ROOT), env=proc_env, capture_output=True, text=True, timeout=600
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise CloudflareError(f"wrangler 실행 실패: {exc}") from exc

    output = ((proc.stdout or "") + (proc.stderr or "")).strip()
    if proc.returncode != 0:
        raise CloudflareError(f"wrangler 배포 실패 (exit {proc.returncode})\n{output[-2000:]}")

    match = re.search(r"https://[0-9a-z-]+\.(?:[0-9a-z-]+\.)?pages\.dev", output)
    url = match.group(0) if match else ""
    state = load_state()
    state["last_deployment"] = {
        "url": url,
        "via": "wrangler",
        "at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }
    save_state(state)
    done(f"배포 완료: {url or '(주소 미확인)'}")
    return {"url": url, "output": output}


def show_project_status() -> None:
    project = get_project()
    if not project:
        warn("아직 Pages 프로젝트가 없습니다.")
        return
    say(f"\n  프로젝트: {project.get('name')}")
    subdomain = project.get("subdomain") or ""
    if subdomain and not subdomain.endswith(".pages.dev"):
        subdomain += ".pages.dev"
    say(f"  기본 주소: {'https://' + subdomain if subdomain else '(미확인)'}")
    latest = project.get("canonical_deployment") or {}
    if latest:
        say(f"  최근 배포: {latest.get('url')} ({latest.get('created_on')})")
    cfg = (project.get("deployment_configs") or {}).get("production") or {}
    dbs = cfg.get("d1_databases") or {}
    binding = ", ".join(f"{name}={info.get('id')}" for name, info in dbs.items()) if dbs else "(없음)"
    say(f"  D1 바인딩: {binding}")


# --------------------------------------------------------------------------- #
# 명령들
# --------------------------------------------------------------------------- #
def cmd_check(args) -> None:
    step("CHECK", "준비 상태 점검")
    problems = 0
    token = env("CF_API_TOKEN")
    account = env("CF_ACCOUNT_ID")
    (done if token else warn)(f"CF_API_TOKEN {'있음 (…' + token[-4:] + ')' if token else '없음'}")
    problems += 0 if token else 1
    (done if account else warn)(f"CF_ACCOUNT_ID {'있음' if account else '없음'}")
    problems += 0 if account else 1
    done(f"프로젝트 이름: {project_name()} · D1: {d1_name()}")

    if SCHEMA_FILE.exists():
        try:
            validate_schema_locally(SCHEMA_FILE.read_text(encoding="utf-8"))
            done("schema.sql 문법 OK")
        except sqlite3.Error as exc:
            warn(f"schema.sql 오류: {exc}")
            problems += 1
    else:
        warn("schema.sql 없음")
        problems += 1

    files = collect_files()
    total = sum(len(data) for _, data in files)
    done(f"public/ {len(files)}개 파일, {total:,} bytes")
    for required in [
        "index.html",
        "app.css",
        "app.js",
        "sw.js",
        "manifest.json",
        "_routes.json",
        "_headers",
        "assets/meeting-room.png",
        "icons/icon-192.png",
        "icons/icon-512.png",
        "icons/maskable-512.png",
        "apple-touch-icon.png",
    ]:
        if (PUBLIC_DIR / required).exists():
            done(f"public/{required}")
        else:
            warn(f"public/{required} 없음")
            problems += 1

    for name, ok in {
        "Functions(/api/messages)": (ROOT / "functions" / "api" / "messages" / "index.js").exists(),
        "Functions(/api/messages/:id)": (ROOT / "functions" / "api" / "messages" / "[id].js").exists(),
        "Functions(/api/chat)": (ROOT / "functions" / "api" / "chat.js").exists(),
        "Functions(/api/settings/gemini)": (ROOT / "functions" / "api" / "settings" / "gemini.js").exists(),
    }.items():
        (done if ok else warn)(f"{name} {'준비됨' if ok else '없음'}")
        if not ok:
            problems += 1

    wrangler = find_wrangler()
    (done if wrangler else warn)(f"wrangler {'있음 (' + wrangler + ')' if wrangler else '없음'}")
    problems += 0 if wrangler else 1

    try:
        d1_id = find_d1_id()
    except CloudflareError as exc:
        d1_id = None
        warn(f"D1 조회 실패: {exc}")
    (done if d1_id else warn)(f"D1 {'확인됨: ' + d1_id if d1_id else '아직 없음 → python3 deploy.py db'}")
    say("")
    say(f"  남은 준비 {problems}개." if problems else "  전부 준비됐습니다. `python3 deploy.py all` 로 배포할 수 있어요.")


def cmd_pages(args) -> None:
    ensure_project()
    db_id = find_d1_id()
    patch_configuration(d1_bindings={"DB": db_id} if db_id else None)
    deploy_with_wrangler()
    show_project_status()


def cmd_all(args) -> None:
    cmd_db(args)
    cmd_seed(args)
    ensure_project()
    db_id = find_d1_id()
    patch_configuration(d1_bindings={"DB": db_id})
    deploy_with_wrangler()
    show_project_status()
    say("\n다음 단계: 아이폰 Safari로 주소를 열고 공유 → 홈 화면에 추가.")


def cmd_status(args) -> None:
    show_project_status()


def main() -> None:
    parser = argparse.ArgumentParser(
        description="AI 공용 회의실 Cloudflare 배포 도우미 (표준 라이브러리만)",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="예: python3 deploy.py check && python3 deploy.py all",
    )
    subs = parser.add_subparsers(dest="command")

    p = subs.add_parser("check", help="준비 상태 점검")
    p.set_defaults(func=cmd_check)

    p = subs.add_parser("db", help="D1 생성/조회 후 schema.sql 적용")
    p.set_defaults(func=cmd_db)

    p = subs.add_parser("seed", help="역할·회의 로그 시드")
    p.set_defaults(func=cmd_seed)

    p = subs.add_parser("pages", help="Pages 프로젝트 만들고 배포")
    p.set_defaults(func=cmd_pages)

    p = subs.add_parser("status", help="배포 상태 보기")
    p.set_defaults(func=cmd_status)

    p = subs.add_parser("all", help="D1·스키마·시드·설정·배포 한 번에")
    p.set_defaults(func=cmd_all)

    args = parser.parse_args()
    if not getattr(args, "func", None):
        parser.print_help()
        return
    try:
        args.func(args)
    except CloudflareError as exc:
        die(str(exc))
    except KeyboardInterrupt:
        say("\n중단했습니다.")


if __name__ == "__main__":
    main()
