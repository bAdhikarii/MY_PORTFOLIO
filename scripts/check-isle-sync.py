#!/usr/bin/env python3
"""Verify the isle assembly is in sync (optimize.md Round 5, F1/F2).

Hashes the three generated/source files, runs the assembler
(scripts/build-isle.py), hashes again — twice. Fails (exit 1) if the
assembler changed anything (stale bundle.js/index.html commit those)
or if a second run still changes files (non-idempotent assembly).
Also syntax-checks bundle.js with node when available, and reports
file sizes against soft budgets.

Run from the repo root:  python3 scripts/check-isle-sync.py
"""
import hashlib
import pathlib
import shutil
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
FILES = [ROOT / "src" / "isle" / "app.txt", ROOT / "src" / "isle" / "bundle.js", ROOT / "index.html"]
BUDGETS_KB = {
    ROOT / "src" / "isle" / "app.txt": 1040,
    ROOT / "src" / "isle" / "bundle.js": 1062,  # +2 KB for the 2026-12-24 prefetch/water overlap pass
    ROOT / "index.html": 1074,  # +2 KB (2026-12-24 P0) +2 KB (character prefetch/decompress/decode pass)
}


def hashes() -> dict:
    return {p: hashlib.sha256(p.read_bytes()).hexdigest() for p in FILES}


def assemble() -> None:
    r = subprocess.run([sys.executable, str(ROOT / "scripts" / "build-isle.py")], capture_output=True, text=True)
    print(r.stdout.strip())
    if r.returncode != 0:
        print(r.stderr, file=sys.stderr)
        sys.exit(1)


def main() -> None:
    before = hashes()
    assemble()
    mid = hashes()
    assemble()
    after = hashes()

    ok = True
    for p in FILES:
        kb = p.stat().st_size / 1024
        flag = "OVER BUDGET" if kb > BUDGETS_KB[p] else "ok"
        if kb > BUDGETS_KB[p]:
            ok = False
        print(f"{p.relative_to(ROOT)}: {kb:.0f} KB (budget {BUDGETS_KB[p]} KB) {flag}")
        if before[p] != mid[p]:
            ok = False
            print(f"  DRIFT: {p.relative_to(ROOT)} was stale — assembler regenerated it; commit the result.")
        if mid[p] != after[p]:
            ok = False
            print(f"  NOT IDEMPOTENT: {p.relative_to(ROOT)} still changes on re-assembly.")

    node = shutil.which("node")
    if node:
        r = subprocess.run([node, "--check", str(ROOT / "src" / "isle" / "bundle.js")], capture_output=True, text=True)
        if r.returncode != 0:
            ok = False
            print("node --check FAILED for bundle.js:\n" + r.stderr)
        else:
            print("node --check bundle.js: ok")
    else:
        print("node not found — skipped bundle.js syntax check")

    if not ok:
        sys.exit(1)
    print("isle assembly in sync (ok)")


if __name__ == "__main__":
    main()
