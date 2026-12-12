#!/usr/bin/env python3
"""AI 공용 회의실 앱 아이콘 생성기 — 라운지 일러스트(meeting-room.png) 기반.

사용:
    python3 tools/make_icons.py                # public/icons/*.png + apple-touch-icon.png
    python3 tools/make_icons.py --size 192 --out x.png

Pillow 가 필요합니다(아이콘은 이미 저장소에 들어 있어 앱 실행에는 필요 없음).
"""
from __future__ import annotations

import argparse
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public"
SOURCE = PUBLIC / "assets" / "meeting-room.png"
CREAM = (247, 242, 234, 255)

# 홈 화면 아이콘에서 세 캐릭터가 잘 보이도록 자를 영역(원본 대비 비율)
FOCUS = (0.16, 0.10, 0.86, 0.80)


def square(img: Image.Image) -> Image.Image:
    """일러스트에서 세 캐릭터가 가운데 오도록 초점 영역을 정사각형으로 자른다."""
    w, h = img.size
    left, top, right, bottom = FOCUS
    return img.crop((int(left * w), int(top * h), int(right * w), int(bottom * h)))


def render(src: Image.Image, size: int, *, rounded: bool = True, scale: float = 1.0) -> Image.Image:
    base = square(src.convert("RGBA"))

    if scale != 1.0:
        canvas = Image.new("RGBA", (size * 4, size * 4), CREAM)
        inner = int(size * 4 * scale)
        art = base.resize((inner, inner), Image.LANCZOS)
        offset = (canvas.width - inner) // 2
        canvas.paste(art, (offset, offset))
        out = canvas.resize((size, size), Image.LANCZOS)
    else:
        out = base.resize((size, size), Image.LANCZOS)

    if rounded:
        mask = Image.new("L", (size * 4, size * 4), 0)
        ImageDraw.Draw(mask).rounded_rectangle(
            [0, 0, size * 4 - 1, size * 4 - 1], radius=int(size * 4 * 0.225), fill=255
        )
        mask = mask.resize((size, size), Image.LANCZOS)
        out.putalpha(mask)
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--size", type=int, default=0, help="한 장만 만들 때 크기")
    ap.add_argument("--out", default="", help="한 장만 만들 때 저장 경로")
    args = ap.parse_args()

    if not SOURCE.exists():
        raise SystemExit(f"원본 이미지가 없습니다: {SOURCE}")

    src = Image.open(SOURCE)
    icons = PUBLIC / "icons"
    icons.mkdir(parents=True, exist_ok=True)

    if args.size and args.out:
        render(src, args.size).save(args.out)
        print(f"저장: {args.out}")
        return

    render(src, 192).save(icons / "icon-192.png")
    render(src, 512).save(icons / "icon-512.png")
    render(src, 512, rounded=False, scale=0.8).save(icons / "maskable-512.png")
    render(src, 180, rounded=False).save(PUBLIC / "apple-touch-icon.png")

    for path in [
        icons / "icon-192.png",
        icons / "icon-512.png",
        icons / "maskable-512.png",
        PUBLIC / "apple-touch-icon.png",
    ]:
        print(f"저장: {path.relative_to(ROOT)} ({path.stat().st_size // 1024}KB)")


if __name__ == "__main__":
    main()
