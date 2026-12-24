#!/usr/bin/env python3
"""Build pipeline for the isle garden.

1. Splice src/isle/second-island.js, character.js, boating.js, trim.js, nature.js, life.js, roro.js and play.js into src/isle/app.txt between the
   "companion island" comment and the bridge comment (verbatim replace).
2. Wrap app.txt as a JSON-escaped string inside the bootstrap IIFE
   (canvas/notice injection + script textContent) -> src/isle/bundle.js.
3. Assemble the root index.html from head.html (style.css inlined,
   Vite module entry kept) + body.html + bundle.js.

Run from the repo root:  python3 scripts/build-isle.py
"""
import json
import pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
ISLE = ROOT / "src" / "isle"

START_MARKER = "// The companion island uses the same meshes, shader attributes and procedural\n"
END_MARKER = "// A timber soribashi links the two shores."


def main() -> None:
    app = (ISLE / "app.txt").read_text(encoding="utf-8")
    si = (ISLE / "second-island.js").read_text(encoding="utf-8")
    ch = (ISLE / "character.js").read_text(encoding="utf-8")

    tr = (ISLE / "trim.js").read_text(encoding="utf-8")

    bo = (ISLE / "boating.js").read_text(encoding="utf-8")
    na = (ISLE / "nature.js").read_text(encoding="utf-8")
    li = (ISLE / "life.js").read_text(encoding="utf-8")

    ro = (ISLE / "roro.js").read_text(encoding="utf-8")
    pl = (ISLE / "play.js").read_text(encoding="utf-8")

    i = app.index(START_MARKER) + len(START_MARKER)
    j = app.index(END_MARKER, i)
    app = app[:i] + si + "\n" + ch + "\n" + bo + "\n" + tr + "\n" + na + "\n" + li + "\n" + ro + "\n" + pl + "\n" + app[j:]
    (ISLE / "app.txt").write_text(app, encoding="utf-8")

    body = (ISLE / "body.html").read_text(encoding="utf-8")
    inner = body.split("<body>", 1)[1].strip("\n")
    esc = lambda s: json.dumps(s, ensure_ascii=True)  # noqa: E731
    bundle = (
        "(function(){var r=document.getElementById('root');if(r)r.innerHTML="
        + esc(inner)
        + ";var a="
        + esc(app)
        # Paint the #loading screen first: the synchronous scene build
        # starts only after its picture has loaded (see head.html) and
        # the browser has presented one frame.
        + ";window.__islePrefetch=new Map();window.__isleDogPicture=null;['assets/visitor.bin','assets/dog.bin','assets/dog.jpg'].forEach(function(u){try{var p=fetch(u).then(function(r){if(!r.ok)throw new Error(u+' '+r.status);return r.arrayBuffer();}).then(function(b){var m=new Uint8Array(b,0,2);return m[0]===31&&m[1]===139&&window.DecompressionStream?new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer():b;});p.catch(function(){});window.__islePrefetch.set(u,p);if(u.slice(-3)==='jpg'&&typeof createImageBitmap==='function'){window.__isleDogPicture=p.then(function(b){return createImageBitmap(new Blob([b],{type:'image/jpeg'}));});window.__isleDogPicture.catch(function(){});}}catch(e){}});function go(){var s=document.createElement('script');s.textContent=a;"
        "document.body.appendChild(s);s.remove();}"
        "(window.__still||Promise.resolve()).then(function(){"
        "requestAnimationFrame(function(){setTimeout(go,0);});});})();\n"
    )
    (ISLE / "bundle.js").write_text(bundle, encoding="utf-8")

    head = (ISLE / "head.html").read_text(encoding="utf-8")
    css = (ISLE / "style.css").read_text(encoding="utf-8")
    html = head.replace(
        "</head>",
        "\n<style>" + css + "</style>\n</head>",
    )
    html += "\n" + body + "<script>\n" + bundle + "</script>\n"
    html += '<div id="root" hidden></div>\n</body></html>\n'
    (ROOT / "index.html").write_text(html, encoding="utf-8")

    print(f"app.txt {len(app)} chars; bundle.js {len(bundle)} chars; index.html {len(html)} chars")


if __name__ == "__main__":
    main()
