"""Genera los iconos PWA de Pure Life Scanner (Pillow).

Uso: python scripts/make_icons.py   (desde la raíz del proyecto)
Salida: public/icons/*.png y src/app/icon.png
"""

from __future__ import annotations

import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "icons"
OUT.mkdir(parents=True, exist_ok=True)

S = 1024
BG = (14, 17, 19, 255)
BOTANICAL = (61, 214, 140)
BOTANICAL_DARK = (26, 161, 111)
CYAN = (56, 211, 232)


def bezier(p0, p1, p2, p3, steps=48):
    pts = []
    for i in range(steps + 1):
        t = i / steps
        mt = 1 - t
        x = mt**3 * p0[0] + 3 * mt**2 * t * p1[0] + 3 * mt * t**2 * p2[0] + t**3 * p3[0]
        y = mt**3 * p0[1] + 3 * mt**2 * t * p1[1] + 3 * mt * t**2 * p2[1] + t**3 * p3[1]
        pts.append((x, y))
    return pts


def leaf_polygon():
    base = (512, 790)
    tip = (512, 230)
    left = bezier(base, (250, 640), (290, 360), tip)
    right = bezier(tip, (734, 360), (774, 640), base)
    return left + right[1:]


def background() -> Image.Image:
    bg = Image.new("RGBA", (S, S), BG)

    glow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse((330 - 400, 300 - 400, 330 + 400, 300 + 400), fill=(BOTANICAL[0], BOTANICAL[1], BOTANICAL[2], 95))
    gd.ellipse((760 - 360, 800 - 360, 760 + 360, 800 + 360), fill=(CYAN[0], CYAN[1], CYAN[2], 70))
    glow = glow.filter(ImageFilter.GaussianBlur(170))
    bg = Image.alpha_composite(bg, glow)
    return bg


def leaf_gradient() -> Image.Image:
    grad = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    top_y, bottom_y = 210, 800
    px = grad.load()
    for y in range(S):
        t = max(0.0, min(1.0, (y - top_y) / (bottom_y - top_y)))
        c = tuple(int(round(BOTANICAL[i] + (BOTANICAL_DARK[i] - BOTANICAL[i]) * t)) for i in range(3)) + (255,)
        for x in range(S):
            px[x, y] = c
    return grad


def leaf_layer() -> Image.Image:
    layer = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    poly = leaf_polygon()

    # Máscara de la hoja
    mask = Image.new("L", (S, S), 0)
    md = ImageDraw.Draw(mask)
    md.polygon(poly, fill=255)

    leaf = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    leaf.paste(leaf_gradient(), (0, 0), mask)

    # Nervios y nervadura central
    veins = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    vd = ImageDraw.Draw(veins)
    vein_color = (10, 38, 27, 150)
    vd.line([(512, 770), (512, 268)], fill=vein_color, width=13)
    for y, dx, dy in [(650, 120, -100), (570, 132, -108), (490, 112, -96), (410, 78, -74), (334, 44, -44)]:
        vd.line([(512, y), (512 - dx, y + dy)], fill=vein_color, width=9)
        vd.line([(512, y), (512 + dx, y + dy)], fill=vein_color, width=9)

    # Recorta los nervios a la hoja
    veins.putalpha(Image.composite(veins.getchannel("A"), Image.new("L", (S, S), 0), mask))
    leaf = Image.alpha_composite(leaf, veins)

    layer = Image.alpha_composite(layer, leaf)
    return layer.rotate(-20, resample=Image.Resampling.BICUBIC, center=(512, 512))


def scan_line_layer() -> Image.Image:
    layer = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    y = 566
    x0, x1 = 212, 812
    # Línea principal con extremos redondeados
    d.line([(x0, y), (x1, y)], fill=CYAN + (255,), width=18)
    d.ellipse((x0 - 9, y - 9, x0 + 9, y + 9), fill=CYAN + (255,))
    d.ellipse((x1 - 9, y - 9, x1 + 9, y + 9), fill=CYAN + (255,))
    # Punto de escaneo central
    d.ellipse((512 - 22, y - 22, 512 + 22, y + 22), fill=(242, 245, 241, 255))
    d.ellipse((512 - 10, y - 10, 512 + 10, y + 10), fill=CYAN + (255,))
    return layer


def build_content() -> Image.Image:
    content = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    content = Image.alpha_composite(content, leaf_layer())
    line = scan_line_layer()
    # Glow de la línea
    glow = line.filter(ImageFilter.GaussianBlur(18))
    glow_arr = glow.split()
    glow = Image.merge("RGBA", (glow_arr[0], glow_arr[1], glow_arr[2], glow_arr[3].point(lambda a: int(a * 0.75))))
    content = Image.alpha_composite(content, glow)
    content = Image.alpha_composite(content, line)
    return content


def scaled(content: Image.Image, factor: float) -> Image.Image:
    if abs(factor - 1.0) < 1e-6:
        return content
    size = int(round(S * factor))
    small = content.resize((size, size), Image.Resampling.LANCZOS)
    out = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    offset = (S - size) // 2
    out.alpha_composite(small, (offset, offset))
    return out


def rounded_mask(radius: int) -> Image.Image:
    mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, S - 1, S - 1), radius=radius, fill=255)
    return mask


def make_icon(content: Image.Image, *, scale: float, rounded_radius: int | None) -> Image.Image:
    icon = background()
    icon = Image.alpha_composite(icon, scaled(content, scale))
    if rounded_radius is not None:
        r, g, b, a = icon.split()
        a = Image.composite(a, Image.new("L", (S, S), 0), rounded_mask(rounded_radius))
        icon = Image.merge("RGBA", (r, g, b, a))
    return icon


def main() -> None:
    content = build_content()

    any_icon = make_icon(content, scale=1.0, rounded_radius=220)
    any_icon.resize((512, 512), Image.Resampling.LANCZOS).save(OUT / "icon-512.png", optimize=True)
    any_icon.resize((192, 192), Image.Resampling.LANCZOS).save(OUT / "icon-192.png", optimize=True)
    any_icon.resize((64, 64), Image.Resampling.LANCZOS).save(ROOT / "src" / "app" / "icon.png", optimize=True)

    maskable = make_icon(content, scale=0.66, rounded_radius=None)
    maskable.resize((512, 512), Image.Resampling.LANCZOS).save(OUT / "icon-maskable-512.png", optimize=True)

    apple = make_icon(content, scale=0.78, rounded_radius=None)
    apple.resize((180, 180), Image.Resampling.LANCZOS).save(OUT / "apple-touch-icon.png", optimize=True)

    print("Icons written to", OUT)


if __name__ == "__main__":
    main()
