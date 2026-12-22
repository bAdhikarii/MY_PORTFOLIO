#!/usr/bin/env python3
"""Pack the Motionlab studio character into a compact island asset.

Reads the studio GLB (Xbot rig fitted with human appearance layers),
keeps one look, bakes its textures into per-vertex colour (the island is
an untextured, vertex-coloured garden, and the figure is small on screen),
quantises mesh and animation data, and writes a gzip-compressed binary
the page streams in after the first frame:  assets/visitor.bin

Usage (from the repo root):
  node scripts/export-studio-clips.mjs "<studio>" studio-clips.json
  python scripts/build-character.py "<studio>/public/models/StudioHuman-<hash>.glb" studio-clips.json

The second file is optional: the studio's seated clips (sit_down and the
rowing stroke), sampled from the running studio as world-space bone
matrices; they are converted to the same local joint tracks as the GLB clips.

Requires numpy and Pillow (with WebP). Layout of the decompressed file:
  "ISV1" | u32 header length | header JSON (utf-8) | pad to 4 | blobs
Every blob is little-endian and 4-byte aligned; the header lists
[offset, length] pairs relative to the blob section.
"""
import gzip
import io
import json
import pathlib
import struct
import sys

import numpy as np
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "visitor.bin"

# Default studio look (catalog.ts DEFAULT_LOOK): face 0 "Alex", outfit 0
# "Everyday" = windbreaker hoodie + the Knitwear trousers, boots and body.
NODES = [
    "face_0_SK_BodyA_Hispanic_Male_C_06",
    "face_0_SK_BodyA_AndorHair_Black_01",
    "outfit_0_SK_BodyA_Hoodie_WindbreakerBlackWhite_01",
    "outfit_1_Wolf3D_Outfit_Bottom",
    "outfit_1_Wolf3D_Outfit_Footwear",
    "outfit_1_Wolf3D_Body",
]
CLIPS = ["idle", "walk", "agree", "headShake"]
SKIN_TONE = "#d5a17f"       # SKINS[2] "Warm sand"
SKIN_REFERENCE = "#e5c8b0"  # appearance.ts skinReference
FABRIC = "#75816b"          # FABRICS[0] "Sage"

CTYPE = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NCOMP = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


def srgb_to_linear(c):
    c = np.asarray(c, dtype=np.float64)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def hex_linear(h):
    return srgb_to_linear([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])


class GLB:
    def __init__(self, path):
        b = pathlib.Path(path).read_bytes()
        jl = struct.unpack_from("<I", b, 12)[0]
        self.j = json.loads(b[20:20 + jl])
        bl = struct.unpack_from("<I", b, 20 + jl)[0]
        self.bin = b[28 + jl:28 + jl + bl]

    def view(self, i):
        v = self.j["bufferViews"][i]
        o = v.get("byteOffset", 0)
        return self.bin[o:o + v["byteLength"]], v.get("byteStride")

    def acc(self, i):
        a = self.j["accessors"][i]
        dt, n = CTYPE[a["componentType"]], NCOMP[a["type"]]
        raw, stride = self.view(a["bufferView"])
        off, cnt, isz = a.get("byteOffset", 0), a["count"], np.dtype(dt).itemsize
        if stride and stride != n * isz:
            rows = np.frombuffer(raw, np.uint8, cnt * stride, off).reshape(cnt, stride)[:, :n * isz]
            arr = np.frombuffer(rows.tobytes(), dt).reshape(cnt, n)
        else:
            arr = np.frombuffer(raw, dt, cnt * n, off).reshape(cnt, n)
        if a.get("normalized"):
            arr = arr.astype(np.float64) / np.iinfo(dt).max
        return arr

    def image(self, i):
        im = self.j["images"][i]
        raw, _ = self.view(im["bufferView"])
        return Image.open(io.BytesIO(raw)).convert("RGBA")


def quat_mat(q):
    x, y, z, w = q
    return np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ])


def trs(t, q, s):
    m = np.eye(4)
    m[:3, :3] = quat_mat(q) * np.asarray(s)[None, :]
    m[:3, 3] = t
    return m


def mat_quat(m):
    """Rotation part of a 3x3 (columns may carry a uniform scale) -> xyzw."""
    m = m / np.linalg.norm(m, axis=0)[None, :]
    t = np.trace(m)
    if t > 0:
        s = np.sqrt(t + 1) * 2
        q = [(m[2, 1] - m[1, 2]) / s, (m[0, 2] - m[2, 0]) / s, (m[1, 0] - m[0, 1]) / s, s / 4]
    elif m[0, 0] > m[1, 1] and m[0, 0] > m[2, 2]:
        s = np.sqrt(1 + m[0, 0] - m[1, 1] - m[2, 2]) * 2
        q = [s / 4, (m[0, 1] + m[1, 0]) / s, (m[0, 2] + m[2, 0]) / s, (m[2, 1] - m[1, 2]) / s]
    elif m[1, 1] > m[2, 2]:
        s = np.sqrt(1 + m[1, 1] - m[0, 0] - m[2, 2]) * 2
        q = [(m[0, 1] + m[1, 0]) / s, s / 4, (m[1, 2] + m[2, 1]) / s, (m[0, 2] - m[2, 0]) / s]
    else:
        s = np.sqrt(1 + m[2, 2] - m[0, 0] - m[1, 1]) * 2
        q = [(m[0, 2] + m[2, 0]) / s, (m[1, 2] + m[2, 1]) / s, s / 4, (m[1, 0] - m[0, 1]) / s]
    q = np.array(q)
    return q / np.linalg.norm(q)


def node_trs(n):
    if "matrix" in n:
        raise SystemExit("matrix nodes are not supported")
    return n.get("translation", [0, 0, 0]), n.get("rotation", [0, 0, 0, 1]), n.get("scale", [1, 1, 1])


def sample_texture(img, uv, cutout=False, image_id=None, cache={}):
    key = (image_id, cutout)
    if key not in cache:
        # Pre-blur: a vertex samples the average of its neighbourhood rather
        # than one aliased texel (the figure is ~40-120 px tall on screen).
        w, h = img.size
        f = max(1, max(w, h) // 128)
        a = np.asarray(img, dtype=np.float64) / 255
        a[..., :3] = srgb_to_linear(a[..., :3])
        if cutout:
            # Cut-out cards (hair): average only the opaque texels, so the
            # transparent (often white) background does not bleach the colour.
            a[..., :3] *= a[..., 3:4]
        sh = (max(1, w // f), max(1, h // f))
        a = np.stack([np.asarray(Image.fromarray(a[..., c].astype(np.float32), "F").resize(sh, Image.BOX)) for c in range(4)], -1).astype(np.float64)
        if cutout:
            a[..., :3] /= np.maximum(a[..., 3:4], 1e-3)
            a[..., 3] = 1
        cache[key] = a
    a = cache[key]
    h, w = a.shape[:2]
    x = (uv[:, 0] % 1) * w - .5
    y = (uv[:, 1] % 1) * h - .5
    x0, y0 = np.floor(x).astype(int), np.floor(y).astype(int)
    fx, fy = (x - x0)[:, None], (y - y0)[:, None]
    x0, x1, y0, y1 = x0 % w, (x0 + 1) % w, y0 % h, (y0 + 1) % h
    return (a[y0, x0] * (1 - fx) * (1 - fy) + a[y0, x1] * fx * (1 - fy)
            + a[y1, x0] * (1 - fx) * fy + a[y1, x1] * fx * fy)


def main(src, studio=None):
    g = GLB(src)
    j = g.j
    nodes = j["nodes"]
    skin = j["skins"][0]
    joints = skin["joints"]
    jindex = {n: i for i, n in enumerate(joints)}
    parent_of = {}
    for i, n in enumerate(nodes):
        for c in n.get("children", []):
            parent_of[c] = i
    jparent = [jindex.get(parent_of.get(n), -1) for n in joints]
    # Matrix of the non-joint ancestors above the root joint (Armature, scale .01).
    root = np.eye(4)
    a = parent_of.get(joints[0])
    while a is not None:
        root = trs(*node_trs(nodes[a])) @ root
        a = parent_of.get(a)
    ibm = g.acc(skin["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1)
    rest = [node_trs(nodes[n]) for n in joints]

    def world_mats(local):
        out = [None] * len(joints)
        for i in range(len(joints)):  # glTF joints here are parent-first
            p = jparent[i]
            out[i] = (root if p < 0 else out[p]) @ local[i]
        return out

    bind_world = world_mats([trs(*r) for r in rest])
    skin_bind = np.stack([bind_world[i] @ ibm[i] for i in range(len(joints))])

    # ---- mesh: merge the chosen look into one vertex-coloured geometry ----
    P, N, C, J, W, I = [], [], [], [], [], []
    base = 0
    skin_tint = hex_linear(SKIN_TONE) / hex_linear(SKIN_REFERENCE)
    fabric = hex_linear(FABRIC)
    wanted = set(NODES)
    for n in nodes:
        if n.get("name") not in wanted or "mesh" not in n:
            continue
        for prim in j["meshes"][n["mesh"]]["primitives"]:
            at = prim["attributes"]
            pos = g.acc(at["POSITION"]).astype(np.float64)
            nrm = g.acc(at["NORMAL"]).astype(np.float64)
            jo = g.acc(at["JOINTS_0"]).astype(np.int64)
            we = g.acc(at["WEIGHTS_0"]).astype(np.float64)
            we /= np.maximum(we.sum(1, keepdims=True), 1e-9)
            mat = j["materials"][prim["material"]]
            pbr = mat.get("pbrMetallicRoughness", {})
            col = np.tile(np.asarray(pbr.get("baseColorFactor", [1, 1, 1, 1]), np.float64), (len(pos), 1))
            tex = pbr.get("baseColorTexture")
            if tex and "TEXCOORD_0" in at:
                uv = g.acc(at["TEXCOORD_0"]).astype(np.float64)
                tr = tex.get("extensions", {}).get("KHR_texture_transform", {})
                uv = uv * np.asarray(tr.get("scale", [1, 1])) + np.asarray(tr.get("offset", [0, 0]))
                t_ = j["textures"][tex["index"]]
                src_ = t_.get("source", t_.get("extensions", {}).get("EXT_texture_webp", {}).get("source"))
                img = g.image(src_)
                col *= sample_texture(img, uv, mat.get("alphaMode") in ("MASK", "BLEND") and not mat.get("extras", {}).get("fabric"), src_)
            extras = mat.get("extras", {})
            rgb = col[:, :3]
            if extras.get("skin"):
                rgb = rgb * skin_tint
            if extras.get("fabric"):
                rgb = rgb * (1 + (fabric[None, :] - 1) * col[:, 3:4])  # alpha is the dye mask
            idx = g.acc(prim["indices"]).reshape(-1).astype(np.int64)
            P.append(pos); N.append(nrm); C.append(np.clip(rgb, 0, 1)); J.append(jo); W.append(we)
            I.append(idx + base)
            base += len(pos)
    P, N, C, J, W, I = map(np.concatenate, (P, N, C, J, W, I))
    if base > 65535:
        raise SystemExit(f"{base} vertices exceed 16-bit indices")

    # bind-pose world positions: height and the feet plane
    hom = np.c_[P, np.ones(len(P))]
    bp = np.zeros((len(P), 3))
    for k in range(4):
        bp += W[:, k:k + 1] * np.einsum("vij,vj->vi", skin_bind[J[:, k]], hom)[:, :3]
    lo, hi = bp.min(0), bp.max(0)
    height = float(hi[1] - lo[1])

    pmin, pmax = P.min(0), P.max(0)
    pq = np.round((P - pmin) / np.maximum(pmax - pmin, 1e-9) * 65535).astype(np.uint16)
    nq = np.round(np.clip(N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9), -1, 1) * 127).astype(np.int8)
    cq = np.round(C ** (1 / 2.2) * 255).astype(np.uint8)  # gamma-coded bytes, decoded to linear on load
    wq = np.round(W * 255).astype(np.int64)
    wq[np.arange(len(wq)), wq.argmax(1)] += 255 - wq.sum(1)
    wq = wq.astype(np.uint8)
    jq = J.astype(np.uint8)

    # ---- animation: shared 30 fps keys, constant channels stored once ----
    jnode = {n: i for i, n in enumerate(joints)}
    clips_meta, blobs = [], {}

    def put(name, arr):
        blobs[name] = np.ascontiguousarray(arr).tobytes()

    put("pos", pq); put("nrm", nq); put("col", cq); put("jnt", jq); put("wgt", wq)
    put("idx", I.astype(np.uint16))
    put("ibm", ibm.transpose(0, 2, 1).astype(np.float32))  # column-major like three
    put("rest", np.array([list(r[0]) + list(r[1]) + list(r[2]) for r in rest], np.float32))

    def pack(name, rot, tra, times):
        keys = len(times)
        rmask, tmask = [], []
        rdat, tdat = [], []
        for i in range(len(joints)):
            q = rot[i] if rot[i] is not None else np.tile(rest[i][1], (keys, 1))
            for k in range(1, keys):  # hemisphere continuity for nlerp
                if np.dot(q[k], q[k - 1]) < 0:
                    q[k] = -q[k]
            moving = np.abs(q - q[0]).max() > 2e-4
            rmask.append(1 if moving else 0)
            rdat.append(q if moving else q[:1])
            tr_ = tra[i] if tra[i] is not None else np.tile(rest[i][0], (keys, 1))
            moving = np.abs(tr_ - tr_[0]).max() > 1e-3
            tmask.append(1 if moving else 0)
            tdat.append(tr_ if moving else tr_[:1])
        r = np.concatenate(rdat)
        put(f"{name}.rot", np.round(np.clip(r, -1, 1) * 32767).astype(np.int16))
        put(f"{name}.tra", np.concatenate(tdat).astype(np.float32))
        clips_meta.append({"name": name, "keys": keys, "duration": float(times[-1]),
                           "rotMask": rmask, "traMask": tmask})

    for anim in j["animations"]:
        if anim["name"] not in CLIPS:
            continue
        rot = [None] * len(joints)
        tra = [None] * len(joints)
        times = None
        for ch in anim["channels"]:
            node, path = ch["target"]["node"], ch["target"]["path"]
            if node not in jnode or path == "scale":
                continue
            s = anim["samplers"][ch["sampler"]]
            if s.get("interpolation", "LINEAR") != "LINEAR":
                raise SystemExit("only LINEAR samplers are supported")
            t = g.acc(s["input"]).reshape(-1)
            times = t if times is None else times
            v = g.acc(s["output"]).astype(np.float64)
            (rot if path == "rotation" else tra)[jnode[node]] = v
        if anim["name"] == "walk" and tra[0] is not None:
            # make the cycle exactly in place: remove the hips' net XZ drift
            d = tra[0][-1] - tra[0][0]
            ramp = np.linspace(0, 1, len(times))[:, None]
            tra[0][:, [0, 2]] -= ramp * d[None, [0, 2]]
        pack(anim["name"], rot, tra, times)

    if studio:
        # World-space samples from the running studio (stage frame = model
        # frame). Local = inverse(parent world) * world, the root joint's
        # parent being the Armature matrix above it.
        sd = json.loads(pathlib.Path(studio).read_text())
        key = lambda n: "".join(ch for ch in n.split(":")[-1] if ch.isalnum()).lower().replace("mixamorig", "")
        names = {key(nodes[n].get("name", "")): i for i, n in enumerate(joints)}
        order = [names[key(n)] for n in sd["bones"]]
        if sorted(order) != list(range(len(joints))):
            raise SystemExit("studio bones do not match the GLB joints")
        for name, c in sd["clips"].items():
            F = np.asarray(c["frames"], np.float64)
            keys = len(F)
            Wm = F[:, :len(joints) * 16].reshape(keys, len(joints), 4, 4).transpose(0, 1, 3, 2)
            Wj = np.empty_like(Wm)
            for si, ji in enumerate(order):
                Wj[:, ji] = Wm[:, si]
            rot = [np.empty((keys, 4)) for _ in joints]
            tra = [np.empty((keys, 3)) for _ in joints]
            for k in range(keys):
                for i in range(len(joints)):
                    par = root if jparent[i] < 0 else Wj[k, jparent[i]]
                    L = np.linalg.solve(par, Wj[k, i])
                    rot[i][k] = mat_quat(L[:3, :3])
                    tra[i][k] = L[:3, 3]
            times = np.linspace(0, c["duration"], keys)
            pack(name, rot, tra, times)

    off, layout, body = 0, {}, bytearray()
    for k, v in blobs.items():
        layout[k] = [off, len(v)]
        body += v + b"\0" * (-len(v) % 4)
        off = len(body)
    header = {
        "vertices": int(base), "triangles": int(len(I) // 3), "joints": len(joints),
        "parents": jparent, "names": [nodes[n].get("name", "") for n in joints],
        "root": root.T.reshape(-1).tolist(),
        "posMin": pmin.tolist(), "posMax": pmax.tolist(),
        "height": height, "feet": float(lo[1]), "center": ((lo + hi) / 2).tolist(),
        "stride": {"walk": 1.02}, "clips": clips_meta, "blobs": layout,
        "look": {"face": "Alex", "outfit": "Everyday", "skin": SKIN_TONE, "fabric": FABRIC},
    }
    hj = json.dumps(header, separators=(",", ":")).encode()
    hj += b" " * (-(8 + len(hj)) % 4)
    raw = b"ISV1" + struct.pack("<I", len(hj)) + hj + bytes(body)
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_bytes(gzip.compress(raw, 9, mtime=0))
    print(f"{base} verts, {len(I) // 3} tris, {len(joints)} joints, clips {[c['name'] for c in clips_meta]}; "
          f"height {height:.3f}, raw {len(raw) / 1024:.0f} KB -> {OUT.relative_to(ROOT)} {OUT.stat().st_size / 1024:.0f} KB")


if __name__ == "__main__":
    if len(sys.argv) not in (2, 3):
        raise SystemExit(__doc__)
    main(*sys.argv[1:])
