"""Cuts recorded takes into one video: each (take, in, out) is resampled to a steady FPS from the frames' recorded
times, the cuts are joined back to back, and the result is encoded as H.264 MP4 with the given ffmpeg.

Usage: python edit.py <takesDir> <out.mp4> <cut list JSON> [fps]
  cut list: [["enter", 0.2, 2.4], ["launch", 0.5, 3.2], ...]  (seconds within each take)
Also: python edit.py <takesDir> --sheet <take> <out.jpg>  (a contact sheet with times, for picking cuts)
"""
import json, os, shutil, subprocess, sys, tempfile
from bisect import bisect_right

FFMPEG = r"C:\Users\USER\Utilities\ffmpeg.exe"


def frames_of(take_dir):
    with open(os.path.join(take_dir, "frames.json")) as f:
        return json.load(f)


def pick(frames, t):
    """The frame shown at time t: the last one captured at or before t."""
    times = [x[1] for x in frames]
    i = max(0, bisect_right(times, t) - 1)
    return frames[i][0]


def sheet(takes, take, out):
    from PIL import Image, ImageDraw
    fr = frames_of(os.path.join(takes, take))
    end = fr[-1][1]
    n = 16
    w, h = 400, 225
    img = Image.new("RGB", (w * 4, h * 4))
    d = ImageDraw.Draw(img)
    for k in range(n):
        t = end * k / (n - 1)
        im = Image.open(os.path.join(takes, take, pick(fr, t))).convert("RGB").resize((w, h))
        x, y = (k % 4) * w, (k // 4) * h
        img.paste(im, (x, y))
        d.rectangle([x, y, x + 64, y + 22], fill=(0, 0, 0))
        d.text((x + 6, y + 5), f"{t:.2f}s", fill=(255, 255, 0))
    img.save(out, quality=85)


def cut(takes, out_mp4, cuts, fps=30):
    tmp = tempfile.mkdtemp(prefix="cut-")
    n = 0
    for take, a, b in cuts:
        fr = frames_of(os.path.join(takes, take))
        steps = round((b - a) * fps)
        for k in range(steps):
            src = os.path.join(takes, take, pick(fr, a + k / fps))
            shutil.copyfile(src, os.path.join(tmp, f"o{n:05d}.jpg"))
            n += 1
    cmd = [FFMPEG, "-y", "-hide_banner", "-loglevel", "error", "-framerate", str(fps), "-i", os.path.join(tmp, "o%05d.jpg"),
           "-c:v", "h264_mf", "-b:v", "10M", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an", out_mp4]
    subprocess.run(cmd, check=True)
    shutil.rmtree(tmp, ignore_errors=True)
    print(f"{out_mp4}: {n} frames, {n / fps:.2f} s")


if __name__ == "__main__":
    takes = sys.argv[1]
    if sys.argv[2] == "--sheet":
        sheet(takes, sys.argv[3], sys.argv[4])
    else:
        cut(takes, sys.argv[2], json.loads(sys.argv[3]), int(sys.argv[4]) if len(sys.argv) > 4 else 30)
