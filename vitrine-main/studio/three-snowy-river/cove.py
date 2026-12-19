"""Geological cove builder: cliff boulders, dangling roots, riverbed stones, and ferns."""

from __future__ import annotations

import math

import bmesh
import bpy
from mathutils import Vector
from mesh_helpers import (
    add_curved_frond_card,
    add_sculpted_boulder,
    add_tapered_tube,
    create_mesh_object,
)
from terrain import (
    SLAB_BOTTOM_Y,
    SLAB_CENTER_Z,
    SLAB_HALF_X,
    SLAB_HALF_Z,
    WATER_Y,
    cove_shoreline_z,
    fbm2d,
    hash3,
    sample_slab_perimeter,
    sample_terrain_height,
    slab_signed_distance,
    to_bl,
)


def build_geological_cove(mats: dict[str, bpy.types.Material]) -> None:
    print(
        "[geo] Sculpting stratified quarry cliff terraces, boulders, moss, ferns, 260 dangling roots & deep underwater world..."
    )
    # 1a. Sculpted Shoreline Boulders + Cliff Outcrops
    bm_boulders = bmesh.new()
    boulder_specs = [
        (-4.35, 0.95, 0.78, 0.48, 0.68, 3.1, 0.48),
        (-3.45, 1.55, 0.70, 0.40, 0.58, 7.4, 0.52),
        (-2.25, 1.28, 0.52, 0.34, 0.46, 11.8, 0.42),
        (-4.85, -0.25, 0.88, 0.54, 0.74, 15.2, 0.38),
        (0.72, -1.35, 0.74, 0.42, 0.62, 19.6, 0.50),
        (3.35, -1.48, 0.80, 0.46, 0.64, 24.3, 0.46),
        (4.45, -1.18, 0.58, 0.36, 0.52, 28.7, 0.42),
        (-0.18, -0.88, 0.44, 0.28, 0.38, 33.1, 0.35),
        (-5.65, 2.15, 0.78, 0.58, 0.72, 37.5, 0.45),
        (5.45, -1.75, 0.72, 0.46, 0.62, 41.2, 0.44),
    ]
    for bx, bz, rx, ry, rz, seed, under in boulder_specs:
        by = sample_terrain_height(bx, bz) + ry * 0.16
        add_sculpted_boulder(bm_boulders, (bx, by, bz), rx, ry, rz, seed, subdiv=2, undercut=under)

    for i in range(36):
        frac = i / 35.0
        tx = -5.92 + frac * 11.84
        sz_shore = cove_shoreline_z(tx)
        if -2.35 < tx < -1.15:
            continue
        h1 = hash3(i * 4.3, 1.7, 8.1)
        h2 = hash3(i * 7.9, 3.1, 2.5)
        h3 = hash3(i * 2.7, 6.5, 9.3)
        if h1 < 0.16:
            continue
        z_up = sz_shore - 0.16 + (h1 - 0.5) * 0.52
        if slab_signed_distance(tx, z_up) < -0.20:
            y_up = sample_terrain_height(tx, z_up) - 0.05
            add_sculpted_boulder(
                bm_boulders,
                (tx, y_up, z_up),
                0.30 + h2 * 0.44,
                0.18 + h3 * 0.24,
                0.26 + h1 * 0.36,
                100.0 + i * 3.7,
                subdiv=2,
                undercut=0.35 + h2 * 0.25,
            )
        z_sub = sz_shore + 0.48 + h2 * 0.72
        if (
            h3 > 0.28
            and slab_signed_distance(tx, z_sub) < -0.24
            and not (0.3 < tx < 3.5 and 0.3 < z_sub < 3.3)
        ):
            y_sub = sample_terrain_height(tx, z_sub) + 0.02
            add_sculpted_boulder(
                bm_boulders,
                (tx, y_sub, z_sub),
                0.34 + h3 * 0.48,
                0.22 + h1 * 0.30,
                0.30 + h2 * 0.40,
                200.0 + i * 5.1,
                subdiv=2,
                undercut=0.28,
            )

    cliff_outcrops = [
        (-5.78, -3.45, 0.88, 0.78, 0.82),
        (-5.82, -2.15, 0.82, 0.68, 0.86),
        (-5.75, -0.75, 0.76, 0.62, 0.78),
        (-5.78, 0.65, 0.74, 0.56, 0.82),
        (-5.72, 1.95, 0.78, 0.48, 0.76),
        (-4.95, 2.22, 0.66, 0.36, 0.62),
        (-4.72, -3.72, 0.92, 0.72, 0.78),
        (-2.85, -3.96, 1.04, 0.76, 0.76),
        (-0.85, -3.98, 1.02, 0.74, 0.78),
        (1.35, -3.92, 0.96, 0.68, 0.74),
        (3.45, -3.78, 0.92, 0.62, 0.78),
        (5.22, -3.35, 0.86, 0.58, 0.80),
        (5.72, -2.15, 0.72, 0.48, 0.76),
    ]
    for ci, (cx, cz, rx, ry, rz) in enumerate(cliff_outcrops):
        cy = sample_terrain_height(cx, cz) - ry * 0.22
        add_sculpted_boulder(
            bm_boulders, (cx, cy, cz), rx, ry, rz, 320.0 + ci * 6.3, subdiv=2, undercut=0.22
        )

    create_mesh_object(
        "UndercutCliffBoulders",
        bm_boulders,
        mats["granite"],
        bake_ao=True,
        ao_rays=12,
        ao_dist=0.95,
        auto_uv_scale=0.85,
    )

    # 1b. 300 Dangling Fibrous Root Tendrils
    bm_roots = bmesh.new()
    ring = sample_slab_perimeter(240, -0.01)
    land_pts = [
        (x, z, sample_terrain_height(x, z))
        for (x, z) in ring
        if sample_terrain_height(x, z) > WATER_Y + 0.04
    ]
    if land_pts:
        for i in range(300):
            idx = int(hash3(i * 5.7, 2.3, 9.1) * len(land_pts)) % len(land_pts)
            x, z, top_y = land_pts[idx]
            if abs(x) / SLAB_HALF_X > abs(z - SLAB_CENTER_Z) / SLAB_HALF_Z:
                nx, nz = (1.0 if x > 0 else -1.0), 0.0
            else:
                nx, nz = 0.0, (1.0 if z > SLAB_CENTER_Z else -1.0)
            tx_dir, tz_dir = -nz, nx

            h1 = hash3(i * 7.3, 1.9, 4.1)
            h2 = hash3(i * 3.1, 8.7, 6.5)
            h3 = hash3(i * 11.1, 4.3, 2.9)
            h4 = hash3(i * 13.7, 6.1, 1.3)

            from_bottom = i % 3 != 0
            y0 = (SLAB_BOTTOM_Y + 0.16 + h1 * 0.42) if from_bottom else (top_y - 0.14 - h1 * 0.55)
            hang_len = (0.58 + h2 * 1.25) if from_bottom else (0.42 + h2 * 0.92)
            out_reach = 0.09 + h3 * 0.24
            pts: list[Vector] = []
            segs = 6
            for s in range(segs):
                f = s / (segs - 1)
                out = -0.02 + math.sin(f * math.pi * 0.85) * out_reach + f * 0.06
                sway = math.sin(f * 6.8 + h1 * 6.28) * (0.07 + h4 * 0.08) * f
                py = y0 - hang_len * (f**1.08)
                pts.append(to_bl(x + nx * out + tx_dir * sway, py, z + nz * out + tz_dir * sway))
            r_base = 0.013 + h2 * 0.016
            add_tapered_tube(
                bm_roots, pts, r_base, 0.0024, sides=4, knurl=0.15, seed=i * 2.1, cap_end=False
            )

            if h3 > 0.35:
                mid = pts[2]
                fork_pts = [
                    mid,
                    mid
                    + Vector(
                        (
                            nx * 0.05 + tx_dir * (h4 - 0.5) * 0.16,
                            -(nz * 0.05 + tz_dir * (h4 - 0.5) * 0.16),
                            -0.12,
                        )
                    ),
                    mid
                    + Vector(
                        (
                            nx * 0.09 + tx_dir * (h4 - 0.5) * 0.24,
                            -(nz * 0.09 + tz_dir * (h4 - 0.5) * 0.24),
                            -0.28 - h1 * 0.24,
                        )
                    ),
                ]
                add_tapered_tube(bm_roots, fork_pts, r_base * 0.56, 0.0018, sides=4, cap_end=False)

    create_mesh_object(
        "DanglingCutawayRoots", bm_roots, mats["root"], bake_ao=False, auto_uv_scale=2.0
    )

    # 1c. Submerged Riverbed Stones, Pebble Shoals & Sunken Driftwood
    bm_bed = bmesh.new()
    step_coords = [
        (-0.58, -0.46, 0.36, 0.24, 0.18),
        (-0.41, -0.08, 0.38, 0.26, -0.11),
        (-0.26, 0.34, 0.42, 0.27, 0.24),
        (-0.04, 0.78, 0.40, 0.28, -0.08),
        (0.22, 1.24, 0.44, 0.26, 0.16),
    ]
    for si, (sx, sz, sw, sd, _rot_y) in enumerate(step_coords):
        sy = sample_terrain_height(sx, sz) + 0.02
        add_sculpted_boulder(
            bm_bed, (sx, sy, sz), sw * 0.72, 0.11, sd * 0.78, 410.0 + si * 7.3, subdiv=2
        )

    hero_bed_boulders = [
        (-4.55, 3.35, 0.72, 0.42, 0.58, 501.2),
        (-3.65, 4.15, 0.54, 0.32, 0.46, 507.8),
        (-2.45, 5.45, 0.78, 0.38, 0.62, 513.4),
        (-1.15, 3.85, 0.62, 0.36, 0.48, 519.1),
        (0.45, 5.85, 0.68, 0.34, 0.56, 525.7),
        (2.35, 6.15, 0.84, 0.44, 0.64, 531.3),
        (4.15, 4.95, 0.74, 0.40, 0.58, 537.9),
        (4.85, 2.35, 0.82, 0.48, 0.68, 543.5),
        (3.85, 0.45, 0.64, 0.36, 0.52, 549.1),
        (-0.35, 2.35, 0.48, 0.28, 0.40, 555.6),
        (1.65, 3.95, 0.56, 0.30, 0.48, 561.2),
        (-3.85, 6.25, 0.66, 0.36, 0.54, 567.8),
        (5.05, 6.10, 0.60, 0.34, 0.50, 573.4),
        (-4.95, 5.15, 0.52, 0.28, 0.44, 579.0),
    ]
    for bx, bz, rx, ry, rz, bseed in hero_bed_boulders:
        if slab_signed_distance(bx, bz) > -0.32:
            continue
        by = sample_terrain_height(bx, bz)
        if by > WATER_Y - 0.18:
            continue
        add_sculpted_boulder(
            bm_bed,
            (bx, by + ry * 0.12, bz),
            rx * 0.92,
            ry * 0.72,
            rz * 0.90,
            bseed,
            subdiv=2,
            undercut=0.14,
        )
        for k in range(3):
            ang = hash3(bseed, k * 4.7, 2.1) * math.tau
            dist = max(rx, rz) * (0.72 + hash3(bseed, k * 2.3, 8.5) * 0.68)
            cx_s = bx + math.cos(ang) * dist
            cz_s = bz + math.sin(ang) * dist
            if slab_signed_distance(cx_s, cz_s) > -0.26:
                continue
            cy_s = sample_terrain_height(cx_s, cz_s)
            if cy_s > WATER_Y - 0.10:
                continue
            sc = 0.12 + hash3(bseed + k, 6.1, 1.9) * 0.18
            add_sculpted_boulder(
                bm_bed,
                (cx_s, cy_s + sc * 0.14, cz_s),
                sc * 1.2,
                sc * 0.54,
                sc * 0.92,
                bseed + 20.0 + k * 5.3,
                subdiv=2,
            )

    for i in range(110):
        h1 = hash3(i * 4.7, 1.3, 8.9)
        h2 = hash3(i * 7.1, 5.9, 2.3)
        h3 = hash3(i * 9.3, 2.7, 5.1)
        h4 = hash3(i * 3.9, 6.1, 7.7)
        rx_p = -5.65 + h1 * 11.3
        rz_p = -0.75 + h2 * 8.2
        shoal_mask = fbm2d(rx_p * 0.55 + 2.1, rz_p * 0.55 - 1.4, 3)
        if shoal_mask < 0.40 and h3 > 0.25:
            continue
        if slab_signed_distance(rx_p, rz_p) > -0.28:
            continue
        by = sample_terrain_height(rx_p, rz_p)
        if by > WATER_Y - 0.10:
            continue
        size_pow = h3 * h3
        rad_x = 0.085 + size_pow * 0.34
        rad_y = 0.048 + size_pow * 0.16
        rad_z = 0.075 + (h4 * h4) * 0.30
        add_sculpted_boulder(
            bm_bed, (rx_p, by + rad_y * 0.24, rz_p), rad_x, rad_y, rad_z, 620.0 + i * 3.7, subdiv=2
        )

    log_pts = [
        to_bl(-1.35, sample_terrain_height(-1.35, 4.85) + 0.12, 4.85),
        to_bl(-0.15, sample_terrain_height(-0.15, 5.25) + 0.14, 5.25),
        to_bl(1.15, sample_terrain_height(1.15, 5.58) + 0.12, 5.58),
        to_bl(2.25, sample_terrain_height(2.25, 5.22) + 0.09, 5.22),
        to_bl(3.05, sample_terrain_height(3.05, 4.95) + 0.07, 4.95),
    ]
    add_tapered_tube(bm_bed, log_pts, 0.15, 0.048, sides=8, knurl=0.18, seed=88.1)
    add_tapered_tube(
        bm_bed,
        [
            log_pts[1],
            log_pts[1] + Vector((0.22, -0.16, 0.42)),
            log_pts[1] + Vector((0.38, -0.26, 0.78)),
        ],
        0.056,
        0.014,
        sides=6,
        knurl=0.14,
        seed=91.4,
    )
    add_tapered_tube(
        bm_bed,
        [
            log_pts[2],
            log_pts[2] + Vector((-0.18, 0.24, 0.34)),
            log_pts[2] + Vector((-0.28, 0.42, 0.56)),
        ],
        0.042,
        0.012,
        sides=6,
        knurl=0.14,
        seed=95.7,
    )
    log2_pts = [
        to_bl(-4.25, sample_terrain_height(-4.25, 2.85) + 0.10, 2.85),
        to_bl(-3.45, sample_terrain_height(-3.45, 3.65) + 0.09, 3.65),
        to_bl(-2.75, sample_terrain_height(-2.75, 4.35) + 0.07, 4.35),
    ]
    add_tapered_tube(bm_bed, log2_pts, 0.095, 0.032, sides=7, knurl=0.16, seed=103.2)
    create_mesh_object(
        "SubmergedRiverbedStones",
        bm_bed,
        mats["riverbed"],
        bake_ao=True,
        ao_rays=12,
        ao_dist=0.85,
        auto_uv_scale=1.15,
    )

    # 1f. Sheltered Lacy Woodland Ferns
    bm_ferns = bmesh.new()
    fern_anchors: list[tuple[float, float, float]] = []
    for bx, bz, rx, _, rz, bseed, _ in boulder_specs:
        for k in range(2):
            ang = hash3(bx, bz, k * 4.3 + bseed) * math.tau
            fx = bx + math.cos(ang) * (rx * 0.88)
            fz = bz + math.sin(ang) * (rz * 0.88)
            fy = sample_terrain_height(fx, fz) - 0.02
            if fy > WATER_Y + 0.05 and slab_signed_distance(fx, fz) < -0.18:
                fern_anchors.append((fx, fy, fz))
    for ci, (cx, cz, rx, _, rz) in enumerate(cliff_outcrops):
        fx = cx + (hash3(ci, 1.7, 3.1) - 0.5) * rx * 0.75
        fz = cz + (hash3(ci, 5.3, 7.1) - 0.5) * rz * 0.75
        fy = sample_terrain_height(fx, fz) - 0.02
        if fy > WATER_Y + 0.08 and slab_signed_distance(fx, fz) < -0.16:
            fern_anchors.append((fx, fy, fz))
    if land_pts:
        for c in range(24):
            idx = int(hash3(c * 9.1, 4.7, 2.3) * len(land_pts)) % len(land_pts)
            fx, fz, _ = land_pts[idx]
            fx *= 0.965
            fz = SLAB_CENTER_Z + (fz - SLAB_CENTER_Z) * 0.965
            fy = sample_terrain_height(fx, fz) - 0.03
            if fy > WATER_Y + 0.08:
                fern_anchors.append((fx, fy, fz))

    for c, (fx, fy, fz) in enumerate(fern_anchors):
        n_blades = 5 + (c % 2)
        for b in range(n_blades):
            seed = c * 23.0 + b * 4.1
            yaw = (b / n_blades) * math.tau + hash3(seed, 1.3, 2.7) * 0.6
            f_len = 0.24 + hash3(seed, 4.1, 5.9) * 0.24
            f_wid = f_len * (0.34 + hash3(seed, 7.3, 1.1) * 0.12)
            pitch = 0.34 + hash3(seed, 2.9, 6.1) * 0.42
            droop = 0.36 + hash3(seed, 8.3, 3.7) * 0.24
            add_curved_frond_card(
                bm_ferns,
                (fx, fy, fz),
                yaw,
                pitch,
                f_len,
                f_wid,
                droop=droop,
                roll=(hash3(seed, 5.5, 2.2) - 0.5) * 0.38,
                segs=4,
            )
    create_mesh_object("ShorelineFerns", bm_ferns, mats["fern"], bake_ao=False, auto_uv_scale=None)
