# Finishes a Blender render into a cover: a soft glow on the brightest highlights, then the game's logo.
# Usage: python scripts/cover/compose.py <render.png> <out.png> <width> <height> <layout>
#   layout: left (landscape: logo on the left), top (portrait: logo across the top), corner (square: top left),
#           bottom (two-line logo along the bottom: CANNON CATCH over a big BRAINROT), with "-left" to sit it bottom left,
#           none (no text, for Poki's thumbnail)
# GLOW (env, default 0.35) sets how strong the bloom is; LOGO (default 0.62) the bottom logo's width as a share of w;
# LOGO_Y lifts it to centre at that share of h.
import os
import sys
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageChops

FONT = "node_modules/@fontsource/lilita-one/files/lilita-one-latin-400-normal.woff"
INK = (29, 22, 64)
# Each line: text, light top colour, base colour, darker extrude colour.
LINES = [
    ("CANNON", (255, 233, 138), (255, 194, 26), (196, 120, 0)),
    ("CATCH", (255, 255, 255), (236, 240, 252), (150, 160, 200)),
    ("BRAINROT", (255, 179, 212), (255, 95, 162), (190, 40, 110)),
]


def glow(img: Image.Image) -> Image.Image:
    """Adds a soft bloom from the brightest parts (gems, gold, highlights)."""
    # Only bright and colourful parts glow (gems, gold, the rainbow), not the white clouds or the pale horizon.
    hsv = img.convert("HSV")
    _, sat, val = hsv.split()
    lum = ImageChops.multiply(val.point(lambda v: max(0, v - 190) * 4), sat.point(lambda v: min(255, max(0, v - 90) * 3)))
    bright = Image.composite(img, Image.new("RGB", img.size), lum)
    halo = bright.filter(ImageFilter.GaussianBlur(img.width / 90))
    return ImageChops.add(img, halo.point(lambda v: int(v * float(os.environ.get('GLOW', '0.35')))))


def line_image(text, top, base, deep, size):
    font = ImageFont.truetype(FONT, size)
    stroke = max(4, size // 11)
    depth = max(4, size // 12)
    x0, y0, x1, y1 = font.getbbox(text, stroke_width=stroke)
    w, h = x1 - x0 + stroke * 2, y1 - y0 + depth + stroke * 2
    at = (stroke - x0, stroke - y0)
    img = Image.new("RGBA", (w, h))
    d = ImageDraw.Draw(img)
    # Extruded edge: the letters stepped down in the deep colour, all in ink outline.
    for k in range(depth, 0, -1):
        d.text((at[0], at[1] + k), text, font=font, fill=deep + (255,), stroke_width=stroke, stroke_fill=INK + (255,))
    d.text(at, text, font=font, fill=INK + (255,), stroke_width=stroke, stroke_fill=INK + (255,))
    # Face: a vertical gradient from the light top to the base colour, with a gloss band across the upper part.
    mask = Image.new("L", (w, h))
    ImageDraw.Draw(mask).text(at, text, font=font, fill=255)
    grad = Image.new("RGBA", (w, h))
    gd = ImageDraw.Draw(grad)
    fy0, fy1 = at[1] + y0, at[1] + y1
    for y in range(h):
        t = min(1, max(0, (y - fy0) / max(1, fy1 - fy0)))
        c = tuple(int(top[i] + (base[i] - top[i]) * min(1, t * 1.4)) for i in range(3))
        gd.line([(0, y), (w, y)], fill=c + (255,))
    img.paste(grad, (0, 0), mask)
    return img


def logo(width):
    """The three-line logo, centred lines, about `width` pixels wide, with a soft dark halo and a slight tilt."""
    size = int(width * 0.2)
    lines = [line_image(t, a, b, c, size) for t, a, b, c in LINES]
    scale = width / max(im.width for im in lines)
    lines = [im.resize((int(im.width * scale), int(im.height * scale)), Image.LANCZOS) for im in lines]
    gap = -int(lines[0].height * 0.16)
    W = max(im.width for im in lines)
    H = sum(im.height for im in lines) + gap * (len(lines) - 1)
    pad = int(W * 0.08)
    img = Image.new("RGBA", (W + pad * 2, H + pad * 2))
    y = pad
    for im in lines:
        img.alpha_composite(im, (pad + (W - im.width) // 2, y))
        y += im.height + gap
    shadow = Image.new("RGBA", img.size, INK + (0,))
    shadow.putalpha(img.getchannel("A").filter(ImageFilter.GaussianBlur(pad / 2.2)).point(lambda v: int(v * 0.55)))
    out = Image.alpha_composite(shadow, img)
    return out.rotate(4, resample=Image.BICUBIC, expand=True)


def logo_bottom(width):
    """CANNON CATCH on one line over a big BRAINROT, about `width` pixels wide, with a soft dark halo."""
    size = 200
    top = [line_image(t, a, b, c, size) for t, a, b, c in LINES[:2]]
    word_gap = int(size * 0.12)
    first = Image.new("RGBA", (top[0].width + word_gap + top[1].width, max(im.height for im in top)))
    first.alpha_composite(top[0], (0, 0))
    first.alpha_composite(top[1], (top[0].width + word_gap, 0))
    second = line_image(*LINES[2], int(size * 1.75))
    scale = width / max(first.width, second.width)
    first = first.resize((int(first.width * scale * 0.86), int(first.height * scale * 0.86)), Image.LANCZOS)
    second = second.resize((int(second.width * scale), int(second.height * scale)), Image.LANCZOS)
    gap = -int(first.height * 0.2)
    W = max(first.width, second.width)
    H = first.height + gap + second.height
    pad = int(W * 0.06)
    img = Image.new("RGBA", (W + pad * 2, H + pad * 2))
    img.alpha_composite(first, (pad + (W - first.width) // 2, pad))
    img.alpha_composite(second, (pad + (W - second.width) // 2, pad + first.height + gap))
    shadow = Image.new("RGBA", img.size, INK + (0,))
    shadow.putalpha(img.getchannel("A").filter(ImageFilter.GaussianBlur(pad / 2)).point(lambda v: int(v * 0.6)))
    return Image.alpha_composite(shadow, img)


def main(src, out, w, h, layout):
    img = Image.open(src).convert("RGB")
    if img.size != (w, h):
        img = img.resize((w, h), Image.LANCZOS)
    img = glow(img).convert("RGBA")
    if layout == "left":
        lg = logo(int(w * 0.36))
        img.alpha_composite(lg, (int(w * 0.055), int(h * 0.42 - lg.height / 2)))
    elif layout == "top":
        lg = logo(int(w * 0.8))
        img.alpha_composite(lg, ((w - lg.width) // 2, int(h * 0.045)))
    elif layout.startswith("bottom"):
        lg = logo_bottom(int(w * float(os.environ.get('LOGO', '0.62'))))
        x = int(w * 0.04) if layout.endswith("left") else (w - lg.width) // 2
        y = h - lg.height - int(h * 0.025)
        if os.environ.get("LOGO_Y"):  # centre the logo at this share of the height instead of at the bottom
            y = int(h * float(os.environ["LOGO_Y"])) - lg.height // 2
        img.alpha_composite(lg, (x, y))
    elif layout == "corner":
        lg = logo(int(w * 0.45))
        img.alpha_composite(lg, (int(w * 0.03), int(h * 0.07)))
    img.convert("RGB").save(out)
    print("wrote", out, img.size)


if __name__ == "__main__":
    a = sys.argv[1:]
    main(a[0], a[1], int(a[2]), int(a[3]), a[4])
