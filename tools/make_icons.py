"""Draw the app icons (needs Pillow): python tools/make_icons.py

The mark is a miniature nutrition label: a heavy rule, "DV" set in Archivo
condensed black, and a thinner rule with a short %-bar beneath it.
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
FONT = ROOT / "app" / "fonts" / "archivo.woff2"
OUT = ROOT / "app" / "icons"
INK = (0, 0, 0, 255)
PAPER = (255, 255, 255, 255)


def font(px: int) -> ImageFont.FreeTypeFont:
    f = ImageFont.truetype(str(FONT), px)
    try:
        f.set_variation_by_axes([900, 70])  # weight, width (Archivo axis order)
    except Exception:
        pass
    return f


def draw_mark(img: Image.Image, box: tuple[int, int, int, int], fg, bg=None) -> None:
    x0, y0, x1, y1 = box
    w = x1 - x0
    d = ImageDraw.Draw(img)
    if bg:
        d.rectangle(box, fill=bg)
    pad = w * 0.12
    left, right = x0 + pad, x1 - pad
    top = y0 + w * 0.17
    d.rectangle([left, top, right, top + w * 0.075], fill=fg)  # heavy rule
    f = font(int(w * 0.62))
    text = "DV"
    tb = d.textbbox((0, 0), text, font=f, anchor="ls")
    tw = tb[2] - tb[0]
    baseline = top + w * 0.075 + w * 0.5
    d.text((left + (right - left - tw) / 2 - tb[0], baseline), text, font=f, fill=fg, anchor="ls")
    rule_y = baseline + w * 0.06
    d.rectangle([left, rule_y, right, rule_y + w * 0.028], fill=fg)  # thin rule
    bar_y = rule_y + w * 0.075
    d.rectangle([left, bar_y, left + (right - left) * 0.62, bar_y + w * 0.05], fill=fg)  # %-bar


def square(size: int, inset: float) -> Image.Image:
    img = Image.new("RGBA", (size, size), PAPER)
    m = int(size * inset)
    draw_mark(img, (m, m, size - m, size - m), INK)
    return img


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    big = square(1024, 0.04)
    big.resize((512, 512), Image.LANCZOS).save(OUT / "icon-512.png")
    big.resize((192, 192), Image.LANCZOS).save(OUT / "icon-192.png")
    # Maskable: keep the mark inside the central safe zone (radius 40%).
    square(1024, 0.17).resize((512, 512), Image.LANCZOS).save(OUT / "maskable-512.png")
    # Notification badge: white on transparent.
    badge = Image.new("RGBA", (384, 384), (0, 0, 0, 0))
    draw_mark(badge, (0, 0, 384, 384), (255, 255, 255, 255))
    badge.resize((96, 96), Image.LANCZOS).save(OUT / "badge-96.png")
    print("icons written to", OUT)


if __name__ == "__main__":
    main()
