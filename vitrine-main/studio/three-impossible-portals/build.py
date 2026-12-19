"""Vitrine v2 Studio Pipeline — Impossible Portal Station (`three-impossible-portals`).

Run from any directory:
  blender --background --python studio/three-impossible-portals/build.py
"""

from __future__ import annotations

import math
import os
import sys

SCENE_DIR = os.path.dirname(os.path.abspath(__file__))
STUDIO_DIR = os.path.abspath(os.path.join(SCENE_DIR, ".."))
REPO_ROOT = os.path.abspath(os.path.join(STUDIO_DIR, ".."))
for _p in (SCENE_DIR, STUDIO_DIR):
    if _p not in sys.path:
        sys.path.insert(0, _p)

import bpy
from _shared.botanicals import (
    generate_lacy_fern_atlas,
    generate_maple_spray_atlas,
    generate_pine_bough_atlas,
)
from _shared.bpy_utils import clear_scene
from _shared.export import dir_size_bytes, export_draco_glb, save_blend_file
from architecture import build_canopy_gutter_downspouts, build_ornate_bronze_doorway
from bake import finalize_mesh_with_ao_and_uv
from cutaway import build_fractured_cutaway
from mesh_helpers import t2b
from polyhaven import import_polyhaven_gltf, import_polyhaven_tree_split
from props import (
    build_izakaya_chochin,
    build_jhook_umbrella,
    build_kasuga_lantern,
    build_kyoto_bamboo_cluster,
    build_kyoto_stone_step,
    build_myojin_torii,
    build_showa_postbox,
    build_tokyo_vending_cabinet,
)
from textures import generate_webp_pbr_sets

OUT_DIR = os.path.join(REPO_ROOT, "public", "assets", "three-impossible-portals")
TEX_DIR = os.path.join(OUT_DIR, "textures")
OUT_GLB = os.path.join(OUT_DIR, "scene.glb")
OUT_BLEND = os.path.join(SCENE_DIR, "scene.blend")
POLYHAVEN_CACHE = "/tmp/polyhaven_cache"
CLAY_REVIEW_PNG = os.environ.get("PORTALS_CLAY_OUT", "")


def _render_clay_review(exported_objs: dict[str, bpy.types.Object]) -> None:
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.render.resolution_x = 1440
    scene.render.resolution_y = 840
    scene.render.filepath = CLAY_REVIEW_PNG
    scene.display.shading.light = "STUDIO"
    scene.display.shading.color_type = "VERTEX"
    scene.display.shading.show_cavity = True
    scene.display.shading.cavity_type = "BOTH"

    for name, ob in exported_objs.items():
        if name.startswith("Prop_"):
            ob.hide_render = True
        elif name.startswith("OrnateDoorway"):
            ob.location = t2b(1.45, 0.0, 1.02)
            ob.rotation_euler = (0.0, 0.0, -math.pi * 0.34)

    cam_data = bpy.data.cameras.new("ClayCam")
    cam_data.lens = 58.0
    cam = bpy.data.objects.new("ClayCam", cam_data)
    scene.collection.objects.link(cam)
    cam.location = t2b(-15.5, 8.2, 16.5)
    direction = t2b(-0.2, -0.2, 0.0) - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam
    bpy.ops.render.render(write_still=True)


def main() -> None:
    os.makedirs(OUT_DIR, exist_ok=True)
    os.makedirs(TEX_DIR, exist_ok=True)
    clear_scene()

    print("=== Building Vitrine v2 Impossible Portal Station Studio Assets ===")
    exported_objs: dict[str, bpy.types.Object] = {}

    exported_objs.update(build_fractured_cutaway())
    exported_objs["CanopyGutterDownspout"] = build_canopy_gutter_downspouts()
    exported_objs.update(build_ornate_bronze_doorway())

    ph_specs = [
        ("painted_wooden_bench", "Prop_StationBench", 1.21, "x", 0.0, "ground", 750, False),
        ("vintage_suitcase", "Prop_VintageSuitcase", 0.56, "x", 0.0, "ground", 2200, True),
        ("WetFloorSign_01", "Prop_WetFloorSign", 0.62, "z", 0.0, "ground", 300, False),
        ("wall_clock", "Prop_StationClock", 0.58, "max", 0.0, "center", 1200, False),
        ("hanging_industrial_lamp", "Prop_CanopyLamp", 1.14, "z", 0.0, "hang", 1400, False),
        ("plastic_crate_01", "Prop_AlleyCrate", 0.46, "max", 0.0, "ground", 1200, False),
        ("street_lamp_01", "Prop_TokyoStreetLamp", 4.80, "z", 0.0, "ground", 1800, False),
    ]
    for asset_id, name, tsize, axis, rot_z, align, tris, split_x in ph_specs:
        ob = import_polyhaven_gltf(
            POLYHAVEN_CACHE, asset_id, name, tsize, axis, rot_z, align, tris, split_x
        )
        if ob is not None:
            exported_objs[name] = ob

    exported_objs["Prop_PostboxShowa"] = build_showa_postbox()
    exported_objs.update(build_myojin_torii())
    exported_objs["Prop_KyotoLantern"] = build_kasuga_lantern()
    exported_objs["Prop_KyotoStoneStep"] = build_kyoto_stone_step()
    exported_objs["Prop_TokyoVending"] = build_tokyo_vending_cabinet()
    exported_objs["Prop_IzakayaLantern"] = build_izakaya_chochin()
    exported_objs.update(build_jhook_umbrella())
    exported_objs.update(
        import_polyhaven_tree_split(POLYHAVEN_CACHE, "tree_small_02", target_height=4.6)
    )
    exported_objs.update(build_kyoto_bamboo_cluster())

    foliage_names = {"Prop_KyotoMapleLeaves", "Prop_KyotoBambooLeaves", "TracksideFerns"}
    preserve_uv_cards = {"TracksideFerns", "Prop_KyotoMapleLeaves"}
    total_tris = 0
    for name, ob in exported_objs.items():
        if name in preserve_uv_cards:
            ob.name = name
            ob.data.name = name
            n_tris = len(ob.data.polygons)
            total_tris += n_tris
            print(f"  [MESH] {name:24s} -> {n_tris:5d} tris (preserved botanical card UVs)")
            continue
        ao_d = 0.85 if name.startswith("Cutaway") else 0.52
        uv_s = 0.35 if name.startswith("Cutaway") else 0.85
        finalize_mesh_with_ao_and_uv(
            ob, ao_dist=ao_d, uv_scale=uv_s, is_foliage=(name in foliage_names)
        )
        ob.name = name
        ob.data.name = name
        n_tris = len(ob.data.polygons)
        total_tris += n_tris
        print(f"  [MESH] {name:24s} -> {n_tris:5d} tris")

    print(f"Total studio triangles across {len(exported_objs)} nodes: {total_tris:,}")

    save_blend_file(OUT_BLEND)

    bpy.ops.object.select_all(action="SELECT")
    export_draco_glb(
        OUT_GLB,
        use_selection=True,
        export_apply=True,
        export_active_vertex_color_when_no_material=True,
        export_materials="NONE",
        position_quantization=14,
        normal_quantization=10,
        texcoord_quantization=12,
        color_quantization=8,
    )

    print("=== Synthesizing 5x 512px WebP PBR Texture Sets + Botanical Atlases ===")
    generate_webp_pbr_sets(TEX_DIR)
    generate_lacy_fern_atlas(TEX_DIR, 512)
    generate_maple_spray_atlas(TEX_DIR, 512)
    generate_pine_bough_atlas(TEX_DIR, 512)

    if CLAY_REVIEW_PNG:
        _render_clay_review(exported_objs)

    glb_kb = os.path.getsize(OUT_GLB) / 1024.0
    tex_kb = dir_size_bytes(TEX_DIR) / 1024.0
    total_mb = (glb_kb + tex_kb) / 1024.0
    print(
        f"=== BUDGET REPORT: scene.glb={glb_kb:.1f} KB, textures={tex_kb:.1f} KB, "
        f"TOTAL={total_mb:.2f} MB (budget <= 3.00 MB) ==="
    )


if __name__ == "__main__":
    main()
