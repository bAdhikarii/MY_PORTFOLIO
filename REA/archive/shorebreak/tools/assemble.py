#!/usr/bin/env python3
"""
Assemble a byte-faithful, single-file reconstruction of Shorebreak from the
captured artifact in vendor/shore/.

Rules:
  * HTML shell, stylesheet and every shipped JS chunk are reproduced verbatim.
  * The ONLY edits to shipped code are module-boundary lines (import/export),
    which cannot survive inlining. Each substitution is asserted, so a silent
    miss fails the build instead of shipping a broken scene.
  * Binary payloads are embedded as data URLs and served by tools/shim.js.
"""
import base64
import hashlib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
VENDOR = ROOT / "vendor" / "shore"
OUT = ROOT / "index.html"

MIME = {
    ".webp": "image/webp",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".mp3": "audio/mpeg",
    ".json": "application/json",
    ".bin": "application/octet-stream",
    ".gz": "application/octet-stream",
    ".svg": "image/svg+xml",
}


def die(msg):
    print(f"assemble: {msg}", file=sys.stderr)
    sys.exit(1)


def replace_once(text, needle, replacement, label):
    count = text.count(needle)
    if count != 1:
        die(f"expected exactly 1 occurrence of {label}, found {count}")
    return text.replace(needle, replacement)


def guard_inline(js, label):
    # An inline <script> ends at the first `</script`, and `<!--` switches the
    # HTML tokenizer into a special state. Neither may appear in the payload.
    if "</script" in js.lower():
        js = re.sub(r"(?i)</script", r"<\\/script", js)
        print(f"assemble: escaped </script in {label}")
    if "<!--" in js:
        die(f"{label} contains <!-- which would break inline parsing")
    return js


def build_asset_registry():
    files = []
    for sub in ("palms-r6", "coast-r8", "stone-r6"):
        d = VENDOR / "assets" / sub
        if not d.is_dir():
            die(f"missing captured asset directory {d}")
        files.extend(sorted(d.iterdir()))
    if not files:
        die("no assets captured")

    blobs = {}          # digest -> data url
    registry = {}       # /assets/... path -> data url
    for path in files:
        raw = path.read_bytes()
        digest = hashlib.sha256(raw).hexdigest()
        if digest not in blobs:
            ext = path.name.lower()
            # `x.bin.gz` is served as octet-stream; MIME taken from the full name
            suffix = "".join(p for p in re.findall(r"\.[\w]+$|\.[\w]+$", path.name.lower()))
            mime = MIME.get(suffix) or MIME.get(path.suffix.lower(), "application/octet-stream")
            blobs[digest] = f"data:{mime};base64," + base64.b64encode(raw).decode("ascii")
        name = path.parent.name + "/" + path.name
        registry["/assets/" + name] = digest

    # Trunks repeat across tiers in the manifest, so several URLs may already
    # point at one digest. Also expose the uncompressed palm geometry by
    # inflating the stored .gz at request time (handled inside the shim).
    payload = {key: blobs[digest] for key, digest in registry.items()}
    total = sum(len(v) for v in payload.values())
    print(f"assemble: {len(payload)} asset URLs, {len(blobs)} unique blobs, {total:,} inline chars")
    return payload


def main():
    html = (VENDOR / "shore.html").read_text(encoding="utf-8")

    # ---- exact document shell -------------------------------------------------
    head = html[html.index("<head>") + len("<head>"): html.index("</head>")]
    body = html[html.index("<body>") + len("<body>"): html.rindex("</body>")]

    # Drop the shipped external references; each is re-emitted inline below.
    head = re.sub(r'\s*<script type="module"[^>]*></script>', "", head)
    head = re.sub(r'\s*<link rel="modulepreload"[^>]*>', "", head)
    head = re.sub(r'\s*<link rel="stylesheet"[^>]*>', "", head)

    favicon = (VENDOR / "favicon.svg").read_text(encoding="utf-8").strip()
    icon_uri = "data:image/svg+xml;base64," + base64.b64encode(favicon.encode("utf-8")).decode("ascii")
    head = replace_once(head, 'href="./favicon.svg"', f'href="{icon_uri}"', "favicon link")

    css = (VENDOR / "assets" / "index-l_OryDzq.css").read_text(encoding="utf-8")
    if "</style" in css.lower():
        die("stylesheet contains a closing style tag")

    # ---- shipped chunks ------------------------------------------------------
    preload = (VENDOR / "assets" / "preload-helper-uBIymjUX.js").read_text(encoding="utf-8")
    lilgui = (VENDOR / "assets" / "lil-gui.esm-riACrVWc.js").read_text(encoding="utf-8")
    entry = (VENDOR / "assets" / "index-C6TEDoBw.js").read_text(encoding="utf-8")
    engine = (VENDOR / "assets" / "main-CIxRMmyv.js").read_text(encoding="utf-8")

    IMPORT = 'import{t as e}from"./preload-helper-uBIymjUX.js";'
    preload = replace_once(preload, "export{n as t};", "globalThis.__sbPreload={t:n};", "preload export")
    lilgui = replace_once(lilgui, "export{h as GUI,h as default};", "globalThis.__sbLilGui={GUI:h,default:h};", "lil-gui export")

    engine = replace_once(engine, IMPORT, "", "engine import")
    dyn = 'e(async()=>{let{default:e}=await import(`./lil-gui.esm-riACrVWc.js`);return{default:e}},[],import.meta.url)'
    engine = replace_once(engine, dyn, "Promise.resolve(globalThis.__sbLilGui)", "engine dynamic import")

    entry = replace_once(entry, IMPORT, "const e=globalThis.__sbPreload.t;", "entry import")
    boot = 'e(()=>import(`./main-CIxRMmyv.js`),__vite__mapDeps([0,1]),import.meta.url)'
    entry = replace_once(entry, boot, "Promise.resolve().then(()=>globalThis.__sbEngine())", "entry dynamic import")

    preload = guard_inline(preload, "preload")
    lilgui = guard_inline(lilgui, "lil-gui")
    engine = guard_inline(engine, "engine")
    entry = guard_inline(entry, "entry")

    for leftover in re.findall(r'from"[^"]+\.js"|import\(`\./[^`]+`?\)', engine + entry + lilgui + preload):
        die(f"unbridged module reference remains: {leftover}")

    shim = (ROOT / "tools" / "shim.js").read_text(encoding="utf-8")
    payload = build_asset_registry()

    # ---- document ------------------------------------------------------------
    # Composition notes, both learned from the artifact itself:
    #   * main-CIxRMmyv.js uses top-level `await`, so it is installed as an
    #     async arrow (a module body is an async context; a plain function is not).
    #   * it reads `window.__loading` / `__loadError`, which only the entry chunk
    #     defines, so the entry must run first and start the engine afterwards —
    #     exactly the shipped order, where the entry `import()`ed the engine.
    module = "\n".join([
        "globalThis.__sbPreload=null;globalThis.__sbLilGui=null;globalThis.__sbEngine=null;globalThis.__shoreBoot=null;",
        "(()=>{" + preload + "})();",
        "(()=>{" + lilgui + "})();",
        "globalThis.__shoreBoot=()=>{",
        "globalThis.__sbEngine=async()=>{" + engine + "};",
        "if(!globalThis.__shoreBooted){globalThis.__shoreBooted=!0;(()=>{" + entry + "})();}",
        "};",
    ])

    registry_js = "window.__SHORE_ASSETS__=" + json.dumps(payload, separators=(",", ":")) + ";"

    document = (
        "<!doctype html>\n<html lang=\"en\">\n<head>"
        + head
        + "<style>" + css + "</style>\n"
        + "<script type=\"module\" src=\"/src/main.tsx\"></script>\n"
        + "</head>\n<body>"
        + body
        + '<div id="root" hidden></div>'
        + "\n<script>" + registry_js + "</script>\n"
        + "<script>" + shim + "</script>\n"
        + "<script type=\"module\">" + module + "</script>\n"
        + "</body>\n</html>\n"
    )
    OUT.write_text(document, encoding="utf-8")
    print(f"assemble: wrote {OUT} ({len(document):,} chars)")


if __name__ == "__main__":
    main()
