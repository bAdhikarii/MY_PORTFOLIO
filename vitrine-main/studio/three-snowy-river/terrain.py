"""Deterministic terrain, shoreline, and coordinate-bridge helpers for `three-snowy-river`."""

from __future__ import annotations

import math

from mathutils import Euler, Matrix, Vector

# Exact mirror of src/scenes/three-snowy-river/geometry.ts constants
WATER_Y = 0.0
SLAB_HALF_X = 6.3
SLAB_HALF_Z = 6.1
SLAB_CENTER_Z = 1.7
SLAB_CORNER_R = 0.06
SLAB_BOTTOM_Y = -2.55


def hash3(x: float, y: float, z: float) -> float:
    s = math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453123
    return s - math.floor(s)


def noise2d(x: float, z: float) -> float:
    ix = math.floor(x)
    iz = math.floor(z)
    fx = x - ix
    fz = z - iz
    ux = fx * fx * (3.0 - 2.0 * fx)
    uz = fz * fz * (3.0 - 2.0 * fz)
    a = hash3(ix, 0.0, iz)
    b = hash3(ix + 1.0, 0.0, iz)
    c = hash3(ix, 0.0, iz + 1.0)
    d = hash3(ix + 1.0, 0.0, iz + 1.0)
    return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz


def fbm2d(x: float, z: float, octaves: int = 4) -> float:
    total = 0.0
    amp = 0.5
    freq = 1.0
    norm = 0.0
    for _ in range(octaves):
        total += noise2d(x * freq, z * freq) * amp
        norm += amp
        freq *= 2.04
        amp *= 0.49
    return total / norm


def noise3d(x: float, y: float, z: float) -> float:
    ix, iy, iz = math.floor(x), math.floor(y), math.floor(z)
    fx, fy, fz = x - ix, y - iy, z - iz
    ux = fx * fx * (3.0 - 2.0 * fx)
    uy = fy * fy * (3.0 - 2.0 * fy)
    uz = fz * fz * (3.0 - 2.0 * fz)
    n000 = hash3(ix, iy, iz)
    n100 = hash3(ix + 1, iy, iz)
    n010 = hash3(ix, iy + 1, iz)
    n110 = hash3(ix + 1, iy + 1, iz)
    n001 = hash3(ix, iy, iz + 1)
    n101 = hash3(ix + 1, iy, iz + 1)
    n011 = hash3(ix, iy + 1, iz + 1)
    n111 = hash3(ix + 1, iy + 1, iz + 1)
    nx00 = n000 + (n100 - n000) * ux
    nx10 = n010 + (n110 - n010) * ux
    nx01 = n001 + (n101 - n001) * ux
    nx11 = n011 + (n111 - n011) * ux
    nxy0 = nx00 + (nx10 - nx00) * uy
    nxy1 = nx01 + (nx11 - nx01) * uy
    return nxy0 + (nxy1 - nxy0) * uz


def fbm3d(x: float, y: float, z: float, octaves: int = 4) -> float:
    total = 0.0
    amp = 0.5
    freq = 1.0
    norm = 0.0
    for _ in range(octaves):
        total += noise3d(x * freq, y * freq, z * freq) * amp
        norm += amp
        freq *= 2.03
        amp *= 0.49
    return total / norm


def ridged3d(x: float, y: float, z: float, octaves: int = 4) -> float:
    total = 0.0
    amp = 0.5
    freq = 1.0
    norm = 0.0
    for _ in range(octaves):
        n = 1.0 - abs(noise3d(x * freq, y * freq, z * freq) * 2.0 - 1.0)
        total += n * n * amp
        norm += amp
        freq *= 2.08
        amp *= 0.48
    return total / norm


def smoothstep(e0: float, e1: float, x: float) -> float:
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0)))
    return t * t * (3.0 - 2.0 * t)


def slab_signed_distance(x: float, z: float) -> float:
    cz = z - SLAB_CENTER_Z
    qx = abs(x) - (SLAB_HALF_X - SLAB_CORNER_R)
    qz = abs(cz) - (SLAB_HALF_Z - SLAB_CORNER_R)
    out_d = math.hypot(max(qx, 0.0), max(qz, 0.0))
    in_d = min(max(qx, qz), 0.0)
    return out_d + in_d - SLAB_CORNER_R


def cove_shoreline_z(x: float) -> float:
    left_prom = 2.05 * smoothstep(0.4, -3.6, x)
    right_cove = -1.25 * smoothstep(-1.5, 4.2, x)
    bend = math.sin(x * 0.58 + 0.4) * 0.34 + math.cos(x * 1.15) * 0.14
    return left_prom + right_cove + bend


def sample_terrain_height(x: float, z: float) -> float:
    shore_z = cove_shoreline_z(x)
    dist_inland = shore_z - z
    deep_basin = smoothstep(-0.18, -2.65, dist_inland) * 1.68
    bank_blend = smoothstep(-0.78, 0.68, dist_inland)
    base_elev = -0.40 - deep_basin + bank_blend * (0.72 + deep_basin)
    rear_ridge = smoothstep(0.7, 4.1, dist_inland) * 0.96
    left_knoll = smoothstep(2.4, 5.8, -x) * smoothstep(-1.5, 2.5, dist_inland) * 0.42
    drift = (fbm2d(x * 0.42 + 3.1, z * 0.42 - 1.7, 4) - 0.5) * 0.24 * bank_blend
    micro = (fbm2d(x * 1.45 - 2.3, z * 1.45 + 4.1, 3) - 0.5) * 0.055 * bank_blend
    bed_relief = (fbm2d(x * 0.72 - 1.4, z * 0.72 + 2.6, 3) - 0.5) * 0.28 * (1.0 - bank_blend)
    shelter_flat = 1.0 - smoothstep(0.4, 1.5, math.hypot(x + 3.85, z + 1.85)) * 0.45
    landing_flat = 1.0 - smoothstep(0.4, 1.3, math.hypot(x + 1.9, z - 0.05)) * 0.35
    return (
        base_elev
        + (rear_ridge + left_knoll + drift) * shelter_flat * landing_flat
        + micro
        + bed_relief
    )


def sample_slab_perimeter(segments: int = 180, inset: float = 0.0) -> list[tuple[float, float]]:
    pts: list[tuple[float, float]] = []
    for i in range(segments):
        theta = (i / segments) * math.pi * 2.0
        dx, dz = math.cos(theta), math.sin(theta)
        lo, hi = 1.0, 11.5
        for _ in range(18):
            mid = (lo + hi) * 0.5
            if slab_signed_distance(dx * mid, SLAB_CENTER_Z + dz * mid) < -inset:
                lo = mid
            else:
                hi = mid
        r = (lo + hi) * 0.5
        pts.append((dx * r, SLAB_CENTER_Z + dz * r))
    return pts


def to_bl(tx: float, ty: float, tz: float) -> Vector:
    """Map Three.js (x, y_up, z_front) to Blender (x, -z_front, y_up) for glTF Y-up export."""
    return Vector((tx, -tz, ty))


def mat_three_to_bl(
    tx: float,
    ty: float,
    tz: float,
    ry: float = 0.0,
    rx: float = 0.0,
    rz: float = 0.0,
) -> Matrix:
    """Build Blender transform matching Three.js position (tx,ty,tz) and Euler XYZ(rx,ry,rz)."""
    loc = Matrix.Translation(to_bl(tx, ty, tz))
    rot = Euler((rx, -rz, ry), "XYZ").to_matrix().to_4x4()
    return loc @ rot
