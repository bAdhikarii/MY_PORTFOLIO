"""Sculpted BMesh primitives and multi-ray vertex AO baker for `three-snowy-river`."""

from __future__ import annotations

import contextlib
import math

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from terrain import fbm3d, hash3, mat_three_to_bl, ridged3d, to_bl


def bake_vertex_ao_and_cavity(
    bm: bmesh.types.BMesh,
    rays: int = 16,
    max_dist: float = 0.65,
    bias: float = 0.004,
) -> None:
    """Multi-ray hemisphere AO + convex edge highlight baked into a single linear float_color layer."""
    bm.normal_update()
    bvh = BVHTree.FromBMesh(bm)
    for stale in list(bm.loops.layers.color):
        bm.loops.layers.color.remove(stale)
    color_layer = bm.loops.layers.float_color.get("AO") or bm.loops.layers.float_color.new("AO")

    dirs: list[tuple[float, float, float]] = []
    golden = math.pi * (3.0 - math.sqrt(5.0))
    for i in range(rays):
        y = 0.14 + (i + 0.5) / rays * 0.84
        r = math.sqrt(max(0.0, 1.0 - y * y))
        phi = i * golden
        dirs.append((math.cos(phi) * r, math.sin(phi) * r, y))

    vert_ao: dict[int, float] = {}
    for v in bm.verts:
        n = v.normal
        if n.length < 1e-6:
            vert_ao[v.index] = 0.85
            continue
        n = n.normalized()
        up = Vector((0.0, 0.0, 1.0)) if abs(n.z) < 0.9 else Vector((1.0, 0.0, 0.0))
        tx = up.cross(n).normalized()
        ty = n.cross(tx)

        origin = v.co + n * bias
        occluded = 0.0
        for dx, dy, dz in dirs:
            ray_dir = (tx * dx + ty * dy + n * dz).normalized()
            hit, _, _, dist = bvh.ray_cast(origin, ray_dir, max_dist)
            if hit is not None and dist < max_dist:
                occluded += 1.0 - (dist / max_dist) * 0.55

        ao = max(0.32, min(1.0, 1.0 - (occluded / rays) * 0.72))
        if v.link_edges:
            avg_dot = 0.0
            for e in v.link_edges:
                other = e.other_vert(v)
                delta = other.co - v.co
                if delta.length > 1e-6:
                    avg_dot += delta.normalized().dot(n)
            curv = avg_dot / len(v.link_edges)
            ao = max(0.28, min(1.06, ao - curv * 0.24))
        vert_ao[v.index] = ao

    for face in bm.faces:
        for loop in face.loops:
            c = min(1.0, vert_ao.get(loop.vert.index, 0.88))
            loop[color_layer] = (c, c, c, 1.0)


def assign_box_uv(bm: bmesh.types.BMesh, scale: float = 1.0) -> None:
    uv_layer = bm.loops.layers.uv.verify()
    for face in bm.faces:
        n = face.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in face.loops:
            p = loop.vert.co
            if az >= ax and az >= ay:
                loop[uv_layer].uv = (p.x * scale, p.y * scale)
            elif ax >= ay:
                loop[uv_layer].uv = (p.y * scale, p.z * scale)
            else:
                loop[uv_layer].uv = (p.x * scale, p.z * scale)


def create_mesh_object(
    name: str,
    bm: bmesh.types.BMesh,
    mat: bpy.types.Material,
    parent: bpy.types.Object | None = None,
    bake_ao: bool = True,
    ao_rays: int = 14,
    ao_dist: float = 0.6,
    auto_uv_scale: float | None = 1.0,
    smooth: bool = True,
) -> bpy.types.Object:
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if auto_uv_scale is not None:
        assign_box_uv(bm, auto_uv_scale)
    if bake_ao and len(bm.verts) > 0:
        bm.verts.index_update()
        bake_vertex_ao_and_cavity(bm, rays=ao_rays, max_dist=ao_dist)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    # Keep at most one vertex color attribute (`AO` -> COLOR_0) so glTF never emits COLOR_1.
    if bake_ao and len(mesh.color_attributes) > 0:
        keep_name = "AO" if "AO" in mesh.color_attributes else mesh.color_attributes[0].name
        for attr in list(mesh.color_attributes):
            if attr.name != keep_name:
                mesh.color_attributes.remove(attr)
        ao_attr = mesh.color_attributes[keep_name]
        mesh.color_attributes.active_color = ao_attr
        mesh.color_attributes.render_color_index = 0
    else:
        for attr in list(mesh.color_attributes):
            mesh.color_attributes.remove(attr)
    if smooth:
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def create_empty(
    name: str,
    matrix_world: Matrix | None = None,
    parent: bpy.types.Object | None = None,
) -> bpy.types.Object:
    obj = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(obj)
    if parent is not None:
        obj.parent = parent
    if matrix_world is not None:
        obj.matrix_local = matrix_world
    return obj


def add_tapered_tube(
    bm: bmesh.types.BMesh,
    pts: list[Vector],
    r_start: float,
    r_end: float,
    sides: int = 7,
    knurl: float = 0.0,
    seed: float = 1.0,
    cap_end: bool = True,
    uv_v_scale: float = 1.0,
) -> None:
    if len(pts) < 2:
        return
    uv_layer = bm.loops.layers.uv.verify()
    rings: list[list[bmesh.types.BMVert]] = []
    n_pts = len(pts)
    prev_up = Vector((0.0, 0.0, 1.0))

    for i, p in enumerate(pts):
        t = i / (n_pts - 1)
        if i == 0:
            tang = (pts[1] - pts[0]).normalized()
        elif i == n_pts - 1:
            tang = (pts[-1] - pts[-2]).normalized()
        else:
            tang = (pts[i + 1] - pts[i - 1]).normalized()
        if tang.length < 1e-6:
            tang = Vector((0.0, 0.0, 1.0))

        side = tang.cross(prev_up)
        if side.length < 1e-5:
            alt = Vector((1.0, 0.0, 0.0)) if abs(tang.x) < 0.8 else Vector((0.0, 1.0, 0.0))
            side = tang.cross(alt)
        side.normalize()
        up = side.cross(tang).normalized()
        prev_up = up

        rad = r_start + (r_end - r_start) * (t**0.85)
        ring: list[bmesh.types.BMVert] = []
        for s in range(sides):
            ang = (s / sides) * math.pi * 2.0
            k = 1.0 + knurl * math.sin(ang * 3.0 + t * 9.0 + seed)
            offset = (side * math.cos(ang) + up * math.sin(ang)) * (rad * k)
            ring.append(bm.verts.new(p + offset))
        rings.append(ring)

    for i in range(n_pts - 1):
        v0 = (i / (n_pts - 1)) * uv_v_scale
        v1 = ((i + 1) / (n_pts - 1)) * uv_v_scale
        r0, r1 = rings[i], rings[i + 1]
        for s in range(sides):
            ns = (s + 1) % sides
            with contextlib.suppress(ValueError):
                f = bm.faces.new((r0[s], r0[ns], r1[ns], r1[s]))
                u0, u1 = s / sides, (s + 1) / sides
                f.loops[0][uv_layer].uv = (u0, v0)
                f.loops[1][uv_layer].uv = (u1, v0)
                f.loops[2][uv_layer].uv = (u1, v1)
                f.loops[3][uv_layer].uv = (u0, v1)
    if cap_end and len(rings[-1]) >= 3:
        with contextlib.suppress(ValueError):
            bm.faces.new(rings[-1])


def add_sculpted_boulder(
    bm: bmesh.types.BMesh,
    center_three: tuple[float, float, float],
    rx: float,
    ry: float,
    rz: float,
    seed: float,
    subdiv: int = 3,
    undercut: float = 0.0,
) -> None:
    tmp = bmesh.new()
    bmesh.ops.create_icosphere(tmp, subdivisions=subdiv, radius=1.0)
    cut_yaw = hash3(seed, 9.1, 4.7) * math.pi * 2.0
    c1, s1 = math.cos(cut_yaw), math.sin(cut_yaw)
    c2, s2 = math.cos(cut_yaw + 1.18), math.sin(cut_yaw + 1.18)
    cx, cy, cz = center_three

    for v in tmp.verts:
        ux, uy, uz = v.co.x, v.co.z, -v.co.y
        rot_x = ux * c1 - uz * s1
        rot_z = ux * s1 + uz * c1
        rot_x2 = ux * c2 - uz * s2

        cut1 = max(0.0, rot_x * 0.86 + uy * 0.42 - 0.22)
        cut2 = max(0.0, -rot_z * 0.82 + uy * 0.4 - 0.22)
        cut3 = max(0.0, -rot_x2 * 0.78 + uy * 0.34 - 0.25)
        flat_top = max(0.0, uy - 0.48) * 0.62
        under = max(0.0, -uy - 0.15) * undercut * (0.4 + 0.6 * max(0.0, uz))

        tx = (ux - cut1 * 0.56 * c1 + cut3 * 0.4 * c2) * rx * (1.0 - under * 0.45)
        ty = (uy - flat_top) * ry
        tz = (uz - cut2 * 0.54 * c1) * rz * (1.0 - under * 0.5)

        ridge = ridged3d(ux * 2.8 + seed, uy * 2.2 + seed * 0.4, uz * 2.8 - seed, 4) ** 1.6
        strata = fbm3d(ux * 1.6 - seed, uy * 3.6 + seed, uz * 1.6 + seed, 3)
        terrace = (math.floor(strata * 4.5) / 4.5) * 0.45 + strata * 0.55
        chip = ridged3d(ux * 6.0 + seed, uy * 6.0, uz * 6.0 - seed, 2) - 0.5

        sc = 0.68 + ridge * 0.44 + (terrace - 0.5) * 0.28 + chip * 0.13
        tx *= sc
        tz *= sc
        ty += (terrace - 0.5) * 0.18 + chip * 0.06
        if ty < -ry * 0.72:
            ty = -ry * 0.72

        v.co = to_bl(cx + tx, cy + ty, cz + tz)

    vert_map = [bm.verts.new(v.co) for v in tmp.verts]
    tmp.verts.index_update()
    for f in tmp.faces:
        with contextlib.suppress(ValueError):
            bm.faces.new([vert_map[v.index] for v in f.verts])
    tmp.free()


def add_chiseled_cliff_block(
    bm: bmesh.types.BMesh,
    center_three: tuple[float, float, float],
    sx: float,
    sy: float,
    sz: float,
    yaw: float,
    seed: float,
) -> None:
    """Sculpt a chiseled stratified limestone/granite quarry cliff block."""
    tmp = bmesh.new()
    bmesh.ops.create_cube(tmp, size=1.0)
    bmesh.ops.subdivide_edges(tmp, edges=list(tmp.edges), cuts=2, use_grid_fill=True)
    cx, cy, cz = center_three
    m_rot = mat_three_to_bl(cx, cy, cz, ry=yaw)

    for v in tmp.verts:
        lx, ly, lz = v.co.x * sx, v.co.z * sy, -v.co.y * sz
        n_coarse = fbm3d(lx * 1.8 + seed, ly * 2.6 - seed, lz * 1.8 + seed * 0.5, 3) - 0.5
        n_ridge = ridged3d(lx * 3.4 - seed, ly * 4.2 + seed, lz * 3.4, 2) - 0.5
        edge_chamfer = max(0.0, abs(v.co.x) + abs(v.co.y) + abs(v.co.z) - 1.15) * 0.14
        dx = n_coarse * sx * 0.22 + n_ridge * sx * 0.08 - math.copysign(edge_chamfer * sx, v.co.x)
        dy = n_coarse * sy * 0.16 + n_ridge * sy * 0.06
        dz = n_coarse * sz * 0.22 + n_ridge * sz * 0.08 - math.copysign(edge_chamfer * sz, -v.co.y)
        v.co = m_rot @ to_bl(lx + dx, ly + dy, lz + dz)

    vmap = [bm.verts.new(v.co) for v in tmp.verts]
    tmp.verts.index_update()
    for f in tmp.faces:
        with contextlib.suppress(ValueError):
            bm.faces.new([vmap[v.index] for v in f.verts])
    tmp.free()


def add_curved_frond_card(
    bm: bmesh.types.BMesh,
    origin_three: tuple[float, float, float],
    yaw: float,
    pitch: float,
    length: float,
    width: float,
    droop: float,
    roll: float = 0.0,
    segs: int = 5,
) -> None:
    """Add an arched, V-creased botanical alpha-cutout frond card with UV in [0, 1]^2."""
    uv_layer = bm.loops.layers.uv.verify()
    ox, oy, oz = origin_three
    cy_w, sy_w = math.cos(yaw), math.sin(yaw)
    dx, dz = sy_w, cy_w
    sx, sz = cy_w, -sy_w
    cr, sr = math.cos(roll), math.sin(roll)

    rows: list[tuple[bmesh.types.BMVert, bmesh.types.BMVert, bmesh.types.BMVert]] = []
    for s in range(segs + 1):
        t = s / segs
        d = t * length
        y_arch = (
            math.sin(pitch) * d + math.sin(t * math.pi) * length * 0.10 - droop * length * (t * t)
        )
        cx = ox + dx * d
        cy = oy + y_arch
        cz = oz + dz * d
        half_w = width * 0.5
        v_crease = width * 0.055 * (1.0 - t * 0.5)
        off_l_h = -half_w * cr
        off_l_v = -half_w * sr - v_crease
        off_r_h = half_w * cr
        off_r_v = half_w * sr - v_crease

        vl = bm.verts.new(to_bl(cx + sx * off_l_h, cy + off_l_v, cz + sz * off_l_h))
        vm = bm.verts.new(to_bl(cx, cy + v_crease * 0.5, cz))
        vr = bm.verts.new(to_bl(cx + sx * off_r_h, cy + off_r_v, cz + sz * off_r_h))
        rows.append((vl, vm, vr))

    for s in range(segs):
        t0, t1 = s / segs, (s + 1) / segs
        l0, m0, r0 = rows[s]
        l1, m1, r1 = rows[s + 1]
        for quad, u0, u1 in (((l0, m0, m1, l1), 0.0, 0.5), ((m0, r0, r1, m1), 0.5, 1.0)):
            with contextlib.suppress(ValueError):
                f = bm.faces.new(quad)
                f.loops[0][uv_layer].uv = (u0, t0)
                f.loops[1][uv_layer].uv = (u1, t0)
                f.loops[2][uv_layer].uv = (u1, t1)
                f.loops[3][uv_layer].uv = (u0, t1)


def add_beveled_box(
    bm: bmesh.types.BMesh,
    center_three: tuple[float, float, float],
    size_three: tuple[float, float, float],
    rot_three: tuple[float, float, float] = (0.0, 0.0, 0.0),
    bevel: float = 0.0,
) -> None:
    tmp = bmesh.new()
    bmesh.ops.create_cube(tmp, size=1.0)
    sx, sy, sz = size_three
    for v in tmp.verts:
        v.co = Vector((v.co.x * sx, v.co.y * sz, v.co.z * sy))
    if bevel > 0.0:
        bmesh.ops.bevel(tmp, geom=list(tmp.edges), offset=bevel, segments=1, affect="EDGES")
    m = mat_three_to_bl(*center_three, rx=rot_three[0], ry=rot_three[1], rz=rot_three[2])
    vmap = [bm.verts.new(m @ v.co) for v in tmp.verts]
    tmp.verts.index_update()
    for f in tmp.faces:
        with contextlib.suppress(ValueError):
            bm.faces.new([vmap[v.index] for v in f.verts])
    tmp.free()
