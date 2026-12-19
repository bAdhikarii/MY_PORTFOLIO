"""Mesh primitives, 3D fBm noise, and topology cleanup helpers for `three-impossible-portals`."""

from __future__ import annotations

import math

import bmesh
import bpy
from _shared.bpy_utils import (
    add_bevel,
    create_loft_mesh,
    make_mesh_obj,
    set_smooth,
    three_to_bl,
)
from mathutils import Matrix, Vector

t2b = three_to_bl


def ellipse_ring(
    cx: float,
    cy: float,
    cz: float,
    rx: float,
    ry: float,
    n: int = 24,
) -> list[tuple[float, float, float]]:
    return [
        (cx + math.cos((i / n) * math.tau) * rx, cy + math.sin((i / n) * math.tau) * ry, cz)
        for i in range(n)
    ]


def create_tube(
    name: str,
    points: list[tuple[float, float, float] | Vector],
    radii: list[float],
    n_seg: int = 12,
    oval_x: float = 1.0,
    oval_y: float = 1.0,
    cap_start: bool = True,
    cap_end: bool = True,
) -> bpy.types.Object:
    vecs = [Vector(p) for p in points]
    rings = []
    prev_n = None
    for i, p in enumerate(vecs):
        t = (vecs[min(len(vecs) - 1, i + 1)] - vecs[max(0, i - 1)]).normalized()
        if t.length < 1e-6:
            t = Vector((0, 0, 1))
        if prev_n is None:
            ref = Vector((1, 0, 0)) if abs(t.x) < 0.85 else Vector((0, 1, 0))
            n = t.cross(ref).normalized()
        else:
            n = prev_n - t * prev_n.dot(t)
            n = (t.cross(Vector((1, 0, 0))) if n.length < 1e-5 else n).normalized()
        prev_n = n
        b = t.cross(n).normalized()
        r = radii[i]
        rings.append(
            [
                (
                    p.x
                    + n.x * math.cos((s / n_seg) * math.tau) * r * oval_x
                    + b.x * math.sin((s / n_seg) * math.tau) * r * oval_y,
                    p.y
                    + n.y * math.cos((s / n_seg) * math.tau) * r * oval_x
                    + b.y * math.sin((s / n_seg) * math.tau) * r * oval_y,
                    p.z
                    + n.z * math.cos((s / n_seg) * math.tau) * r * oval_x
                    + b.z * math.sin((s / n_seg) * math.tau) * r * oval_y,
                )
                for s in range(n_seg)
            ]
        )
    return create_loft_mesh(name, rings, cap_start, cap_end)


def make_beveled_box(
    name: str,
    size_xyz: tuple[float, float, float],
    pos_xyz: tuple[float, float, float] | Vector,
    bevel: float = 0.012,
    segs: int = 2,
) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size_xyz, verts=bm.verts)
    bmesh.ops.translate(bm, vec=pos_xyz, verts=bm.verts)
    ob = make_mesh_obj(name, bm)
    if bevel > 0.0:
        add_bevel(ob, bevel, segs)
    set_smooth(ob, True)
    return ob


def _hash3(ix: int, iy: int, iz: int) -> float:
    n = math.sin(ix * 127.1 + iy * 311.7 + iz * 74.7) * 43758.5453123
    return n - math.floor(n)


def value_noise3(x: float, y: float, z: float) -> float:
    ix, iy, iz = math.floor(x), math.floor(y), math.floor(z)
    fx, fy, fz = x - ix, y - iy, z - iz
    ux = fx * fx * (3.0 - 2.0 * fx)
    uy = fy * fy * (3.0 - 2.0 * fy)
    uz = fz * fz * (3.0 - 2.0 * fz)
    c000 = _hash3(ix, iy, iz)
    c100 = _hash3(ix + 1, iy, iz)
    c010 = _hash3(ix, iy + 1, iz)
    c110 = _hash3(ix + 1, iy + 1, iz)
    c001 = _hash3(ix, iy, iz + 1)
    c101 = _hash3(ix + 1, iy, iz + 1)
    c011 = _hash3(ix, iy + 1, iz + 1)
    c111 = _hash3(ix + 1, iy + 1, iz + 1)
    x00 = c000 + (c100 - c000) * ux
    x10 = c010 + (c110 - c010) * ux
    x01 = c001 + (c101 - c001) * ux
    x11 = c011 + (c111 - c011) * ux
    y0 = x00 + (x10 - x00) * uy
    y1 = x01 + (x11 - x01) * uy
    return (y0 + (y1 - y0) * uz) * 2.0 - 1.0


def fbm3(x: float, y: float, z: float, octaves: int = 4) -> float:
    total, amp, freq, norm = 0.0, 0.5, 1.0, 0.0
    for _ in range(octaves):
        total += value_noise3(x * freq, y * freq, z * freq) * amp
        norm += amp
        amp *= 0.5
        freq *= 2.05
    return total / max(1e-6, norm)


def keep_connected_cluster_by_x(ob: bpy.types.Object, keep_min_x: bool = True) -> None:
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bm.verts.ensure_lookup_table()
    xs = [v.co.x for v in bm.verts]
    x_mid = (min(xs) + max(xs)) * 0.5
    to_del = [v for v in bm.verts if (v.co.x > x_mid if keep_min_x else v.co.x < x_mid)]
    if len(to_del) < len(bm.verts) * 0.85:
        bmesh.ops.delete(bm, geom=to_del, context="VERTS")
    bm.to_mesh(ob.data)
    bm.free()


def clean_bmesh_topology(
    bm: bmesh.types.BMesh,
    weld_dist: float = 1e-4,
    fill_holes: bool = False,
) -> None:
    """Weld UV-split seams, dissolve degenerate edges, drop duplicate/zero-area faces, and repair flaps."""
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=weld_dist)
    bmesh.ops.dissolve_degenerate(bm, dist=1e-5, edges=bm.edges)

    seen = set()
    bad_faces = []
    for f in bm.faces:
        if f.calc_area() < 1e-10:
            bad_faces.append(f)
            continue
        q = {(round(v.co.x, 5), round(v.co.y, 5), round(v.co.z, 5)) for v in f.verts}
        if len(q) < 3:
            bad_faces.append(f)
            continue
        key = tuple(sorted(q))
        if key in seen:
            bad_faces.append(f)
        else:
            seen.add(key)
    if bad_faces:
        bmesh.ops.delete(bm, geom=bad_faces, context="FACES")

    for _ in range(2):
        nm_edges = [e for e in bm.edges if not e.is_manifold and not e.is_boundary]
        if not nm_edges:
            break
        flap_faces = set()
        for e in nm_edges:
            if len(e.link_faces) > 2:
                ordered = sorted(e.link_faces, key=lambda f: f.calc_area())
                for extra_f in ordered[: len(ordered) - 2]:
                    flap_faces.add(extra_f)
        if not flap_faces:
            break
        bmesh.ops.delete(bm, geom=list(flap_faces), context="FACES")

    if fill_holes:
        boundary_edges = [e for e in bm.edges if e.is_boundary]
        if boundary_edges:
            bmesh.ops.holes_fill(bm, edges=boundary_edges, sides=0)

    loose_verts = [v for v in bm.verts if not v.link_faces]
    if loose_verts:
        bmesh.ops.delete(bm, geom=loose_verts, context="VERTS")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    if (
        len(bm.faces) >= 4
        and not any(e.is_boundary or (not e.is_manifold) for e in bm.edges)
        and bm.calc_volume(signed=True) < -1e-9
    ):
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
        bm.normal_update()


def normalize_and_decimate(
    ob: bpy.types.Object,
    target_size: float,
    size_axis: str = "max",
    rot_z_deg: float = 0.0,
    align_mode: str = "ground",
    target_tris: int = 2400,
) -> None:
    if abs(rot_z_deg) > 1e-4:
        ob.data.transform(Matrix.Rotation(math.radians(rot_z_deg), 4, "Z"))
    verts = ob.data.vertices
    xs = [v.co.x for v in verts]
    ys = [v.co.y for v in verts]
    zs = [v.co.z for v in verts]
    dx, dy, dz = max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs)
    cx, cy = (min(xs) + max(xs)) * 0.5, (min(ys) + max(ys)) * 0.5
    ref_dim = {"x": dx, "y": dy, "z": dz, "max": max(dx, dy, dz)}[size_axis]
    scale = target_size / max(1e-5, ref_dim)
    tz = (
        -min(zs)
        if align_mode == "ground"
        else (-max(zs) if align_mode == "hang" else -(min(zs) + max(zs)) * 0.5)
    )
    ob.data.transform(Matrix.Scale(scale, 4) @ Matrix.Translation(Vector((-cx, -cy, tz))))

    bm_pre = bmesh.new()
    bm_pre.from_mesh(ob.data)
    clean_bmesh_topology(bm_pre, weld_dist=2e-4, fill_holes=True)
    bm_pre.to_mesh(ob.data)
    bm_pre.free()

    tri_est = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    if tri_est > target_tris:
        dec = ob.modifiers.new("Decimate", "DECIMATE")
        dec.decimate_type = "COLLAPSE"
        dec.ratio = max(0.015, min(1.0, target_tris / float(tri_est)))
        dec.use_collapse_triangulate = True
    set_smooth(ob, True)
