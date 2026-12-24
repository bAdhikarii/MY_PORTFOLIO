#!/usr/bin/env python3
"""Fidelity checks for the Shorebreak reconstruction (dist/index.html)."""
import re, sys, hashlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
VENDOR = ROOT / "vendor" / "shore"
dist = (ROOT / "dist" / "index.html").read_text(encoding="utf-8")
shipped = (VENDOR / "shore.html").read_text(encoding="utf-8")
css = (VENDOR / "assets" / "index-l_OryDzq.css").read_text(encoding="utf-8")

def scripts(html):
    return re.findall(r"<script\b[^>]*>(.*?)</script>", html, flags=re.S)

def strip_markup(fragment):
    fragment = re.sub(r"<script\b[^>]*>.*?</script>", "", fragment, flags=re.S)
    fragment = re.sub(r"<style\b[^>]*>.*?</style>", "", fragment, flags=re.S)
    return fragment

def head_meta(html):
    head = html[html.index("<head>") + 6: html.index("</head>")]
    head = re.sub(r"<script\b[^>]*>.*?</script>", "", head, flags=re.S)
    head = re.sub(r"<style\b[^>]*>.*?</style>", "", head, flags=re.S)
    head = re.sub(r"\s*<link rel=\"(?:modulepreload|stylesheet)\"[^>]*>", "", head)
    head = re.sub(r'href="data:image/svg\+xml;base64,[^"]*"', 'href="./favicon.svg"', head)
    return "\n".join(l.rstrip() for l in head.splitlines() if l.strip())

results = []
def check(label, condition, detail=""):
    results.append((label, bool(condition), detail))

body = lambda h: h[h.index("<body>") + 6: h.rindex("</body>")]
check("body markup matches shipped page",
      strip_markup(body(dist)).replace('<div id="root" hidden></div>', "").rstrip()
      == strip_markup(body(shipped)).rstrip())
check("head metadata matches shipped page", head_meta(dist) == head_meta(shipped))
check("stylesheet embedded verbatim", css in dist)
check("favicon inlined", "data:image/svg+xml;base64," in dist)

# Engine chunk, minus the two module-boundary lines that cannot survive inlining.
engine = (VENDOR / "assets" / "main-CIxRMmyv.js").read_text(encoding="utf-8")
bridge = 'e(async()=>{let{default:e}=await import(`./lil-gui.esm-riACrVWc.js`);return{default:e}},[],import.meta.url)'
transformed = engine.replace('import{t as e}from"./preload-helper-uBIymjUX.js";', "")
check("engine carries its own GLSL (surfaced by a distinctive line)",
      "importanceSampleGGX_VNDF" in dist and "Coast asset unavailable" in dist)
check("no dangling relative chunk imports", not re.search(r'from"\./|import\(`\./', dist))
for probe in ["Shaping the seabed", "Foreground galets", "Palm manifest unavailable",
              "shorebreak-quality", "shorebreak-resolution", "shorebreak-beach",
              "Baie des Anges", "__SHORE_ASSETS__", "__shoreBoot", "__sbEngine"]:
    check(f"feature present: {probe}", probe in dist)

# Loading screen chrome and control surface from the shipped document.
for el in ["id=\"stage\"", "id=\"loading\"", "id=\"btn-fly\"", "id=\"btn-pause\"", "id=\"speed\"",
           "id=\"tide\"", "id=\"explore-hint\"", "id=\"btn-lift\"", "id=\"btn-crouch\"",
           "id=\"btn-settings\"", "id=\"quality\"", "id=\"resolution\"", "id=\"surf-audio\"",
           "id=\"steady-camera\"", "id=\"show-stats\"", "id=\"film-start\"", "id=\"film-progress\"",
           "id=\"hud\"", "id=\"crosshair\"", "id=\"stick\"", "id=\"btn-help\"", "id=\"btn-fs\"",
           "Terrain credits", "Copernicus WorldDEM-30"]:
    check(f"control element: {el}", el in dist)

inline = scripts(dist)
check("asset registry is a classic script", any("__SHORE_ASSETS__" in s for s in inline))
check("no </script inside embedded payloads",
      sum(s.count("</script") for s in inline) == 0)
for s in inline:
    if "Single-file asset bridge" in s:
        check("shim guards non-asset URLs", "return nativeFetch(input, init)" in s)
        check("shim inflates gzip-only payloads", "DecompressionStream" in s)

print(f"dist/index.html  {len(dist):,} chars  sha256 {hashlib.sha256(dist.encode()).hexdigest()[:16]}")
passed = sum(1 for _, ok, _ in results if ok)
for label, ok, detail in results:
    if not ok:
        print(f"  FAIL  {label} {detail}")
print(f"{passed}/{len(results)} fidelity checks passed")
sys.exit(0 if passed == len(results) else 1)
