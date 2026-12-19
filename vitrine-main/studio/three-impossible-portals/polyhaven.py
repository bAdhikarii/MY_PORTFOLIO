"""Poly Haven glTF prop & Kyoto maple tree import/split pipeline."""

from __future__ import annotations

import contextlib
import math
import os
import random

import bmesh
import bpy
from _shared.bpy_utils import join_objects, make_mesh_obj, set_smooth
from mathutils import Matrix, Vector
from mesh_helpers import (
    clean_bmesh_topology,
    keep_connected_cluster_by_x,
    normalize_and_decimate,
)


def import_polyhaven_gltf(
    cache_dir: str,
    asset_id: str,
    out_name: str,
    target_size: float,
    size_axis: str = "max",
    rot_z_deg: float = 0.0,
    align_mode: str = "ground",
    target_tris: int = 2400,
    split_single_x: bool = False,
) -> bpy.types.Object | None:
    asset_dir = os.path.join(cache_dir, asset_id)
    if not os.path.isdir(asset_dir):
        print(f"  [WARN] Missing Poly Haven cache: {asset_dir}")
        return None
    gltfs = [f for f in os.listdir(asset_dir) if f.endswith(".gltf") or f.endswith(".glb")]
    if not gltfs:
        return None
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(asset_dir, gltfs[0]))
    imported = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in imported if o.type == "MESH"]
    for o in imported:
        if o not in meshes:
            bpy.data.objects.remove(o, do_unlink=True)
    bpy.context.view_layer.update()
    ob = join_objects(out_name, meshes)
    if split_single_x:
        keep_connected_cluster_by_x(ob, keep_min_x=True)
    normalize_and_decimate(ob, target_size, size_axis, rot_z_deg + 180.0, align_mode, target_tris)
    return ob


def import_polyhaven_tree_split(
    cache_dir: str,
    asset_id: str,
    target_height: float = 4.6,
) -> dict[str, bpy.types.Object]:
    asset_dir = os.path.join(cache_dir, asset_id)
    gltfs = [f for f in os.listdir(asset_dir) if f.endswith(".gltf") or f.endswith(".glb")]
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(asset_dir, gltfs[0]))
    imported = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in imported if o.type == "MESH"]
    for o in imported:
        if o not in meshes:
            bpy.data.objects.remove(o, do_unlink=True)
    bpy.context.view_layer.update()

    bm_bark = bmesh.new()
    bm_leaves = bmesh.new()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    for ob in meshes:
        mat_names = [m.name.lower() if m else "" for m in ob.data.materials]
        eval_ob = ob.evaluated_get(depsgraph)
        me = eval_ob.to_mesh()
        me.transform(ob.matrix_world)
        bm_src = bmesh.new()
        bm_src.from_mesh(me)
        eval_ob.to_mesh_clear()
        bpy.data.objects.remove(ob, do_unlink=True)

        for is_leaf_target, dst in ((False, bm_bark), (True, bm_leaves)):
            v_map = {}
            for f in bm_src.faces:
                mname = mat_names[f.material_index] if f.material_index < len(mat_names) else ""
                is_leaf = ("leaf" in mname) or ("leaves" in mname) or ("foliage" in mname)
                if is_leaf != is_leaf_target:
                    continue
                new_vs = []
                for v in f.verts:
                    if v.index not in v_map:
                        v_map[v.index] = dst.verts.new(v.co)
                    new_vs.append(v_map[v.index])
                with contextlib.suppress(ValueError):
                    dst.faces.new(new_vs)
        bm_src.free()

    bark_ob = make_mesh_obj("Prop_KyotoMapleTrunk", bm_bark)
    leaves_ob = make_mesh_obj("Prop_KyotoMapleLeaves", bm_leaves)

    all_vs = list(bark_ob.data.vertices) + list(leaves_ob.data.vertices)
    xs = [v.co.x for v in all_vs]
    ys = [v.co.y for v in all_vs]
    zs = [v.co.z for v in all_vs]
    cx, cy = (min(xs) + max(xs)) * 0.5, (min(ys) + max(ys)) * 0.5
    scale = target_height / max(1e-5, max(zs) - min(zs))
    t_mat = Matrix.Scale(scale, 4) @ Matrix.Translation(Vector((-cx, -cy, -min(zs))))

    bark_ob.data.transform(t_mat)
    leaves_ob.data.transform(t_mat)

    bm_bark_clean = bmesh.new()
    bm_bark_clean.from_mesh(bark_ob.data)
    clean_bmesh_topology(bm_bark_clean, weld_dist=4e-4, fill_holes=True)
    bm_bark_clean.to_mesh(bark_ob.data)
    bm_bark_clean.free()

    bark_tris = sum(len(p.vertices) - 2 for p in bark_ob.data.polygons)
    if bark_tris > 3200:
        dec = bark_ob.modifiers.new("Decimate", "DECIMATE")
        dec.decimate_type = "COLLAPSE"
        dec.ratio = max(0.008, 3200.0 / float(bark_tris))
        dec.use_collapse_triangulate = True
    set_smooth(bark_ob, True)

    # Replace decimated canopy triangles with arched 3D momiji spray cards (0..1 UV)
    bm_l = bmesh.new()
    uv_l = bm_l.loops.layers.uv.verify()
    leaf_pts = [Vector(v.co) for v in leaves_ob.data.vertices]
    rng_m = random.Random(202611)
    n_cards = 84
    if leaf_pts:
        step_p = max(1, len(leaf_pts) // n_cards)
        sampled = [leaf_pts[i] for i in range(0, len(leaf_pts), step_p)][:n_cards]
        for center in sampled:
            yaw = rng_m.uniform(0.0, math.tau)
            pitch = rng_m.uniform(-0.18, 0.42)
            roll = rng_m.uniform(-0.52, 0.52)
            flen = rng_m.uniform(0.68, 1.05)
            fwid = flen * rng_m.uniform(0.84, 1.08)
            cy_w, sy_w = math.cos(yaw), math.sin(yaw)
            dx, dy = cy_w, sy_w
            sx, sy = -sy_w, cy_w
            cr, sr = math.cos(roll), math.sin(roll)
            rows = []
            for s in range(3):
                t = s / 2.0
                dist = (t - 0.18) * flen
                z_arch = (
                    math.sin(pitch) * dist
                    + math.sin(t * math.pi) * flen * 0.14
                    - 0.12 * flen * (t * t)
                )
                px = center.x + dx * dist
                py = center.y + dy * dist
                pz = center.z + z_arch
                hw = fwid * 0.5
                cup = fwid * 0.06
                vl = bm_l.verts.new((px - sx * hw * cr, py - sy * hw * cr, pz - hw * sr - cup))
                vm = bm_l.verts.new((px, py, pz + cup * 0.5))
                vr = bm_l.verts.new((px + sx * hw * cr, py + sy * hw * cr, pz + hw * sr - cup))
                rows.append((vl, vm, vr))
            for s in range(2):
                t0, t1 = s / 2.0, (s + 1) / 2.0
                l0, m0, r0 = rows[s]
                l1, m1, r1 = rows[s + 1]
                for quad, u0, u1 in (((l0, m0, m1, l1), 0.0, 0.5), ((m0, r0, r1, m1), 0.5, 1.0)):
                    with contextlib.suppress(ValueError):
                        f = bm_l.faces.new(quad)
                        f.loops[0][uv_l].uv = (u0, t0)
                        f.loops[1][uv_l].uv = (u1, t0)
                        f.loops[2][uv_l].uv = (u1, t1)
                        f.loops[3][uv_l].uv = (u0, t1)
    bmesh.ops.recalc_face_normals(bm_l, faces=bm_l.faces)
    bm_l.to_mesh(leaves_ob.data)
    bm_l.free()
    set_smooth(leaves_ob, True)

    return {"Prop_KyotoMapleTrunk": bark_ob, "Prop_KyotoMapleLeaves": leaves_ob}
