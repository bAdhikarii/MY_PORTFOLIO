"""Build the closed, metre-scale lantern. The moving prisms are cut analytically at runtime."""

import argparse
import sys
from pathlib import Path

import bpy
from mathutils import Vector

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path[0:0] = [str(HERE), str(ROOT / "studio")]
from _shared.export import export_draco_glb, save_blend_file
from apparatus import drive, pedestal, pinion, revolving_cage
from keepers import equipment
from lantern import gallery
from practicals import deck_lamps
from service import service
from transport import deck_light, desk_light, transport


def reflection_meshes(objects):
    """Keep high-frequency bevels out of the half-resolution wet-deck reflection."""
    for obj in objects:
        mesh = obj.data
        if sum(len(f.vertices) - 2 for f in mesh.polygons) < 2200:
            continue
        proxy = obj.copy()
        proxy.data = mesh.copy()
        proxy.name = obj.name + "_Mirror"
        bpy.context.collection.objects.link(proxy)
        decimate = proxy.modifiers.new("Deck proxy", "DECIMATE")
        decimate.ratio = 0.13
        proxy.modifiers.move(len(proxy.modifiers) - 1, 0)


def preview(out):
    out.mkdir(parents=True, exist_ok=True)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 1040
    scene.render.resolution_y = 720
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    previous = scene.world
    world = bpy.data.worlds.new("Inspection")
    scene.world = world
    world.node_tree.nodes.get("Background").inputs[0].default_value = (0.37, 0.42, 0.5, 1.0)
    cam = bpy.data.objects.new("Inspection", bpy.data.cameras.new("Inspection"))
    scene.collection.objects.link(cam)
    scene.camera = cam
    key = bpy.data.objects.new("Key", bpy.data.lights.new("Key", "AREA"))
    scene.collection.objects.link(key)
    key.data.energy = 180
    key.data.size = 2.2
    key.location = (-1.45, -1.86, 3.2)
    key.rotation_euler = (Vector((0, 0, 1.5)) - key.location).to_track_quat("-Z", "Y").to_euler()
    try:
        for name, pos, look, mm in [
            ("assembly", (1.63, -3.32, 1.65), (0, 0, 1.705), 23),
            ("profile", (0, -3.51, 1.14), (0, 0, 1.61), 22),
            ("plan", (-1.09, -1.62, 3.56), (0, 0, 0.71), 19),
            ("bearing", (-1.18, -1.26, 0.97), (-0.42, -0.47, 0.575), 44),
            ("desk", (1.8, -2.246, 1.614), (2.3, -1.164, 0.92), 32),
        ]:
            cam.data.lens = mm
            cam.location = pos
            cam.rotation_euler = (Vector(look) - cam.location).to_track_quat("-Z", "Y").to_euler()
            scene.render.filepath = str(out / f"{name}.png")
            bpy.ops.render.render(write_still=True)
    finally:
        bpy.data.objects.remove(cam, do_unlink=True)
        bpy.data.objects.remove(key, do_unlink=True)
        scene.world = previous
        bpy.data.worlds.remove(world)


def main():
    live_dir = ROOT / "public/assets/three-stormglass"
    cli = argparse.ArgumentParser()
    cli.add_argument("--out", type=Path, default=live_dir)
    cli.add_argument("--samples", type=int, default=128)
    cli.add_argument("--deck", type=int, default=512)
    cli.add_argument("--chart", type=int, default=1024)
    cli.add_argument("--renders", type=Path)
    args = cli.parse_args(sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else [])
    dest = args.out.resolve()
    dest.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.scale_length = 1.0
    objects = (
        pedestal() + revolving_cage() + drive() + pinion() + gallery() + equipment() + service()
    )
    print("Base vertices", sum(len(m.data.vertices) for m in objects), flush=True)
    if args.renders:
        preview(args.renders.resolve())
    if args.chart and args.samples:
        desk_light(objects, args.chart, max(18, args.samples // 2), dest / "table.png")
    transport(objects, args.samples)
    if args.deck and args.samples:
        deck_light(objects, args.deck, args.samples, dest / "skylight.png")
        deck_lamps(objects, args.deck, max(16, args.samples // 4), dest / "lamps.png")
    bpy.context.preferences.filepaths.save_version = 0
    blend_file = (HERE if dest == live_dir.resolve() else dest) / "scene.blend"
    save_blend_file(str(blend_file))
    reflection_meshes(objects)
    export_draco_glb(
        str(dest / "lantern.glb"),
        position_quantization=16,
        normal_quantization=12,
        color_quantization=8,
        export_texcoords=False,
        export_materials="EXPORT",
        export_vertex_color="ACTIVE",
    )
    files = sorted(f for f in dest.iterdir() if f.is_file() and f != blend_file)
    for f in files:
        print(f.name, round(f.stat().st_size / 1024), "KiB")
    total = sum(f.stat().st_size for f in files)
    print(f"Total: {total / 1e6:.3f} MB")
    if total > 10000000:
        raise RuntimeError("Exceeded the 10 MB asset budget")


if __name__ == "__main__":
    main()
