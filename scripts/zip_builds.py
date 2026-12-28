"""Zips the builds for upload: dist -> store/build/cannon-catch-brainrot-1.0.0.zip (CrazyGames),
dist-poki -> store/build/cannon-catch-brainrot-poki-1.0.0.zip (Poki) and dist-playgama ->
store/build/cannon-catch-brainrot-playgama-1.0.0.zip (Playgama), and dist-y8 ->
store/build/cannon-catch-brainrot-y8-1.0.0.zip (Y8).

Paths inside use forward slashes, as the zip format requires. (Windows PowerShell's Compress-Archive stores
them with backslashes, so a server unpacking on Linux can get files named "assets\index.js" at the top level
instead of an assets folder.) Vercel's link files are never packed.

Usage: python scripts/zip_builds.py
"""
import os
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BUILDS = [
    ('dist', 'cannon-catch-brainrot-1.0.0.zip'),
    ('dist-poki', 'cannon-catch-brainrot-poki-1.0.0.zip'),
    ('dist-playgama', 'cannon-catch-brainrot-playgama-1.0.0.zip'),
    ('dist-y8', 'cannon-catch-brainrot-y8-1.0.0.zip'),
]
SKIP = {'.env.local', '.gitignore', '.vercel'}

out_dir = os.path.join(ROOT, 'store', 'build')
os.makedirs(out_dir, exist_ok=True)
for folder, name in BUILDS:
    src = os.path.join(ROOT, folder)
    if not os.path.isfile(os.path.join(src, 'index.html')):
        raise SystemExit(f'{folder}/index.html missing: run the build first')
    target = os.path.join(out_dir, name)
    count = 0
    with zipfile.ZipFile(target, 'w', zipfile.ZIP_DEFLATED) as z:
        for here, dirs, files in os.walk(src):
            dirs[:] = sorted(d for d in dirs if d not in SKIP)
            for f in sorted(files):
                if f in SKIP:
                    continue
                path = os.path.join(here, f)
                z.write(path, os.path.relpath(path, src).replace(os.sep, '/'))
                count += 1
    print(f'{name}: {count} files, {os.path.getsize(target) // 1024} KB')
