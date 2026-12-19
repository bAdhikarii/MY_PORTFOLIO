"""Leopard 2A7V roadwheels, sprockets, and Diehl 570FT continuous tracks builder."""

from __future__ import annotations

import math

import bmesh
import bpy
from mathutils import Vector
from mesh_helpers import join_objects_preserve_smooth, make_box, make_cylinder, make_mesh


def build_leopard_running_gear() -> dict[str, bpy.types.Object]:
    def make_one_wheel(name_sfx: str) -> bpy.types.Object:
        rw_parts = []
        for ox in (-0.096, 0.096):
            prof = [
                (0.180, ox - 0.058),
                (0.282, ox - 0.058),
                (0.294, ox - 0.044),
                (0.294, ox + 0.044),
                (0.282, ox + 0.058),
                (0.180, ox + 0.058),
            ]
            n_rot = 28
            rings = [
                [
                    (px, math.cos((i / n_rot) * math.tau) * r, math.sin((i / n_rot) * math.tau) * r)
                    for (r, px) in prof
                ]
                for i in range(n_rot)
            ]
            bm_t = bmesh.new()
            bm_rings = [[bm_t.verts.new(p) for p in r] for r in rings]
            np_len = len(prof)
            for i in range(n_rot):
                r0, r1 = bm_rings[i], bm_rings[(i + 1) % n_rot]
                for j in range(np_len):
                    jn = (j + 1) % np_len
                    bm_t.faces.new((r0[j], r1[j], r1[jn], r0[jn]))
            rw_parts.append(make_mesh(f"rw_t_{name_sfx}_{ox}", bm_t, smooth=True))
        rw_parts.append(
            make_cylinder(
                f"rw_d_{name_sfx}",
                0.215,
                0.215,
                0.175,
                24,
                (0, 0, 0),
                rot_deg=(0, 90, 0),
                smooth=True,
            )
        )
        rw_parts.append(
            make_cylinder(
                f"rw_h_{name_sfx}",
                0.098,
                0.078,
                0.30,
                18,
                (0, 0, 0),
                rot_deg=(0, 90, 0),
                bevel=0.008,
                smooth=True,
            )
        )
        for bi in range(8):
            ba = (bi / 8.0) * math.tau
            rw_parts.append(
                make_cylinder(
                    f"rw_b_{name_sfx}_{bi}",
                    0.015,
                    0.015,
                    0.26,
                    6,
                    (0, math.cos(ba) * 0.148, math.sin(ba) * 0.148),
                    rot_deg=(0, 90, 0),
                    smooth=False,
                )
            )
        return join_objects_preserve_smooth(f"rw_{name_sfx}", rw_parts, smooth=None)

    wheel_proto = make_one_wheel("proto")
    wheel_objs = []
    for side in (-1, 1):
        for wi in range(7):
            dup = wheel_proto.copy()
            dup.data = wheel_proto.data.copy()
            dup.location = Vector((side * 1.02, -1.78 + wi * 0.595, 0.305))
            bpy.context.scene.collection.objects.link(dup)
            wheel_objs.append(dup)
    bpy.data.objects.remove(wheel_proto, do_unlink=True)
    bpy.context.view_layer.update()
    all_wheels = join_objects_preserve_smooth("LeopardRoadwheels", wheel_objs, smooth=None)

    sp_parts = [
        make_cylinder(
            "sp_drum",
            0.245,
            0.245,
            0.28,
            24,
            (0, 0, 0),
            rot_deg=(0, 90, 0),
            bevel=0.008,
            smooth=True,
        ),
        make_cylinder(
            "sp_hub",
            0.142,
            0.112,
            0.35,
            18,
            (0, 0, 0),
            rot_deg=(0, 90, 0),
            bevel=0.008,
            smooth=True,
        ),
    ]
    for side_ring in (-0.122, 0.122):
        for ti in range(12):
            ta = (ti / 12.0) * math.tau
            sp_parts.append(
                make_box(
                    f"sp_t_{side_ring}_{ti}",
                    (0.038, 0.060, 0.044),
                    (side_ring, math.cos(ta) * 0.272, math.sin(ta) * 0.272),
                    rot_deg=(math.degrees(ta), 0, 0),
                    bevel=0.004,
                )
            )
    sp_proto = join_objects_preserve_smooth("sp_proto", sp_parts, smooth=None)
    sp_objs = []
    for side in (-1, 1):
        dup = sp_proto.copy()
        dup.data = sp_proto.data.copy()
        dup.location = Vector((side * 1.02, -2.28, 0.50))
        bpy.context.scene.collection.objects.link(dup)
        sp_objs.append(dup)
    bpy.data.objects.remove(sp_proto, do_unlink=True)
    bpy.context.view_layer.update()
    all_sprockets = join_objects_preserve_smooth("LeopardSprockets", sp_objs, smooth=None)

    loop_pts = [
        (-2.34, 0.66),
        (-2.48, 0.50),
        (-2.32, 0.29),
        (-1.82, 0.044),
        (-1.20, 0.042),
        (-0.60, 0.042),
        (0.00, 0.042),
        (0.60, 0.042),
        (1.20, 0.042),
        (1.80, 0.044),
        (2.38, 0.29),
        (2.54, 0.50),
        (2.38, 0.68),
        (1.45, 0.72),
        (0.45, 0.70),
        (-0.55, 0.72),
        (-1.55, 0.70),
    ]
    dense_pts: list[Vector] = []
    n_lp = len(loop_pts)
    for i in range(n_lp):
        p0 = Vector((0.0, loop_pts[i][0], loop_pts[i][1]))
        p1 = Vector((0.0, loop_pts[(i + 1) % n_lp][0], loop_pts[(i + 1) % n_lp][1]))
        steps = max(1, int(round((p1 - p0).length / 0.140)))
        for s in range(steps):
            dense_pts.append(p0.lerp(p1, s / steps))

    trk_parts: list[bpy.types.Object] = []
    bm_band = bmesh.new()
    half_w, thick = 0.220, 0.036
    n_d = len(dense_pts)
    in_l, in_r, out_l, out_r = [], [], [], []
    for i in range(n_d):
        tang = (dense_pts[(i + 1) % n_d] - dense_pts[(i - 1) % n_d]).normalized()
        out_n = Vector((0.0, tang.z, -tang.y)).normalized()
        p_in = dense_pts[i] - out_n * (thick * 0.5)
        p_out = dense_pts[i] + out_n * (thick * 0.5)
        in_l.append(bm_band.verts.new((-half_w, p_in.y, p_in.z)))
        in_r.append(bm_band.verts.new((half_w, p_in.y, p_in.z)))
        out_l.append(bm_band.verts.new((-half_w, p_out.y, p_out.z)))
        out_r.append(bm_band.verts.new((half_w, p_out.y, p_out.z)))
    for i in range(n_d):
        j = (i + 1) % n_d
        bm_band.faces.new((out_l[i], out_r[i], out_r[j], out_l[j]))
        bm_band.faces.new((in_r[i], in_l[i], in_l[j], in_r[j]))
        bm_band.faces.new((in_l[i], out_l[i], out_l[j], in_l[j]))
        bm_band.faces.new((out_r[i], in_r[i], in_r[j], out_r[j]))
    trk_parts.append(make_mesh("trk_band", bm_band, smooth=False))
    for i in range(n_d):
        tang = (dense_pts[(i + 1) % n_d] - dense_pts[(i - 1) % n_d]).normalized()
        out_n = Vector((0.0, tang.z, -tang.y)).normalized()
        angle_x = math.degrees(math.atan2(tang.z, tang.y))
        pad_c = dense_pts[i] + out_n * 0.028
        for px_off in (-0.102, 0.102):
            trk_parts.append(
                make_box(
                    f"trk_pad_{i}_{px_off}",
                    (0.172, 0.094, 0.028),
                    (px_off, pad_c.y, pad_c.z),
                    rot_deg=(angle_x, 0, 0),
                    bevel=0.004,
                    bevel_seg=1,
                )
            )
        if i % 2 == 0:
            horn_c = dense_pts[i] - out_n * 0.044
            trk_parts.append(
                make_box(
                    f"trk_horn_{i}",
                    (0.042, 0.055, 0.060),
                    (0.0, horn_c.y, horn_c.z),
                    rot_deg=(angle_x, 0, 0),
                    bevel=0.004,
                    bevel_seg=1,
                )
            )
    trk_proto = join_objects_preserve_smooth("trk_proto", trk_parts, smooth=None)
    trk_objs = []
    for side in (-1, 1):
        dup = trk_proto.copy()
        dup.data = trk_proto.data.copy()
        dup.location = Vector((side * 1.02, 0.0, 0.0))
        bpy.context.scene.collection.objects.link(dup)
        trk_objs.append(dup)
    bpy.data.objects.remove(trk_proto, do_unlink=True)
    bpy.context.view_layer.update()
    all_tracks = join_objects_preserve_smooth("LeopardTracks", trk_objs, smooth=None)

    return {
        "LeopardRoadwheels": all_wheels,
        "LeopardSprockets": all_sprockets,
        "LeopardTracks": all_tracks,
    }
