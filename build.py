"""IRRRL Desk: build one self-contained HTML file from src/.

Usage: python build.py [--out dist/IRRRL-Desk.html]

Inlines every <script src> and <link rel="stylesheet"> of src/index.html. The result opens from a file
or any static host with nothing installed, and sends nothing anywhere.
"""
from __future__ import annotations

import argparse
import datetime as dt
import os
import re
import subprocess

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "src")


def read(path):
    with open(path, encoding="utf-8") as fh:
        return fh.read()


def version():
    try:
        sha = subprocess.check_output(["git", "rev-parse", "--short", "HEAD"], cwd=HERE, stderr=subprocess.DEVNULL).decode().strip()
    except Exception:
        sha = "nogit"
    return f"{dt.date.today().isoformat()} {sha}"


def build(out):
    html = read(os.path.join(SRC, "index.html"))
    html = re.sub(r'<link rel="stylesheet" href="([^"]+)">', lambda m: "<style>\n" + read(os.path.join(SRC, m.group(1))) + "\n</style>", html)
    html = re.sub(r'<script src="([^"]+)"></script>', lambda m: "<script>\n" + read(os.path.join(SRC, m.group(1))).replace("</script", "<\\/script") + "\n</script>", html)
    html = html.replace("</footer>", f" Build {version()}.</footer>")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "w", encoding="utf-8", newline="\n") as fh:
        fh.write(html)
    print(f"built {os.path.relpath(out, HERE)} ({os.path.getsize(out) // 1024} KB)")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=os.path.join(HERE, "dist", "IRRRL-Desk.html"))
    build(ap.parse_args().out)
