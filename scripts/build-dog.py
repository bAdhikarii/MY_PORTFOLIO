#!/usr/bin/env python3
"""Pack the Barry dog model into the assets Roro is drawn from.

Source (CC BY 4.0, credited in assets/CREDITS.txt):
  https://github.com/jackysywk/barry  ->  barry.glb

Usage (from the repo root; needs numpy and Pillow):
  python3 scripts/build-dog.py path/to/barry.glb

Writes assets/dog.jpg (the coat) and assets/dog.bin (gzip):
  u32 header length | header JSON | pad to 4 | little-endian blobs
Changes made to the source: chest and shoulder skin weights smoothed (they
creased badly when he sat or gave a paw), geometry and animation quantised,
a shape added that shuts his mouth, animations resampled and each frame given the height that puts him on the
ground, coat texture resized, normal map and unused clips/shapes dropped.
"""
import gzip
import io
import json
import pathlib
import struct
import sys

import numpy as np
from PIL import Image

ASSETS = pathlib.Path(__file__).resolve().parent.parent / "assets"
FPS = 20
CLIPS = {  # name here -> ending of the name in the source file
    "idle": "v004_Idle", "look": "Look_At_Owner", "curious": "Curious", "wag": "tail_wag",
    "walk": "Walk", "trot": "Trot", "sitDown": "Sit_Down", "sit": "v009_Sit", "standUp": "Stand_Up",
    "paw": "Give_Paw_Left", "lieDown": "Lie_Down", "sleep": "v009_Sleep", "getUp": "Get_Up",
}
MORPHS = ["Mouth_Open", "Jaw_Shut", "Eye_Close", "Tongue_Out", "Breath"]
DTYPE = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NCOMP = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


def load(path):
    b = pathlib.Path(path).read_bytes()
    n = struct.unpack_from("<I", b, 12)[0]
    return json.loads(b[20:20 + n]), b[28 + n:]


def jaw_shut(pos, nrm, colour):
    """The mouth is sculpted open and the source has no shape that shuts it:
    hinge the lower jaw up at the corner of the mouth and draw the tongue in.
    Returns position and normal offsets (the model faces +z, y up)."""
    x, y, z = pos.T
    smooth = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))  # noqa: E731
    lip = np.interp(z, [.24, .27, .29, .31, .33], [.466, .473, .469, .461, .462])  # underside of the upper lip
    w = (smooth(.232, .27, z) * smooth(.002, .011, lip - y) * smooth(.385, .4, y)
         * (1 - smooth(.04, .055, np.abs(x - .01))))
    r, g, b = colour.T.astype(float)
    tongue = (w > 0) & (z > .255) & (r > g * 1.13) & (b > g * .9) & (r > 70)
    hy, hz = .467, .252
    keep = 1 - .6 * tongue * w
    dy, dz = (y - hy) * keep, (z - hz) * keep
    a = np.radians(37) * w
    ny = hy + dy * np.cos(a) + dz * np.sin(a)
    nz = hz + dz * np.cos(a) - dy * np.sin(a)
    ceiling = lip + .004 - .014 * tongue  # the lower lip tucks under the upper; the tongue stays inside
    ny = np.where((w > 0) & (ny > ceiling), ny + (ceiling - ny) * np.minimum(1, w * 3), ny)
    nz = np.where(tongue, np.minimum(nz, z + (np.minimum(nz, .298) - z) * np.minimum(1, w * 2)), nz)
    reach = .318 - .012 * np.clip((lip - ny) / .02, 0, 1)  # the chin sits back from the upper lip
    nz = np.where((w > 0) & (nz > reach), nz + (reach - nz) * np.minimum(1, w * 3), nz)
    # the tongue goes right back and out of sight
    hide = smooth(.228, .25, z) * tongue
    ny = ny + (lip - .012 - ny) * .85 * hide
    nz = nz + (np.minimum(nz, .272) - nz) * hide
    dp = np.stack([np.zeros_like(x), ny - y, nz - z], 1)
    n = nrm.copy()
    n[:, 1] = nrm[:, 1] * np.cos(a) + nrm[:, 2] * np.sin(a)
    n[:, 2] = nrm[:, 2] * np.cos(a) - nrm[:, 1] * np.sin(a)
    return dp, n - nrm


def main(src):
    j, blob = load(src)

    def view(i):
        v = j["bufferViews"][i]
        return blob[v.get("byteOffset", 0):][:v["byteLength"]]

    def read(data, offset, ctype, count):
        return np.frombuffer(data, DTYPE[ctype], count, offset)

    def acc(i):
        a = j["accessors"][i]
        n = NCOMP[a["type"]]
        if "bufferView" in a:
            if j["bufferViews"][a["bufferView"]].get("byteStride") not in (None, n * np.dtype(DTYPE[a["componentType"]]).itemsize):
                raise SystemExit("interleaved accessors are not supported")
            out = read(view(a["bufferView"]), a.get("byteOffset", 0), a["componentType"], a["count"] * n).reshape(-1, n).copy()
        else:
            out = np.zeros((a["count"], n), DTYPE[a["componentType"]])
        s = a.get("sparse")
        if s:
            at = read(view(s["indices"]["bufferView"]), s["indices"].get("byteOffset", 0), s["indices"]["componentType"], s["count"])
            out[at] = read(view(s["values"]["bufferView"]), s["values"].get("byteOffset", 0), a["componentType"], s["count"] * n).reshape(-1, n)
        return out

    nodes = j["nodes"]
    joints = j["skins"][0]["joints"]
    J = len(joints)
    parent_node = {c: i for i, x in enumerate(nodes) for c in x.get("children", [])}
    parents = [joints.index(parent_node[n]) if parent_node.get(n) in joints else -1 for n in joints]
    if any(p >= i for i, p in enumerate(parents)):
        raise SystemExit("joints are not parent-first")
    names = [nodes[n]["name"].split("::")[-1] for n in joints]

    def matrix(t, q, s):
        x, y, z, w = q / np.linalg.norm(q)
        m = np.eye(4)
        m[:3, :3] = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                              [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                              [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]) * s
        m[:3, 3] = t
        return m

    def trs(i):
        n = nodes[i]
        return (np.array(n.get("translation", [0, 0, 0]), float), np.array(n.get("rotation", [0, 0, 0, 1]), float),
                np.array(n.get("scale", [1, 1, 1]), float))

    # everything above the root joint (the Armature node)
    armature = np.eye(4)
    up = parent_node.get(joints[0])
    while up is not None:
        armature = matrix(*trs(up)) @ armature
        up = parent_node.get(up)

    prim = j["meshes"][0]["primitives"][0]
    at = prim["attributes"]
    pos = acc(at["POSITION"]).astype(float)
    nrm = acc(at["NORMAL"]).astype(float)
    uv = acc(at["TEXCOORD_0"]).astype(float)
    jnt = acc(at["JOINTS_0"]).astype(int)
    wgt = acc(at["WEIGHTS_0"]).astype(float)
    idx = acc(prim["indices"]).reshape(-1).astype(np.uint32)
    ibm = acc(j["skins"][0]["inverseBindMatrices"]).reshape(J, 4, 4).transpose(0, 2, 1).astype(float)
    V = len(pos)
    if V > 65535:
        raise SystemExit("too many vertices for 16-bit indices")

    # ---- soften the skinning across chest and shoulders
    uq, inv = np.unique(np.round(pos, 5), axis=0, return_inverse=True)
    inv = inv.ravel()
    W = np.zeros((len(uq), J))
    for k in range(4):
        np.add.at(W, (inv, jnt[:, k]), wgt[:, k])
    W /= W.sum(1, keepdims=True)
    tri = inv[idx.reshape(-1, 3)]
    edges = np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]])
    edges = np.unique(np.concatenate([edges, edges[:, ::-1]]), axis=0)
    edges = edges[edges[:, 0] != edges[:, 1]]
    degree = np.maximum(np.bincount(edges[:, 0], minlength=len(uq)), 1)[:, None]
    step = lambda a, b, x: np.clip((x - a) / (b - a), 0, 1)  # noqa: E731
    mask = (step(.17, .25, uq[:, 1]) * (1 - step(.43, .5, uq[:, 1])) * step(0, .06, uq[:, 2]))[:, None]
    for _ in range(60):
        mean = np.stack([np.bincount(edges[:, 0], W[edges[:, 1], c], len(uq)) for c in range(J)], 1) / degree
        W += (mean - W) * (.6 * mask)
    W = W[inv]
    jnt = np.argsort(-W, 1)[:, :4]
    wgt = np.take_along_axis(W, jnt, 1)
    wgt /= wgt.sum(1, keepdims=True)
    w8 = np.round(wgt * 255).astype(int)
    w8[:, 0] += 255 - w8.sum(1)

    # ---- animation: resample, and find each frame's height on the ground
    shape_names = j["meshes"][0]["extras"]["targetNames"]
    morph_cols = [shape_names.index(m) if m in shape_names else None for m in MORPHS]
    colour_index = j["materials"][0]["pbrMetallicRoughness"]["baseColorTexture"]["index"]
    image = j["images"][j["textures"][colour_index]["source"]]
    coat = Image.open(io.BytesIO(view(image["bufferView"]))).convert("RGB")
    texel = np.clip((uv % 1) * (coat.width - 1), 0, coat.width - 1).astype(int)
    shut = jaw_shut(pos, nrm, np.asarray(coat)[texel[:, 1], texel[:, 0]])
    hom = np.c_[pos, np.ones(V)]
    weights = w8 / 255

    def ground(local):  # lowest skinned point for one pose
        world = []
        for i in range(J):
            m = matrix(*local[i])
            world.append((world[parents[i]] if parents[i] >= 0 else armature) @ m)
        skin = np.stack([world[i] @ ibm[i] for i in range(J)])[:, 1]  # the y row only
        return float(np.einsum("vk,vki,vi->v", weights, skin[jnt], hom).min())

    clips, tracks = {}, bytearray()
    rest = [trs(n) for n in joints]
    speeds = {}
    for name, ending in CLIPS.items():
        anim = next(a for a in j["animations"] if a["name"].endswith(ending))
        duration = max(float(acc(s["input"]).max()) for s in anim["samplers"])
        frames = int(round(duration * FPS)) + 1
        times = np.linspace(0, duration, frames)
        rot = np.tile(np.array([r[1] for r in rest]), (frames, 1, 1))
        root = np.tile(rest[0][0], (frames, 1))
        shapes = np.zeros((frames, len(MORPHS)))
        for ch in anim["channels"]:
            s = anim["samplers"][ch["sampler"]]
            t = acc(s["input"]).reshape(-1)
            v = acc(s["output"]).astype(float)
            path, node = ch["target"]["path"], ch["target"]["node"]
            if path == "weights":
                v = v.reshape(len(t), -1)
                shapes = np.stack([np.zeros(frames) if c is None else np.interp(times, t, v[:, c]) for c in morph_cols], 1)
            elif node in joints and path == "rotation":
                for k in range(1, len(v)):
                    if np.dot(v[k], v[k - 1]) < 0:
                        v[k] = -v[k]
                q = np.stack([np.interp(times, t, v[:, c]) for c in range(4)], 1)
                rot[:, joints.index(node)] = q / np.linalg.norm(q, axis=1)[:, None]
            elif node == joints[0] and path == "translation":
                root = np.stack([np.interp(times, t, v[:, c]) for c in range(3)], 1)
        lift = np.array([-ground([(root[f] if i == 0 else rest[i][0], rot[f, i], rest[i][2]) for i in range(J)])
                         for f in range(frames)])
        if name in ("walk", "trot"):  # ground speed: how fast a planted paw slides back
            paw = names.index("0_Left_Limb_4")
            p = []
            for f in range(frames):
                world = []
                for i in range(J):
                    m = matrix(root[f] if i == 0 else rest[i][0], rot[f, i], rest[i][2])
                    world.append((world[parents[i]] if parents[i] >= 0 else armature) @ m)
                p.append(world[paw][:3, 3])
            p = np.array(p)
            vz = np.diff(p[:, 2]) / (duration / (frames - 1))
            low = ((p[:-1, 1] + p[1:, 1]) / 2 < p[:, 1].min() + .012) & (vz < 0)
            speeds[name] = round(float(-np.median(vz[low])), 3)
        offset = len(tracks)
        tracks += np.round(rot * 32767).astype("<i2").tobytes()
        tracks += b"\0" * (-len(tracks) % 4)
        extra = len(tracks)
        tracks += np.c_[root, lift].astype("<f4").tobytes()
        shape_at = len(tracks)
        tracks += np.round(np.clip(shapes, 0, 1) * 255).astype(np.uint8).tobytes()
        tracks += b"\0" * (-len(tracks) % 4)
        clips[name] = {"duration": round(duration, 4), "frames": frames, "rot": offset, "root": extra, "shapes": shape_at}

    # ---- pack
    lo, hi = pos.min(0), pos.max(0)
    blobs = {
        "pos": np.round((pos - lo) / (hi - lo) * 65535).astype("<u2").tobytes(),
        "nrm": np.round(nrm * 127).astype(np.int8).tobytes(),
        "uv": np.round(np.clip(uv, 0, 1) * 65535).astype("<u2").tobytes(),
        "jnt": jnt.astype(np.uint8).tobytes(),
        "wgt": w8.astype(np.uint8).tobytes(),
        "idx": idx.astype("<u2").tobytes(),
        "ibm": np.stack([m.T.reshape(-1) for m in ibm]).astype("<f4").tobytes(),
        "tracks": bytes(tracks),
    }
    morphs = []
    for k, col in enumerate(morph_cols):
        if col is None:
            dp, dn = shut
        else:
            t = prim["targets"][col]
            dp = acc(t["POSITION"]).astype(float)
            dn = acc(t["NORMAL"]).astype(float)
        moved = np.nonzero((np.abs(dp).max(1) > 1e-4) | (np.abs(dn).max(1) > .02))[0]
        scale = float(np.abs(dp[moved]).max()) or 1
        blobs[f"mi{k}"] = moved.astype("<u2").tobytes()
        blobs[f"mp{k}"] = np.round(dp[moved] / scale * 32767).astype("<i2").tobytes()
        blobs[f"mn{k}"] = np.round(np.clip(dn[moved], -1, 1) * 127).astype(np.int8).tobytes()
        morphs.append({"name": MORPHS[k], "scale": scale, "count": int(len(moved))})

    body, layout = bytearray(), {}
    for k, v in blobs.items():
        layout[k] = [len(body), len(v)]
        body += v + b"\0" * (-len(v) % 4)
    header = {
        "vertices": V, "triangles": len(idx) // 3, "joints": J, "parents": parents, "names": names,
        "armature": armature.T.reshape(-1).tolist(),
        "rest": [np.r_[t, q, s].round(6).tolist() for t, q, s in rest],
        "posMin": lo.tolist(), "posMax": hi.tolist(), "speed": speeds, "clips": clips, "morphs": morphs, "blobs": layout,
    }
    hj = json.dumps(header, separators=(",", ":")).encode()
    hj += b" " * (-(4 + len(hj)) % 4)
    raw = struct.pack("<I", len(hj)) + hj + bytes(body)
    (ASSETS / "dog.bin").write_bytes(gzip.compress(raw, 9, mtime=0))

    coat.resize((1024, 1024), Image.LANCZOS).save(ASSETS / "dog.jpg", quality=88, optimize=True)
    print(f"{V} verts, {len(idx) // 3} tris, speeds {speeds}, source texture {coat.size}; "
          f"dog.bin {(ASSETS / 'dog.bin').stat().st_size // 1024} KB, dog.jpg {(ASSETS / 'dog.jpg').stat().st_size // 1024} KB")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    main(sys.argv[1])
