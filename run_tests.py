"""IRRRL Desk: run the whole suite.

  python run_tests.py

1. node test/run.js --json      calc goldens (VA's own examples and every boundary), engine scenarios,
                                citations, write-up and paste-back rendered in Node
   node test/import-test.js     Encompass import: UCD (MISMO 3.3) file and pasted tables, preview, apply
2. python test/parity.py        the Python mirror agrees with the goldens and with the JavaScript
3. python build.py              the single-file build, dist/IRRRL-Desk.html
4. node test/ui-check.js        headless Chromium: smoke, samples, every field moves a result, every
                                button works, the write-up prints (skipped if Playwright is absent)
"""
from __future__ import annotations

import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
FAILS = []


def step(title, cmd, env=None, optional=False):
    print(f"\n== {title}")
    r = subprocess.run(cmd, cwd=HERE, text=True, capture_output=True, env=env)
    out = ((r.stdout or "") + (r.stderr or "")).strip()
    print(out)
    if r.returncode != 0:
        if optional and "Cannot find module 'playwright'" in out:
            print("(skipped: Playwright is not installed)")
            return
        FAILS.append(title)


step("engine goldens", ["node", "test/run.js", "--json"])
step("importer", ["node", "test/import-test.js"])
step("python parity", [sys.executable, "-I", "test/parity.py"])
step("build", [sys.executable, "build.py"])
env = dict(os.environ)
try:
    env["NODE_PATH"] = subprocess.check_output(["npm", "root", "-g"], text=True, shell=os.name == "nt").strip()
except Exception:
    pass
step("screen checks", ["node", "test/ui-check.js"], env=env, optional=True)

print("\n" + ("ALL GREEN" if not FAILS else "FAILED: " + ", ".join(FAILS)))
sys.exit(1 if FAILS else 0)
