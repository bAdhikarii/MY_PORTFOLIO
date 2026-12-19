"""Cast iron lantern, maintenance gallery and fluted copper soffit."""

from math import cos, pi, sin, sqrt, tan

from forge import FRONT, SIDE, UP, Foundry, around, radial

N = 14
APOTHEM = 3.81
HALF = pi / N
W = APOTHEM * tan(HALF)
POST = APOTHEM / cos(HALF)
IN = (0, 0, -1)


def sash(f, idx):
    f.box("Blue", (0, 0.26, APOTHEM), (2 * W, 0.54, 0.173), 0.003)
    f.box("Enamel", (0, 0.274, 3.716), (2 * W - 0.08, 0.39, 0.055), 0.006)
    f.box("Porcelain", (0, 0.273, 3.687), (2 * W - 0.193, 0.31, 0.026), 0.005)
    f.box("Enamel", (0, 0.27, 3.674), (2 * W - 0.259, 0.248, 0.017), 0.003)
    for h in (0.076, 0.469):
        f.box("Iron", (0, h, 3.681), (2 * W, 0.03, 0.033), 0.003)
    for y in (0.024, 0.53):
        f.box("Blue", (0, y, 3.766), (2 * W + 0.021, 0.054, 0.266), 0.006)
    f.box("Bronze", (0, 0.568, 3.751), (2 * W, 0.024, 0.207), 0.004)
    for x in (-0.625, -0.30, 0, 0.30, 0.625):
        f.screw("Steel", (x, 0.524, 3.633), IN, 0.01)
    for h, b in ((0.59, 0.038), (2.928, 0.036), (3.66, 0.071)):
        f.box("Iron", (0, h, APOTHEM), (2 * W, b, 0.076), 0.003)
        f.box("Enamel", (0, h, 3.765), (2 * W, b + 0.013, 0.014), 0.002)
        f.box("Black", (0, h + b * 0.44, 3.795), (2 * W, 0.016, 0.019), 0.002)
    f.box("Enamel", (0, 3.761, 3.765), (2 * W, 0.149, 0.241), 0.005)
    f.box("Bronze", (0, 3.731, 3.638), (2 * W, 0.038, 0.027), 0.004)
    if idx % 2 == 0:
        for r, length, m in ((0.139, 0.058, "Bronze"), (0.115, 0.061, "Iron")):
            f.cyl(m, (0, 0.276, 3.669), r, length, FRONT, n=48, b=0.003)
        for k in range(-4, 5):
            y = k * 0.024
            with f.frame((0, 0.276 + y, 3.632), pitch=-0.44):
                f.box("Brass", (0, 0, 0), (sqrt(0.112**2 - y**2) * 2, 0.009, 0.026), 0.001)
        for a in around(6):
            f.screw("Steel", (0.127 * cos(a), 0.276 + 0.127 * sin(a), 3.639), IN, 0.006)
    else:
        for x in (-0.557, 0.557):
            f.cyl("Bronze", (x, 0.28, 3.609), 0.052, 0.117, FRONT, n=16)
            f.cyl("Iron", (x, 0.28, 3.55), 0.034, 0.057, UP, n=16)
        f.rod("Copper", (-W, 0.28, 3.54), (W, 0.28, 3.54), 0.023)


def mullion(f):
    f.box("Iron", (0, 2.1, POST), (0.063, 3.22, 0.194), 0.004)
    for z in (POST + 0.096, POST - 0.096):
        f.box("Enamel", (0, 2.09, z), (0.103, 3.223, 0.022), 0.003)
    for x in (-0.044, 0.044):
        f.box("Black", (x, 2.09, POST - 0.027), (0.026, 3.18, 0.048))
    for h in (0.52, 0.733, 2.93, 3.588):
        f.box("Iron", (0, h, POST - 0.112), (0.15, 0.102, 0.021), 0.003)
        for x in (-0.048, 0.048):
            f.bolt("Bronze", (x, h, POST - 0.122), IN, 0.012)
    for k in range(1, 11):
        f.screw("Steel", (0, 0.744 + k * 0.253, POST - 0.107), IN, 0.009)
    f.loft(
        "Enamel",
        [
            [
                (x, y, POST - d)
                for x, d in [(-0.06, 0.077), (0.06, 0.077), (0.06, depth), (-0.06, depth)]
            ]
            for y, depth in [
                (3.27, 0.121),
                (3.38, 0.138),
                (3.475, 0.181),
                (3.56, 0.251),
                (3.63, 0.361),
                (3.67, 0.496),
                (3.74, 0.496),
            ]
        ],
        0.007,
    )
    f.loft(
        "Enamel",
        [
            [(x, y, POST - d) for x, d in [(-w, 0), (w, 0), (w, depth), (-w, depth)]]
            for y, depth, w in [
                (0.004, 0.354, 0.13),
                (0.083, 0.354, 0.13),
                (0.117, 0.314, 0.119),
                (0.398, 0.23, 0.072),
                (0.587, 0.15, 0.071),
                (0.68, 0.134, 0.069),
            ]
        ],
        0.005,
    )
    f.box("Iron", (0, 0.036, POST - 0.243), (0.347, 0.071, 0.29), 0.005)
    for x in (-0.139, 0.139):
        f.bolt("Steel", (x, 0.071, POST - 0.323), UP, 0.021)


def rails(f):
    ra = 4.745
    for i, a in enumerate(around(2 * N)):
        with f.frame(yaw=a):
            f.cyl("Iron", (0, 0.328, ra), 0.025, 1.104, n=14)
            for h in (-0.15, 0.273, 0.86):
                f.cyl("Enamel", (0, h, ra), 0.043, 0.086, n=16, b=0.003)
            f.cyl("Black", (0, -0.155, ra), 0.057, 0.12, n=16, b=0.003)
            if i % 2:
                f.rod("Black", (0, 0.346, ra), (0, -0.2, ra - 0.335), 0.017, 10)
    for y, r in ((0.282, 0.018), (0.86, 0.026)):
        f.ring("Iron", (0, y, 0), ra, r, n=192, sides=10)
    f.cyl("Iron", (0, -0.247, 0), 4.858, 0.12, n=112, b=0.008)
    f.collar("Iron", (0, -0.136, 0), 4.82, 0.021, 0.116, n=120, b=0.004)


def cupola(f):
    f.turn(
        "Blue",
        [(3.96, 3.812), (3.96, 3.874), (1.61, 4.538), (0.25, 4.697), (0.25, 4.61), (1.616, 4.45)],
        n=N,
        phase=0.5,
        b=0.005,
    )
    for h, r in [(3.93, 3.408), (4.26, 2.24), (4.462, 1.48)]:
        f.ring("Bronze", (0, h - 0.049, 0), r, 0.033, n=112)
    for a in around(N, 0.5):
        with f.frame(yaw=a):
            f.rod("Enamel", (0, 3.746, 3.779), (0, 4.607, 0.498), 0.064, 12)
            f.rod("Bronze", (0, 3.702, 3.76), (0, 4.56, 0.48), 0.028, 10)
    f.cyl("Black", (0, 4.596, 0), 0.72, 0.18, n=72)
    f.cyl("Copper", (0, 4.064, 0), 0.212, 0.902, n=64, b=0.006)
    f.turn(
        "Iron",
        [(0.22, 3.772), (0.397, 3.51), (0.396, 3.464), (0.366, 3.464), (0.19, 3.772)],
        n=96,
        b=0.005,
    )
    for y in (3.47, 3.777, 3.825, 4.31, 4.49):
        f.ring("Brass", (0, y, 0), 0.399 if y == 3.47 else 0.228, 0.016, n=80)
    for a in around(4, 0.5):
        f.rod("Iron", radial(a, 3.792, 0.227), radial(a, 4.253, 1.93), 0.012)


def floor_fittings(f):
    f.collar("Bronze", (0, 0.003, 0), 1.086, 0.027, 0.009, n=192, b=0.001)
    f.collar("Iron", (0, 0.003, 0), 1.24, 0.023, 0.009, n=192, b=0.001)
    f.collar("Black", (0, 0.001, 0), 1.226, 0.157, 0.004, n=192, b=0.0007)
    for a in around(160):
        with f.frame(yaw=a):
            f.box("Iron", (0, 0.009, 1.149), (0.023, 0.014, 0.154), 0.002)
    for a in around(32, 0.5):
        f.screw("Brass", radial(a, 0.008, 1.23), UP, 0.008)
    for i in range(-21, 22):
        z = 0.148 * (i + 0.5)
        for x in (-2.347, -1.173, 0, 1.173, 2.347):
            d = x * x + z * z
            if d < 1.58 or d > 12.85:
                continue
            for k in (-1, 1):
                f.cyl("Bronze", (x, 0.0006, z + k * 0.038), 0.0057, 0.002, UP, 8, 0)


def maintenance(f):
    with f.frame(yaw=-0.95):
        for x in (-0.22, 0.22):
            f.cyl("Enamel", (x, 1.963, 3.397), 0.028, 3.926, n=18)
            f.cyl("Bronze", (x, 0.041, 3.397), 0.068, 0.082, n=24)
            for y in (0.4, 3.727):
                f.rod("Iron", (x, y, 3.397), (x, y, 3.81), 0.021)
                f.cyl("Iron", (x, y, 3.397), 0.042, 0.074, n=14)
        for k in range(13):
            f.cyl("Iron", (0, 0.202 + k * 0.288, 3.397), 0.016, 0.444, SIDE, n=12)
    # Two courses of insulated lead feed the breaker board.
    for k in (0, 1):
        f.ring("Black", (0, 3.618 - 0.031 * k, 0), 3.495, 0.013, n=112)
    for a in around(N, 0.5):
        with f.frame(yaw=a):
            f.box("Bronze", (0, 3.61, 3.498), (0.053, 0.111, 0.059), 0.003)
            f.screw("Brass", (0, 3.609, 3.469), IN, 0.012)


def gallery():
    f = Foundry("Lantern")
    for i, a in enumerate(around(N)):
        with f.frame(yaw=a):
            sash(f, i)
        with f.frame(yaw=a + HALF):
            mullion(f)
    rails(f)
    cupola(f)
    floor_fittings(f)
    maintenance(f)
    return f.bake_geometry()
