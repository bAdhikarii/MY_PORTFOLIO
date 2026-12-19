"""First-order sextant optic support and the stationary thrust bearing."""

from math import acos, cos, pi, sin, tan

from forge import FRONT, UP, Foundry, around, radial


def shoulder(t, crown):
    return 0.929 - (0.59 * t * (0.26 + 0.74 * t) if crown else 0.238 * t * (0.46 + 0.54 * t))


def prism_ribs(f):
    for crown, start, span, bands in [(True, 2.46, 0.79, 16), (False, 1.44, -0.51, 9)]:
        for i, a in enumerate(around(12)):
            with f.frame(yaw=a):
                sections = []
                w = 0.012 if i % 2 else 0.008
                for k in range(bands + 1):
                    t = k / bands
                    h = start + span * t
                    r = shoulder(t, crown)
                    sections.append(
                        [
                            (u, h, r + d)
                            for u, d in [
                                (-w, 0.022),
                                (w, 0.022),
                                (w, 0.009),
                                (w * 0.39, 0.006),
                                (w * 0.39, -0.041),
                                (w, -0.044),
                                (w, -0.055),
                                (-w, -0.055),
                                (-w, -0.044),
                                (-w * 0.39, -0.041),
                                (-w * 0.39, 0.006),
                                (-w, 0.009),
                            ]
                        ]
                    )
                    if k not in (0, bands) and k % 2 == 1:
                        f.screw("Brass", (0, h, r + 0.022), r=w * 0.51)
                f.loft("Brass", sections, 0.0013)
                for t in [0.018, 0.965]:
                    f.bolt("Bronze", (0, start + span * t, shoulder(t, crown) + 0.022), r=w * 0.69)
        for t in (0.0, 0.5, 1.0):
            if t == 0:
                continue
            r = shoulder(t, crown)
            f.collar("Bronze", (0, start + span * t, 0), r + 0.014, 0.03, 0.012, n=160, b=0.001)
            f.ring("Brass", (0, start + span * t, 0), r + 0.014, 0.003, n=160)


CENTERS = 0.771
PRESSURE = pi / 9
CIRCULAR_MODULE = 2 * CENTERS / (180 + 20)


def cogwheel(f, mat, count, core, at=0):
    """Involute flanks with 0.36 mm total backlash at the pitch circle."""
    pitch = CIRCULAR_MODULE * count * 0.5
    base = pitch * cos(PRESSURE)
    root = pitch - 1.25 * CIRCULAR_MODULE
    width = pi / (count * 2) - 0.00009 / pitch
    crest = pitch + CIRCULAR_MODULE
    start = max(root, base)
    profile = [root - 0.00048]
    profile.extend(start + (crest - start) * j / 5 for j in range(6))
    for angle in around(count, at):
        with f.frame(yaw=angle):
            slices = []
            for r in profile:
                alpha = acos(min(1, base / r))
                w = width + tan(PRESSURE) - PRESSURE - tan(alpha) + alpha
                x = r * sin(w)
                z = r * cos(w)
                slices.append([(-x, -0.029, z), (x, -0.029, z), (x, 0.029, z), (-x, 0.029, z)])
            f.loft(mat, slices, 0.00032)
    if core:
        f.cyl(mat, (0, 0, 0), root, 0.06, n=56, b=0.00084)
    else:
        f.collar(mat, (0, 0, 0), root, 0.076, 0.06, n=192)


def revolving_cage():
    f = Foundry("Rotor")
    prism_ribs(f)
    for h in (1.44, 2.46):
        f.collar("Black", (0, h, 0), 0.94, 0.093, 0.042, n=160)
        f.collar("Brass", (0, h, 0), 0.958, 0.044, 0.033, n=160, b=0.002)
        f.collar("Bronze", (0, h, 0), 0.960, 0.009, 0.011, n=160, b=0.001)
        for dy in (-0.014, 0.014):
            f.ring("Brass", (0, h + dy, 0), 0.958, 0.0026, n=160)
    for a in around(6, 0.5):
        with f.frame(yaw=a):
            f.box("Bronze", (0, 1.95, 0.895), (0.038, 1.016, 0.121), 0.003)
            f.box("Brass", (0, 1.95, 0.956), (0.052, 1.045, 0.017), 0.0024)
            f.box("Bronze", (0, 1.95, 0.963), (0.021, 1.031, 0.008))
            for sign in [-1, 1]:
                f.rod(
                    "Brass", (sign * 0.021, 1.454, 0.965), (sign * 0.021, 2.446, 0.965), 0.0032, 9
                )
            for i in range(7):
                f.bolt("Brass", (0, 1.49 + i * 0.153, 0.967), r=0.0084)
            for h in (1.44, 2.46):
                f.box("Brass", (0, h, 0.966), (0.098, 0.072, 0.014), 0.004)
                f.bolt("Bronze", (0, h, 0.973), r=0.014)
                for x in (-0.034, 0.034):
                    for y in (-0.021, 0.021):
                        f.screw("Steel", (x, h + y, 0.973), r=0.0058)
    for a in around(48):
        for h in (1.44, 2.46):
            f.screw("Brass", radial(a, h, 0.96), radial(a, 0, 1), 0.006)
    # Flared top, aperture for the exhaust and gusseted bottom collar.
    f.turn(
        "Brass",
        [(0.29, 3.224), (0.38, 3.224), (0.38, 3.268), (0.357, 3.276), (0.35, 3.292), (0.29, 3.292)],
        128,
        b=0.002,
    )
    f.turn(
        "Blue",
        [
            (0.235, 3.266),
            (0.349, 3.266),
            (0.349, 3.30),
            (0.32, 3.317),
            (0.29, 3.352),
            (0.24, 3.366),
        ],
        128,
        b=0.003,
    )
    f.ring("Brass", (0, 3.352, 0), 0.284, 0.007)
    for a in around(32):
        f.screw("Bronze", radial(a, 3.248, 0.38), radial(a, 0, 1), 0.01)
    f.collar("Bronze", (0, 0.887, 0), 0.724, 0.127, 0.106, n=160, b=0.004)
    for h in (0.853, 0.913, 0.934):
        f.ring("Brass", (0, h, 0), 0.724, 0.006, n=160)
    f.turn("Iron", [(0.61, 0.796), (0.676, 0.796), (0.724, 0.852), (0.644, 0.852)], 128, b=0.0015)
    for a in around(48):
        f.bolt("Brass", radial(a, 0.883, 0.724), radial(a, 0, 1), 0.013)
    with f.frame((0, 0.799, 0)):
        cogwheel(f, "Brass", 180, False)
    return f.bake_geometry()


def pedestal():
    f = Foundry("Standard")
    f.turn(
        "Enamel",
        [
            (0.05, 0.002),
            (0.727, 0.002),
            (0.727, 0.047),
            (0.717, 0.055),
            (0.617, 0.061),
            (0.56, 0.097),
            (0.551, 0.122),
            (0.539, 0.136),
            (0.512, 0.167),
            (0.482, 0.229),
            (0.467, 0.315),
            (0.467, 0.496),
            (0.474, 0.546),
            (0.495, 0.58),
            (0.54, 0.616),
            (0.569, 0.624),
            (0.569, 0.656),
            (0.05, 0.656),
        ],
        144,
        b=0.004,
    )
    for h, r, t in [
        (0.062, 0.621, 0.011),
        (0.151, 0.533, 0.009),
        (0.18, 0.511, 0.005),
        (0.549, 0.477, 0.005),
        (0.6, 0.53, 0.008),
    ]:
        f.ring("Bronze", (0, h, 0), r, t, n=128)
    for a in around(20):
        f.bolt("Steel", radial(a, 0.055, 0.673), UP, 0.028)
    for a in around(12, 0.5):
        with f.frame(yaw=a):
            f.loft(
                "Enamel",
                [
                    [(-0.023, h, r), (0.023, h, r), (0.023, h, r + 0.042), (-0.023, h, r + 0.042)]
                    for h, r in [
                        (0.067, 0.569),
                        (0.146, 0.494),
                        (0.246, 0.467),
                        (0.47, 0.467),
                        (0.548, 0.469),
                        (0.605, 0.512),
                    ]
                ],
                0.008,
            )
    # Oil sump, bearing rollers and the fixed annular race.
    f.cyl("Black", (0, 0.655, 0), 0.596, 0.063, n=128, b=0.006)
    f.cyl("Enamel", (0, 0.691, 0), 0.639, 0.072, n=144, b=0.006)
    f.ring("Brass", (0, 0.674, 0), 0.639, 0.008, n=152)
    f.collar("Brass", (0, 0.724, 0), 0.647, 0.089, 0.018, n=128)
    f.cyl("Iron", (0, 0.748, 0), 0.565, 0.059, n=128)
    for a in around(36):
        v = radial(a, 0, 1)
        f.cyl("Steel", radial(a, 0.751, 0.605), 0.018, 0.082, v, n=14, b=0.0012)
        f.bolt("Bronze", radial(a, 0.751, 0.646), v, 0.009, False)
        f.screw("Brass", radial(a, 0.698, 0.639), v, 0.009)
    f.cyl("Black", (0, 0.853, 0), 0.613, 0.168, n=96)
    f.cyl("Bronze", (0, 0.947, 0), 0.624, 0.031, n=96)
    for a in (0, pi):
        with f.frame(yaw=a):
            f.box("Enamel", (0, 0.382, 0.479), (0.369, 0.342, 0.117), 0.021)
            f.box("Black", (0, 0.382, 0.54), (0.357, 0.324, 0.012), 0.005)
            f.box("Bronze", (0, 0.382, 0.553), (0.352, 0.316, 0.022), 0.007)
            f.box("Black", (0, 0.382, 0.565), (0.313, 0.277, 0.008), 0.003)
            for x in (-0.16, 0.16):
                for y in (0.24, 0.524):
                    f.bolt("Brass", (x, y, 0.564), r=0.0095, washer=False)
            for y in (0.281, 0.483):
                f.cyl("Brass", (-0.179, y, 0.545), 0.016, 0.073, b=0.002)
                f.cyl("Steel", (-0.179, y, 0.545), 0.009, 0.092)
            f.cyl("Brass", (0.184, 0.382, 0.56), 0.021, 0.04, FRONT)
            f.box("Brass", (0.207, 0.382, 0.581), (0.101, 0.021, 0.016), 0.005)
    for a in (pi / 2, -pi / 2):
        with f.frame(yaw=a):
            f.cyl("Bronze", (0, 0.389, 0.463), 0.104, 0.086, FRONT, n=60, b=0.004)
            f.cyl("Brass", (0, 0.389, 0.507), 0.089, 0.023, FRONT, n=64, b=0.004)
            f.cyl("Porcelain", (0, 0.389, 0.519), 0.075, 0.006, FRONT, n=64, b=0.001)
            f.ring("Bronze", (0, 0.389, 0.524), 0.079, 0.004, FRONT, n=64)
    return f.bake_geometry()


def drive():
    f = Foundry("Winder")
    with f.frame(yaw=-pi / 3):
        f.box("Enamel", (0, 0.475, 0.711), (0.262, 0.408, 0.28), 0.024)
        for h in (0.28, 0.68):
            f.box("Bronze", (0, h, 0.711), (0.302, 0.037, 0.331), 0.006)
            for x in [-0.12, 0.12]:
                for z in (0.571, 0.84):
                    f.bolt("Steel", (x, h + 0.018, z), UP, 0.014)
        f.cyl("Iron", (0, 0.193, 0.729), 0.089, 0.174, n=36, b=0.006)
        f.turn(
            "Enamel",
            [(0.139, 0), (0.139, 0.05), (0.094, 0.113), (0.094, 0.145)],
            36,
            (0, 0, 0.729),
            b=0.004,
            closed=False,
        )
        f.cyl("Brass", (0, 0.719, 0.771), 0.063, 0.046)
        f.cyl("Steel", (0, 0.79, 0.771), 0.034, 0.143)
        for z in (0.619, 0.837):
            f.box("Bronze", (0, 0.478, z), (0.278, 0.302, 0.017), 0.004)
        for sign in (-1, 1):
            for k in range(4):
                f.box(
                    "Enamel", (sign * 0.133, 0.549 - 0.04 * k, 0.708), (0.024, 0.017, 0.139), 0.003
                )
            for h in (0.354, 0.592):
                f.bolt("Brass", (sign * 0.133, h, 0.705), (sign, 0, 0), 0.013)
        for h in (0.341, 0.605):
            for w in (-0.109, 0.109):
                f.bolt("Brass", (w, h, 0.851), r=0.014)
        f.cyl("Bronze", (-0.085, 0.719, 0.613), 0.024, 0.048)
        f.cyl("Brass", (-0.085, 0.757, 0.613), 0.015, 0.037, UP, 10)
        f.cyl("Crimson", (-0.085, 0.774, 0.613), 0.019, 0.008)
        f.ring("Brass", (0, 0.493, 0.883), 0.096, 0.004, FRONT, n=52)
        f.cyl("Bronze", (0, 0.49, 0.856), 0.11, 0.047, FRONT, n=48, b=0.004)
        f.cyl("Brass", (0, 0.49, 0.892), 0.074, 0.036, FRONT, n=48, b=0.004)
        f.cyl("Steel", (0, 0.49, 0.953), 0.027, 0.145, FRONT, n=24)
        f.cyl("Crimson", (0, 0.49, 0.994), 0.046, 0.064, FRONT, n=36, b=0.005)
        f.ring("Crimson", (0, 0.49, 0.991), 0.197, 0.016, FRONT, n=100, sides=12)
        for a in around(5, 0.25):
            v = (sin(a), cos(a), 0)
            f.rod(
                "Crimson",
                (0.033 * v[0], 0.49 + 0.033 * v[1], 0.994),
                (0.193 * v[0], 0.49 + 0.193 * v[1], 0.991),
                0.012,
            )
        f.bolt("Brass", (0, 0.49, 1.026), FRONT, 0.019)
        f.cyl("Bronze", (0.197, 0.49, 1.036), 0.012, 0.11, FRONT)
        f.cyl("Black", (0.197, 0.49, 1.076), 0.022, 0.094, FRONT, n=24, b=0.006)
    for sign in (-1, 1):
        with f.frame(yaw=sign * 1.09):
            end = 1.33 if sign == 1 else 1.64
            for i in range(2):
                x = 0.049 * i
                path = [(x, 0.306, 0.44), (x, 0.306, 0.515)]
                for k in range(1, 9):
                    a = k * pi / 16
                    path.append((x, 0.252 + 0.054 * cos(a), 0.515 + 0.054 * sin(a)))
                for k in range(9):
                    a = k * pi / 16
                    path.append((x, 0.08 - 0.053 * sin(a), 0.622 - 0.053 * cos(a)))
                path.append((x, 0.027, end))
                f.wire("Copper", path, 0.014)
                for z in (0.89, end - 0.15):
                    f.cyl("Iron", (x, 0.028, z), 0.023, 0.046, FRONT)
                f.cyl("Bronze", (x, 0.024, end), 0.037, 0.049)
    return f.bake_geometry()


def pinion():
    f = Foundry("Pinion")
    with f.frame(yaw=-pi / 3):
        with f.frame((0, 0.799, CENTERS)):
            cogwheel(f, "Steel", 20, True, 0.5)
        f.cyl("Bronze", (0, 0.83, 0.771), 0.057, 0.008, n=32, b=0.0015)
        f.bolt("Brass", (0, 0.861, 0.771), UP, 0.018)
    return f.bake_geometry()
