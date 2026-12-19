"""Blender 5.3.0 procedural studio builder for `three-snowy-river` (Solitary Angler on Snowy River).

Run from any directory:
  blender --background --python studio/three-snowy-river/build.py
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
from _shared.bpy_utils import clear_scene
from _shared.export import export_draco_glb, save_blend_file
from _shared.materials import get_or_create_material
from cottage import build_cottage
from cove import build_geological_cove
from foliage import build_spruce_forest_and_bamboo
from lantern_jetty import build_lantern_and_jetty
from skiff import build_clinker_skiff
from textures import generate_botanical_alpha_atlases, generate_webp_pbr_textures

OUT_ASSETS_DIR = os.path.join(REPO_ROOT, "public", "assets", "three-snowy-river")
OUT_TEX_DIR = os.path.join(OUT_ASSETS_DIR, "textures")
OUT_GLB = os.path.join(OUT_ASSETS_DIR, "scene.glb")


def main() -> None:
    os.makedirs(OUT_ASSETS_DIR, exist_ok=True)
    os.makedirs(OUT_TEX_DIR, exist_ok=True)
    clear_scene()

    # 1. Generate WebP PBR texture sets + RGBA alpha-cutout botanical atlases
    generate_webp_pbr_textures(OUT_TEX_DIR)
    generate_botanical_alpha_atlases(OUT_TEX_DIR)

    # 2. Named placeholder PBR materials (upgraded with TSL shaders + WebP PBR maps in runtime)
    mats = {
        "granite": get_or_create_material("Mat_Granite", (0.36, 0.37, 0.40), 0.78, 0.04),
        "stone_lantern": get_or_create_material("Mat_StoneLantern", (0.24, 0.25, 0.27), 0.90, 0.02),
        "root": get_or_create_material("Mat_CutawayRoot", (0.46, 0.35, 0.22), 0.90, 0.0),
        "riverbed": get_or_create_material("Mat_Riverbed", (0.22, 0.30, 0.29), 0.52, 0.04),
        "fern": get_or_create_material("Mat_WoodlandFern", (0.16, 0.34, 0.11), 0.72, 0.0),
        "bark": get_or_create_material("Mat_PineBark", (0.24, 0.17, 0.12), 0.88, 0.0),
        "spruce": get_or_create_material("Mat_SpruceNeedle", (0.06, 0.14, 0.10), 0.84, 0.02),
        "snow": get_or_create_material("Mat_SnowPillow", (0.86, 0.90, 0.95), 0.84, 0.0),
        "bamboo": get_or_create_material("Mat_BambooCulm", (0.22, 0.34, 0.18), 0.48, 0.04),
        "bamboo_leaf": get_or_create_material("Mat_BambooLeaf", (0.11, 0.22, 0.10), 0.60, 0.0),
        "cedar": get_or_create_material("Mat_CedarTimber", (0.34, 0.22, 0.14), 0.72, 0.03),
        "piling": get_or_create_material("Mat_WetPiling", (0.22, 0.16, 0.11), 0.52, 0.04),
        "dark_trim": get_or_create_material("Mat_DarkTrim", (0.12, 0.08, 0.06), 0.88, 0.0),
        "clay_tile": get_or_create_material("Mat_ClayTile", (0.20, 0.22, 0.26), 0.84, 0.04),
        "window_glow": get_or_create_material("Mat_WindowGlow", (1.0, 0.76, 0.38), 0.35, 0.0),
        "split_wood": get_or_create_material("Mat_SplitWood", (0.58, 0.44, 0.28), 0.82, 0.0),
        "iron": get_or_create_material("Mat_ForgedIron", (0.15, 0.17, 0.20), 0.36, 0.86),
        "rope": get_or_create_material("Mat_HempRope", (0.58, 0.48, 0.32), 0.88, 0.0),
        "awning": get_or_create_material("Mat_BambooAwning", (0.16, 0.13, 0.10), 0.96, 0.0),
        "indigo": get_or_create_material("Mat_IndigoCurtain", (0.11, 0.17, 0.24), 0.88, 0.02),
        "clay": get_or_create_material("Mat_ClayBrazier", (0.38, 0.20, 0.15), 0.90, 0.0),
        "celadon": get_or_create_material("Mat_Celadon", (0.48, 0.62, 0.58), 0.14, 0.06),
        "brass": get_or_create_material("Mat_AntiqueBrass", (0.76, 0.61, 0.33), 0.28, 0.88),
        "crimson": get_or_create_material("Mat_CrimsonSilk", (0.58, 0.11, 0.09), 0.62, 0.0),
    }

    # 3. Sculpt all hero & organic assemblies
    build_geological_cove(mats)
    build_spruce_forest_and_bamboo(mats)
    build_cottage(mats)
    build_lantern_and_jetty(mats)
    build_clinker_skiff(mats)

    total_tris = sum(
        sum(len(p.vertices) - 2 for p in o.data.polygons)
        for o in bpy.data.objects
        if o.type == "MESH"
    )
    print(
        f"[build] Total Blender sculpted geometry: {len(bpy.data.objects)} objects, {total_tris:,} triangles"
    )

    save_blend_file(os.path.join(SCENE_DIR, "snowy_river.blend"))

    export_draco_glb(
        OUT_GLB,
        export_apply=False,
        export_attributes=False,
        export_materials="EXPORT",
        position_quantization=12,
        normal_quantization=10,
        texcoord_quantization=10,
        color_quantization=8,
    )

    total_bytes = 0
    for root, _, files in os.walk(OUT_ASSETS_DIR):
        for fn in sorted(files):
            fp = os.path.join(root, fn)
            sz = os.path.getsize(fp)
            total_bytes += sz
            print(f"  {os.path.relpath(fp, OUT_ASSETS_DIR):36s} {sz / 1024:7.1f} KB")
    print(
        f"[budget] TOTAL public/assets/three-snowy-river/: {total_bytes / (1024 * 1024):.2f} MB (limit: 3.00 MB)"
    )


if __name__ == "__main__":
    main()
