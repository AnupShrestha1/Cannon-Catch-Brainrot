"""Builds the trailer from recorded takes (rec.mjs): a title card, gameplay cuts with big captions that pop in, the
game's own sound effects on the beats, the menu's march under it all, and an end card.

Usage: python trailer.py <takesDir> <out.mp4>
(takesDir holds the take folders, e.g. .../takes/landscape; run from the repo root.)
"""
import json, os, shutil, subprocess, sys, tempfile
from bisect import bisect_right
from PIL import Image, ImageDraw, ImageFont

FFMPEG = r"C:\Users\USER\Utilities\ffmpeg.exe"
FPS = 30
W, H = 1920, 1080
FONT = "node_modules/@fontsource/lilita-one/files/lilita-one-latin-400-normal.woff"
COVER = "store/covers/ingame/cover-1920x1080.png"
AUDIO = "public/audio"
INK = (42, 22, 74)
YELLOW = (255, 216, 74)
PINK = (255, 111, 181)
WHITE = (255, 255, 255)

# (kind, ...): ("card", seconds, caption or None) or ("take", name, in, out, caption, colour).
# Sounds: (segment index, seconds into the segment, file, volume).
TIMELINE = [
    ("card", 2.3, None, None),
    ("take", "enter", 0.25, 2.35, "HOP IN!", YELLOW),
    ("take", "launch", 0.35, 3.35, "BLAST OFF!", PINK),
    ("take", "climb", 0.3, 3.4, "CATCH GEMS!", YELLOW),
    ("take", "high", 0.0, 4.5, "FLY TO SPACE!", WHITE),
    ("take", "chute", 2.0, 5.5, "OPEN YOUR PARACHUTE!", YELLOW),
    ("take", "pull", 0.25, 2.65, "PULL BRAINROTS!", PINK),
    ("take", "pull", 6.6, 8.5, None, None),
    ("take", "merge", 0.2, 3.2, "MERGE THEM UP!", YELLOW),
    ("take", "showcase", 0.1, 3.3, "EARN COINS!", YELLOW),
    ("take", "rebirth", 0.2, 3.4, "REBIRTH!", PINK),
    ("card", 3.2, "PLAY NOW!", YELLOW),
]
SOUNDS = [
    (0, 0.15, "whoop", 0.7),
    (1, 0.35, "step1", 0.5),
    (1, 1.2, "gulp", 0.8),
    (2, 1.82, "cannonbig", 1.0),
    (2, 1.82, "cannon", 0.7),
    (2, 1.9, "swish2", 0.6),
    (3, 0.9, "glass", 0.5),
    (3, 1.5, "glass", 0.5),
    (3, 2.3, "coins", 0.5),
    (4, 0.2, "swish1", 0.6),
    (4, 3.6, "j_zone", 0.6),
    (5, 1.45, "cloth", 1.0),
    (5, 1.5, "swish1", 0.6),
    (5, 1.9, "confirm", 0.6),
    (6, 0.05, "coins", 0.7),
    (6, 1.3, "phaserup", 0.5),
    (7, 0.0, "j_mythic", 0.9),
    (8, 0.1, "slime", 0.8),
    (8, 1.7, "j_legend", 0.9),
    (9, 0.2, "coins2", 0.7),
    (9, 1.6, "coins", 0.6),
    (10, 0.1, "explosion", 0.8),
    (10, 0.2, "j_rebirth", 0.9),
    (11, 0.1, "j_unlock", 0.8),
]
MUSIC = ("music-menu", 0.55)


def frames_of(take_dir):
    with open(os.path.join(take_dir, "frames.json")) as f:
        return json.load(f)


def pick(frames, t):
    times = [x[1] for x in frames]
    return frames[max(0, bisect_right(times, t) - 1)][0]


def caption_image(text, colour, size=150):
    """The caption as a transparent image: coloured letters in a thick ink outline with a drop shadow."""
    font = ImageFont.truetype(FONT, size)
    stroke = max(8, size // 12)
    x0, y0, x1, y1 = font.getbbox(text, stroke_width=stroke)
    pad = 30
    img = Image.new("RGBA", (x1 - x0 + pad * 2, y1 - y0 + pad * 2 + 14), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    at = (pad - x0, pad - y0)
    d.text((at[0], at[1] + 12), text, font=font, fill=INK + (200,), stroke_width=stroke, stroke_fill=INK + (200,))
    d.text(at, text, font=font, fill=colour, stroke_width=stroke, stroke_fill=INK)
    return img.rotate(3, resample=Image.BICUBIC, expand=True)


def pop_scale(t):
    """Caption pop-in: grows past full size and settles, over a quarter second."""
    if t >= 0.28:
        return 1.0
    if t < 0.16:
        return 0.5 + 0.62 * (t / 0.16)
    return 1.12 - 0.12 * ((t - 0.16) / 0.12)


def place_caption(frame, cap, t, cy):
    s = pop_scale(t)
    w, h = max(1, int(cap.width * s)), max(1, int(cap.height * s))
    c = cap.resize((w, h), Image.BICUBIC)
    frame.paste(c, ((W - w) // 2, int(cy - h / 2)), c)


def main(takes, out):
    cover = Image.open(COVER).convert("RGB").resize((W, H))
    tmp = tempfile.mkdtemp(prefix="trailer-")
    n = 0
    starts = []
    for kind, *rest in TIMELINE:
        starts.append(n / FPS)
        if kind == "card":
            secs, text, colour = rest
            cap = caption_image(text, colour, 170) if text else None
            steps = round(secs * FPS)
            for k in range(steps):
                t = k / FPS
                z = 1.0 + 0.07 * (k / steps)
                cw, ch = int(W / z), int(H / z)
                f = cover.crop(((W - cw) // 2, (H - ch) // 2, (W + cw) // 2, (H + ch) // 2)).resize((W, H), Image.BICUBIC)
                if cap is not None and t > 0.4:
                    place_caption(f, cap, t - 0.4, 960)
                # Fade in the first card, fade out the last.
                if n == k and k < 10:
                    f = Image.blend(Image.new("RGB", (W, H)), f, k / 10)
                if (kind, *rest) == TIMELINE[-1] and steps - k <= 15:
                    f = Image.blend(Image.new("RGB", (W, H)), f, (steps - k) / 15)
                f.save(os.path.join(tmp, f"o{n:05d}.jpg"), quality=93)
                n += 1
        else:
            name, a, b, text, colour = rest
            fr = frames_of(os.path.join(takes, name))
            cap = caption_image(text, colour) if text else None
            steps = round((b - a) * FPS)
            for k in range(steps):
                t = k / FPS
                f = Image.open(os.path.join(takes, name, pick(fr, a + t))).convert("RGB")
                if cap is not None and t > 0.12:
                    place_caption(f, cap, t - 0.12, 175)
                f.save(os.path.join(tmp, f"o{n:05d}.jpg"), quality=93)
                n += 1
    total = n / FPS

    # Sound: the music, faded in and out, with the effects placed on the beats.
    inputs = ["-i", os.path.join(AUDIO, MUSIC[0] + ".mp3")]
    filters = [f"[0:a]atrim=0:{total:.3f},volume={MUSIC[1]},afade=t=in:d=0.6,afade=t=out:st={total - 1.6:.3f}:d=1.6[m]"]
    labels = ["[m]"]
    for i, (seg, at, file, vol) in enumerate(SOUNDS):
        inputs += ["-i", os.path.join(AUDIO, file + ".mp3")]
        ms = int((starts[seg] + at) * 1000)
        filters.append(f"[{i + 1}:a]volume={vol},adelay={ms}|{ms}[s{i}]")
        labels.append(f"[s{i}]")
    k = len(labels)
    filters.append(f"{''.join(labels)}amix=inputs={k}:duration=first:dropout_transition=0,volume={k * 0.9:.2f},alimiter=limit=0.95[a]")
    wav = os.path.join(tmp, "mix.wav")
    subprocess.run([FFMPEG, "-y", "-hide_banner", "-loglevel", "error", *inputs, "-filter_complex", ";".join(filters),
                    "-map", "[a]", "-ac", "2", "-ar", "44100", wav], check=True)

    subprocess.run([FFMPEG, "-y", "-hide_banner", "-loglevel", "error", "-framerate", str(FPS), "-i", os.path.join(tmp, "o%05d.jpg"),
                    "-i", wav, "-c:v", "h264_mf", "-b:v", "12M", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k",
                    "-shortest", "-movflags", "+faststart", out], check=True)
    shutil.rmtree(tmp, ignore_errors=True)
    print(f"{out}: {n} frames, {total:.2f} s; segments start at", [round(s, 2) for s in starts])


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
