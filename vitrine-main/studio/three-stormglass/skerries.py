"""Blender stage of coast.py. Bake sky, sun and moon visibility and the bottom under the surf."""

import sys
from math import cos, sin, sqrt
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, str(Path(__file__).resolve().parent))
from illuminants import axis

SUN = Vector(axis("sun")).normalized()
MOON = Vector(axis("moon")).normalized()
DOWN = Vector((0, 0, -1))


def seabed(tree, dim, radius, level):
    # Rasterize only the near shore. The far cliffs do not need a simulation cell per metre.
    data = np.zeros((dim, dim, 3), dtype="f")
    step = 2 * radius / dim
    for j in range(dim):
        y = radius - (j + 0.5) * step
        for i in range(dim):
            p = Vector(((i + 0.5) * step - radius, y, level + 85.0))
            hit = tree.ray_cast(p, DOWN, 102.0)[0]
            p.z = level + 0.6
            shade = tree.ray_cast(p, SUN, 320.0)[0]
            lunar = tree.ray_cast(p, MOON, 400.0)[0]
            data[j, i] = (
                -18.0 if hit is None else hit.z - level,
                float(shade is not None),
                float(lunar is not None),
            )
    return data


def bake(mesh, tree, samples):
    rgba = np.ones((len(mesh.vertices), 4), dtype="f")
    sequence = []
    for i in range(samples):
        a, u = i * 2.39996323, (i + 0.5) / samples
        sequence.append((sqrt(u) * cos(a), sqrt(u) * sin(a), sqrt(1 - u)))
    for idx, vert in enumerate(mesh.vertices):
        n = vert.normal
        tangent = Vector((0, 0, 1) if abs(n.z) < 0.92 else (1, 0, 0)).cross(n).normalized()
        bitangent = n.cross(tangent)
        p = vert.co
        scale = max(0.5, p.length / 82.0)
        start = p + n * 0.038 * scale
        local = sky = 0.0
        for a, b, c in sequence:
            d = tangent * a + bitangent * b + n * c
            distance = tree.ray_cast(start, d, 26.0 * scale)[3]
            if distance is None:
                local += 1.0
                sky += 0.3 + 0.7 * max(0.0, d.z)
            else:
                local += 1.0 - 1.0 / (1.0 + (distance / (1.47 * scale)) ** 2)
        sun = tree.ray_cast(start, SUN, 400.0)[0]
        moon = tree.ray_cast(start, MOON, 400.0)[0]
        rgba[idx] = (sky / samples, float(sun is None), local / samples, float(moon is None))
    access = mesh.color_attributes.new(name="Sky", type="FLOAT_COLOR", domain="POINT")
    access.data.foreach_set("color", rgba.ravel())
    mesh.color_attributes.active_color = access
    mesh.color_attributes.render_color_index = 0


def main(path, out, samples):
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from _shared.export import export_draco_glb
    from tower import tower

    bpy.ops.wm.read_factory_settings(use_empty=True)
    data = np.load(path)
    v = data["points"][:, [0, 2, 1]]
    v[:, 1] *= -1.0
    f = data["faces"]
    walls = tower()
    vertices = v.tolist()
    triangles = f.tolist()
    for obj in walls:
        wall = obj.data
        offset = len(vertices)
        vertices.extend(tuple(vert.co) for vert in wall.vertices)
        wall.calc_loop_triangles()
        triangles.extend(tuple(i + offset for i in tri.vertices) for tri in wall.loop_triangles)
    tree = BVHTree.FromPolygons(vertices, triangles, all_triangles=True)
    for obj in walls:
        bake(obj.data, tree, samples)
    bathy = seabed(tree, int(data["grid"]), int(data["extent"]), float(data["level"]))
    np.save(path.with_suffix(".npy"), bathy)
    print("Baking", len(v), "vertices", samples, "samples", flush=True)
    # Isolate distant stacks so the camera can cull the hidden half of the cape.
    start = face = 0
    for i, (vertices, faces) in enumerate(zip(data["parts"], data["indices"], strict=True)):
        mesh = bpy.data.meshes.new(f"Dipping beds {i}")
        mesh.from_pydata(
            v[start : start + vertices].tolist(), [], (f[face : face + faces] - start).tolist()
        )
        mesh.update()
        mesh.polygons.foreach_set("use_smooth", np.ones(faces, dtype=np.bool_))
        obj = bpy.data.objects.new(f"Skerries_{i}", mesh)
        bpy.context.collection.objects.link(obj)
        bake(mesh, tree, samples)
        start += vertices
        face += faces
    export_draco_glb(
        str(out / "reefs.glb"),
        position_quantization=18,
        normal_quantization=10,
        color_quantization=8,
        export_texcoords=False,
        export_materials="NONE",
        export_vertex_color="ACTIVE",
        export_active_vertex_color_when_no_material=True,
    )


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1 :]
    main(Path(args[0]), Path(args[1]), int(args[2]))
