"""Refresh the service worker's cache list and version stamp.

Run after changing anything in app/ (the deploy workflow runs it too):
    python tools/stamp_sw.py

The app shell is cached under a version derived from a hash of every file, so
installed copies pick up changes on their next launch. The 4 MB food database is
cached separately and only re-downloaded when it changes.
"""
from __future__ import annotations

import hashlib
import json
import re
import sys
from pathlib import Path

APP = Path(__file__).resolve().parent.parent / "app"
SW = APP / "sw.js"
FOODS = "data/foods.json"
SKIP = {"sw.js", FOODS}


def main() -> int:
    files = sorted(
        p.relative_to(APP).as_posix()
        for p in APP.rglob("*")
        if p.is_file() and not p.name.startswith(".")
    )
    shell = [f for f in files if f not in SKIP]
    h = hashlib.sha256()
    for f in shell:
        h.update(f.encode())
        h.update((APP / f).read_bytes())
    version = h.hexdigest()[:12]
    foods_version = hashlib.sha256((APP / FOODS).read_bytes()).hexdigest()[:12]
    assets = ["./"] + shell
    block = (
        "// <stamp>\n"
        f"const VERSION = '{version}';\n"
        f"const FOODS_VERSION = '{foods_version}';\n"
        f"const ASSETS = {json.dumps(assets, indent=2)};\n"
        "// </stamp>"
    )
    text = SW.read_text(encoding="utf-8")
    new, n = re.subn(r"// <stamp>.*?// </stamp>", lambda _: block, text, flags=re.S)
    if n != 1:
        print("stamp markers not found in sw.js", file=sys.stderr)
        return 1
    if new != text:
        SW.write_text(new, encoding="utf-8", newline="\n")
    print(f"sw.js stamped: shell {version}, foods {foods_version}, {len(assets)} assets")
    return 0


if __name__ == "__main__":
    sys.exit(main())
