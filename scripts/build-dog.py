#!/usr/bin/env python3
"""Pack the Barry dog model into the assets Roro is drawn from.

Source (CC BY 4.0, credited in assets/CREDITS.txt):
  https://github.com/jackysywk/barry  ->  barry.glb

Usage (from the repo root; needs numpy and Pillow):
  python3 scripts/build-dog.py path/to/barry.glb

Writes assets/dog.jpg (the coat) and assets/dog.bin (gzip):
  u32 header length | header JSON | pad to 4 | little-endian blobs
Changes made to the source: turned into a Japanese Spitz (coat repainted white,
harness painted and smoothed out, muzzle shortened, ears made smaller, long coat
grown over him), chest and shoulder skin weights smoothed (they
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
from PIL import Image, ImageFilter

ASSETS = pathlib.Path(__file__).resolve().parent.parent / "assets"
FPS = 20
FUR = 13000  # locks of hair grown over the body (three vertices each)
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


# ---------------------------------------------------------------- Japanese Spitz
# Barry is a short-coated tan dog. Roro is a Japanese Spitz, so the coat is
# repainted white (which also paints out the harness), the muzzle shortened,
# the ears made smaller, and a long coat grown over him.
def smooth(a, b, v):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def white_coat(coat, pos, uv, tri):
    size = coat.width
    rgb = np.asarray(coat, float)
    where = np.full((size, size, 3), np.nan)  # the 3D point painted by each texel
    pt = uv * (size - 1)
    for t in tri:
        a, b, c = pt[t]
        det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(det) < 1e-9:
            continue
        lo = np.floor(np.minimum(np.minimum(a, b), c)).astype(int)
        hi = np.ceil(np.maximum(np.maximum(a, b), c)).astype(int)
        gx, gy = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1))
        u = ((gx - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (gy - a[1])) / det
        v = ((b[0] - a[0]) * (gy - a[1]) - (gx - a[0]) * (b[1] - a[1])) / det
        m = (u >= -.06) & (v >= -.06) & (u + v <= 1.06)
        where[gy[m], gx[m]] = pos[t[0]] + u[m, None] * (pos[t[1]] - pos[t[0]]) + v[m, None] * (pos[t[2]] - pos[t[0]])
    lum = rgb @ [.3, .59, .11]
    blur = np.asarray(coat.convert("L").filter(ImageFilter.GaussianBlur(5)), float)
    grain = np.clip(lum - blur, -14, 10)  # the hair strokes, without the colour under them
    white = np.stack([230 + grain, 229 + grain, 225 + grain], -1)
    x, y, z = np.nan_to_num(where, nan=-9).transpose(2, 0, 1)
    r, g, b = rgb.transpose(2, 0, 1)

    def ball(cx, cy, cz, rx, ry, rz):  # soft-edged, mirrored about the muzzle's midline
        d = np.sqrt(((np.abs(x - .008) - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 + ((z - cz) / rz) ** 2)
        return 1 - smooth(.8, 1.15, d)

    out = white
    mouth = smooth(.228, .245, z) * smooth(.385, .4, y) * (1 - smooth(.466, .476, y)) * (1 - smooth(.045, .058, np.abs(x - .01)))
    wet = np.maximum(1 - smooth(105, 135, lum), smooth(1.13, 1.22, r / np.maximum(g, 1)) * smooth(.9, .97, b / np.maximum(g, 1)))
    out = out + (rgb - out) * (mouth * wet)[..., None]
    nose = smooth(.329, .337, z) * smooth(.468, .476, y) * (1 - smooth(.503, .51, y))
    out = out + ((24 + .35 * lum)[..., None] * [1, .98, 1] - out) * nose[..., None]
    lips = smooth(.245, .262, z) * (1 - smooth(.004, .009, np.abs(y - .462))) * (1 - smooth(.045, .058, np.abs(x - .01)))
    out = out + (np.array([48, 40, 42]) - out) * (lips * .85)[..., None]
    # eyes: the source's own, deepened, with a dark rim
    eye = ball(.036, .524, .263, .019, .0105, .022) * smooth(.235, .25, z)
    dark = 1 - smooth(70, 150, lum)
    out = out + (np.clip(rgb * .45, 0, 255) - out) * (eye * dark)[..., None]
    inner = ball(.05, .59, .19, .022, .034, .03) * smooth(1.12, 1.3, r / np.maximum(g, 1))
    out = out + (np.array([214, 168, 160]) + grain[..., None] - out) * (inner * .8)[..., None]
    # spread the painted islands into the gaps, so no old colour bleeds at seams
    done = ~np.isnan(where[..., 0])
    out = np.where(done[..., None], out, 229)
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))


def spitz_shape(p):
    """Shorter muzzle, smaller ears. Also applied to the shape controls."""
    p = p.copy()
    x, y, z = p.T
    w = smooth(.385, .41, y) * smooth(.2, .27, z)
    p[:, 2] = z - np.maximum(z - .25, 0) * .24 * w
    ear = smooth(.555, .59, y) * smooth(.12, .15, z)
    base = np.stack([np.where(x > .006, .048, -.038), np.full_like(y, .566), np.full_like(z, .178)], 1)
    p += (base - p) * (.22 * ear)[:, None]
    return p


def fur_length(p):
    """How deep the coat is at each point, in model units."""
    x, y, z = p.T
    n = np.full(len(p), .014)                                   # body
    mix = lambda to, w: n + (to - n) * w                        # noqa: E731
    n = mix(.030, smooth(.02, .1, z) * smooth(.28, .36, y))     # neck ruff and chest
    n = mix(.022, (1 - smooth(-.2, -.1, z)) * smooth(.2, .3, y))  # hindquarters
    n = mix(.010, smooth(.47, .53, y) * smooth(.12, .17, z))    # skull
    n = mix(.016, smooth(.14, .18, z) * (1 - smooth(.24, .27, z)) * smooth(.43, .47, y))  # cheeks
    n = mix(.0015, smooth(.235, .265, z) * smooth(.38, .41, y))  # muzzle and eyes
    n = mix(.002, smooth(.56, .59, y) * smooth(.12, .15, z))    # ears
    n = mix(.006, 1 - smooth(.2, .29, y))                       # legs
    n = mix(.0008, 1 - smooth(.03, .09, y))                     # paws
    n = mix(.040, (1 - smooth(-.29, -.25, z)) * smooth(.4, .45, y))  # plume of a tail
    n = mix(0, smooth(.205, .23, z) * smooth(.375, .395, y) * (1 - smooth(.47, .485, y)))  # nothing over the mouth
    return n


def grow_fur(pos, nrm, tri, length, count, uv_at, seed=7):
    """Tapered locks standing off the surface, lying back and down. Returns
    for each new vertex the vertex it grows from, its position and normal."""
    rng = np.random.default_rng(seed)
    a, b, c = (pos[tri[:, k]] for k in range(3))
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1)
    lt = length[tri].mean(1)
    weight = area * np.where(lt > .0025, lt ** .5, 0)
    pick = rng.choice(len(tri), count, p=weight / weight.sum())
    r1, r2 = np.sqrt(rng.random(count)), rng.random(count)
    bary = np.stack([1 - r1, r1 * (1 - r2), r1 * r2], 1)
    t = tri[pick]
    root = (pos[t] * bary[..., None]).sum(1)
    n = (nrm[t] * bary[..., None]).sum(1)
    n /= np.linalg.norm(n, axis=1)[:, None]
    host = t[np.arange(count), bary.argmax(1)]  # moves with its nearest corner
    size = (length[t] * bary).sum(1)
    x, y, z = root.T
    flow = np.tile([0, -.55, -.85], (count, 1))
    face = (z > .15) & (y > .42)
    flow[face] = [0, -.15, -1]
    tail = (z < -.27) & (y > .42)
    flow[tail] = [0, -.2, -1]
    flow[(y < .25)] = [0, -1, -.25]
    flow += rng.normal(0, .22, (count, 3))
    flow -= n * (flow * n).sum(1)[:, None]
    flow /= np.maximum(np.linalg.norm(flow, axis=1), 1e-6)[:, None]
    L = (size * (.9 + .8 * rng.random(count)) + .004)[:, None]
    tip = root + (flow * .9 + n * .5) * L
    side = np.cross(n, flow) * (L * .13 + .001)
    base = root - n * .0015
    verts = np.stack([base + side, base - side, tip], 1).reshape(-1, 3)
    normals = n + flow * .12
    normals /= np.linalg.norm(normals, axis=1)[:, None]
    return np.repeat(host, 3), verts, np.repeat(normals, 3, axis=0), np.repeat(uv_at(t, bary), 3, axis=0)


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

    # ---- the coat, and the Spitz's shape under it
    colour_index = j["materials"][0]["pbrMetallicRoughness"]["baseColorTexture"]["index"]
    image = j["images"][j["textures"][colour_index]["source"]]
    coat = Image.open(io.BytesIO(view(image["bufferView"]))).convert("RGB")
    texel = np.clip(uv, 0, 1) * (coat.width - 1)
    shut = jaw_shut(pos, nrm, np.asarray(coat)[texel[:, 1].astype(int), texel[:, 0].astype(int)])
    tris = idx.reshape(-1, 3).astype(int)
    painted = white_coat(coat, pos, uv, tris)

    shape_names = j["meshes"][0]["extras"]["targetNames"]
    morphs_in = []  # (position, normal) offsets for each shape control
    for name in MORPHS:
        if name == "Jaw_Shut":
            morphs_in.append(shut)
        else:
            t = prim["targets"][shape_names.index(name)]
            morphs_in.append((acc(t["POSITION"]).astype(float), acc(t["NORMAL"]).astype(float)))
    morph_cols = [shape_names.index(m) if m in shape_names else None for m in MORPHS]

    # welded normals and neighbours, so seams do not open as the coat swells
    def welded(values):
        total = np.zeros((len(uq), 3))
        np.add.at(total, inv, values)
        return total / np.maximum(np.bincount(inv, minlength=len(uq)), 1)[:, None]

    point = welded(pos)
    out = welded(nrm)
    out /= np.linalg.norm(out, axis=1)[:, None]
    length = fur_length(point)
    # smooth away the harness straps and buckles
    x, y, z = point.T
    strap = (smooth(.24, .29, y) * (1 - smooth(.52, .55, y)) * smooth(-.12, -.06, z) * (1 - smooth(.15, .2, z)))[:, None]
    flat = point.copy()
    for _ in range(40):
        mean = np.stack([np.bincount(edges[:, 0], flat[edges[:, 1], c], len(uq)) for c in range(3)], 1) / degree
        flat += (mean - flat) * (.6 * strap)
    swollen = spitz_shape(flat) + out * (length * .65)[:, None]

    shaped = spitz_shape(pos)
    morphs_in = [(spitz_shape(pos + dp) - shaped, dn) for dp, dn in morphs_in]
    pos, length = swollen[inv], length[inv]

    def uv_at(t, bary):
        return uv[t[np.arange(len(t)), bary.argmax(1)]]

    host, fur_pos, fur_nrm, fur_uv = grow_fur(pos, nrm, tris, length, FUR, uv_at=uv_at)
    body = V
    V = body + len(host)
    if V > 65535:
        raise SystemExit("too many vertices for 16-bit indices")
    pos, nrm, uv = np.r_[pos, fur_pos], np.r_[nrm, fur_nrm], np.r_[uv, fur_uv]
    jnt, w8 = np.r_[jnt, jnt[host]], np.r_[w8, w8[host]]
    idx = np.r_[idx, np.arange(body, V)].astype(np.uint32)
    morphs_in = [(np.r_[dp, dp[host]], np.r_[dn, dn[host]]) for dp, dn in morphs_in]
    hom = np.c_[pos, np.ones(V)][:body]
    weights = (w8 / 255)[:body]

    # ---- animation: resample, and find each frame's height on the ground
    def ground(local):  # lowest skinned point for one pose
        world = []
        for i in range(J):
            m = matrix(*local[i])
            world.append((world[parents[i]] if parents[i] >= 0 else armature) @ m)
        skin = np.stack([world[i] @ ibm[i] for i in range(J)])[:, 1]  # the y row only
        return float(np.einsum("vk,vki,vi->v", weights, skin[jnt[:body]], hom).min())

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
    for k in range(len(MORPHS)):
        dp, dn = morphs_in[k]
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

    painted.resize((1024, 1024), Image.LANCZOS).save(ASSETS / "dog.jpg", quality=88, optimize=True)
    print(f"{V} verts, {len(idx) // 3} tris, speeds {speeds}, source texture {coat.size}; "
          f"dog.bin {(ASSETS / 'dog.bin').stat().st_size // 1024} KB, dog.jpg {(ASSETS / 'dog.jpg').stat().st_size // 1024} KB")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    main(sys.argv[1])
