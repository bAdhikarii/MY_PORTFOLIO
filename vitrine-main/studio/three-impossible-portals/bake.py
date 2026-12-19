"""Hemisphere Vertex-AO, edge-wear baking, and clean box UV finalizer."""

from __future__ import annotations

import math

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mesh_helpers import clean_bmesh_topology


def generate_hemisphere_dirs(n_samples: int = 24) -> list[Vector]:
    dirs = []
    golden = math.pi * (3.0 - math.sqrt(5.0))
    for i in range(n_samples):
        u = (i + 0.5) / n_samples
        r = math.sqrt(u)
        theta = golden * i
        dirs.append(
            Vector((r * math.cos(theta), r * math.sin(theta), math.sqrt(max(0.0, 1.0 - u))))
        )
    return dirs


HEMI_DIRS = generate_hemisphere_dirs(24)


def finalize_mesh_with_ao_and_uv(
    obj: bpy.types.Object,
    ao_dist: float = 0.55,
    uv_scale: float = 0.55,
    is_foliage: bool = False,
) -> None:
    """Apply modifiers, triangulate, ensure box UVs, and bake linear FLOAT_COLOR AO (`COLOR_0`)."""
    depsgraph = bpy.context.evaluated_depsgraph_get()
    eval_ob = obj.evaluated_get(depsgraph)
    me = eval_ob.to_mesh()

    bm = bmesh.new()
    bm.from_mesh(me)
    eval_ob.to_mesh_clear()

    obj.modifiers.clear()
    clean_bmesh_topology(bm, weld_dist=5e-5, fill_holes=not is_foliage)
    bmesh.ops.triangulate(bm, faces=bm.faces[:], quad_method="BEAUTY", ngon_method="BEAUTY")
    clean_bmesh_topology(bm, weld_dist=2e-5, fill_holes=not is_foliage)
    bm.normal_update()
    bm.verts.ensure_lookup_table()
    bm.faces.ensure_lookup_table()

    uv_layer = bm.loops.layers.uv.active
    need_box_uv = uv_layer is None
    if uv_layer is not None:
        deg_uv = 0
        for f in bm.faces:
            if len(f.loops) >= 3:
                u0, v0 = f.loops[0][uv_layer].uv
                u1, v1 = f.loops[1][uv_layer].uv
                u2, v2 = f.loops[2][uv_layer].uv
                if 0.5 * abs((u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0)) < 1e-10:
                    deg_uv += 1
        if deg_uv > 0:
            need_box_uv = True
    if need_box_uv:
        uv_layer = bm.loops.layers.uv.verify()
        for f in bm.faces:
            n = f.normal
            anx, any_, anz = abs(n.x), abs(n.y), abs(n.z)
            for loop in f.loops:
                p = loop.vert.co
                if anz >= anx and anz >= any_:
                    loop[uv_layer].uv = (p.x * uv_scale, p.y * uv_scale)
                elif anx >= any_:
                    loop[uv_layer].uv = (p.y * uv_scale, p.z * uv_scale)
                else:
                    loop[uv_layer].uv = (p.x * uv_scale, p.z * uv_scale)

    bvh = None if is_foliage else BVHTree.FromBMesh(bm)
    vert_ao = [1.0] * len(bm.verts)

    if is_foliage:
        zs = [v.co.z for v in bm.verts]
        zmin, zspan = min(zs), max(1e-4, max(zs) - min(zs))
        for v in bm.verts:
            vert_ao[v.index] = max(0.45, min(1.0, 0.45 + ((v.co.z - zmin) / zspan) * 0.55))
    else:
        for v in bm.verts:
            p = v.co
            n = v.normal.normalized() if v.normal.length > 1e-6 else Vector((0, 0, 1))
            ref = Vector((1, 0, 0)) if abs(n.x) < 0.85 else Vector((0, 1, 0))
            t1 = n.cross(ref).normalized()
            t2 = n.cross(t1).normalized()
            hits = 0.0
            origin = p + n * 0.003
            for hd in HEMI_DIRS:
                ray_dir = (t1 * hd.x + t2 * hd.y + n * hd.z).normalized()
                loc, _hn, _fi, dist = bvh.ray_cast(origin, ray_dir, ao_dist)
                if loc is not None and dist is not None:
                    hits += 1.0 - (dist / ao_dist) * 0.65
            ao = max(0.26, min(1.0, 1.0 - (hits / len(HEMI_DIRS)) * 1.15))
            conv = 0.0
            if v.link_edges:
                for e in v.link_edges:
                    other = e.other_vert(v)
                    diff = other.co - p
                    if diff.length > 1e-5:
                        conv += max(0.0, -diff.normalized().dot(n))
                conv /= len(v.link_edges)
            vert_ao[v.index] = max(0.26, min(1.0, ao + conv * 0.08))

    bm.to_mesh(obj.data)
    bm.free()

    mesh = obj.data
    while len(mesh.color_attributes) > 0:
        mesh.color_attributes.remove(mesh.color_attributes[0])
    col_attr = mesh.color_attributes.new(name="AO", type="FLOAT_COLOR", domain="CORNER")
    mesh.color_attributes.active_color = col_attr
    mesh.color_attributes.render_color_index = 0

    n_loops = len(mesh.loops)
    loop_verts = np.empty(n_loops, dtype=np.int32)
    mesh.loops.foreach_get("vertex_index", loop_verts)
    ao_arr = np.array(vert_ao, dtype=np.float32)[loop_verts]
    rgba = np.ones((n_loops, 4), dtype=np.float32)
    rgba[:, 0] = ao_arr
    rgba[:, 1] = ao_arr
    rgba[:, 2] = ao_arr
    col_attr.data.foreach_set("color", rgba.ravel())

    mesh.materials.clear()
