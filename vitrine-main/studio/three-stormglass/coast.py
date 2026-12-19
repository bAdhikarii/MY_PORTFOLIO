"""Cut strata, joints and shelves into the skerries. Run with uv, see README."""

# /// script
# requires-python = ">=3.12,<3.13"
# dependencies = [
#   "numpy==2.5.5",
#   "scipy==1.18.1",
#   "scikit-image==0.26.0",
#   "manifold3d==4.0.0",
#   "pillow==13.0.0",
# ]
# ///

import argparse
import json
import subprocess
import tempfile
from math import cos, sin
from pathlib import Path

import numpy as np
from formations import MASSES
from manifold3d import Manifold, Mesh
from PIL import Image
from scipy import ndimage as nd
from skimage.measure import find_contours, marching_cubes

HERE = Path(__file__).resolve().parent
DEFAULT = HERE.parents[1] / "public/assets/three-stormglass"
EXTENT = 144
GRID = 512
LEVEL = -15.6


def relief(spec, seed):
    bearing, distance, cell, budget, band, blocks = spec
    rng = np.random.default_rng(seed)
    bluff = distance > EXTENT and band > 3.2
    floor = -max(8.0, 2.8 * band)
    # The local basis is tangential, vertical and radial. Close each shell
    # several metres below the lowest expected wave trough.
    xmin = min(a - 1.65 * w + min(0, h * b) for a, _, w, _, h, b, _ in blocks) - 4 * band
    xmax = max(a + 1.65 * w + max(0, h * b) for a, _, w, _, h, b, _ in blocks) + 4 * band
    zmin = min(c - 1.74 * w - 0.16 * h for _, c, _, w, h, _, _ in blocks) - 4 * band
    zmax = max(c + 1.7 * w for _, c, _, w, _, _, _ in blocks) + 4 * band
    top = max(h + w * abs(s) for _, _, w, _, h, _, s in blocks) + 6 * band
    origin = np.array([xmin, floor - 2 * cell, zmin])
    dim = np.ceil((np.array([xmax, top, zmax]) - origin) / cell).astype(int)
    x, y, z = [
        (o + cell * np.arange(int(n)))
        .astype("f")
        .reshape(tuple(int(n) if k == i else 1 for k in range(3)))
        for i, (o, n) in enumerate(zip(origin, dim, strict=True))
    ]

    def noise(size):
        count = np.maximum(3, np.int32(np.ceil(dim * cell / (size * band))))
        v = rng.uniform(-1, 1, tuple(count)).astype("f")
        return nd.zoom(v, dim / count, order=1, mode="mirror", prefilter=False)

    f = np.full(dim, -900.0, "f")
    for a, c, w, d, h, b, dip in blocks:
        di = x - a - b * np.maximum(0, y)
        dj = z - c + 0.135 * np.maximum(0, y)
        u = di / w + 0.107 * dj / d
        v = dj / d - 0.18 * u
        size = np.maximum(np.abs(u) + 0.13 * np.abs(v), np.abs(v) + 0.27 * np.abs(u))
        size = np.maximum(size, np.abs(u * 0.81 - v * 0.82))
        base = (
            1.0
            - (0.176 if bluff else 0.278) * np.clip(y / h, -1, 1)
            + 0.185 * np.clip(-y / (2.75 * band), -0.3, 1)
        )
        side = (base - size) * min(w, d)
        if bluff:
            # The turf cap erodes slowly. Undercut the vertical cliff below it.
            cap = h + dip * di + 0.069 * dj - 0.05 * np.abs(dj) - y
            side += band * (
                0.38 * np.sin(0.86 * y / band + 0.03 * x / band)
                + 0.31 * np.sin((1.74 * y + 0.28 * x) / band)
            )
        else:
            cap = h + dip * di + 0.13 * dj - 0.23 * np.abs(dj) - y
        np.maximum(f, np.minimum(side, cap), out=f)
    fault = noise(4.48)
    fold = noise(1.39)
    if bluff:
        cap_mask = np.clip(-np.gradient(f, float(cell), axis=1), 0.0, 1.0)
        f += (
            band
            * (1.0 - 0.83 * cap_mask)
            * (1.62 * fault + 0.87 * fold + 0.55 * noise(0.627) + 0.267 * noise(0.391))
        )
        f += band * cap_mask * (0.96 * noise(8.97) + 0.226 * noise(2.34))
    else:
        f += band * (1.2 * fault + 0.49 * fold + 0.272 * noise(0.618) + 0.169 * noise(0.267))
    # Subvertical joints cut across the dipping beds. Leaving gaps in the
    # joint mask keeps seams intermittent on the lit faces.
    u = (
        (x - (0.147 + 0.052 * sin(8 * bearing)) * y + 0.239 * z) / band
        + 0.233 * fault
        + 0.047 * fold
    )
    v = (y - 0.236 * x - 0.09 * z) / band + 0.224 * fault + 0.053 * fold
    joints = np.minimum(np.abs(np.sin(1.415 * u)), np.abs(np.sin(0.893 * u + 0.23 * v + 1.417)))
    cut = band * (1.0 - 0.89 * cap_mask) if bluff else band
    f -= cut * (1.048 * np.exp(-42 * joints * joints) * np.clip(0.94 + 0.93 * fold, 0.0, 1.0))
    f += cut * (
        0.131 * np.sin(3.53 * v)
        + 0.226 * (v * 1.53 % 1.0 - 0.5)
        - 0.35 * np.exp(-14 * np.sin(2.5 * v) ** 2)
    )
    # Talus accumulates at the toe. Erode slots in the exposed flat cap.
    if bluff:
        f += (
            (1.0 - cap_mask)
            * band
            * np.clip(1.0 - y / (2.37 * band), 0.0, 1.0)
            * (0.63 + 0.68 * fold + 2.46 * noise(2.427))
        )
        f -= (
            0.427
            * band
            * np.exp(-0.8 * (u * 1.63 % 8.0 - 4.0) ** 2)
            * np.clip(0.34 + 0.73 * fault, 0.0, 1.0)
        )
    if distance == 0:
        # Leave an uncut bedrock seat under the tower's lowest granite course.
        np.maximum(f, np.minimum(5.61 - np.hypot(x, z), 2.35 - y), out=f)
    f[:, 0:2, :] = -40.0
    f[[0, -1], :, :] = -40.0
    f[:, :, [0, -1]] = -40.0
    f[:, -1, :] = -40.0
    f = nd.gaussian_filter(f, 0.51)
    voids, _ = nd.label(f <= 0)
    f[(voids != 0) & (voids != voids[0, 0, 0])] = cell
    del voids
    labels, count = nd.label(f > 0)
    if count > 1:
        keep = np.bincount(labels.ravel()) > max(72, (1.18 * band / cell) ** 3)
        f[~keep[labels]] = np.minimum(f[~keep[labels]], -0.01)
    del labels, fault, fold, u, v, joints
    points, faces, _, _ = marching_cubes(f, 0, allow_degenerate=False)
    del f
    solid = Manifold(
        Mesh(np.ascontiguousarray(points, dtype="f"), np.ascontiguousarray(faces, dtype="uint32"))
    )
    tolerance = 0.64
    for _ in range(5):
        simplified = solid.simplify(tolerance)
        ratio = simplified.num_tri() / budget
        if 0.93 <= ratio <= 1.08:
            break
        tolerance *= np.clip(ratio**0.72, 0.53, 1.88)
    result = simplified.to_mesh()
    faces = result.tri_verts
    points = origin + cell * result.vert_properties.astype("d")
    edges = np.sort(np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]]), axis=1)
    _, links = np.unique(edges, axis=0, return_counts=True)
    if not len(edges) or not np.all(links == 2):
        raise RuntimeError(f"Open or pinched shell at {bearing}")
    x, y, z = points.T
    u, v = sin(bearing), cos(bearing)
    points = np.stack([x * v + (z + distance) * u, y + LEVEL, x * u - (z + distance) * v], axis=1)
    a, b, c = points[faces].transpose(1, 0, 2)
    if np.sum(a * np.cross(b, c)) < 0:
        faces = faces[:, ::-1]
    print(
        f"Outcrop {bearing:.3f} rad, {distance} m, {len(faces):,} faces, peak {y.max():.1f} m",
        flush=True,
    )
    return points.astype("f"), faces.astype("i")


def build(path):
    total = 0
    parts, indices = [], []
    for index, spec in enumerate(MASSES):
        points, faces = relief(spec, 71419 + index * 997)
        parts.append(points)
        indices.append(faces + total)
        total += len(points)
    np.savez(
        path,
        points=np.concatenate(parts),
        faces=np.concatenate(indices),
        grid=GRID,
        extent=EXTENT,
        level=LEVEL,
        parts=list(map(len, parts)),
        indices=list(map(len, indices)),
    )


def shoreline(data, out):
    # SDF and elevation refer to the same triangulated rock. Positive distance
    # points to open water. Probe normals are averaged across small clefts.
    dx = 2 * EXTENT / GRID
    height, shadow, moon = data.transpose(2, 0, 1)
    stone = height > 0.0
    sdf = (nd.distance_transform_edt(~stone) - nd.distance_transform_edt(stone)) * dx
    smooth = nd.gaussian_filter(sdf, 1.95)
    z, x = np.gradient(smooth, dx)

    def channel(c):
        return np.rint(np.clip(c, 0, 1) * 255.0).astype("uint8")

    # The receiver must unpack the two penumbras before bilinear filtering.
    def penumbra(field):
        return np.rint(nd.gaussian_filter(field, 1.34) * 15.0).astype("uint8")

    values = np.stack(
        [
            channel(0.5 + sdf / 72.0),
            channel((height + 18.0) / 38.0),
            (penumbra(shadow) << 4) | penumbra(moon),
        ],
        axis=2,
    )
    Image.fromarray(values).save(out / "soundings.png", optimize=True)

    def sample(field, where):
        return nd.map_coordinates(field, where.T, order=1)

    rows = []
    for path in find_contours(nd.gaussian_filter(sdf, 0.75), 0.0):
        s = np.r_[0.0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))] * dx
        if s[-1] < 8 or not np.allclose(path[0], path[-1]):
            continue
        arc = np.linspace(0.0, s[-1], int(np.ceil(s[-1] / 0.59)), endpoint=False)
        q = np.stack([np.interp(arc, s, u) for u in path.T], axis=1)
        site = (q[:, ::-1] + 0.5) * dx - EXTENT
        n = np.stack([sample(x, q), sample(z, q)], axis=1)
        length = np.linalg.norm(n, axis=1).clip(0.01)
        n /= length[:, None]
        # Roll past the lee side, keeping each connected windward strip intact.
        eligible = (n @ np.array([0.83, 0.56]) < 0.08) & (length > 0.27)
        if eligible.all() or not np.any(eligible):
            continue
        first = np.flatnonzero(~eligible)[0]
        a = []
        for i in range(first - len(q) + 1, first + 1):
            if eligible[i]:
                a.append([round(float(k), 3) for k in [*site[i], *n[i]]])
            else:
                if len(a) > 4:
                    rows.append(a)
                a = []
    print(len(rows), "windward runs,", sum(map(len, rows)), "probes")
    strips = [",\n    ".join(map(json.dumps, row)) for row in rows]
    chains = ",\n  ".join(f"[\n    {strip}\n  ]" for strip in strips)
    (out / "shoals.json").write_text(f"[\n  {chains}\n]\n")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, default=DEFAULT)
    parser.add_argument("--blender", default="blender")
    parser.add_argument("--samples", type=int, default=36)
    args = parser.parse_args()
    out = args.out.resolve()
    out.mkdir(exist_ok=True, parents=True)
    with tempfile.TemporaryDirectory(prefix="skerries-") as tmp:
        relief_file = Path(tmp) / "relief.npz"
        build(relief_file)
        subprocess.run(
            [
                args.blender,
                "--background",
                "--factory-startup",
                "--python-exit-code",
                "1",
                "--python",
                str(HERE / "skerries.py"),
                "--",
                str(relief_file),
                str(out),
                str(args.samples),
            ],
            check=True,
        )
        shoreline(np.load(relief_file.with_suffix(".npy")), out)


if __name__ == "__main__":
    main()
