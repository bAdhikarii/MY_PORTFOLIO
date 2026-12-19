"""Shared Blender mesh, collection, transform, and shading utilities."""

from __future__ import annotations

import contextlib
import math

import bmesh
import bpy
from mathutils import Matrix, Vector


def clear_scene() -> None:
    """Reset Blender to an empty factory scene."""
    bpy.ops.wm.read_factory_settings(use_empty=True)


def get_or_create_collection(
    name: str,
    parent: bpy.types.Collection | None = None,
) -> bpy.types.Collection:
    """Return an existing collection or create and link a new one."""
    coll = bpy.data.collections.get(name)
    if coll is None:
        coll = bpy.data.collections.new(name)
        target_parent = parent if parent is not None else bpy.context.scene.collection
        target_parent.children.link(coll)
    return coll


def three_to_bl(tx: float, ty: float, tz: float) -> Vector:
    """Convert Three.js Y-up (-Z forward) coordinates to Blender Z-up (+Y forward)."""
    return Vector((tx, -tz, ty))


def bl_to_three(v: Vector) -> Vector:
    """Convert Blender Z-up coordinates to Three.js Y-up coordinates."""
    return Vector((v.x, v.z, -v.y))


def set_smooth(obj: bpy.types.Object, smooth: bool = True) -> None:
    """Set smooth or flat shading across all polygons of a mesh object."""
    mesh = obj.data
    n_polys = len(mesh.polygons)
    if n_polys > 0:
        mesh.polygons.foreach_set("use_smooth", [smooth] * n_polys)


def set_mesh_smooth(mesh: bpy.types.Mesh, angle_deg: float = 42.0) -> None:
    """Enable smooth shading on a mesh and mark sharp edges above `angle_deg`."""
    n = len(mesh.polygons)
    if n:
        mesh.polygons.foreach_set("use_smooth", [True] * n)
    if hasattr(mesh, "set_sharp_from_angle") and angle_deg < 179.0:
        mesh.set_sharp_from_angle(angle=math.radians(angle_deg))


def make_mesh_obj(
    name: str,
    bm: bmesh.types.BMesh,
    *,
    smooth: bool | None = None,
    recalc_normals: bool = False,
) -> bpy.types.Object:
    """Convert a BMesh into a linked scene object and free the BMesh."""
    mesh = bpy.data.meshes.new(name)
    if recalc_normals:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    if smooth is not None:
        set_smooth(obj, smooth)
    return obj


def add_bevel(
    obj: bpy.types.Object,
    width: float = 0.012,
    segments: int = 2,
    angle_deg: float = 32.0,
) -> bpy.types.Modifier:
    """Attach an angle-limited clamped bevel modifier to an object."""
    mod = obj.modifiers.new("Bevel", "BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    mod.angle_limit = math.radians(angle_deg)
    mod.use_clamp_overlap = True
    return mod


def join_objects(
    name: str,
    objs: list[bpy.types.Object],
    smooth: bool = True,
) -> bpy.types.Object:
    """Evaluate, transform to world space, merge, and unlink a list of mesh objects."""
    depsgraph = bpy.context.evaluated_depsgraph_get()
    bm_merged = bmesh.new()
    for ob in objs:
        if ob is None or ob.type != "MESH":
            continue
        eval_ob = ob.evaluated_get(depsgraph)
        me = eval_ob.to_mesh()
        me.transform(ob.matrix_world)
        bm_merged.from_mesh(me)
        eval_ob.to_mesh_clear()
        bpy.data.objects.remove(ob, do_unlink=True)
    bmesh.ops.recalc_face_normals(bm_merged, faces=bm_merged.faces)
    return make_mesh_obj(name, bm_merged, smooth=smooth)


def create_loft_mesh(
    name: str,
    rings: list[list[tuple[float, float, float] | Vector]],
    cap_start: bool = True,
    cap_end: bool = True,
    smooth: bool = True,
) -> bpy.types.Object:
    """Build a smoothly lofted tubular or profiled mesh from ordered vertex rings."""
    bm = bmesh.new()
    bm_rings = [[bm.verts.new(p) for p in ring] for ring in rings]
    bm.verts.ensure_lookup_table()
    n_seg = len(rings[0])
    for r in range(len(bm_rings) - 1):
        r0, r1 = bm_rings[r], bm_rings[r + 1]
        for s in range(n_seg):
            sn = (s + 1) % n_seg
            with contextlib.suppress(ValueError):
                bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
    if cap_start:
        c = sum((v.co for v in bm_rings[0]), Vector()) / n_seg
        vc = bm.verts.new(c)
        for s in range(n_seg):
            sn = (s + 1) % n_seg
            with contextlib.suppress(ValueError):
                bm.faces.new((vc, bm_rings[0][sn], bm_rings[0][s]))
    if cap_end:
        c = sum((v.co for v in bm_rings[-1]), Vector()) / n_seg
        vc = bm.verts.new(c)
        for s in range(n_seg):
            sn = (s + 1) % n_seg
            with contextlib.suppress(ValueError):
                bm.faces.new((vc, bm_rings[-1][s], bm_rings[-1][sn]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return make_mesh_obj(name, bm, smooth=smooth)


def create_empty(
    name: str,
    matrix_world: Matrix | None = None,
    parent: bpy.types.Object | None = None,
) -> bpy.types.Object:
    """Create and link an Empty pivot object."""
    ob = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(ob)
    if parent is not None:
        ob.parent = parent
    if matrix_world is not None:
        ob.matrix_world = matrix_world
    return ob


def apply_subsurf_to_bmesh(
    bm_in: bmesh.types.BMesh,
    levels: int = 2,
    boundary_smooth: str = "ALL",
    uv_smooth: str = "PRESERVE_BOUNDARIES",
) -> bmesh.types.BMesh:
    """Apply Blender Catmull-Clark Subdivision Surface modifier cleanly to a BMesh."""
    if levels <= 0:
        return bm_in
    tmp_mesh = bpy.data.meshes.new("_SubdTmpMesh")
    bm_in.to_mesh(tmp_mesh)
    bm_in.free()
    tmp_ob = bpy.data.objects.new("_SubdTmpObj", tmp_mesh)
    bpy.context.scene.collection.objects.link(tmp_ob)

    mod = tmp_ob.modifiers.new(name="Subsurf", type="SUBSURF")
    mod.subdivision_type = "CATMULL_CLARK"
    mod.levels = levels
    mod.render_levels = levels
    if hasattr(mod, "boundary_smooth"):
        mod.boundary_smooth = boundary_smooth
    if hasattr(mod, "uv_smooth"):
        mod.uv_smooth = uv_smooth

    depsgraph = bpy.context.evaluated_depsgraph_get()
    eval_ob = tmp_ob.evaluated_get(depsgraph)
    eval_mesh = eval_ob.to_mesh()

    bm_out = bmesh.new()
    bm_out.from_mesh(eval_mesh)

    eval_ob.to_mesh_clear()
    bpy.data.objects.remove(tmp_ob, do_unlink=True)
    bpy.data.meshes.remove(tmp_mesh)
    return bm_out


def merge_bmesh(dst: bmesh.types.BMesh, src: bmesh.types.BMesh) -> None:
    """Copy geometry from `src` into `dst` and free `src`."""
    tmp_mesh = bpy.data.meshes.new("_MergeTmp")
    src.to_mesh(tmp_mesh)
    src.free()
    dst.from_mesh(tmp_mesh)
    bpy.data.meshes.remove(tmp_mesh)


def generate_hemisphere_dirs(n: int = 32) -> list[Vector]:
    """Return `n` golden-angle Fibonacci unit directions on the +Z hemisphere."""
    dirs: list[Vector] = []
    golden = math.pi * (3.0 - math.sqrt(5.0))
    for i in range(n):
        z = (i + 0.5) / n
        r = math.sqrt(max(0.0, 1.0 - z * z))
        theta = golden * i
        dirs.append(Vector((math.cos(theta) * r, math.sin(theta) * r, z)))
    return dirs
