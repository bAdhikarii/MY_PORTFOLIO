"""Crater submerged debris and battlefield prop library for `three-leopard-battlefield`."""

from __future__ import annotations

import math

import bmesh
import bpy
from _shared.bpy_utils import create_loft_mesh
from mathutils import Euler, Matrix, Vector
from mesh_helpers import (
    import_polyhaven_mesh,
    join_objects_preserve_smooth,
    make_box,
    make_cylinder,
)


def build_crater_submerged_debris() -> dict[str, bpy.types.Object]:
    """Submerged fractured concrete rubble slabs and spent brass 120mm shell base stubs."""
    rubble_parts: list[bpy.types.Object] = []
    casing_parts: list[bpy.types.Object] = []

    chunk_specs = [
        (-0.55, 0.22, 0.025, (0.30, 0.21, 0.09), (12, -8, 25)),
        (0.42, -0.35, 0.03, (0.36, 0.24, 0.10), (-9, 14, -40)),
        (0.12, 0.48, 0.025, (0.24, 0.18, 0.08), (6, 11, 65)),
        (-0.28, -0.44, 0.025, (0.28, 0.18, 0.08), (-14, -6, 15)),
        (0.68, 0.18, 0.04, (0.22, 0.16, 0.07), (10, -12, 80)),
        (-0.68, -0.15, 0.04, (0.20, 0.18, 0.07), (-7, 9, -20)),
    ]
    for ci, (cx, cy, cz, sz, rot) in enumerate(chunk_specs):
        rubble_parts.append(
            make_box(f"cr_rb_{ci}", sz, (cx, cy, cz), rot_deg=rot, bevel=0.018, bevel_seg=1)
        )

    casing_specs = [
        (-0.18, 0.14, 0.018, 22.0),
        (0.28, 0.05, 0.018, -48.0),
        (-0.04, -0.22, 0.018, 74.0),
        (0.48, 0.34, 0.024, 115.0),
        (-0.42, 0.38, 0.024, -18.0),
    ]
    for si, (sx, sy, sz, yaw) in enumerate(casing_specs):
        casing_parts.append(
            make_cylinder(
                f"cr_sh_{si}",
                0.032,
                0.030,
                0.088,
                12,
                (sx, sy, sz),
                rot_deg=(88.0, 0.0, yaw),
                bevel=0.004,
            )
        )

    return {
        "CraterSubmergedRubble": join_objects_preserve_smooth(
            "CraterSubmergedRubble", rubble_parts, smooth=False
        ),
        "CraterBrassCasings": join_objects_preserve_smooth(
            "CraterBrassCasings", casing_parts, smooth=True
        ),
    }


def build_battlefield_props(polyhaven_cache: str) -> dict[str, bpy.types.Object]:
    props: dict[str, bpy.types.Object] = {
        "PropJerseyBarrierA": import_polyhaven_mesh(
            polyhaven_cache,
            "concrete_road_barrier",
            "PropJerseyBarrierA",
            target_height=0.82,
            target_tris=1800,
        ),
        "PropJerseyBarrierB": import_polyhaven_mesh(
            polyhaven_cache,
            "concrete_road_barrier_02",
            "PropJerseyBarrierB",
            target_height=0.82,
            target_tris=1800,
        ),
    }

    n_dr = 28
    drum_prof = [
        (0.000, 0.00),
        (0.285, 0.00),
        (0.292, 0.02),
        (0.288, 0.27),
        (0.304, 0.29),
        (0.304, 0.32),
        (0.288, 0.34),
        (0.288, 0.56),
        (0.304, 0.58),
        (0.304, 0.61),
        (0.288, 0.63),
        (0.292, 0.87),
        (0.298, 0.895),
        (0.282, 0.90),
        (0.270, 0.89),
        (0.268, 0.14),
        (0.000, 0.14),
    ]
    drum_rings = [
        [
            (math.cos((s / n_dr) * math.tau) * r, math.sin((s / n_dr) * math.tau) * r, z)
            for s in range(n_dr)
        ]
        for (r, z) in drum_prof[1:-1]
    ]
    props["PropBurningDrum"] = create_loft_mesh(
        "PropBurningDrum", drum_rings, cap_start=True, cap_end=True, smooth=True
    )

    mc_parts = [
        make_box("mc_body", (0.82, 0.44, 0.36), (0.0, 0.0, 0.21), bevel=0.010),
        make_box("mc_lid", (0.86, 0.48, 0.06), (0.0, 0.0, 0.41), bevel=0.008),
        make_box("mc_foot_l", (0.12, 0.44, 0.04), (-0.32, 0.0, 0.02), bevel=0.005),
        make_box("mc_foot_r", (0.12, 0.44, 0.04), (0.32, 0.0, 0.02), bevel=0.005),
    ]
    for sx in (-0.38, 0.0, 0.38):
        mc_parts.append(
            make_box(f"mc_batten_f_{sx}", (0.06, 0.025, 0.35), (sx, 0.23, 0.21), bevel=0.004)
        )
        mc_parts.append(
            make_box(f"mc_batten_b_{sx}", (0.06, 0.025, 0.35), (sx, -0.23, 0.21), bevel=0.004)
        )
    for sy in (-0.16, 0.16):
        mc_parts.append(
            make_box(f"mc_clasp_{sy}", (0.05, 0.03, 0.09), (0.0, sy * 1.48, 0.36), bevel=0.004)
        )
    for sx in (-0.43, 0.43):
        mc_parts.append(
            make_box(f"mc_hand_{sx}", (0.035, 0.16, 0.045), (sx, 0.0, 0.26), bevel=0.005)
        )
    props["PropMilitaryCrate"] = join_objects_preserve_smooth(
        "PropMilitaryCrate", mc_parts, smooth=False
    )

    ab_parts = [
        make_box("ab_body", (0.32, 0.17, 0.21), (0.0, 0.0, 0.105), bevel=0.009),
        make_box("ab_lid", (0.34, 0.19, 0.038), (0.0, 0.0, 0.22), bevel=0.006),
        make_box("ab_latch", (0.03, 0.055, 0.11), (0.17, 0.0, 0.17), bevel=0.004),
        make_box("ab_hinge", (0.028, 0.08, 0.05), (-0.17, 0.0, 0.20), bevel=0.004),
        make_box("ab_handle", (0.12, 0.022, 0.024), (0.0, 0.0, 0.255), bevel=0.004),
    ]
    props["PropAmmoBox"] = join_objects_preserve_smooth("PropAmmoBox", ab_parts, smooth=False)

    single_bag = import_polyhaven_mesh(
        polyhaven_cache, "cement_bag", "single_sandbag_src", target_max_dim=0.48, target_tris=280
    )
    bxs = [v.co.x for v in single_bag.data.vertices]
    bys = [v.co.y for v in single_bag.data.vertices]
    if (max(bys) - min(bys)) > (max(bxs) - min(bxs)):
        bm_rot = bmesh.new()
        bm_rot.from_mesh(single_bag.data)
        bmesh.ops.rotate(bm_rot, matrix=Matrix.Rotation(math.pi * 0.5, 3, "Z"), verts=bm_rot.verts)
        bm_rot.to_mesh(single_bag.data)
        bm_rot.free()
    bag_zs = [v.co.z for v in single_bag.data.vertices]
    bag_h = max(0.08, max(bag_zs) - min(bag_zs))
    sb_instances: list[bpy.types.Object] = []
    for ci, (cz, count, arc_r, span_rad) in enumerate(
        [(0.0, 6, 1.38, 1.48), (bag_h * 0.80, 5, 1.36, 1.24), (bag_h * 1.58, 4, 1.34, 0.96)]
    ):
        for bi in range(count):
            frac = (bi / max(1, count - 1)) - 0.5
            ang = frac * span_rad
            dup = single_bag.copy()
            dup.data = single_bag.data.copy()
            dup.location = Vector((math.sin(ang) * arc_r, math.cos(ang) * arc_r - arc_r, cz))
            dup.rotation_euler = Euler(
                (0.0, ((bi + ci) % 2 - 0.5) * 0.04, -ang + ((bi % 3) - 1) * 0.03), "XYZ"
            )
            bpy.context.scene.collection.objects.link(dup)
            sb_instances.append(dup)
    bpy.data.objects.remove(single_bag, do_unlink=True)
    bpy.context.view_layer.update()
    props["PropSandbagWall"] = join_objects_preserve_smooth(
        "PropSandbagWall", sb_instances, smooth=True
    )

    props["PropRubbleA"] = import_polyhaven_mesh(
        polyhaven_cache, "rock_07", "PropRubbleA", target_max_dim=0.92, target_tris=1100
    )
    props["PropRubbleB"] = import_polyhaven_mesh(
        polyhaven_cache,
        "rock_07",
        "PropRubbleB",
        target_max_dim=1.08,
        target_tris=1100,
        rot_z_deg=118.0,
    )
    bm_rb = bmesh.new()
    bm_rb.from_mesh(props["PropRubbleB"].data)
    bmesh.ops.scale(bm_rb, vec=(1.18, 0.86, 0.72), verts=bm_rb.verts)
    zs_rb = [v.co.z for v in bm_rb.verts]
    if zs_rb:
        bmesh.ops.translate(bm_rb, vec=(0.0, 0.0, -min(zs_rb)), verts=bm_rb.verts)
    bm_rb.normal_update()
    bm_rb.to_mesh(props["PropRubbleB"].data)
    bm_rb.free()

    hh_parts = []
    for idx, rot in enumerate([(54.7, 0.0, 0.0), (54.7, 0.0, 120.0), (54.7, 0.0, 240.0)]):
        web = make_box(f"hh_w_{idx}", (0.024, 0.11, 1.24), (0, 0, 0), bevel=0.004)
        fl1 = make_box(f"hh_f1_{idx}", (0.11, 0.024, 1.24), (0, 0.055, 0), bevel=0.004)
        fl2 = make_box(f"hh_f2_{idx}", (0.11, 0.024, 1.24), (0, -0.055, 0), bevel=0.004)
        beam = join_objects_preserve_smooth(f"hh_b_{idx}", [web, fl1, fl2])
        beam.rotation_euler = Euler(tuple(math.radians(a) for a in rot), "XYZ")
        beam.location = Vector((0.0, 0.0, 0.44))
        bpy.context.view_layer.update()
        hh_parts.append(beam)
    hh_parts.append(
        make_box("hh_gusset", (0.19, 0.19, 0.19), (0, 0, 0.44), rot_deg=(25, 35, 15), bevel=0.008)
    )
    props["PropCzechHedgehog"] = join_objects_preserve_smooth(
        "PropCzechHedgehog", hh_parts, smooth=False
    )

    return props
