"""Generate PWA icons for 今天吃什么 (run once; output committed under public/icons).

马卡龙配色版：底色树莓粉，扇区用树莓 / 蜜桃 / 柠檬 / 薄荷 / 海盐 / 香芋六色，
指针与中心轴用深墨色 —— 浅色图标在深色任务栏/主屏上也能看清轮廓。
"""
from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "public" / "icons"
OUT.mkdir(parents=True, exist_ok=True)

BERRY = (249, 185, 200, 255)      # #f9b9c8
BERRY_DEEP = (201, 62, 96, 255)   # #c93e60
PEACH = (255, 211, 182, 255)      # #ffd3b6
LEMON = (255, 234, 167, 255)      # #ffeaa7
MINT = (184, 230, 206, 255)       # #b8e6ce
SKY = (195, 224, 247, 255)        # #c3e0f7
TARO = (220, 208, 245, 255)       # #dcd0f5
CREAM = (255, 249, 245, 255)      # #fff9f5
DARK = (142, 47, 70, 255)         # #8e2f46
WHITE = (255, 255, 255, 255)

SS = 4  # supersampling factor
SECTOR_COLORS = [BERRY, MINT, PEACH, SKY, LEMON, TARO]


def draw_wheel(size: int, content_ratio: float) -> Image.Image:
    big = size * SS
    img = Image.new("RGBA", (big, big), WHITE)
    d = ImageDraw.Draw(img)
    c = big / 2

    # 圆角底：树莓粉渐变（Pillow 没有渐变，用两条叠加的弧模拟上浅下深）
    d.rounded_rectangle([0, 0, big, big], radius=big * 0.22, fill=BERRY)
    d.rounded_rectangle([0, big * 0.45, big, big], radius=big * 0.22, fill=BERRY)

    rim_r = big * content_ratio
    d.ellipse([c - rim_r, c - rim_r, c + rim_r, c + rim_r], fill=WHITE)
    wheel_r = rim_r * 0.84

    n = len(SECTOR_COLORS)
    start = -90.0
    for i in range(n):
        a0 = start + i * 360.0 / n
        a1 = start + (i + 1) * 360.0 / n
        d.pieslice(
            [c - wheel_r, c - wheel_r, c + wheel_r, c + wheel_r],
            a0,
            a1,
            fill=SECTOR_COLORS[i],
            outline=WHITE,
            width=max(2, int(big * 0.006)),
        )

    # 顶部指针：深莓色，指向轮盘
    tip_y = c - wheel_r * 0.62
    base_y = c - rim_r * 1.04
    half = rim_r * 0.15
    d.polygon([(c, tip_y), (c - half, base_y), (c + half, base_y)], fill=DARK)

    # 中心轴
    hub_r = wheel_r * 0.2
    d.ellipse([c - hub_r, c - hub_r, c + hub_r, c + hub_r], fill=WHITE)
    ring = max(2, int(big * 0.008))
    d.ellipse(
        [c - hub_r, c - hub_r, c + hub_r, c + hub_r],
        outline=BERRY_DEEP,
        width=ring,
    )
    inner_hub = hub_r * 0.42
    d.ellipse(
        [c - inner_hub, c - inner_hub, c + inner_hub, c + inner_hub],
        fill=BERRY_DEEP,
    )

    return img.resize((size, size), Image.LANCZOS)


def main() -> None:
    draw_wheel(192, 0.40).save(OUT / "icon-192.png")
    draw_wheel(512, 0.40).save(OUT / "icon-512.png")
    # maskable: 内容压进 80% 安全区（半径约 30%）
    draw_wheel(512, 0.30).save(OUT / "maskable-512.png")

    svg = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="14" fill="#f9b9c8"/>
  <circle cx="32" cy="32" r="21" fill="#fff"/>
  <path d="M32 32 L32 12.5 A19.5 19.5 0 0 1 48.9 22.2 Z" fill="#b8e6ce"/>
  <path d="M32 32 L48.9 22.2 A19.5 19.5 0 0 1 48.9 41.8 Z" fill="#ffd3b6"/>
  <path d="M32 32 L48.9 41.8 A19.5 19.5 0 0 1 32 51.5 Z" fill="#c3e0f7"/>
  <path d="M32 32 L32 51.5 A19.5 19.5 0 0 1 15.1 41.8 Z" fill="#ffeaa7"/>
  <path d="M32 32 L15.1 41.8 A19.5 19.5 0 0 1 15.1 22.2 Z" fill="#dcd0f5"/>
  <path d="M32 32 L15.1 22.2 A19.5 19.5 0 0 1 32 12.5 Z" fill="#f9b9c8"/>
  <path d="M32 26 L27.5 7 L36.5 7 Z" fill="#8e2f46"/>
  <circle cx="32" cy="32" r="4.2" fill="#fff" stroke="#c93e60" stroke-width="1.4"/>
  <circle cx="32" cy="32" r="1.7" fill="#c93e60"/>
</svg>
"""
    (OUT / "favicon.svg").write_text(svg, encoding="utf-8")

    for name in ("icon-192.png", "icon-512.png", "maskable-512.png", "favicon.svg"):
        p = OUT / name
        print(f"{p.name}: {p.stat().st_size} bytes")


if __name__ == "__main__":
    main()
