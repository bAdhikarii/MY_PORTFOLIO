"""Sculpted Japanese station & portal realm hero props for `three-impossible-portals`."""

from __future__ import annotations

import contextlib
import math
import random

import bmesh
import bpy
from _shared.bpy_utils import create_loft_mesh, join_objects, make_mesh_obj, set_smooth
from mathutils import Vector
from mesh_helpers import create_tube, ellipse_ring, fbm3, make_beveled_box


def build_showa_postbox() -> bpy.types.Object:
    parts = [
        create_loft_mesh(
            "pb_body",
            [
                ellipse_ring(0, 0, 0.00, 0.255, 0.255, 28),
                ellipse_ring(0, 0, 0.07, 0.245, 0.245, 28),
                ellipse_ring(0, 0, 0.11, 0.155, 0.155, 28),
                ellipse_ring(0, 0, 0.45, 0.138, 0.138, 28),
                ellipse_ring(0, 0, 0.48, 0.232, 0.232, 28),
                ellipse_ring(0, 0, 0.53, 0.218, 0.218, 28),
                ellipse_ring(0, 0, 1.18, 0.218, 0.218, 28),
                ellipse_ring(0, 0, 1.21, 0.254, 0.254, 28),
                ellipse_ring(0, 0, 1.27, 0.248, 0.248, 28),
                ellipse_ring(0, 0, 1.33, 0.218, 0.218, 28),
                ellipse_ring(0, 0, 1.40, 0.155, 0.155, 28),
                ellipse_ring(0, 0, 1.45, 0.072, 0.072, 28),
                ellipse_ring(0, 0, 1.47, 0.014, 0.014, 28),
            ],
            True,
            True,
        ),
        make_beveled_box("pb_hood", (0.24, 0.095, 0.075), (0.0, -0.225, 1.14), 0.012, 2),
        make_beveled_box("pb_lip", (0.21, 0.04, 0.025), (0.0, -0.222, 1.075), 0.005, 2),
        make_beveled_box("pb_plaque", (0.155, 0.022, 0.185), (0.0, -0.218, 0.78), 0.004, 2),
        make_beveled_box("pb_h1", (0.025, 0.032, 0.065), (-0.215, -0.05, 0.64), 0.004, 2),
        make_beveled_box("pb_h2", (0.025, 0.032, 0.065), (-0.215, -0.05, 0.96), 0.004, 2),
        make_beveled_box("pb_lock", (0.024, 0.055, 0.075), (0.215, -0.04, 0.80), 0.005, 2),
    ]
    return join_objects("Prop_PostboxShowa", parts)


def build_myojin_torii() -> dict[str, bpy.types.Object]:
    """Kyoto Fushimi Inari Myojin Torii with stone pedestals, nemaki collars, and upturned kasagi."""
    verm, dark = [], []
    px, ph = 1.46, 3.68
    for side in (-1, 1):
        verm.append(
            create_tube(
                f"t_p_{side}",
                [
                    (side * px, 0, 0.16),
                    (side * (px - 0.042), 0, ph * 0.52),
                    (side * (px - 0.088), 0, ph),
                ],
                [0.168, 0.152, 0.136],
                n_seg=24,
            )
        )
        dark.append(
            create_loft_mesh(
                f"t_plinth_{side}",
                [
                    ellipse_ring(side * px, 0, -0.02, 0.34, 0.34, 8),
                    ellipse_ring(side * px, 0, 0.14, 0.32, 0.32, 8),
                    ellipse_ring(side * px, 0, 0.22, 0.27, 0.27, 8),
                ],
                True,
                True,
            )
        )
        dark.append(
            create_loft_mesh(
                f"t_k_{side}",
                [
                    ellipse_ring(side * px, 0, 0.20, 0.255, 0.255, 22),
                    ellipse_ring(side * px, 0, 0.42, 0.235, 0.235, 22),
                    ellipse_ring(side * px, 0, 0.62, 0.202, 0.202, 22),
                    ellipse_ring(side * px, 0, 0.72, 0.174, 0.174, 22),
                ],
                True,
                True,
            )
        )
        dark.append(
            create_loft_mesh(
                f"t_d_{side}",
                [
                    ellipse_ring(side * (px - 0.08), 0, ph - 0.18, 0.162, 0.162, 20),
                    ellipse_ring(side * (px - 0.084), 0, ph - 0.09, 0.185, 0.185, 20),
                    ellipse_ring(side * (px - 0.088), 0, ph - 0.01, 0.172, 0.172, 20),
                ],
                True,
                True,
            )
        )
        dark.append(
            make_beveled_box(
                f"t_w_{side}", (0.10, 0.30, 0.21), (side * (px - 0.068), 0, ph - 0.62), 0.014, 2
            )
        )
        dark.append(
            create_loft_mesh(
                f"t_band_{side}",
                [
                    ellipse_ring(side * (px - 0.055), 0, ph - 0.78, 0.156, 0.156, 20),
                    ellipse_ring(side * (px - 0.055), 0, ph - 0.72, 0.156, 0.156, 20),
                ],
                True,
                True,
            )
        )
    verm.append(make_beveled_box("t_nuki", (4.24, 0.165, 0.23), (0, 0, ph - 0.62), 0.018, 2))
    verm.append(make_beveled_box("t_strut", (0.26, 0.15, 0.56), (0, 0, ph - 0.26), 0.014, 2))
    dark.append(make_beveled_box("t_strut_cap", (0.32, 0.19, 0.06), (0, 0, ph - 0.50), 0.008, 2))
    s_pts, s_rad, k_pts, k_rad, cap_pts, cap_rad = [], [], [], [], [], []
    for i in range(19):
        u = (i / 18.0) * 2.0 - 1.0
        up = (u * u) ** 1.38
        s_pts.append((u * 2.46, 0.0, ph + 0.05 + up * 0.29))
        s_rad.append(0.118 + abs(u) * 0.018)
        k_pts.append((u * 2.72, 0.0, ph + 0.22 + up * 0.41))
        k_rad.append(0.152 + abs(u) * 0.032)
        cap_pts.append((u * 2.76, 0.0, ph + 0.34 + up * 0.43))
        cap_rad.append(0.088 + abs(u) * 0.016)
    verm.append(create_tube("t_shimaki", s_pts, s_rad, n_seg=8, oval_x=1.22, oval_y=0.72))
    dark.append(create_tube("t_kasagi", k_pts, k_rad, n_seg=8, oval_x=1.52, oval_y=0.62))
    dark.append(create_tube("t_cap", cap_pts, cap_rad, n_seg=6, oval_x=1.75, oval_y=0.38))
    return {
        "Prop_ToriiVermilion": join_objects("Prop_ToriiVermilion", verm),
        "Prop_ToriiDark": join_objects("Prop_ToriiDark", dark),
    }


def build_kasuga_lantern() -> bpy.types.Object:
    """Kyoto Kasuga Stone Lantern (Toro) with lotus base, lattice firebox, and warabite roof."""
    parts = [
        create_loft_mesh(
            "kl_base",
            [
                ellipse_ring(0, 0, 0.00, 0.38, 0.38, 6),
                ellipse_ring(0, 0, 0.12, 0.36, 0.36, 6),
                ellipse_ring(0, 0, 0.18, 0.28, 0.28, 6),
                ellipse_ring(0, 0, 0.26, 0.22, 0.22, 6),
                ellipse_ring(0, 0, 0.34, 0.138, 0.138, 12),
                ellipse_ring(0, 0, 0.58, 0.126, 0.126, 12),
                ellipse_ring(0, 0, 0.62, 0.156, 0.156, 12),
                ellipse_ring(0, 0, 0.66, 0.124, 0.124, 12),
                ellipse_ring(0, 0, 0.90, 0.120, 0.120, 12),
                ellipse_ring(0, 0, 0.97, 0.26, 0.26, 6),
                ellipse_ring(0, 0, 1.07, 0.31, 0.31, 6),
                ellipse_ring(0, 0, 1.11, 0.25, 0.25, 6),
            ],
            True,
            True,
        )
    ]
    for i in range(6):
        a = (i / 6) * math.tau
        px, py = math.cos(a) * 0.185, math.sin(a) * 0.185
        parts.append(
            create_tube(f"kl_m_{i}", [(px, py, 1.09), (px, py, 1.40)], [0.024, 0.022], n_seg=6)
        )
        ex, ey = math.cos(a) * 0.44, math.sin(a) * 0.44
        parts.append(
            create_tube(
                f"kl_scroll_{i}",
                [(ex * 0.85, ey * 0.85, 1.44), (ex, ey, 1.47), (ex * 1.04, ey * 1.04, 1.52)],
                [0.030, 0.024, 0.016],
                n_seg=6,
            )
        )
    parts.append(
        create_loft_mesh(
            "kl_roof",
            [
                ellipse_ring(0, 0, 1.38, 0.26, 0.26, 6),
                ellipse_ring(0, 0, 1.43, 0.47, 0.47, 6),
                ellipse_ring(0, 0, 1.49, 0.41, 0.41, 6),
                ellipse_ring(0, 0, 1.59, 0.24, 0.24, 6),
                ellipse_ring(0, 0, 1.67, 0.092, 0.092, 6),
                ellipse_ring(0, 0, 1.74, 0.068, 0.068, 6),
                ellipse_ring(0, 0, 1.82, 0.016, 0.016, 6),
            ],
            True,
            True,
        )
    )
    return join_objects("Prop_KyotoLantern", parts)


def build_kyoto_stone_step() -> bpy.types.Object:
    """Hand-hewn multi-slab mossy Kyoto mountain granite stair tread."""
    rng_s = random.Random(8842)
    parts = []
    widths = [1.06, 1.14, 1.08, 1.04]
    cur_x = -sum(widths) * 0.5
    for si, sw in enumerate(widths):
        cx = cur_x + sw * 0.5
        cur_x += sw
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        bmesh.ops.subdivide_edges(bm, edges=list(bm.edges), cuts=2, use_grid_fill=True)
        sd = 0.91 + rng_s.uniform(-0.03, 0.03)
        sh = 0.22 + rng_s.uniform(-0.012, 0.012)
        for v in bm.verts:
            lx = v.co.x * (sw - 0.025)
            ly = v.co.y * sd
            lz = v.co.z * sh
            n_ch = fbm3((cx + lx) * 3.2 + si * 4.1, ly * 3.2, lz * 5.0, 3)
            wear = -0.014 * max(0.0, 1.0 - abs(cx + lx) / 1.45) if v.co.z > 0.2 else 0.0
            edge_chip = max(0.0, abs(v.co.x) + abs(v.co.y) + abs(v.co.z) - 1.25) * 0.035
            v.co = Vector(
                (
                    cx + lx + n_ch * 0.022 - math.copysign(edge_chip, v.co.x),
                    ly + n_ch * 0.022 - math.copysign(edge_chip, v.co.y),
                    lz - sh * 0.5 + wear + n_ch * 0.015,
                )
            )
        ob = make_mesh_obj(f"kst_{si}", bm)
        set_smooth(ob, False)
        parts.append(ob)
    return join_objects("Prop_KyotoStoneStep", parts, smooth=False)


def build_tokyo_vending_cabinet() -> bpy.types.Object:
    """Detailed 3D Japanese street vending machine cabinet (jidohanbaiki)."""
    parts = [make_beveled_box("vm_back", (0.98, 0.44, 1.84), (0.0, 0.11, 0.96), 0.014, 2)]
    for side in (-1, 1):
        parts.append(
            make_beveled_box(
                f"vm_side_{side}", (0.085, 0.68, 1.84), (side * 0.448, 0.0, 0.96), 0.012, 2
            )
        )
        for vi in range(5):
            parts.append(
                make_beveled_box(
                    f"vm_vent_{side}_{vi}",
                    (0.024, 0.24, 0.022),
                    (side * 0.495, 0.08, 0.34 + vi * 0.052),
                    0.004,
                    1,
                )
            )
        parts.append(
            make_beveled_box(
                f"vm_panel_{side}", (0.014, 0.42, 0.86), (side * 0.492, -0.02, 1.24), 0.004, 1
            )
        )
    parts.append(make_beveled_box("vm_top", (1.02, 0.72, 0.11), (0.0, -0.01, 1.86), 0.014, 2))
    parts.append(make_beveled_box("vm_mid", (0.86, 0.24, 0.28), (0.0, -0.22, 0.78), 0.010, 2))
    parts.append(make_beveled_box("vm_bot", (0.86, 0.24, 0.16), (0.0, -0.22, 0.12), 0.010, 2))
    for sy in (1.04, 1.28, 1.52):
        parts.append(
            make_beveled_box(f"vm_shelf_{sy}", (0.80, 0.18, 0.026), (0.0, -0.20, sy), 0.004, 1)
        )
    parts.append(make_beveled_box("vm_chute_rim", (0.64, 0.05, 0.24), (0.0, -0.32, 0.40), 0.008, 2))
    for fx in (-0.38, 0.38):
        for fy in (-0.24, 0.24):
            parts.append(
                create_tube(
                    f"vm_foot_{fx}_{fy}", [(fx, fy, 0.0), (fx, fy, 0.06)], [0.036, 0.026], n_seg=8
                )
            )
    return join_objects("Prop_TokyoVending", parts, smooth=True)


def build_izakaya_chochin() -> bpy.types.Object:
    """Horizontally bamboo-ribbed oval paper Izakaya lantern (chochin)."""
    rings = []
    n_seg = 20
    n_rings = 26
    for i in range(n_rings + 1):
        t = i / n_rings
        z = -0.48 + t * 0.46
        profile = math.sin(max(0.06, min(0.94, t)) * math.pi) ** 0.56
        rib = 1.0 + math.sin(t * 10.0 * math.tau) * 0.042 * math.sin(t * math.pi)
        r = (0.072 + 0.108 * profile) * rib
        rings.append(
            [
                (math.cos((s / n_seg) * math.tau) * r, math.sin((s / n_seg) * math.tau) * r, z)
                for s in range(n_seg)
            ]
        )
    return create_loft_mesh("Prop_IzakayaLantern", rings, cap_start=True, cap_end=True)


def build_jhook_umbrella() -> dict[str, bpy.types.Object]:
    j_pts = [(0.0, 0.0, 0.72), (0.0, 0.0, 0.81)]
    for i in range(1, 17):
        a = (i / 16.0) * math.pi
        j_pts.append((0.0, -(0.046 - math.cos(a) * 0.046), 0.81 + math.sin(a) * 0.046))
    j_pts.append((0.0, -0.092, 0.79))
    handle = create_tube("Prop_UmbrellaHandle", j_pts, [0.011] * len(j_pts), n_seg=14)

    rings = []
    for z, rb, pl in [
        (0.06, 0.008, 0.001),
        (0.18, 0.022, 0.004),
        (0.38, 0.036, 0.008),
        (0.56, 0.042, 0.009),
        (0.66, 0.032, 0.005),
        (0.71, 0.012, 0.001),
    ]:
        rings.append(
            [
                (
                    math.cos((s / 24) * math.tau) * (rb + math.cos((s / 24) * math.tau * 8) * pl),
                    math.sin((s / 24) * math.tau) * (rb + math.cos((s / 24) * math.tau * 8) * pl),
                    z,
                )
                for s in range(24)
            ]
        )
    canopy = create_loft_mesh("Prop_UmbrellaCanopy", rings, True, True)
    return {"Prop_UmbrellaHandle": handle, "Prop_UmbrellaCanopy": canopy}


def build_kyoto_bamboo_cluster() -> dict[str, bpy.types.Object]:
    """5-culm Japanese Moso bamboo grove with raised nodal rings and leaf sprays."""
    rng = random.Random(7741)
    stalk_parts = []
    bm_leaves = bmesh.new()

    culms = [
        (0.0, 0.0, 4.9, 0.044, 0.16, 0.08),
        (0.32, -0.18, 4.5, 0.038, -0.14, 0.12),
        (-0.28, -0.22, 5.2, 0.042, 0.10, -0.18),
        (0.18, 0.26, 4.2, 0.034, -0.18, -0.10),
        (-0.34, 0.16, 4.7, 0.036, 0.14, 0.15),
    ]

    for ci, (bx, by, height, r_base, lean_x, lean_y) in enumerate(culms):
        n_nodes = 11
        pts = []
        rads = []
        node_positions = []
        for k in range(n_nodes):
            t = k / (n_nodes - 1)
            z = t * height
            bend = t * t
            px = bx + lean_x * bend
            py = by + lean_y * bend
            r = r_base * (1.0 - t * 0.42)
            if 0 < k < n_nodes - 1:
                pts.append((px, py, z - 0.025))
                rads.append(r)
                pts.append((px, py, z))
                rads.append(r * 1.19)
                pts.append((px, py, z + 0.025))
                rads.append(r)
                node_positions.append(Vector((px, py, z)))
            else:
                pts.append((px, py, z))
                rads.append(r)
        stalk_parts.append(create_tube(f"bam_{ci}", pts, rads, n_seg=10))

        for np_idx, npos in enumerate(node_positions[4:]):
            n_twigs = 3
            for ti in range(n_twigs):
                az = (ci * 1.3 + np_idx * 2.1 + ti * 2.09) % math.tau
                twig_dir = Vector((math.cos(az), math.sin(az), 0.35)).normalized()
                t_end = npos + twig_dir * rng.uniform(0.32, 0.52)
                stalk_parts.append(
                    create_tube(f"tw_{ci}_{np_idx}_{ti}", [npos, t_end], [0.008, 0.003], n_seg=5)
                )
                for li in range(5):
                    frac = 0.35 + (li / 4.0) * 0.65
                    l_root = npos.lerp(t_end, frac)
                    la = az + (li - 2) * 0.42 + rng.uniform(-0.15, 0.15)
                    ldir = Vector(
                        (math.cos(la), math.sin(la), rng.uniform(-0.35, 0.15))
                    ).normalized()
                    side = Vector((-ldir.y, ldir.x, 0.0)).normalized()
                    llen = rng.uniform(0.22, 0.34)
                    lwid = rng.uniform(0.032, 0.048)
                    p0 = l_root
                    p1 = l_root + ldir * (llen * 0.38) + side * lwid + Vector((0, 0, 0.015))
                    p2 = l_root + ldir * llen - Vector((0, 0, 0.045))
                    p3 = l_root + ldir * (llen * 0.38) - side * lwid + Vector((0, 0, 0.015))
                    v0 = bm_leaves.verts.new(p0)
                    v1 = bm_leaves.verts.new(p1)
                    v2 = bm_leaves.verts.new(p2)
                    v3 = bm_leaves.verts.new(p3)
                    with contextlib.suppress(ValueError):
                        bm_leaves.faces.new((v0, v1, v2, v3))

    leaves_ob = make_mesh_obj("Prop_KyotoBambooLeaves", bm_leaves)
    set_smooth(leaves_ob, False)
    return {
        "Prop_KyotoBambooStalks": join_objects("Prop_KyotoBambooStalks", stalk_parts, smooth=True),
        "Prop_KyotoBambooLeaves": leaves_ob,
    }
