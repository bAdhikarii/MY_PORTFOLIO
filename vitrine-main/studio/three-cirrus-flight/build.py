"""
Museum-Grade Studio Builder v3 — `2024 Cirrus SR22T G7 Xi Carbon` (`three-cirrus-flight`)

Headless Blender 5.3.0 entrypoint that generates 4K/2K WebP PBR texture sets, constructs the
1:1 SubD 2024 Cirrus SR22T G7 (`cirrus-sr22t.glb`) preserving all 21 `AIRCRAFT_NODES` and
`[contract-v2]` `AIRCRAFT_MATERIALS`, and optionally renders 4 EEVEE verification PNGs.

Usage:
  /Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup \
    --python-exit-code 1 --python studio/three-cirrus-flight/build.py -- --renders /abs/path
"""

from __future__ import annotations

import argparse
import os
import sys

SCENE_DIR = os.path.dirname(os.path.abspath(__file__))
STUDIO_DIR = os.path.dirname(SCENE_DIR)
for _p in (SCENE_DIR, STUDIO_DIR):
    if _p not in sys.path:
        sys.path.insert(0, _p)

from _shared.export import export_draco_glb, save_blend_file
from aircraft import build_cirrus_sr22t
from coords import CIRRUS_BLEND_PATH, CIRRUS_GLB_PATH, OUT_ASSETS_DIR
from preview import print_scene_stats, render_cirrus_beauty_shots, verify_tire_contact_plane
from textures_cockpit import generate_all_textures


def main() -> None:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument(
        "--renders", default="", help="Directory for 4 high-res (1920x1080) EEVEE verification PNGs"
    )
    ap.add_argument(
        "--skip-textures",
        action="store_true",
        help="Skip regenerating textures for fast geometry iteration",
    )
    args = ap.parse_args(argv)

    if not args.skip_textures:
        generate_all_textures()

    print("\n[BUILD] Building 1:1 SubD Museum-Grade 2024 Cirrus SR22T G7 (`cirrus-sr22t.glb`)...")
    cirrus_nodes = build_cirrus_sr22t(enable_preview_textures=bool(args.renders))
    total_tris = print_scene_stats("CIRRUS")
    verify_tire_contact_plane(cirrus_nodes)

    required_nodes = [
        "Fuselage_Body",
        "Canopy_Glass",
        "Prop_Hub",
        "Prop_BlurDisk",
        "Aileron_L",
        "Aileron_R",
        "Elevator",
        "Rudder",
        "Flap_L",
        "Flap_R",
        "Yoke_L",
        "Yoke_R",
        "Throttle_Lever",
        "MFD_PFD_Screen",
        "MFD_Nav_Screen",
        "NavLight_Port",
        "NavLight_Stbd",
        "NavLight_Tail",
        "LandingLight_L",
        "LandingLight_R",
        "Pilot_Eye_Anchor",
    ]
    missing = [n for n in required_nodes if n not in cirrus_nodes]
    if missing:
        print(f"[ERROR] Missing required AIRCRAFT_NODES: {missing}", file=sys.stderr)
        sys.exit(1)
    prop_mats = [m.name for m in cirrus_nodes["Prop_Hub"].data.materials]
    if prop_mats != ["Mat_ChromeMetal", "Mat_PropBlade"]:
        print(
            f"[ERROR] Prop_Hub materials must be ['Mat_ChromeMetal', 'Mat_PropBlade'], got {prop_mats}",
            file=sys.stderr,
        )
        sys.exit(1)

    save_blend_file(CIRRUS_BLEND_PATH)
    export_draco_glb(
        CIRRUS_GLB_PATH,
        export_image_format="NONE",
        export_tangents=False,
        export_lights=False,
        export_cameras=False,
    )
    print(f"[EXPORT] Wrote {CIRRUS_GLB_PATH} ({os.path.getsize(CIRRUS_GLB_PATH) / 1024:.1f} KB)")

    if args.renders:
        print(
            f"[RENDER] Rendering 4x 1920x1080 Cirrus SR22T G7 v3 verification shots -> {args.renders}"
        )
        render_cirrus_beauty_shots(cirrus_nodes, args.renders)

    total_bytes = 0
    print("\n[ASSET BUDGET] public/assets/three-cirrus-flight/")
    for fn in sorted(os.listdir(OUT_ASSETS_DIR)):
        fp = os.path.join(OUT_ASSETS_DIR, fn)
        if os.path.isfile(fp):
            sz = os.path.getsize(fp)
            total_bytes += sz
            print(f"  {fn:28s}: {sz / 1024.0:8.1f} KB")
    total_mb = total_bytes / (1024.0 * 1024.0)
    print(f"[BUDGET] TOTAL = {total_mb:.2f} MB / 15.00 MB | TRIS = {total_tris}")
    if total_mb > 15.00:
        print("[ERROR] Asset budget exceeded 15.00 MB!", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
