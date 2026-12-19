"""Area visibility for the lower glass, caged sconces and chart light."""

from math import cos, pi, sin

import bpy
import numpy as np
from mathutils import Vector
from transport import FOCUS, hemisphere, world_geometry


def visible(bvh, origin, target, samples, stop):
    free = 0
    ray = target - origin
    for d in samples:
        direction = ray + d
        if bvh.ray_cast(origin, direction, direction.length - stop)[0] is None:
            free += 1
    return free / len(samples)


def deck_lamps(objects, width, count, file):
    # The moving ribs are evaluated in the deck shader at the actual bearing.
    static = [o for o in objects if not o.name.startswith(("Rotor_", "Pinion_"))]
    bvh, _ = world_geometry(static)
    rgba = np.ones((width, width, 4), dtype=np.float32)
    sconces = [
        Vector((3.563 * sin(a * pi / 14), -3.563 * cos(a * pi / 14), h))
        for a, h in [(-5, 1.41), (-11, 1.368), (3, 1.42), (13, 1.372)]
    ]
    desk = Vector((2.631, -1.099, 1.216))
    offsets = list(hemisphere(count))
    soft = [Vector((x * 0.167, y * 0.167, (z - 0.667) * 0.33)) for x, y, z in offsets]
    bulb = [Vector((x * 0.057, y * 0.057, (z - 0.667) * 0.047)) for x, y, z in offsets]
    for row in range(width):
        if not row % 64:
            print("Practical lights:", row, "/", width, flush=True)
        for col in range(width):
            p = Vector((((col + 0.5) / width - 0.5) * 8, ((row + 0.5) / width - 0.5) * 8, 0.0008))
            if not 0.62 < p.length < 3.981:
                continue
            lamp = visible(bvh, p, FOCUS, soft, 0.23)
            wall = 0.0
            for light in sconces:
                d = (light - p).length
                if d > 4.75:
                    continue
                cosine = light.z / d
                falloff = cosine / (d * d + 0.082) * min(1, 4.75 - d)
                wall += falloff * visible(bvh, p, light, bulb, 0.136)
            reading = visible(bvh, p, desk, bulb, 0.077) if (desk - p).length < 3.4 else 1.0
            rgba[row, col, :3] = lamp, min(1, wall * 1.63), reading
    image = bpy.data.images.new("Practical lamps", width=width, height=width, alpha=False)
    image.colorspace_settings.name = "Non-Color"
    image.pixels.foreach_set(rgba.ravel())
    image.file_format = "PNG"
    image.filepath_raw = str(file)
    image.save()
    bpy.data.images.remove(image)
