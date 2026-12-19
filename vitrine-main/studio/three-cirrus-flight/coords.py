"""Coordinate conversions, math utilities, and asset paths for `three-cirrus-flight`."""

from __future__ import annotations

import os

import numpy as np
from mathutils import Matrix, Vector

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT_ASSETS_DIR = os.path.join(REPO_ROOT, "public", "assets", "three-cirrus-flight")
STUDIO_DIR = os.path.dirname(os.path.abspath(__file__))

CIRRUS_GLB_PATH = os.path.join(OUT_ASSETS_DIR, "cirrus-sr22t.glb")
CIRRUS_BLEND_PATH = os.path.join(STUDIO_DIR, "cirrus_sr22t.blend")

# Runtime Y-up (-Z forward, +X starboard, +Y up) -> Blender Z-up (+Y forward, +X starboard, +Z up)
C_RT_TO_BL = Matrix(
    (
        (1.0, 0.0, 0.0, 0.0),
        (0.0, 0.0, -1.0, 0.0),
        (0.0, 1.0, 0.0, 0.0),
        (0.0, 0.0, 0.0, 1.0),
    )
)
C_BL_TO_RT = C_RT_TO_BL.inverted()


def rt_to_bl(x: float, y: float, z: float) -> Vector:
    return Vector((x, -z, y))


def bl_to_rt(v: Vector) -> Vector:
    return Vector((v.x, v.z, -v.y))


def mat_rt_to_bl(m_rt: Matrix) -> Matrix:
    return C_RT_TO_BL @ m_rt @ C_BL_TO_RT


def smoothstep(e0, e1, x):
    denom = e1 - e0
    if isinstance(denom, np.ndarray) or isinstance(x, np.ndarray):
        t = np.clip((x - e0) / np.where(np.abs(denom) < 1e-6, 1e-6, denom), 0.0, 1.0)
    else:
        t = max(0.0, min(1.0, (x - e0) / (denom if abs(denom) > 1e-6 else 1e-6)))
    return t * t * (3.0 - 2.0 * t)
