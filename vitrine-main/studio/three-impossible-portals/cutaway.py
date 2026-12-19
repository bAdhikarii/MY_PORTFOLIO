"""Fractured railway station cutaway, masonry cobbles, stormwater pipes, ferns, moss & coping."""

from __future__ import annotations

import contextlib
import math
import random

import bmesh
import bpy
from _shared.bpy_utils import (
    add_bevel,
    create_loft_mesh,
    join_objects,
    make_mesh_obj,
    set_smooth,
)
from mathutils import Vector
from mesh_helpers import fbm3, make_beveled_box, t2b


def _pipe_ring(
    borigin: Vector,
    bdir: Vector,
    u_ax: Vector,
    v_ax: Vector,
    n_seg: int,
    dist: float,
    r_rad: float,
) -> list[Vector]:
    c = borigin + bdir * dist
    return [
        c
        + (u_ax * math.cos((s / n_seg) * math.tau) + v_ax * math.sin((s / n_seg) * math.tau))
        * r_rad
        for s in range(n_seg)
    ]


def build_fractured_cutaway() -> dict[str, bpy.types.Object]:
    """Build world-space fractured station cutaway, cobbles, pipes, ferns, moss, and coping."""
    # --- A. CutawayEmbankment ---
    x0, x1 = -6.45, 6.30
    z0, z1 = -4.72, 4.72
    y_bot, y_top = -1.52, -0.455

    nx, nz, ny = 42, 32, 10
    bm = bmesh.new()

    def grid_pt(ix: int, iy: int, iz: int) -> tuple[float, float, float]:
        u = ix / nx
        v = iy / ny
        w = iz / nz
        tx = x0 + u * (x1 - x0)
        ty = y_bot + v * (y_top - y_bot)
        tz = z0 + w * (z1 - z0)

        top_mask = 1.0 - max(0.0, (v - 0.86) / 0.14) ** 2
        raw_strata = math.sin(ty * 16.0 + fbm3(tx * 0.42, tz * 0.42, 1.3, 2) * 1.4)
        strata = math.copysign(abs(raw_strata) ** 0.78, raw_strata) * 0.045
        crag = fbm3(tx * 0.85, ty * 1.65, tz * 0.85, 3) * 0.095
        fine = fbm3(tx * 2.8, ty * 3.4, tz * 2.8, 2) * 0.025

        bot_taper = max(0.0, (0.28 - v) / 0.28) ** 1.4 * 0.12
        disp = (strata + crag + fine) * top_mask - bot_taper * top_mask

        dx, dz = 0.0, 0.0
        if ix == 0:
            dx = -disp
        elif ix == nx:
            dx = disp
        if iz == 0:
            dz = -disp
        elif iz == nz:
            dz = disp

        dy = 0.0
        if iy == 0:
            edge_dist = min(u, 1.0 - u, w, 1.0 - w)
            belly = math.sin(min(1.0, edge_dist * 3.4) * math.pi * 0.5) * 0.22
            clump = fbm3(tx * 0.55 + 4.1, tz * 0.55 - 2.3, 0.7, 4) * 0.26
            dy = -belly + clump
        elif iy < ny:
            dy = fbm3(tx * 0.8, tz * 0.8, ty * 2.0, 2) * 0.035 * top_mask

        return (tx + dx, ty + dy, tz + dz)

    vert_cache: dict[tuple[int, int, int], bmesh.types.BMVert] = {}

    def get_v(ix: int, iy: int, iz: int) -> bmesh.types.BMVert:
        key = (ix, iy, iz)
        v = vert_cache.get(key)
        if v is None:
            tx, ty, tz = grid_pt(ix, iy, iz)
            v = bm.verts.new(t2b(tx, ty, tz))
            vert_cache[key] = v
        return v

    for ix in range(nx):
        for iy in range(ny):
            bm.faces.new(
                (
                    get_v(ix, iy, nz),
                    get_v(ix + 1, iy, nz),
                    get_v(ix + 1, iy + 1, nz),
                    get_v(ix, iy + 1, nz),
                )
            )
            bm.faces.new(
                (
                    get_v(ix + 1, iy, 0),
                    get_v(ix, iy, 0),
                    get_v(ix, iy + 1, 0),
                    get_v(ix + 1, iy + 1, 0),
                )
            )

    for iz in range(nz):
        for iy in range(ny):
            bm.faces.new(
                (
                    get_v(nx, iy, iz + 1),
                    get_v(nx, iy, iz),
                    get_v(nx, iy + 1, iz),
                    get_v(nx, iy + 1, iz + 1),
                )
            )
            bm.faces.new(
                (
                    get_v(0, iy, iz),
                    get_v(0, iy, iz + 1),
                    get_v(0, iy + 1, iz + 1),
                    get_v(0, iy + 1, iz),
                )
            )

    for ix in range(nx):
        for iz in range(nz):
            bm.faces.new(
                (
                    get_v(ix, ny, iz + 1),
                    get_v(ix + 1, ny, iz + 1),
                    get_v(ix + 1, ny, iz),
                    get_v(ix, ny, iz),
                )
            )
            bm.faces.new(
                (
                    get_v(ix, 0, iz),
                    get_v(ix + 1, 0, iz),
                    get_v(ix + 1, 0, iz + 1),
                    get_v(ix, 0, iz + 1),
                )
            )

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    embankment_ob = make_mesh_obj("CutawayEmbankment", bm)
    set_smooth(embankment_ob, True)

    # --- B. Masonry Footing Courses & Embedded Bedrock Ledges (`CutawayCobbles`) ---
    rng = random.Random(202606)
    cobble_parts = []

    masonry_runs = [
        ("x", 4.62, -3.35, 6.12, 1.0),
        ("z", 6.19, -4.45, 4.45, 1.0),
        ("x", -4.62, -3.35, 6.12, -1.0),
    ]
    block_idx = 0
    for axis, fixed_c, u_start, u_end, out_s in masonry_runs:
        u = u_start
        while u < u_end - 0.35:
            b_len = min(rng.uniform(0.56, 0.92), u_end - u)
            b_h = rng.uniform(0.155, 0.195)
            b_depth = rng.uniform(0.24, 0.30)
            u_mid = u + b_len * 0.5
            ty = -0.465 - b_h * 0.5 + rng.uniform(-0.012, 0.008)
            recess = rng.uniform(-0.045, 0.012)
            if axis == "x":
                size_b = (b_len - 0.022, b_depth, b_h)
                pos_b = t2b(u_mid, ty, fixed_c + out_s * recess)
            else:
                size_b = (b_depth, b_len - 0.022, b_h)
                pos_b = t2b(fixed_c + out_s * recess, ty, u_mid)
            ob_m = make_beveled_box(f"masonry_{block_idx}", size_b, pos_b, bevel=0.018, segs=2)
            cobble_parts.append(ob_m)
            block_idx += 1
            u += b_len

    for i in range(12):
        face_sel = i % 4
        if face_sel == 0:
            tx = rng.uniform(-5.6, 5.6)
            tz = 4.54
            sx_r, sz_r = rng.uniform(0.32, 0.54), rng.uniform(0.14, 0.22)
        elif face_sel == 1:
            tx = 6.12
            tz = rng.uniform(-3.8, 3.8)
            sx_r, sz_r = rng.uniform(0.14, 0.22), rng.uniform(0.32, 0.54)
        elif face_sel == 2:
            tx = rng.uniform(-5.6, 5.6)
            tz = -4.54
            sx_r, sz_r = rng.uniform(0.32, 0.54), rng.uniform(0.14, 0.22)
        else:
            tx = -6.26
            tz = rng.uniform(-3.8, 3.8)
            sx_r, sz_r = rng.uniform(0.14, 0.22), rng.uniform(0.32, 0.54)
        ty = rng.uniform(-1.32, -1.16)
        sy_r = rng.uniform(0.08, 0.13)
        bm_r = bmesh.new()
        bmesh.ops.create_icosphere(bm_r, subdivisions=3, radius=1.0)
        seed_off = i * 4.17
        for v in bm_r.verts:
            p = v.co
            nval = fbm3(p.x * 1.8 + seed_off, p.y * 1.8, p.z * 1.8, 3)
            s = 0.84 + nval * 0.22
            v.co = Vector((p.x * sx_r * s, p.y * sz_r * s, p.z * sy_r * s))
        bmesh.ops.translate(bm_r, verts=bm_r.verts, vec=t2b(tx, ty, tz))
        cobble_parts.append(make_mesh_obj(f"bedrock_{i}", bm_r))

    cobbles_ob = join_objects("CutawayCobbles", cobble_parts, smooth=True)

    # --- C. Stormwater Pipes & Signal Conduit Ducts (`CutawayPipes`) ---
    pipe_parts = []
    pipe_specs = [
        (-4.25, -0.96, 4.58, Vector((0, 0, 1)), 0.16, 0.36),
        (-3.62, -0.78, 4.58, Vector((0, 0, 1)), 0.065, 0.28),
        (-3.44, -0.78, 4.58, Vector((0, 0, 1)), 0.065, 0.28),
        (3.55, -1.04, 4.58, Vector((0, 0, 1)), 0.12, 0.34),
        (6.16, -0.94, 1.82, Vector((1, 0, 0)), 0.13, 0.34),
        (6.16, -0.76, -1.85, Vector((1, 0, 0)), 0.075, 0.28),
    ]
    for idx, (px, py, pz, tdir, rad, plen) in enumerate(pipe_specs):
        bdir = Vector((tdir.x, -tdir.z, tdir.y)).normalized()
        borigin = t2b(px, py, pz)
        ref = Vector((0, 0, 1)) if abs(bdir.z) < 0.8 else Vector((1, 0, 0))
        u_ax = bdir.cross(ref).normalized()
        v_ax = bdir.cross(u_ax).normalized()
        n_seg = 22

        rings = [
            _pipe_ring(borigin, bdir, u_ax, v_ax, n_seg, -0.22, rad),
            _pipe_ring(borigin, bdir, u_ax, v_ax, n_seg, 0.14, rad),
            _pipe_ring(borigin, bdir, u_ax, v_ax, n_seg, 0.16, rad * 1.32),
            _pipe_ring(borigin, bdir, u_ax, v_ax, n_seg, 0.22, rad * 1.32),
            _pipe_ring(borigin, bdir, u_ax, v_ax, n_seg, 0.24, rad * 1.04),
            _pipe_ring(borigin, bdir, u_ax, v_ax, n_seg, plen - 0.03, rad * 1.08),
            _pipe_ring(borigin, bdir, u_ax, v_ax, n_seg, plen, rad * 1.06),
            _pipe_ring(borigin, bdir, u_ax, v_ax, n_seg, plen, rad * 0.82),
            _pipe_ring(borigin, bdir, u_ax, v_ax, n_seg, -0.18, rad * 0.80),
        ]
        pipe_parts.append(create_loft_mesh(f"pipe_body_{idx}", rings, cap_start=True, cap_end=True))

        for bi in range(6):
            ba = (bi / 6.0) * math.tau
            bc = borigin + bdir * 0.235 + (u_ax * math.cos(ba) + v_ax * math.sin(ba)) * (rad * 1.18)
            bm_b = bmesh.new()
            bmesh.ops.create_icosphere(bm_b, subdivisions=1, radius=0.018)
            bmesh.ops.translate(bm_b, verts=bm_b.verts, vec=bc)
            pipe_parts.append(make_mesh_obj(f"pipe_bolt_{idx}_{bi}", bm_b))

    pipes_ob = join_objects("CutawayPipes", pipe_parts, smooth=True)

    # --- D. Trackside Lacy Ferns & Retaining-Wall Moss ---
    bm_ferns = bmesh.new()
    uv_f = bm_ferns.loops.layers.uv.verify()
    fern_spots = []
    for fi in range(30):
        if fi < 16:
            fx = rng.uniform(-3.72, -3.50)
            fz = rng.uniform(-4.35, 4.35)
            fy = -0.44
        else:
            fx = rng.uniform(-6.22, -5.82)
            fz = rng.uniform(-4.25, 4.25)
            fy = -0.45
        fern_spots.append((fx, fy, fz))

    for ci, (fx, fy, fz) in enumerate(fern_spots):
        n_blades = 5 + (ci % 2)
        for bi in range(n_blades):
            yaw = (bi / n_blades) * math.tau + rng.uniform(-0.38, 0.38)
            flen = rng.uniform(0.24, 0.44)
            fwid = flen * rng.uniform(0.32, 0.42)
            pitch = rng.uniform(0.38, 0.78)
            droop = rng.uniform(0.34, 0.50)
            cy_w, sy_w = math.cos(yaw), math.sin(yaw)
            dx, dz = sy_w, cy_w
            sx, sz = cy_w, -sy_w
            segs = 4
            rows = []
            for s in range(segs + 1):
                t = s / segs
                d = t * flen
                ya = (
                    math.sin(pitch) * d
                    + math.sin(t * math.pi) * flen * 0.09
                    - droop * flen * (t * t)
                )
                cx_p, cy_p, cz_p = fx + dx * d, fy + ya, fz + dz * d
                hw = fwid * 0.5
                vc = fwid * 0.05 * (1.0 - t * 0.5)
                vl = bm_ferns.verts.new(t2b(cx_p - sx * hw, cy_p - vc, cz_p - sz * hw))
                vm = bm_ferns.verts.new(t2b(cx_p, cy_p + vc * 0.5, cz_p))
                vr = bm_ferns.verts.new(t2b(cx_p + sx * hw, cy_p - vc, cz_p + sz * hw))
                rows.append((vl, vm, vr))
            for s in range(segs):
                t0, t1 = s / segs, (s + 1) / segs
                l0, m0, r0 = rows[s]
                l1, m1, r1 = rows[s + 1]
                for quad, u0, u1 in (((l0, m0, m1, l1), 0.0, 0.5), ((m0, r0, r1, m1), 0.5, 1.0)):
                    with contextlib.suppress(ValueError):
                        f = bm_ferns.faces.new(quad)
                        f.loops[0][uv_f].uv = (u0, t0)
                        f.loops[1][uv_f].uv = (u1, t0)
                        f.loops[2][uv_f].uv = (u1, t1)
                        f.loops[3][uv_f].uv = (u0, t1)
    bmesh.ops.recalc_face_normals(bm_ferns, faces=bm_ferns.faces)
    ferns_ob = make_mesh_obj("TracksideFerns", bm_ferns)
    set_smooth(ferns_ob, True)

    moss_parts = []
    for mi in range(24):
        bm_m = bmesh.new()
        bmesh.ops.create_icosphere(bm_m, subdivisions=2, radius=1.0)
        if mi < 15:
            mx = rng.uniform(-3.68, -3.44)
            mz = rng.uniform(-4.35, 4.35)
            my = -0.44
        else:
            mx = rng.uniform(-6.24, -5.85)
            mz = rng.uniform(-4.25, 4.25)
            my = -0.45
        rx = rng.uniform(0.13, 0.26)
        ry = rng.uniform(0.035, 0.075)
        rz = rng.uniform(0.13, 0.25)
        for v in bm_m.verts:
            p = v.co
            nv = fbm3(p.x * 2.4 + mi * 3.1, p.y * 2.4, p.z * 2.4, 3)
            s = 0.8 + nv * 0.32
            v.co = Vector((p.x * rx * s, p.y * rz * s, p.z * ry * s))
        bmesh.ops.translate(bm_m, verts=bm_m.verts, vec=t2b(mx, my, mz))
        moss_parts.append(make_mesh_obj(f"moss_{mi}", bm_m))
    moss_ob = join_objects("TracksideMoss", moss_parts, smooth=True)

    # --- E. Chipped Concrete Platform Coping (`ChippedCoping`) ---
    coping_parts = []
    slab_len = 9.44 / 12.0
    for si in range(12):
        cz = -4.72 + (si + 0.5) * slab_len
        bm_c = bmesh.new()
        bmesh.ops.create_cube(bm_c, size=1.0)
        bmesh.ops.scale(bm_c, vec=(0.24, slab_len - 0.012, 0.092), verts=bm_c.verts)
        bmesh.ops.translate(bm_c, vec=t2b(-3.515, -0.046, cz), verts=bm_c.verts)
        ob_c = make_mesh_obj(f"cop_{si}", bm_c)
        add_bevel(ob_c, 0.010, 2)
        coping_parts.append(ob_c)
    coping_ob = join_objects("ChippedCoping", coping_parts, smooth=True)

    return {
        "CutawayEmbankment": embankment_ob,
        "CutawayCobbles": cobbles_ob,
        "CutawayPipes": pipes_ob,
        "TracksideFerns": ferns_ob,
        "TracksideMoss": moss_ob,
        "ChippedCoping": coping_ob,
    }
