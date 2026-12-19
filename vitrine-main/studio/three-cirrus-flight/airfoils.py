"""NACA airfoil profiles, master fuselage loft spine, and wing planform math."""

from __future__ import annotations

import math

from coords import smoothstep
from mathutils import Vector


def naca_2412_ring(
    chord: float,
    thickness_scale: float = 1.0,
    n_per_side: int = 18,
    start_t: float = 0.0,
    end_t: float = 1.0,
) -> list[tuple[float, float]]:
    m = 0.022
    p = 0.40
    t_max = 0.125 * thickness_scale

    def eval_surface(xc: float):
        xc = max(0.0, min(1.0, xc))
        yt = (
            5.0
            * t_max
            * (
                0.2969 * math.sqrt(max(xc, 1e-6))
                - 0.1260 * xc
                - 0.3516 * xc * xc
                + 0.2843 * xc**3
                - 0.1036 * xc**4
            )
        )
        if xc < p:
            yc = (m / (p * p)) * (2.0 * p * xc - xc * xc)
            dyc = (2.0 * m / (p * p)) * (p - xc)
        else:
            yc = (m / ((1.0 - p) ** 2)) * ((1.0 - 2.0 * p) + 2.0 * p * xc - xc * xc)
            dyc = (2.0 * m / ((1.0 - p) ** 2)) * (p - xc)
        th = math.atan(dyc)
        return (xc - yt * math.sin(th), yc + yt * math.cos(th)), (
            xc + yt * math.sin(th),
            yc - yt * math.cos(th),
        )

    pts_upper, pts_lower = [], []
    for i in range(n_per_side + 1):
        beta = (i / n_per_side) * math.pi
        xc = start_t + (end_t - start_t) * 0.5 * (1.0 - math.cos(beta))
        up, lo = eval_surface(xc)
        pts_upper.append((up[0] * chord, up[1] * chord))
        pts_lower.append((lo[0] * chord, lo[1] * chord))
    return list(reversed(pts_upper)) + pts_lower[1:-1]


def naca_0010_ring(
    chord: float,
    thickness_scale: float = 1.0,
    n_per_side: int = 14,
    start_t: float = 0.0,
    end_t: float = 1.0,
) -> list[tuple[float, float]]:
    t_max = 0.10 * thickness_scale
    pts_u, pts_l = [], []
    for i in range(n_per_side + 1):
        beta = (i / n_per_side) * math.pi
        xc = start_t + (end_t - start_t) * 0.5 * (1.0 - math.cos(beta))
        yt = (
            5.0
            * t_max
            * (
                0.2969 * math.sqrt(max(xc, 1e-6))
                - 0.1260 * xc
                - 0.3516 * xc * xc
                + 0.2843 * xc**3
                - 0.1036 * xc**4
            )
        )
        pts_u.append((xc * chord, yt * chord))
        pts_l.append((xc * chord, -yt * chord))
    return list(reversed(pts_u)) + pts_l[1:-1]


# Official 2025 Cirrus SR22T G7 Fuselage Master Stations (calibrated to AFM Figure 1-1 Three-View):
#   - Spinner tip at z = -3.12 m, rudder TE at z = +4.80 m -> exact 7.92 m overall length
#   - Tire bottom at y = -1.180 m, vertical tail tip at y = +1.530 m -> exact 2.71 m overall height
#   - Windshield base stays at z = -1.52 m so virtual cockpit & Pilot_Eye_Anchor align flush
# Tuple: (z, w_half, y_bot, y_top, y_mid_bias, p_top, p_bot)
FUSE_MASTER = [
    (-2.76, 0.215, -0.195, 0.235, 0.000, 2.02, 2.02),  # Spinner backplate flange (centered y=+0.02)
    (
        -2.64,
        0.455,
        -0.315,
        0.258,
        -0.010,
        2.45,
        2.26,
    ),  # Muscular G7 nose bowl housing twin kidney inlets
    (
        -2.42,
        0.528,
        -0.392,
        0.282,
        -0.018,
        2.48,
        2.34,
    ),  # Plump forward cowling cheek & shark-belly sweep
    (
        -2.10,
        0.578,
        -0.448,
        0.308,
        -0.022,
        2.42,
        2.44,
    ),  # Mid horizontally-opposed TSIO-550-K cowling
    (-1.74, 0.618, -0.470, 0.330, -0.026, 2.38, 2.54),  # Aft engine cowling
    (-1.52, 0.635, -0.478, 0.344, -0.028, 2.36, 2.60),  # Firewall / flush windshield base sill
    (-1.20, 0.658, -0.482, 0.585, -0.026, 2.24, 2.64),  # Mid steeply raked panoramic windshield
    (-0.82, 0.674, -0.480, 0.798, -0.024, 2.18, 2.66),  # Windshield header arch
    (-0.36, 0.680, -0.476, 0.858, -0.022, 2.16, 2.68),  # Cabin crown (2.04 m above ground)
    (0.16, 0.672, -0.462, 0.842, -0.020, 2.16, 2.64),  # B-pillar / aft gull-wing door
    (0.64, 0.640, -0.436, 0.778, -0.016, 2.14, 2.54),  # Swept teardrop rear cabin window
    (1.12, 0.580, -0.392, 0.682, -0.010, 2.10, 2.40),  # Fastback turtledeck shoulder
    (1.62, 0.472, -0.334, 0.562, -0.005, 2.06, 2.24),  # Aft cabin taper
    (2.22, 0.335, -0.256, 0.458, 0.000, 2.02, 2.12),  # Mid tailcone
    (2.86, 0.218, -0.180, 0.422, 0.000, 2.00, 2.06),  # Tailcone saddle ahead of dorsal fin
    (3.48, 0.138, -0.120, 0.415, 0.000, 2.00, 2.02),  # H-tail root station
    (4.02, 0.076, -0.078, 0.375, 0.000, 2.00, 2.00),  # Aft H-tail fairing
    (
        4.34,
        0.024,
        -0.020,
        0.240,
        0.000,
        2.00,
        2.00,
    ),  # Rounded tailcone heel tucked cleanly inside rudder
]


def _catmull_rom(p0: float, p1: float, p2: float, p3: float, t: float) -> float:
    t2 = t * t
    t3 = t2 * t
    return 0.5 * (
        (2.0 * p1)
        + (-p0 + p2) * t
        + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2
        + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3
    )


def interp_fuse_station(z: float) -> tuple[float, float, float, float, float, float]:
    if z <= FUSE_MASTER[0][0]:
        return FUSE_MASTER[0][1:]
    if z >= FUSE_MASTER[-1][0]:
        return FUSE_MASTER[-1][1:]
    n = len(FUSE_MASTER)
    for i in range(n - 1):
        z1 = FUSE_MASTER[i][0]
        z2 = FUSE_MASTER[i + 1][0]
        if z1 <= z <= z2:
            t = (z - z1) / max(z2 - z1, 1e-6)
            i0 = max(0, i - 1)
            i3 = min(n - 1, i + 2)
            res = []
            for j in range(1, 7):
                cr = _catmull_rom(
                    FUSE_MASTER[i0][j],
                    FUSE_MASTER[i][j],
                    FUSE_MASTER[i + 1][j],
                    FUSE_MASTER[i3][j],
                    t,
                )
                lin = FUSE_MASTER[i][j] * (1.0 - t) + FUSE_MASTER[i + 1][j] * t
                res.append(0.75 * cr + 0.25 * lin)
            return tuple(res)
    return FUSE_MASTER[-1][1:]


def fuse_surface_pt(z: float, theta: float, inset: float = 0.0) -> Vector:
    w, yb, yt, y_bias, pt, pb = interp_fuse_station(z)
    yc = 0.5 * (yb + yt) + y_bias
    ry_top = max(0.014, (yt - yc) - inset)
    ry_bot = max(0.014, (yc - yb) - inset)
    w_eff = max(0.014, w - inset)

    st = math.sin(theta)
    ct = math.cos(theta)
    p = pt if ct >= 0.0 else pb
    ry = ry_top if ct >= 0.0 else ry_bot
    sgn_x = 1.0 if st >= 0.0 else -1.0
    sgn_y = 1.0 if ct >= 0.0 else -1.0

    # Sculpted front cowling cheek inlets indentation right beside spinner (smooth molded nose bowl)
    cowl_indent = 0.0
    if -2.75 < z < -2.36:
        ax_est = abs(st) * w_eff
        ay_est = yc + ct * ry
        d_inlet = math.sqrt(((ax_est - 0.285) / 0.125) ** 2 + ((ay_est - 0.025) / 0.078) ** 2)
        if d_inlet < 1.25:
            z_env = smoothstep(-2.36, -2.68, z) * (1.0 - 0.15 * smoothstep(-2.73, -2.76, z))
            cowl_indent = (1.0 - smoothstep(0.35, 1.25, d_inlet)) * 0.024 * z_env

    tumble = 1.0 - 0.042 * max(0.0, ct) * smoothstep(-1.4, -0.7, z) * (
        1.0 - smoothstep(0.9, 1.8, z)
    )
    x = (abs(st) ** (2.0 / p)) * sgn_x * (w_eff - cowl_indent) * tumble
    y = yc + (abs(ct) ** (2.0 / p)) * sgn_y * (ry - cowl_indent * 0.5)
    return Vector((x, y, z))


DIHEDRAL_RAD = math.radians(5.5)
TAN_DIHEDRAL = math.tan(DIHEDRAL_RAD)


def wing_planform(ax: float) -> tuple[float, float, float, float]:
    # Official AFM Figure 1-1 Top & Front Views:
    #   - Wing root low at belly y = -0.375 m, 5.5 deg dihedral -> tip y = +0.11 m (below H-tail!)
    #   - Nearly straight leading edge (+0.10 m sweep over 4.9 m), crisp stepped Cirrus Wing Cuff at x = 3.16 m
    #   - Forward-sweeping tapered trailing edge (chord 1.53 m root -> 1.15 m mid -> 0.855 m tip)
    y = -0.375 + max(0.0, ax - 0.56) * TAN_DIHEDRAL
    t_span = min(1.0, max(0.0, (ax - 0.56) / (5.54 - 0.56)))
    z_le = -0.61 + 0.15 * t_span
    if ax >= 3.22:
        z_le -= 0.072
    elif ax > 3.14:
        k = (ax - 3.14) / 0.08
        z_le -= 0.072 * (k * k * (3.0 - 2.0 * k))
    z_te = 0.92 - 0.56 * t_span
    chord = z_te - z_le
    thick = 1.08 - 0.18 * t_span
    return y, z_le, chord, thick
