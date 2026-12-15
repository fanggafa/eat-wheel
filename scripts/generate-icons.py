"""Generate PWA icons for 今天吃什么 (run once; output committed under public/icons)."""
from __future__ import annotations

import math
from pathlib import Path

from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "public" / "icons"
OUT.mkdir(parents=True, exist_ok=True)

BG = (255, 107, 53, 255)        # #ff6b35
CREAM = (255, 248, 240, 255)    # #fff8f0
LIGHT = (255, 211, 168, 255)    # #ffd3a8
DARK = (122, 59, 18, 255)       # #7a3b12
WHITE = (255, 255, 255, 255)

SS = 4  # supersampling factor


def draw_wheel(size: int, content_ratio: float) -> Image.Image:
    big = size * SS
    img = Image.new("RGBA", (big, big), BG)
    d = ImageDraw.Draw(img)
    c = big / 2

    rim_r = big * content_ratio
    # white rim (plate)
    d.ellipse([c - rim_r, c - rim_r, c + rim_r, c + rim_r], fill=WHITE)
    wheel_r = rim_r * 0.84
    # inner wheel sectors, alternating warm tones
    n = 6
    start = -90.0
    for i in range(n):
        a0 = start + i * 360.0 / n
        a1 = start + (i + 1) * 360.0 / n
        fill = LIGHT if i % 2 == 0 else CREAM
        d.pieslice(
            [c - wheel_r, c - wheel_r, c + wheel_r, c + wheel_r],
            a0,
            a1,
            fill=fill,
            outline=WHITE,
            width=max(2, int(big * 0.006)),
        )
    # pointer at top pointing down toward the wheel
    tip_y = c - wheel_r * 0.62
    base_y = c - rim_r * 1.08
    half = rim_r * 0.16
    d.polygon(
        [(c, tip_y), (c - half, base_y), (c + half, base_y)],
        fill=DARK,
    )
    # hub
    hub_r = wheel_r * 0.2
    d.ellipse([c - hub_r, c - hub_r, c + hub_r, c + hub_r], fill=WHITE)
    inner_hub = hub_r * 0.45
    d.ellipse(
        [c - inner_hub, c - inner_hub, c + inner_hub, c + inner_hub],
        fill=BG,
    )

    return img.resize((size, size), Image.LANCZOS)


def main() -> None:
    draw_wheel(192, 0.40).save(OUT / "icon-192.png")
    draw_wheel(512, 0.40).save(OUT / "icon-512.png")
    # maskable: keep artwork inside the 80% safe zone (radius ~40% of size)
    draw_wheel(512, 0.30).save(OUT / "maskable-512.png")

    svg = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="14" fill="#ff6b35"/>
  <circle cx="32" cy="32" r="21" fill="#fff"/>
  <path d="M32 32 L32 12.5 A19.5 19.5 0 0 1 48.9 22.2 Z" fill="#ffd3a8"/>
  <path d="M32 32 L48.9 22.2 A19.5 19.5 0 0 1 48.9 41.8 Z" fill="#fff8f0"/>
  <path d="M32 32 L48.9 41.8 A19.5 19.5 0 0 1 32 51.5 Z" fill="#ffd3a8"/>
  <path d="M32 32 L32 51.5 A19.5 19.5 0 0 1 15.1 41.8 Z" fill="#fff8f0"/>
  <path d="M32 32 L15.1 41.8 A19.5 19.5 0 0 1 15.1 22.2 Z" fill="#ffd3a8"/>
  <path d="M32 32 L15.1 22.2 A19.5 19.5 0 0 1 32 12.5 Z" fill="#fff8f0"/>
  <path d="M32 26 L27.5 7 L36.5 7 Z" fill="#7a3b12"/>
  <circle cx="32" cy="32" r="4.2" fill="#fff"/>
  <circle cx="32" cy="32" r="1.8" fill="#ff6b35"/>
</svg>
"""
    (OUT / "favicon.svg").write_text(svg, encoding="utf-8")

    for name in ("icon-192.png", "icon-512.png", "maskable-512.png", "favicon.svg"):
        p = OUT / name
        print(f"{p.name}: {p.stat().st_size} bytes")


if __name__ == "__main__":
    main()
