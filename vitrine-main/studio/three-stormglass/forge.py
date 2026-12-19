"""Foundry parts. Metres, Y up, +Z towards the first camera until final export."""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Iterator
from contextlib import contextmanager
from math import ceil, cos, pi, sin, tau

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

ZERO = (0, 0, 0)
UP = (0, 1, 0)
FRONT = (0, 0, 1)
SIDE = (1, 0, 0)
_TO_BLENDER = Matrix.Rotation(pi / 2, 4, "X")

PALETTE = {
    "Flint": (0.013, 0.029, 0.038, 0.18),
    "Enamel": (0.031, 0.090, 0.083, 0.09),
    "Brass": (0.73, 0.41, 0.126, 0.88),
    "Bronze": (0.32, 0.137, 0.058, 0.83),
    "Iron": (0.047, 0.054, 0.057, 0.65),
    "Copper": (0.59, 0.215, 0.092, 0.82),
    "Steel": (0.43, 0.43, 0.45, 0.95),
    "Black": (0.008, 0.012, 0.014, 0.3),
    "Crimson": (0.36, 0.035, 0.015, 0.12),
    "Coffee": (0.037, 0.014, 0.006, 0),
    "Porcelain": (0.72, 0.65, 0.46, 0.05),
    "Oak": (0.19, 0.069, 0.026, 0.04),
    "Canvas": (0.54, 0.41, 0.254, 0),
    "Jacket": (0.86, 0.45, 0.06, 0),
    "Bulb": (1, 0.51, 0.1, 0),
    "Blue": (0.025, 0.055, 0.075, 0.1),
    "Deck": (0.089, 0.11, 0.13, 0.42),
    "Paper": (0.7, 0.64, 0.52, 0.0),
}


def around(count, offset=0):
    for i in range(count):
        yield tau * (i + offset) / count


def radial(angle, y, radius):
    return Vector((sin(angle) * radius, y, cos(angle) * radius))


def orient(axis):
    return Vector(UP).rotation_difference(Vector(axis).normalized()).to_matrix()


def spans(length, shoulder, step):
    """Place irradiance samples outside the sockets of rods and the trim of a panel."""
    a = -length / 2
    b = length / 2
    if length < max(shoulder * 2.5, step * 0.72):
        return [a, b]
    n = max(1, ceil((length - 2 * shoulder) / step))
    return [a, *(a + shoulder + i * (length - 2 * shoulder) / n for i in range(n + 1)), b]


class Foundry:
    def __init__(self, group):
        self.group = group
        self.batches = defaultdict(lambda: ([], []))
        self.transform = Matrix.Identity(4)

    @contextmanager
    def frame(self, at=ZERO, yaw=0, pitch=0, roll=0) -> Iterator[None]:
        old = self.transform
        self.transform = (
            old @ Matrix.Translation(at) @ Euler((pitch, yaw, roll), "XYZ").to_matrix().to_4x4()
        )
        try:
            yield
        finally:
            self.transform = old

    def solid(self, mat, vertices, faces, bevel=0):
        verts, polys = self.batches[(mat, bevel)]
        offset = len(verts)
        transform = _TO_BLENDER @ self.transform
        verts.extend(transform @ Vector(v) for v in vertices)
        polys.extend(tuple(offset + i for i in face) for face in faces)

    def box(self, mat, at, size, b=0.0015):
        step = 0.43 if self.group == "Lantern" else 0.16
        samples = [spans(s, max(0.038, 1.8 * b), step) for s in size]
        if sum(map(len, samples)) == 6:
            self.solid(
                mat,
                [
                    Vector(at) + Vector((u, v, w))
                    for w in samples[2]
                    for v in samples[1]
                    for u in samples[0]
                ],
                [
                    (0, 2, 3, 1),
                    (4, 5, 7, 6),
                    (0, 1, 5, 4),
                    (2, 6, 7, 3),
                    (0, 4, 6, 2),
                    (1, 3, 7, 5),
                ],
                b,
            )
            return
        vertices, faces, indices = [], [], {}
        for axis in range(3):
            u, v = (axis + 1) % 3, (axis + 2) % 3
            for side in (0, len(samples[axis]) - 1):
                for i in range(1, len(samples[u])):
                    for j in range(1, len(samples[v])):
                        polygon = []
                        for x, y in ((i - 1, j - 1), (i, j - 1), (i, j), (i - 1, j)):
                            key = [0, 0, 0]
                            key[axis], key[u], key[v] = side, x, y
                            point = tuple(key)
                            if point not in indices:
                                indices[point] = len(vertices)
                                vertices.append(
                                    Vector(at)
                                    + Vector(tuple(samples[k][t] for k, t in enumerate(point)))
                                )
                            polygon.append(indices[point])
                        faces.append(polygon if side else polygon[::-1])
        self.solid(mat, vertices, faces, b)

    def turn(self, mat, profile, n=96, at=ZERO, axis=UP, b=0, *, closed=True, phase=0):
        """Lathed profile in (radius, axial distance), closed loop or two capped ends."""
        m = len(profile)
        rot = orient(axis)
        verts = [Vector(at) + rot @ radial(a, h, r) for a in around(n, phase) for r, h in profile]
        faces = []
        for k in range(n):
            s = k * m
            t = ((k + 1) % n) * m
            for i in range(m if closed else m - 1):
                j = (i + 1) % m
                faces.append((s + i, t + i, t + j, s + j))
        if not closed:
            faces.extend((tuple(range(0, n * m, m)), tuple(range(n * m - 1, -1, -m))))
        self.solid(mat, verts, faces, b)

    def cyl(self, mat, at, r, length, axis=UP, n=24, b=0.001):
        step = 0.49 if self.group == "Lantern" else 0.147
        stations = spans(length, max(0.024, 1.57 * r), step)
        self.turn(mat, [(r, d) for d in stations], n, at, axis, b, closed=False)

    def collar(self, mat, at, r, width, h, axis=UP, n=96, b=0.0015):
        self.turn(
            mat,
            [(r - width, -h * 0.5), (r, -h * 0.5), (r, h * 0.5), (r - width, h * 0.5)],
            n,
            at,
            axis,
            b,
        )

    def ring(self, mat, at, r, t, axis=UP, n=96, sides=8):
        self.turn(mat, [(r + t * cos(a), t * sin(a)) for a in around(sides)], n, at, axis)

    def rod(self, mat, start, end, r, n=14, b=0):
        a, c = Vector(start), Vector(end)
        self.cyl(mat, (a + c) * 0.5, r, (a - c).length, c - a, n, b)

    def loft(self, mat, sections, b=0):
        n = len(sections[0])
        faces = [tuple(reversed(range(n)))]
        for k in range(len(sections) - 1):
            for i in range(n):
                a = k * n + i
                c = k * n + (i + 1) % n
                faces.append((a, c, c + n, a + n))
        faces.append(tuple(range((len(sections) - 1) * n, len(sections) * n)))
        self.solid(mat, [v for section in sections for v in section], faces, b)

    def wire(self, mat, points, radius, n=10):
        """Rotation-minimising frames prevent a twist on vertical runs."""
        path = list(map(Vector, points))
        side = None
        sections = []
        for i, p in enumerate(path):
            tangent = (path[min(i + 1, len(path) - 1)] - path[max(0, i - 1)]).normalized()
            if side is None:
                side = tangent.orthogonal().normalized()
            normal = tangent.cross(side).normalized()
            side = normal.cross(tangent).normalized()
            sections.append([p + (side * cos(a) + normal * sin(a)) * radius for a in around(n)])
        self.loft(mat, sections)

    def bolt(self, mat, at, axis=FRONT, r=0.01, washer=True):
        p = Vector(at)
        d = Vector(axis).normalized()
        if washer:
            self.cyl(
                "Bronze" if mat == "Brass" else "Iron",
                p + d * (0.08 * r),
                r * 1.29,
                0.18 * r,
                d,
                12,
                0,
            )
            p += d * (0.15 * r)
        self.turn(
            mat, [(r, 0), (r, r * 0.54), (0.84 * r, r * 0.68)], 6, p, d, closed=False, phase=0.25
        )

    def screw(self, mat, at, axis=FRONT, r=0.006):
        self.turn(
            mat, [(r, -0.001), (r, r * 0.22), (0.72 * r, r * 0.42)], 10, at, axis, closed=False
        )

    def bake_geometry(self):
        """Bevel only at breaks in tangency, preserving flat panels with area-weighted normals."""
        meshes = defaultdict(lambda: bmesh.new())
        for (key, bevel), (vs, fs) in self.batches.items():
            part = bpy.data.meshes.new("Tool")
            part.from_pydata(vs, [], fs)
            bm = bmesh.new()
            bm.from_mesh(part)
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
            bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=0.000005)
            bmesh.ops.dissolve_degenerate(bm, edges=bm.edges[:], dist=0.000001)
            bm.normal_update()
            if bevel > 0:
                edges = [e for e in bm.edges if e.calc_face_angle(0) > 0.63]
                bmesh.ops.bevel(
                    bm,
                    geom=edges,
                    offset=bevel,
                    segments=2,
                    affect="EDGES",
                    profile=0.5,
                    clamp_overlap=True,
                    harden_normals=True,
                )
            bm.normal_update()
            for p in bm.faces:
                p.smooth = True
            for e in bm.edges:
                e.smooth = e.calc_face_angle(0) < 1.05
            if any(not e.is_manifold for e in bm.edges):
                raise ValueError(f"Unsealed {self.group}/{key} {bevel}")
            if bm.calc_volume(signed=True) < 0 or any(p.calc_area() < 1e-10 for p in bm.faces):
                raise ValueError(f"Invalid faces on {self.group}/{key} {bevel}")
            bm.to_mesh(part)
            bm.free()
            meshes[key].from_mesh(part)
            bpy.data.meshes.remove(part)
        self.batches.clear()
        objects = []
        for mat, bm in meshes.items():
            name = f"{self.group}_{mat}"
            mesh = bpy.data.meshes.new(name)
            bm.to_mesh(mesh)
            bm.free()
            mesh.update()
            obj = bpy.data.objects.new(name, mesh)
            bpy.context.collection.objects.link(obj)
            objects.append(obj)
            m = bpy.data.materials.get(mat) or bpy.data.materials.new(mat)
            red, green, blue, metal = PALETTE[mat]
            m.diffuse_color = (red, green, blue, 1)
            m.metallic = metal
            m.roughness = 0.32
            bsdf = m.node_tree.nodes.get("Principled BSDF")
            bsdf.inputs["Base Color"].default_value = m.diffuse_color
            bsdf.inputs["Metallic"].default_value = metal
            bsdf.inputs["Roughness"].default_value = 0.32
            mesh.materials.append(m)
            mod = obj.modifiers.new("Milled edges", "WEIGHTED_NORMAL")
            mod.keep_sharp = True
            mod.weight = 35
        return objects
