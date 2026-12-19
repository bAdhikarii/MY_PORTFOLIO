"""32-ray AO + chipped-metal edge-wear baker and Workbench clay review renderer."""

from __future__ import annotations

import math

import bmesh
import bpy
from _shared.bpy_utils import set_smooth
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree


def generate_hemisphere_dirs(n_samples: int = 32) -> list[Vector]:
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


HEMI_DIRS = generate_hemisphere_dirs(32)


def bake_ao_curvature_and_uvs(
    obj: bpy.types.Object,
    ao_dist: float = 0.68,
    ground_ao: bool = True,
    preserve_uv: bool = False,
    flip_z_180: bool = True,
    force_smooth: bool | None = None,
) -> None:
    """Apply modifiers, orient cleanly, and bake AO (R) + edge-wear (G) + height (B) into `AO`."""
    depsgraph = bpy.context.evaluated_depsgraph_get()
    eval_ob = obj.evaluated_get(depsgraph)
    me_eval = eval_ob.to_mesh()

    bm = bmesh.new()
    bm.from_mesh(me_eval)
    eval_ob.to_mesh_clear()
    obj.modifiers.clear()

    if flip_z_180:
        bmesh.ops.rotate(bm, matrix=Matrix.Rotation(math.pi, 3, "Z"), verts=bm.verts)

    bmesh.ops.dissolve_degenerate(bm, dist=1e-5, edges=bm.edges[:])
    bmesh.ops.triangulate(bm, faces=bm.faces[:], quad_method="BEAUTY", ngon_method="BEAUTY")
    tiny_faces = [f for f in bm.faces if f.calc_area() < 1e-9]
    if tiny_faces:
        bmesh.ops.delete(bm, geom=tiny_faces, context="FACES")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    bm.verts.ensure_lookup_table()
    bm.faces.ensure_lookup_table()

    bvh = BVHTree.FromBMesh(bm)
    zs = [v.co.z for v in bm.verts]
    z_min = min(zs) if zs else 0.0
    z_span = max(0.05, (max(zs) - z_min) if zs else 1.0)

    vert_ao: list[float] = []
    vert_wear: list[float] = []
    vert_h: list[float] = []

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
                hits += 1.0 - (dist / ao_dist) * 0.62
            elif ground_ao and ray_dir.z < -0.02 and p.z > 0.0:
                t_g = -p.z / ray_dir.z
                if 0.0 < t_g < ao_dist:
                    hits += (1.0 - t_g / ao_dist) * 0.65
        ao = max(0.22, min(1.0, 1.0 - (hits / len(HEMI_DIRS)) * 1.18))
        vert_ao.append(ao)

        if len(v.link_edges) > 0:
            avg_diff = Vector((0, 0, 0))
            for e in v.link_edges:
                other = e.other_vert(v)
                d_vec = p - other.co
                d_len = d_vec.length
                if d_len > 1e-5:
                    avg_diff += d_vec / d_len
            convex = max(0.0, avg_diff.dot(n) / len(v.link_edges))
            wear = min(1.0, convex * 2.4)
        else:
            wear = 0.0
        vert_wear.append(wear)

        vert_h.append(max(0.0, min(1.0, (p.z - z_min) / z_span)))

    uv_layer = bm.loops.layers.uv.verify()
    if not preserve_uv:
        for f in bm.faces:
            fn = f.normal
            anx, any_, anz = abs(fn.x), abs(fn.y), abs(fn.z)
            for loop in f.loops:
                co = loop.vert.co
                if anz >= anx and anz >= any_:
                    loop[uv_layer].uv = (co.x * 0.65 + 0.5, co.y * 0.65 + 0.5)
                elif anx >= any_:
                    loop[uv_layer].uv = (co.y * 0.65 + 0.5, co.z * 0.65 + 0.5)
                else:
                    loop[uv_layer].uv = (co.x * 0.65 + 0.5, co.z * 0.65 + 0.5)

    for cl in list(bm.loops.layers.color):
        bm.loops.layers.color.remove(cl)
    for cl in list(bm.verts.layers.float_color):
        bm.verts.layers.float_color.remove(cl)
    for cl in list(bm.loops.layers.float_color):
        bm.loops.layers.float_color.remove(cl)

    new_mesh = bpy.data.meshes.new(obj.name + "_baked")
    bm.to_mesh(new_mesh)

    while len(new_mesh.color_attributes) > 0:
        new_mesh.color_attributes.remove(new_mesh.color_attributes[0])
    ca = new_mesh.color_attributes.new(name="AO", type="FLOAT_COLOR", domain="CORNER")
    loop_colors: list[float] = []
    for poly in new_mesh.polygons:
        for li in poly.loop_indices:
            vi = new_mesh.loops[li].vertex_index
            loop_colors.extend((vert_ao[vi], vert_wear[vi], vert_h[vi], 1.0))
    ca.data.foreach_set("color", loop_colors)
    new_mesh.color_attributes.active_color_index = 0
    new_mesh.color_attributes.render_color_index = 0

    bm.free()

    old_mesh = obj.data
    obj.data = new_mesh
    if old_mesh.users == 0:
        bpy.data.meshes.remove(old_mesh)
    if force_smooth is not None:
        set_smooth(obj, force_smooth)


def render_clay_review(
    tank_root: bpy.types.Object,
    env_objs: dict[str, bpy.types.Object],
    review_png: str,
) -> None:
    """Render a Blender Workbench clay review PNG of the Leopard 2A7V and props."""
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.render.resolution_x = 1600
    scene.render.resolution_y = 900
    scene.render.filepath = review_png
    scene.display.shading.light = "STUDIO"
    scene.display.shading.studio_light = "Default"
    scene.display.shading.color_type = "MATERIAL"
    scene.display.shading.show_cavity = True
    scene.display.shading.cavity_type = "BOTH"

    tank_root.location = Vector((1.2, -0.2, 0.0))
    env_objs["RuinedBuildingWall"].location = Vector((-2.6, 2.8, 0.0))
    env_objs["RuinedBuildingRebar"].location = Vector((-2.6, 2.8, 0.0))
    env_objs["PropJerseyBarrierA"].location = Vector((-2.4, -1.3, 0.0))
    env_objs["PropJerseyBarrierB"].location = Vector((-4.2, -1.3, 0.0))
    env_objs["PropCzechHedgehog"].location = Vector((-4.1, 0.1, 0.0))
    env_objs["PropSandbagWall"].location = Vector((-2.3, -3.0, 0.0))
    env_objs["PropBurningDrum"].location = Vector((-1.2, -1.9, 0.0))
    env_objs["PropMilitaryCrate"].location = Vector((-1.3, -0.6, 0.0))
    env_objs["PropAmmoBox"].location = Vector((-1.3, -0.6, 0.48))
    env_objs["PropRubbleA"].location = Vector((-1.6, 1.5, 0.0))
    env_objs["PropRubbleB"].location = Vector((-2.6, 1.3, 0.0))
    env_objs["CraterSubmergedRubble"].location = Vector((0.0, -3.5, 0.0))
    env_objs["CraterBrassCasings"].location = Vector((0.0, -3.5, 0.0))

    cam_data = bpy.data.cameras.new("ReviewCam")
    cam_data.lens = 42.0
    cam_ob = bpy.data.objects.new("ReviewCam", cam_data)
    scene.collection.objects.link(cam_ob)
    cam_ob.location = Vector((-7.2, -9.2, 4.4))
    direction = Vector((-0.8, -0.4, 1.0)) - cam_ob.location
    cam_ob.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam_ob

    bpy.ops.render.render(write_still=True)
