"""Cosine quadrature for incident skylight, contact occlusion and reflected beacon light."""

from math import cos, pi, sin, sqrt

import bpy
import numpy as np
from illuminants import axis
from mathutils import Vector
from mathutils.bvhtree import BVHTree

Z = Vector((0, 0, 1))
X = Vector((1, 0, 0))
FOCUS = Vector((0, 0, 1.95))


def hemisphere(samples):
    for i in range(samples):
        a = i * pi * (3 - sqrt(5))
        u = (i + 0.5) / samples
        yield (cos(a) * sqrt(u), sin(a) * sqrt(u), sqrt(1 - u))


def world_geometry(objects):
    vertices = []
    faces = []
    albedos = []
    for obj in objects:
        geometry = obj.data
        offset = len(vertices)
        vertices.extend(v.co.copy() for v in geometry.vertices)
        faces.extend([offset + i for i in p.vertices] for p in geometry.polygons)
        material = geometry.materials[0]
        rgb = material.diffuse_color
        energy = 0.2 * rgb[0] + 0.7 * rgb[1] + 0.1 * rgb[2]
        albedos.extend([(energy, material.metallic > 0.5)] * len(geometry.polygons))
    # The floor is shaded as one wet surface in WebGPU.
    base = len(vertices)
    vertices.extend([(-4, -4, 0), (4, -4, 0), (4, 4, 0), (-4, 4, 0)])
    faces.append([base, base + 1, base + 2, base + 3])
    albedos.append((0.14, False))
    return BVHTree.FromPolygons(vertices, faces), albedos


def pairs(count):
    directions = list(hemisphere(count))
    for i, (x, y, z) in enumerate(directions):
        u = (i * 0.754877666 + 0.5 / count) % 1
        angle = 2 * pi * ((i * 0.569840296 + 0.17) % 1)
        yield x, y, z, sqrt(u) * cos(angle), sqrt(u) * sin(angle), sqrt(1 - u)


def integrate(position, n, bvh, reflectance, rays):
    t = (Z if abs(n.z) < 0.89 else X).cross(n).normalized()
    v = n.cross(t)
    origin = position + n * 0.0013
    occlusion = sky = spill = 0.0
    for dx, dy, dz, bu, bv, bw in rays:
        direction = t * dx + v * dy + n * dz
        hit, normal, face, distance = bvh.ray_cast(origin, direction, 12.0)
        if hit is None:
            sky += 0.8 + 0.2 * direction.z
            continue
        occlusion += 1 / (1 + (distance / 0.134) ** 2)
        color, metal = reflectance[face]
        lamp = FOCUS - hit
        facing = normal.dot(lamp.normalized())
        if facing > 0:
            power = color * facing / (0.3 + lamp.length_squared)
            if (
                power > 0.002
                and bvh.ray_cast(hit + normal * 0.002, lamp, lamp.length - 0.005)[0] is None
            ):
                spill += power
        if metal:
            bounce = direction.reflect(normal)
        else:
            tangent = (Z if abs(normal.z) < 0.89 else X).cross(normal).normalized()
            bounce = tangent * bu + normal.cross(tangent) * bv + normal * bw
        if color > 0.009 and bvh.ray_cast(hit + normal * 0.002, bounce, 12.0)[0] is None:
            sky += color * (0.8 + 0.2 * bounce.z)
    count = len(rays)
    return (max(0.028, 1 - occlusion / count), sky / count, min(1.0, sqrt(6 * spill / count)))


def transport(objects, samples):
    if not samples:
        return
    bvh, reflectance = world_geometry(objects)
    rays = list(pairs(samples))
    for obj in objects:
        mesh = obj.data
        print("Visibility:", obj.name, len(mesh.vertices), flush=True)
        rgba = np.ones((len(mesh.vertices), 4), dtype=np.float32)
        for i, vert in enumerate(mesh.vertices):
            rgba[i, :3] = integrate(vert.co, vert.normal, bvh, reflectance, rays)
        layer = mesh.color_attributes.new(name="Transport", type="FLOAT_COLOR", domain="POINT")
        layer.data.foreach_set("color", rgba.ravel())
        mesh.color_attributes.active_color = layer
        mesh.color_attributes.render_color_index = 0


def deck_light(objects, size, samples, file):
    bvh, reflectance = world_geometry(objects)
    rays = list(pairs(samples))
    rgba = np.ones((size, size, 4), dtype=np.float32)
    for row in range(size):
        if row % 32 == 0:
            print("Deck:", row, "/", size, flush=True)
        for col in range(size):
            p = Vector((((col + 0.5) / size - 0.5) * 8, ((row + 0.5) / size - 0.5) * 8, 0))
            if p.length < 0.66 or p.length > 4:
                continue
            rgba[row, col, :3] = integrate(p, Z, bvh, reflectance, rays)
    image = bpy.data.images.new(
        "Incident light", width=size, height=size, alpha=False, float_buffer=True
    )
    image.colorspace_settings.name = "Non-Color"
    image.pixels.foreach_set(rgba.ravel())
    image.file_format = "PNG"
    image.filepath_raw = str(file)
    image.save()
    bpy.data.images.remove(image)


def desk_light(objects, width, samples, file):
    sx, sy, sz = axis("sun")
    """Bake the chart, pencil and knob shadows at approximately 1.4 mm per texel."""
    from keepers import DESK, YAW
    from mathutils import Matrix

    height = width // 2
    values = np.ones((height, width, 4), dtype=np.float32)
    bvh, _ = world_geometry(objects)
    basis = Matrix.Rotation(YAW, 3, "Z")
    origin = Vector((DESK[0], -DESK[2], 0))
    source = Vector((2.631, -1.099, 1.216))
    directions = list(hemisphere(samples))
    offsets = [Vector((x * 0.028, y * 0.028, z * 0.017)) for x, y, z in directions]
    # Start below the shade. Its lower lip can otherwise become the receiver on the chart.
    receiver_top = 1.08
    for row in range(height):
        if not row % 32:
            print("Chart:", row, "/", height, flush=True)
        for i in range(width):
            x = ((i + 0.5) / width - 0.5) * 1.4
            y = ((row + 0.5) / height - 0.5) * 0.7
            ray = origin + basis @ Vector((x, y, receiver_top))
            location, _, _, _ = bvh.ray_cast(ray, -Z, receiver_top - 0.879)
            if location is None:
                continue
            point = location + Z * 0.00042
            sunlight = visibility = unblocked = 0.0
            for direction, delta in zip(directions, offsets, strict=True):
                _, _, _, d = bvh.ray_cast(point, direction, 0.115)
                visibility += 1 if d is None else 0.68 * d / 0.115
                path = source + delta - point
                if bvh.ray_cast(point, path, path.length - 0.051)[0] is None:
                    unblocked += 1
                if (
                    bvh.ray_cast(
                        point,
                        (sx + delta.x, sy + delta.y, sz + 0.14 * delta.z),
                        0.89,
                    )[0]
                    is None
                ):
                    sunlight += 1
            values[row, i, :3] = (visibility / samples, sunlight / samples, unblocked / samples)
    image = bpy.data.images.new(
        "Desk light", width=width, height=height, alpha=False, float_buffer=True
    )
    image.colorspace_settings.name = "Non-Color"
    image.pixels.foreach_set(values.ravel())
    image.file_format = "PNG"
    image.filepath_raw = str(file)
    image.save()
    bpy.data.images.remove(image)
