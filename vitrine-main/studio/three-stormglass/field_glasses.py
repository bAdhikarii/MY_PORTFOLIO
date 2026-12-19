"""A salt-stained pair of field glasses on the chart desk."""

from math import cos, sin

from forge import FRONT, UP, around
from mathutils import Vector

HEIGHT = 0.0305


def barrel(f, hand):
    with f.frame((hand * 0.045, HEIGHT, 0)):
        f.turn(
            "Black",
            [
                (0.024, -0.007),
                (0.026, 0.012),
                (0.028, 0.024),
                (0.029, 0.056),
                (0.028, 0.070),
                (0.029, 0.077),
            ],
            32,
            axis=FRONT,
            closed=False,
            b=0.0006,
        )
        f.collar("Bronze", (0, 0, 0.066), 0.0298, 0.004, 0.006, FRONT, 32, b=0.0006)
        f.collar("Black", (0, 0, 0.078), HEIGHT, 0.004, 0.015, FRONT, 40, b=0.0007)
        f.collar("Brass", (0, 0, 0.084), 0.0293, 0.004, 0.002, FRONT, 40, b=0.0003)
        f.turn(
            "Flint",
            [(0.026, 0.077), (0.026, 0.079), (0.021, 0.0804), (0.013, 0.0817), (0.004, 0.0822)],
            40,
            axis=FRONT,
            closed=False,
        )
        for i in range(3):
            f.cyl("Bronze", (0, 0, 0.021 + i * 0.0026), 0.0286, 0.0012, FRONT, n=30, b=0.00015)
        with f.frame((-hand * 0.006, 0, -0.018)):
            f.box("Black", (0, 0, 0), (0.063, 2 * HEIGHT, 0.073), 0.009)
            for z in (-0.032, 0.016):
                f.box("Bronze", (0, 0, z), (0.0635, 0.058, 0.003), 0.0013)
            for a in around(6):
                f.screw("Brass", (0.022 * cos(a), HEIGHT, 0.021 * sin(a)), UP, 0.00148)
            f.box("Bronze", (0, HEIGHT, 0), (0.025, 0.001, 0.011), 0.00031)
            f.box("Black", (0, HEIGHT + 0.0005, 0), (0.022, 0.0005, 0.009), 0.00021)
            for x in (-0.007, 0, 0.007):
                f.box("Brass", (x, HEIGHT + 0.0009, 0), (0.0025, 0.0004, 0.004), 0.0001)
            f.box("Bronze", (hand * 0.032, 0, -0.003), (0.006, 0.009, 0.018), 0.002)
            with f.frame((-hand * 0.008, 0.003, -0.069)):
                f.cyl("Bronze", (0, 0, 0.008), 0.019, 0.023, FRONT, 26, b=0.001)
                f.cyl("Black", (0, 0, 0.003), 0.0205, 0.014, FRONT, 30, b=0.001)
                for a in around(26):
                    f.rod(
                        "Iron",
                        (0.0205 * cos(a), 0.0205 * sin(a), -0.003),
                        (0.0205 * cos(a), 0.0205 * sin(a), 0.009),
                        0.00059,
                        6,
                    )
                f.cyl("Brass", (0, 0, -0.005), 0.018, 0.003, FRONT, 26, b=0.0003)
                f.collar("Black", (0, 0, -0.011), 0.017, 0.006, 0.009, FRONT, 28, b=0.001)
                f.cyl("Flint", (0, 0, -0.012), 0.013, 0.003, FRONT, 28, b=0.0007)


def field_glasses(f):
    for side in (-1, 1):
        barrel(f, side)
        f.box("Bronze", (side * 0.013, HEIGHT, 0.011), (0.025, 0.01, 0.017), 0.003)
        f.box("Black", (side * 0.014, HEIGHT, -0.039), (0.029, 0.014, 0.017), 0.003)
    f.cyl("Brass", (0, HEIGHT, -0.018), 0.007, 0.084, FRONT, 24, b=0.0006)
    f.cyl("Black", (0, HEIGHT, 0.026), 0.008, 0.006, FRONT, 24, b=0.0005)
    f.screw("Brass", (0, HEIGHT, 0.029), FRONT, 0.004)
    f.cyl("Black", (0, HEIGHT, -0.058), 0.013, 0.019, FRONT, 24, b=0.0007)
    for z in (-0.067, -0.049):
        f.cyl("Brass", (0, HEIGHT, z), 0.0135, 0.001, FRONT, 24, b=0.0002)
    for a in around(24):
        f.rod(
            "Black",
            (0.013 * sin(a), HEIGHT + 0.013 * cos(a), -0.066),
            (0.013 * sin(a), HEIGHT + 0.013 * cos(a), -0.05),
            0.0008,
            6,
        )
    cord = [
        (-0.073, HEIGHT, -0.021),
        (-0.087, 0.012, -0.026),
        (-0.099, 0.0026, -0.041),
        (-0.101, 0.0026, -0.061),
        (-0.093, 0.0026, -0.093),
        (-0.073, 0.0026, -0.115),
        (-0.034, 0.0026, -0.12),
        (0.026, 0.0026, -0.115),
        (0.067, 0.0026, -0.116),
        (0.091, 0.0026, -0.102),
        (0.092, 0.0026, -0.079),
        (0.083, 0.006, -0.044),
        (0.073, HEIGHT, -0.021),
    ]
    path = [Vector(p) for p in cord]
    for _ in range(2):
        curve = [path[0]]
        for a, b in zip(path[:-1], path[1:], strict=True):
            curve.extend((a.lerp(b, 0.25), a.lerp(b, 0.75)))
        path = [*curve, path[-1]]
    f.wire("Black", path, 0.00245, 8)
