"""Outer watchtower, built around the lantern gallery. Y = 0 is the timber deck."""

from math import tau

from forge import FRONT, Foundry, around, radial


def plate(f, mat, pos, size):
    x, y, z = pos
    dx, dy, dz = [a * 0.5 for a in size]
    f.loft(
        mat,
        [
            [(x + dx * u, y + dy * v, z + w) for u, v in [(-1, -1), (1, -1), (1, 1), (-1, 1)]]
            for w in (-dz, dz)
        ],
    )


def cap(f):
    # The lantern's existing copper soffit rises to +4.70. The double skin
    # leaves room for a vent at the crown and a gutter outside the sashes.
    profile = [
        (4.022, 3.804),
        (4.126, 3.862),
        (4.143, 3.917),
        (4.147, 3.981),
        (3.961, 4.045),
        (3.792, 4.158),
        (3.53, 4.423),
        (3.137, 4.776),
        (2.618, 5.098),
        (1.996, 5.376),
        (1.297, 5.612),
        (0.76, 5.73),
        (0.609, 5.819),
    ]
    f.turn("Crimson", profile + [(0.61, 5.339), (2.12, 4.602), (3.86, 3.812)], n=112)
    f.turn(
        "Iron",
        [(3.876, 3.764), (4.051, 3.764), (4.103, 3.822), (4.099, 3.865), (3.891, 3.867)],
        n=84,
    )
    f.ring("Copper", (0, 3.958, 0), 4.14, 0.042, n=112, sides=6)
    for a in around(42, 0.5):
        f.wire("Crimson", [radial(a, h + 0.009, r + 0.008) for r, h in profile[3:]], 0.028, 5)
    f.turn(
        "Iron",
        [
            (0.69, 5.54),
            (0.762, 5.72),
            (0.754, 5.858),
            (0.532, 5.948),
            (0.498, 6.42),
            (0.66, 6.467),
            (0.658, 6.505),
            (0.205, 6.845),
        ],
        n=48,
        closed=False,
    )
    for y in (5.959, 6.08, 6.20, 6.32):
        f.turn(
            "Copper", [(0.461, y), (0.626, y - 0.022), (0.612, y + 0.022), (0.473, y + 0.101)], n=32
        )
    f.turn(
        "Crimson",
        [
            (0.733, 6.48),
            (0.658, 6.631),
            (0.519, 6.757),
            (0.269, 6.86),
            (0.15, 6.945),
            (0.128, 7.057),
        ],
        n=48,
        closed=False,
    )
    f.turn(
        "Brass",
        [
            (0.071, 6.895),
            (0.077, 7.168),
            (0.158, 7.241),
            (0.173, 7.352),
            (0.106, 7.463),
            (0.029, 7.521),
            (0.018, 8.746),
        ],
        n=20,
        closed=False,
    )
    for a in around(4):
        with f.frame(yaw=a):
            f.wire("Iron", [(0, 6.134, 0.53), (0, 6.16, 0.713), (0, 5.745, 0.887)], 0.024, 6)
    for a in (0.61, 3.75):
        f.wire("Copper", [radial(a, h + 0.061, r + 0.029) for r, h in profile[2:]], 0.024, 6)


def corbels(f):
    f.turn(
        "Deck",
        [
            (3.34, -1.307),
            (3.515, -1.206),
            (3.58, -1.014),
            (3.913, -0.84),
            (4.437, -0.737),
            (4.512, -0.676),
            (4.531, -0.601),
            (4.707, -0.562),
            (4.79, -0.481),
            (4.793, -0.391),
            (4.839, -0.35),
            (4.839, -0.275),
            (3.228, -0.276),
        ],
        n=84,
    )
    for a in around(28):
        with f.frame(yaw=a):
            sections = []
            for y, z, w in [
                (-1.786, 3.396, 0.171),
                (-1.55, 3.523, 0.186),
                (-1.47, 3.63, 0.21),
                (-1.312, 3.681, 0.218),
                (-0.984, 4.237, 0.249),
                (-0.748, 4.426, 0.261),
                (-0.707, 4.413, 0.249),
            ]:
                sections.append([(-w, y, 3.137), (w, y, 3.137), (w, y, z), (-w, y, z)])
            f.loft("Porcelain", sections)
    f.turn(
        "Deck",
        [
            (3.17, -1.974),
            (3.359, -1.941),
            (3.424, -1.885),
            (3.433, -1.794),
            (3.342, -1.732),
            (3.22, -1.698),
        ],
        n=84,
    )


def panel(f, y, door=False, lit=False):
    width = 0.494 if door else 0.32
    half = 0.978 if door else 0.514
    radius = 3.21 - 0.049 * y
    # Work in the tilted tangent plane, keeping the glass behind the raised trim.
    with f.frame((0, y, radius), pitch=-0.049):
        for a in (-1, 1):
            plate(f, "Deck", (a * (width + 0.086), 0, 0.045), (0.174, half * 2, 0.212))
            plate(f, "Iron", (a * (width - 0.026), 0, 0.077), (0.065, half * 2, 0.092))
        plate(f, "Deck", (0, half + 0.134, 0.056), (2 * width + 0.39, 0.27, 0.232))
        plate(f, "Deck", (0, -half - 0.081, 0.07), (2 * width + 0.465, 0.163, 0.288))
        plate(f, "Iron", (0, 0, 0.018), (width * 2, half * 2, 0.113))
        if door:
            for x in (-0.306, 0, 0.306):
                plate(f, "Enamel", (x, -0.277, 0.087), (0.274, 1.292, 0.036))
            for v in (-0.669, 0.196, 0.788):
                plate(f, "Black", (0, v, 0.119), (0.962, 0.079, 0.038))
            f.cyl("Brass", (0, 0.562, 0.12), 0.203, 0.106, FRONT, n=26, b=0)
            f.cyl("Flint", (0, 0.562, 0.18), 0.163, 0.026, FRONT, n=26, b=0)
            f.wire(
                "Brass",
                [
                    (0.364, -0.277, 0.113),
                    (0.364, -0.261, 0.21),
                    (0.364, 0.022, 0.21),
                    (0.364, 0.038, 0.113),
                ],
                0.024,
                6,
            )
            plate(f, "Iron", (0, 1.449, 0.052), (0.356, 0.303, 0.224))
            plate(f, "Bulb", (0, 1.448, 0.205), (0.231, 0.231, 0.139))
            plate(f, "Iron", (0, 1.621, 0.15), (0.45, 0.071, 0.405))
            return
        plate(
            f,
            "Bulb" if lit else "Flint",
            (0, 0, 0.075),
            (width * 2 - 0.109, half * 2 - 0.061, 0.029),
        )
        plate(f, "Iron", (0, 0, 0.101), (0.033, 2 * half, 0.034))
        for v in (-0.151, 0.151):
            plate(f, "Iron", (0, v, 0.106), (width * 2 - 0.111, 0.036, 0.036))
        plate(f, "Deck", (0, half + 0.261, 0.084), (2 * width + 0.55, 0.078, 0.331))


def trunk(f):
    profile = [
        (3.21 + 0.049 * y, -y)
        for y in [
            10.53,
            9.92,
            9.53,
            9.42,
            9.1,
            8.6,
            7.96,
            7.31,
            6.72,
            6.19,
            5.672,
            5.114,
            4.586,
            4.0,
            3.402,
            2.79,
            2.32,
            2.05,
            1.76,
            1.23,
            0.931,
            0.348,
        ]
    ]
    f.turn("Porcelain", profile, n=84, closed=False)
    for i, a in enumerate(around(7, 0.431)):
        with f.frame(yaw=a):
            panel(f, -3.356, lit=i in (3, 6))
            if i != 0:
                panel(f, -7.474, lit=i in (1, 4, 5))
    with f.frame(yaw=0.39):
        panel(f, -8.46, door=True)
    for a in (2.23, 4.68, 5.48):
        with f.frame(yaw=a):
            f.wire(
                "Iron",
                [(0, -0.442, 4.48), (0, -1.214, 4.48), (0, -2.369, 3.498), (0, -9.389, 3.84)],
                0.061,
                7,
            )
            for h in (2.42, 5.74, 8.872):
                plate(f, "Iron", (0, -h, 3.349 + 0.049 * h), (0.286, 0.077, 0.298))
    corbels(f)
    f.turn(
        "Deck",
        [
            (5.84, -15.925),
            (5.813, -13.78),
            (5.654, -12.74),
            (5.357, -11.53),
            (5.236, -10.14),
            (5.343, -10.021),
            (5.38, -9.681),
            (5.253, -9.564),
        ],
        n=96,
        closed=False,
    )
    for i, a in enumerate(around(29)):
        if i in (5, 6):
            continue
        f.wire("Iron", [radial(a, -9.582, 5.063), radial(a, -8.539, 5.063)], 0.033, 6)
    for y in (-8.561, -9.103):
        f.wire("Iron", [radial(tau * i / 29, y, 5.063) for i in range(7, 34)], 0.029, 6)
    with f.frame(yaw=tau * 5.5 / 29):
        for x in (-0.347, 0.347):
            f.wire(
                "Iron",
                [
                    (x, -13.78, 5.963),
                    (x, -10.36, 5.583),
                    (x, -9.18, 5.583),
                    (x, -8.563, 5.52),
                    (x, -8.42, 5.314),
                    (x, -8.485, 5.022),
                    (x, -9.591, 4.913),
                ],
                0.036,
                7,
            )
        for i in range(14):
            y = -9.731 - 0.296 * i
            offset = max(0, -y - 10.36)
            z = 5.583 + 0.111 * offset
            f.wire("Steel", [(-0.35, y, z), (0.35, y, z)], 0.024, 6)
            if i % 4 == 0:
                for x in (-0.347, 0.347):
                    f.wire("Iron", [(x, y, 5.16), (x, y, z)], 0.037, 5)


def tower():
    f = Foundry("Tower")
    trunk(f)
    cap(f)
    return f.bake_geometry()
