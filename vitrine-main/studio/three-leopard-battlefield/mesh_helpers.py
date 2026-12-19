"""Hard-surface primitives, lofted tubes, and Poly Haven loader for `three-leopard-battlefield`."""

from __future__ import annotations

import math
import os

import bmesh
import bpy
from _shared.bpy_utils import add_bevel, create_loft_mesh, make_mesh_obj, set_smooth
from mathutils import Euler, Matrix, Vector


def make_mesh(name: str, bm: bmesh.types.BMesh, smooth: bool = False) -> bpy.types.Object:
    return make_mesh_obj(name, bm, smooth=smooth, recalc_normals=True)


def make_box(
    name: str,
    size: tuple[float, float, float],
    center: tuple[float, float, float] = (0.0, 0.0, 0.0),
    rot_deg: tuple[float, float, float] = (0.0, 0.0, 0.0),
    bevel: float = 0.01,
    bevel_seg: int = 2,
) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if any(abs(a) > 1e-5 for a in rot_deg):
        rmat = Euler(tuple(math.radians(a) for a in rot_deg), "XYZ").to_matrix()
        bmesh.ops.rotate(bm, matrix=rmat, verts=bm.verts)
    bmesh.ops.translate(bm, vec=center, verts=bm.verts)
    ob = make_mesh(name, bm, smooth=False)
    if bevel > 0.0:
        add_bevel(ob, bevel, bevel_seg, 28.0)
    return ob


def make_cylinder(
    name: str,
    r1: float,
    r2: float,
    depth: float,
    segments: int = 16,
    center: tuple[float, float, float] = (0.0, 0.0, 0.0),
    rot_deg: tuple[float, float, float] = (0.0, 0.0, 0.0),
    bevel: float = 0.0,
    smooth: bool = True,
) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segments,
        radius1=r1,
        radius2=r2,
        depth=depth,
    )
    if any(abs(a) > 1e-5 for a in rot_deg):
        rmat = Euler(tuple(math.radians(a) for a in rot_deg), "XYZ").to_matrix()
        bmesh.ops.rotate(bm, matrix=rmat, verts=bm.verts)
    bmesh.ops.translate(bm, vec=center, verts=bm.verts)
    ob = make_mesh(name, bm, smooth=smooth)
    if bevel > 0.0:
        add_bevel(ob, bevel, 2, 35.0)
    return ob


def make_extruded_profile_x(
    name: str,
    profile_yz: list[tuple[float, float]],
    x_min: float,
    x_max: float,
    bevel: float = 0.015,
    bevel_seg: int = 2,
) -> bpy.types.Object:
    bm = bmesh.new()
    v_left = [bm.verts.new((x_min, y, z)) for (y, z) in profile_yz]
    v_right = [bm.verts.new((x_max, y, z)) for (y, z) in profile_yz]
    bm.faces.new(v_right)
    bm.faces.new(list(reversed(v_left)))
    n = len(profile_yz)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((v_left[i], v_right[i], v_right[j], v_left[j]))
    ob = make_mesh(name, bm, smooth=False)
    if bevel > 0.0:
        add_bevel(ob, bevel, bevel_seg, 24.0)
    return ob


def make_extruded_profile_z(
    name: str,
    profile_xy: list[tuple[float, float]],
    z_min: float,
    z_max: float,
    bevel: float = 0.015,
    bevel_seg: int = 2,
) -> bpy.types.Object:
    bm = bmesh.new()
    v_bot = [bm.verts.new((x, y, z_min)) for (x, y) in profile_xy]
    v_top = [bm.verts.new((x, y, z_max)) for (x, y) in profile_xy]
    bm.faces.new(v_top)
    bm.faces.new(list(reversed(v_bot)))
    n = len(profile_xy)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((v_bot[i], v_bot[j], v_top[j], v_top[i]))
    ob = make_mesh(name, bm, smooth=False)
    if bevel > 0.0:
        add_bevel(ob, bevel, bevel_seg, 24.0)
    return ob


def create_tube_along_curve(
    name: str,
    points: list[tuple[float, float, float]],
    radii: list[float],
    n_seg: int = 10,
    cap_start: bool = True,
    cap_end: bool = True,
    smooth: bool = True,
) -> bpy.types.Object:
    vecs = [Vector(p) for p in points]
    rings = []
    prev_n = None
    for i, p in enumerate(vecs):
        if i == 0:
            t = (vecs[1] - vecs[0]).normalized()
        elif i == len(vecs) - 1:
            t = (vecs[-1] - vecs[-2]).normalized()
        else:
            t = (vecs[i + 1] - vecs[i - 1]).normalized()
        if t.length < 1e-6:
            t = Vector((0, 0, 1))
        if prev_n is None:
            ref = Vector((1, 0, 0)) if abs(t.x) < 0.85 else Vector((0, 1, 0))
            n = t.cross(ref).normalized()
        else:
            n = prev_n - t * prev_n.dot(t)
            if n.length < 1e-5:
                ref = Vector((1, 0, 0)) if abs(t.x) < 0.85 else Vector((0, 1, 0))
                n = t.cross(ref).normalized()
            else:
                n.normalize()
        prev_n = n
        b = t.cross(n).normalized()
        r = radii[i]
        ring = []
        for s in range(n_seg):
            a = (s / n_seg) * math.tau
            pt = p + n * (math.cos(a) * r) + b * (math.sin(a) * r)
            ring.append((pt.x, pt.y, pt.z))
        rings.append(ring)
    return create_loft_mesh(name, rings, cap_start=cap_start, cap_end=cap_end, smooth=smooth)


def join_objects_preserve_smooth(
    name: str,
    objs: list[bpy.types.Object],
    smooth: bool | None = None,
) -> bpy.types.Object:
    """Merge mesh objects while preserving existing per-face smooth flags when `smooth=None`."""
    depsgraph = bpy.context.evaluated_depsgraph_get()
    bm_merged = bmesh.new()
    for ob in objs:
        eval_ob = ob.evaluated_get(depsgraph)
        me = eval_ob.to_mesh()
        me.transform(ob.matrix_world)
        bm_merged.from_mesh(me)
        eval_ob.to_mesh_clear()
        bpy.data.objects.remove(ob, do_unlink=True)
    mesh = bpy.data.meshes.new(name)
    bmesh.ops.recalc_face_normals(bm_merged, faces=bm_merged.faces)
    bm_merged.normal_update()
    bm_merged.to_mesh(mesh)
    bm_merged.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    if smooth is not None:
        set_smooth(obj, smooth)
    return obj


def import_polyhaven_mesh(
    cache_dir: str,
    asset_id: str,
    out_name: str,
    target_height: float | None = None,
    target_max_dim: float | None = None,
    target_tris: int = 2000,
    rot_z_deg: float = 0.0,
    bend_streetlamp: bool = False,
) -> bpy.types.Object:
    asset_dir = os.path.join(cache_dir, asset_id)
    gltf_files = [f for f in os.listdir(asset_dir) if f.endswith(".gltf") or f.endswith(".glb")]
    if not gltf_files:
        raise FileNotFoundError(f"No glTF found for {asset_id} in {asset_dir}")
    filepath = os.path.join(asset_dir, gltf_files[0])

    existing = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=filepath)
    imported = [ob for ob in bpy.data.objects if ob not in existing]
    bpy.context.view_layer.update()

    depsgraph = bpy.context.evaluated_depsgraph_get()
    bm = bmesh.new()
    for ob in imported:
        if ob.type == "MESH":
            eval_ob = ob.evaluated_get(depsgraph)
            me = eval_ob.to_mesh()
            me.transform(ob.matrix_world)
            bm.from_mesh(me)
            eval_ob.to_mesh_clear()
    for ob in imported:
        bpy.data.objects.remove(ob, do_unlink=True)

    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-4)
    boundary_edges = [e for e in bm.edges if e.is_boundary]
    if boundary_edges:
        bmesh.ops.holes_fill(bm, edges=boundary_edges, sides=0)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    if abs(rot_z_deg) > 1e-4:
        bmesh.ops.rotate(
            bm, matrix=Matrix.Rotation(math.radians(rot_z_deg), 3, "Z"), verts=bm.verts
        )

    xs = [v.co.x for v in bm.verts]
    ys = [v.co.y for v in bm.verts]
    zs = [v.co.z for v in bm.verts]
    cx, cy, zmin = 0.5 * (min(xs) + max(xs)), 0.5 * (min(ys) + max(ys)), min(zs)
    bmesh.ops.translate(bm, vec=(-cx, -cy, -zmin), verts=bm.verts)

    sx, sy, sz = max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs)
    scale_f = 1.0
    if target_height is not None and sz > 1e-5:
        scale_f = target_height / sz
    elif target_max_dim is not None and max(sx, sy, sz) > 1e-5:
        scale_f = target_max_dim / max(sx, sy, sz)
    if abs(scale_f - 1.0) > 1e-5:
        bmesh.ops.scale(bm, vec=(scale_f, scale_f, scale_f), verts=bm.verts)

    if bend_streetlamp:
        bend_start_z = 0.78
        bend_angle = math.radians(21.0)
        for v in bm.verts:
            if v.co.z > bend_start_z:
                dz = v.co.z - bend_start_z
                t = min(1.0, dz / 0.55)
                ang = bend_angle * (0.5 * t + 0.5) if dz > 0.55 else bend_angle * 0.5 * t * t
                v.co.x = v.co.x + math.sin(ang) * dz
                v.co.z = bend_start_z + math.cos(ang) * dz

    ob = make_mesh(out_name, bm, smooth=True)
    tri_est = sum(max(1, len(p.vertices) - 2) for p in ob.data.polygons)
    if tri_est > target_tris:
        mod = ob.modifiers.new("Decimate", "DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = max(0.002, min(1.0, target_tris / float(tri_est)))
        mod.use_collapse_triangulate = True
        bpy.context.view_layer.update()
        ob = join_objects_preserve_smooth(out_name, [ob], smooth=True)
    return ob
