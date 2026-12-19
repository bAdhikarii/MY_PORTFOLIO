"""Vitrine v2 Studio Builder — `Leopard 2A7V — Urban Combat` (`three-leopard-battlefield`).

Run from any directory:
  blender --background --python studio/three-leopard-battlefield/build.py
"""

from __future__ import annotations

import os
import sys

SCENE_DIR = os.path.dirname(os.path.abspath(__file__))
STUDIO_DIR = os.path.abspath(os.path.join(SCENE_DIR, ".."))
REPO_ROOT = os.path.abspath(os.path.join(STUDIO_DIR, ".."))
for _p in (SCENE_DIR, STUDIO_DIR):
    if _p not in sys.path:
        sys.path.insert(0, _p)

import bpy
from _shared.botanicals import generate_wild_grass_atlas
from _shared.bpy_utils import clear_scene
from _shared.export import dir_size_bytes, export_draco_glb, save_blend_file
from bake import bake_ao_curvature_and_uvs, render_clay_review
from mathutils import Vector
from props import build_battlefield_props, build_crater_submerged_debris
from ruins import build_ruined_corner_building, build_urban_cracked_weeds
from tank_hull import build_leopard_hull
from tank_running_gear import build_leopard_running_gear
from tank_turret import (
    build_leopard_gun_barrel,
    build_leopard_mg3,
    build_leopard_peri_sight,
    build_leopard_turret,
)
from textures import generate_all_pbr_textures

OUT_ASSETS_DIR = os.path.join(REPO_ROOT, "public", "assets", "three-leopard-battlefield")
OUT_TEX_DIR = os.path.join(OUT_ASSETS_DIR, "textures")
OUT_GLB_PATH = os.path.join(OUT_ASSETS_DIR, "scene.glb")
OUT_BLEND_PATH = os.path.join(SCENE_DIR, "scene.blend")
POLYHAVEN_CACHE = "/tmp/polyhaven_cache"
REVIEW_PNG = os.environ.get("LEOPARD_CLAY_OUT", "")


def main() -> None:
    os.makedirs(OUT_ASSETS_DIR, exist_ok=True)
    generate_all_pbr_textures(OUT_TEX_DIR)
    generate_wild_grass_atlas(OUT_TEX_DIR, 512)

    clear_scene()
    scene = bpy.context.scene

    # 1. Articulated Leopard 2A7V Hierarchy
    tank_assembly = bpy.data.objects.new("TankAssembly", None)
    scene.collection.objects.link(tank_assembly)

    hull_group = bpy.data.objects.new("HullGroup", None)
    hull_group.parent = tank_assembly
    scene.collection.objects.link(hull_group)

    hull_parts = build_leopard_hull()
    gear_parts = build_leopard_running_gear()
    turret_parts = build_leopard_turret()
    peri_ob = build_leopard_peri_sight()
    mg3_ob = build_leopard_mg3()
    gun_ob = build_leopard_gun_barrel()

    for ob in {**hull_parts, **gear_parts}.values():
        bake_ao_curvature_and_uvs(
            ob, ao_dist=0.72, ground_ao=True, preserve_uv=False, flip_z_180=True
        )
        ob.parent = hull_group

    turret_pivot = bpy.data.objects.new("TurretPivot", None)
    turret_pivot.parent = hull_group
    turret_pivot.location = Vector((0.0, -0.16, 1.02))
    scene.collection.objects.link(turret_pivot)

    for ob in turret_parts.values():
        bake_ao_curvature_and_uvs(
            ob, ao_dist=0.72, ground_ao=False, preserve_uv=False, flip_z_180=True
        )
        ob.parent = turret_pivot

    peri_pivot = bpy.data.objects.new("PeriSightPivot", None)
    peri_pivot.parent = turret_pivot
    peri_pivot.location = Vector((-0.42, 0.18, 0.72))
    scene.collection.objects.link(peri_pivot)
    bake_ao_curvature_and_uvs(
        peri_ob, ao_dist=0.45, ground_ao=False, preserve_uv=False, flip_z_180=True
    )
    peri_ob.parent = peri_pivot

    mg3_pivot = bpy.data.objects.new("MG3Pivot", None)
    mg3_pivot.parent = turret_pivot
    mg3_pivot.location = Vector((0.54, -0.20, 0.72))
    scene.collection.objects.link(mg3_pivot)
    bake_ao_curvature_and_uvs(
        mg3_ob, ao_dist=0.45, ground_ao=False, preserve_uv=False, flip_z_180=True
    )
    mg3_ob.parent = mg3_pivot

    gun_pivot = bpy.data.objects.new("GunBarrelPivot", None)
    gun_pivot.parent = turret_pivot
    gun_pivot.location = Vector((0.0, -0.96, 0.39))
    scene.collection.objects.link(gun_pivot)
    bake_ao_curvature_and_uvs(
        gun_ob, ao_dist=0.55, ground_ao=False, preserve_uv=False, flip_z_180=True
    )
    gun_ob.parent = gun_pivot

    # 2. Urban Environment Library
    env_library = bpy.data.objects.new("UrbanEnvironment", None)
    scene.collection.objects.link(env_library)

    env_objs: dict[str, bpy.types.Object] = {}
    env_objs.update(build_ruined_corner_building())
    env_objs["UrbanCrackedGrass"] = build_urban_cracked_weeds()
    env_objs.update(build_crater_submerged_debris())
    env_objs.update(build_battlefield_props(POLYHAVEN_CACHE))

    polyhaven_ids = {
        "PropJerseyBarrierA",
        "PropJerseyBarrierB",
        "PropSandbagWall",
        "PropRubbleA",
        "PropRubbleB",
        "UrbanCrackedGrass",
    }
    for name, ob in env_objs.items():
        is_ph = name in polyhaven_ids
        bake_ao_curvature_and_uvs(
            ob,
            ao_dist=0.68,
            ground_ao=(name not in {"RuinedBuildingRebar", "UrbanCrackedGrass"}),
            preserve_uv=is_ph,
            flip_z_180=True,
            force_smooth=(True if is_ph else None),
        )
        ob.parent = env_library

    bpy.context.view_layer.update()

    total_tris = 0
    for ob in bpy.data.objects:
        if ob.type == "MESH":
            tris = len(ob.data.polygons)
            total_tris += tris
            print(f"  [mesh] {ob.name:24s}: {len(ob.data.vertices):5d} verts, {tris:5d} tris")
    mesh_count = sum(1 for o in bpy.data.objects if o.type == "MESH")
    print(f"  [TOTAL] {total_tris} tris across {mesh_count} meshes")

    save_blend_file(OUT_BLEND_PATH)
    print(f"[BLEND] Saved {OUT_BLEND_PATH}")

    export_draco_glb(
        OUT_GLB_PATH,
        export_apply=True,
        export_tangents=False,
        export_materials="NONE",
        export_lights=False,
        export_cameras=False,
        position_quantization=14,
        normal_quantization=10,
        texcoord_quantization=12,
        color_quantization=8,
    )

    glb_kb = os.path.getsize(OUT_GLB_PATH) / 1024.0
    tex_kb = dir_size_bytes(OUT_TEX_DIR) / 1024.0
    print(
        f"\n[BUDGET] scene.glb = {glb_kb:.1f} KB | WebP PBR textures = {tex_kb:.1f} KB"
        f" | TOTAL = {(glb_kb + tex_kb) / 1024.0:.2f} MB (limit 3.00 MB)"
    )

    if REVIEW_PNG:
        render_clay_review(tank_assembly, env_objs, REVIEW_PNG)
        print(f"[REVIEW] Rendered clay sheet -> {REVIEW_PNG}")


if __name__ == "__main__":
    main()
