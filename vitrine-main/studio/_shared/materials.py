"""Shared Principled BSDF material wiring, WebP encoding, and procedural PBR helpers."""

from __future__ import annotations

import os
import shutil
import subprocess
import tempfile

import bpy
import numpy as np

CWEBP_BIN = shutil.which("cwebp") or "cwebp"


def get_or_create_material(
    name: str,
    base_color: tuple[float, float, float],
    roughness: float = 0.8,
    metallic: float = 0.0,
) -> bpy.types.Material:
    """Return an existing named material or create a simple Principled BSDF placeholder."""
    mat = bpy.data.materials.get(name)
    if mat is None:
        mat = bpy.data.materials.new(name=name)
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        if bsdf:
            bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
            bsdf.inputs["Roughness"].default_value = roughness
            bsdf.inputs["Metallic"].default_value = metallic
    return mat


def create_pbr_mat(
    name: str,
    base_color: tuple[float, float, float, float] = (0.8, 0.8, 0.8, 1.0),
    roughness: float = 0.5,
    metallic: float = 0.0,
    emission: tuple[float, ...] | None = None,
    emission_strength: float = 0.0,
    alpha: float = 1.0,
    transmission: float = 0.0,
    ior: float = 1.48,
    coat: float = 0.0,
    coat_roughness: float = 0.06,
    double_sided: bool = False,
) -> bpy.types.Material:
    """Create a full Principled BSDF PBR material with clearcoat, glass, and emission support."""
    mat = bpy.data.materials.new(name=name)
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = base_color
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Alpha" in bsdf.inputs:
        bsdf.inputs["Alpha"].default_value = alpha
    if "Transmission Weight" in bsdf.inputs and transmission > 0:
        bsdf.inputs["Transmission Weight"].default_value = transmission
    if "IOR" in bsdf.inputs:
        bsdf.inputs["IOR"].default_value = ior
    if "Coat Weight" in bsdf.inputs and coat > 0:
        bsdf.inputs["Coat Weight"].default_value = coat
    if "Coat Roughness" in bsdf.inputs and coat > 0:
        bsdf.inputs["Coat Roughness"].default_value = coat_roughness
    if emission is not None and emission_strength > 0:
        bsdf.inputs["Emission Color"].default_value = (*emission[:3], 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    if (alpha < 0.999 or transmission > 0) and hasattr(mat, "blend_method"):
        mat.blend_method = "BLEND"
    mat.use_backface_culling = not double_sided
    return mat


def attach_texture_nodes(
    mat: bpy.types.Material,
    color_path: str,
    normal_path: str | None = None,
    arm_path: str | None = None,
    is_rgba_alpha: bool = False,
    normal_strength: float = 0.72,
) -> None:
    """Wire color, packed ARM (G=Roughness, B=Metallic), and tangent normal maps to BSDF."""
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    tex_coord = nt.nodes.new("ShaderNodeTexCoord")

    img_col = bpy.data.images.load(color_path, check_existing=True)
    img_col.colorspace_settings.name = "sRGB"
    tex_col = nt.nodes.new("ShaderNodeTexImage")
    tex_col.image = img_col
    nt.links.new(tex_coord.outputs["UV"], tex_col.inputs["Vector"])
    nt.links.new(tex_col.outputs["Color"], bsdf.inputs["Base Color"])
    if is_rgba_alpha and "Alpha" in bsdf.inputs:
        nt.links.new(tex_col.outputs["Alpha"], bsdf.inputs["Alpha"])

    if arm_path and os.path.exists(arm_path):
        img_arm = bpy.data.images.load(arm_path, check_existing=True)
        img_arm.colorspace_settings.name = "Non-Color"
        tex_arm = nt.nodes.new("ShaderNodeTexImage")
        tex_arm.image = img_arm
        sep = nt.nodes.new("ShaderNodeSeparateColor")
        nt.links.new(tex_coord.outputs["UV"], tex_arm.inputs["Vector"])
        nt.links.new(tex_arm.outputs["Color"], sep.inputs["Color"])
        nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
        nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])

    if normal_path and os.path.exists(normal_path):
        img_n = bpy.data.images.load(normal_path, check_existing=True)
        img_n.colorspace_settings.name = "Non-Color"
        tex_n = nt.nodes.new("ShaderNodeTexImage")
        tex_n.image = img_n
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = normal_strength
        nt.links.new(tex_coord.outputs["UV"], tex_n.inputs["Vector"])
        nt.links.new(tex_n.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])


def save_webp_u8(
    arr_u8: np.ndarray,
    out_path: str,
    quality: int = 90,
    *,
    flip_v: bool = True,
    exact: bool = False,
    method: int = 6,
    sharp_yuv: bool = True,
    allow_rgba: bool = True,
) -> None:
    """Encode an HxWx(3|4) uint8 NumPy image to WebP via temporary PPM/PAM + `cwebp`."""
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    img = arr_u8[::-1] if flip_v else arr_u8
    img = np.ascontiguousarray(img, dtype=np.uint8)
    h, w, c = img.shape
    if c not in (3, 4):
        raise ValueError(f"Expected 3 or 4 channels, got {c}")
    if c == 4 and not allow_rgba:
        img = np.ascontiguousarray(img[:, :, :3], dtype=np.uint8)
        c = 3

    suffix = ".ppm" if c == 3 else ".pam"
    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tf:
        tmp_path = tf.name
        if c == 3:
            header = f"P6\n{w} {h}\n255\n".encode("ascii")
        else:
            header = (
                f"P7\nWIDTH {w}\nHEIGHT {h}\nDEPTH 4\nMAXVAL 255\nTUPLTYPE RGB_ALPHA\nENDHDR\n"
            ).encode("ascii")
        tf.write(header)
        tf.write(img.tobytes())
    try:
        cmd = [CWEBP_BIN, "-quiet", "-q", str(quality), "-m", str(method)]
        if c == 4:
            cmd += ["-alpha_q", "96"]
            if exact:
                cmd += ["-exact"]
        elif sharp_yuv:
            cmd += ["-sharp_yuv"]
        cmd += [tmp_path, "-o", out_path]
        subprocess.run(cmd, check=True)
    finally:
        if os.path.exists(tmp_path):
            os.remove(tmp_path)


def save_rgb_webp_float(
    rgb_f: np.ndarray,
    out_path: str,
    quality: int = 84,
    *,
    flip_v: bool = True,
) -> None:
    """Save HxWx3 float32 [0..1] array to WebP via Blender PNG export + `cwebp`."""
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    h, w, _ = rgb_f.shape
    img = bpy.data.images.new("_tmp_pbr_rgb", width=w, height=h, alpha=False)
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[:, :, :3] = np.clip(rgb_f, 0.0, 1.0)
    pixels = rgba[::-1] if flip_v else rgba
    img.pixels.foreach_set(pixels.ravel())
    with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tf:
        tmp_png = tf.name
    try:
        img.filepath_raw = tmp_png
        img.file_format = "PNG"
        img.save()
        subprocess.run(
            [CWEBP_BIN, "-quiet", "-q", str(quality), tmp_png, "-o", out_path], check=True
        )
    finally:
        bpy.data.images.remove(img)
        if os.path.exists(tmp_png):
            os.remove(tmp_png)


def save_rgba_webp_float(
    rgba_f: np.ndarray,
    out_path: str,
    quality: int = 88,
    *,
    flip_v: bool = False,
) -> None:
    """Save HxWx4 float32 [0..1] array to RGBA WebP via Blender PNG export + `cwebp`."""
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    h, w, _ = rgba_f.shape
    img = bpy.data.images.new("_tmp_pbr_rgba", width=w, height=h, alpha=True)
    rgba = np.clip(rgba_f, 0.0, 1.0).astype(np.float32)
    pixels = rgba[::-1] if flip_v else rgba
    img.pixels.foreach_set(pixels.ravel())
    with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tf:
        tmp_png = tf.name
    try:
        img.filepath_raw = tmp_png
        img.file_format = "PNG"
        img.save()
        subprocess.run(
            [CWEBP_BIN, "-quiet", "-q", str(quality), "-alpha_q", "95", tmp_png, "-o", out_path],
            check=True,
        )
    finally:
        bpy.data.images.remove(img)
        if os.path.exists(tmp_png):
            os.remove(tmp_png)


def tileable_fbm(size: int, seed: int, octaves: int = 4, base_freq: int = 4) -> np.ndarray:
    """Vectorized seamless periodic fBm heightfield in [0, 1]."""
    rng = np.random.default_rng(seed)
    acc = np.zeros((size, size), dtype=np.float32)
    amp = 0.5
    norm = 0.0
    for oct_i in range(octaves):
        freq = base_freq * (1 << oct_i)
        grid = rng.random((freq, freq), dtype=np.float32)
        ys = (np.arange(size, dtype=np.float32) / size) * freq
        xs = (np.arange(size, dtype=np.float32) / size) * freq
        y0 = np.floor(ys).astype(np.int32) % freq
        x0 = np.floor(xs).astype(np.int32) % freq
        y1 = (y0 + 1) % freq
        x1 = (x0 + 1) % freq
        ty = ys - np.floor(ys)
        tx = xs - np.floor(xs)
        sy = ty * ty * (3.0 - 2.0 * ty)
        sx = tx * tx * (3.0 - 2.0 * tx)
        c00 = grid[np.ix_(y0, x0)]
        c10 = grid[np.ix_(y0, x1)]
        c01 = grid[np.ix_(y1, x0)]
        c11 = grid[np.ix_(y1, x1)]
        top = c00 * (1.0 - sx[None, :]) + c10 * sx[None, :]
        bot = c01 * (1.0 - sx[None, :]) + c11 * sx[None, :]
        acc += (top * (1.0 - sy[:, None]) + bot * sy[:, None]) * amp
        norm += amp
        amp *= 0.5
    return np.clip(acc / max(norm, 1e-5), 0.0, 1.0)


def pack_arm_u8(ao: np.ndarray, rough: np.ndarray, metal: np.ndarray) -> np.ndarray:
    """Pack glTF/Three.js ARM map: R=AO, G=Roughness, B=Metalness."""
    return np.stack(
        [
            np.clip(ao, 0.0, 1.0) * 255.0,
            np.clip(rough, 0.0, 1.0) * 255.0,
            np.clip(metal, 0.0, 1.0) * 255.0,
        ],
        axis=-1,
    ).astype(np.uint8)


def tile_noise_2d(
    u: np.ndarray,
    v: np.ndarray,
    px: int,
    py: int,
    seed: float,
) -> np.ndarray:
    """Deterministic periodic value noise on a [0, 1) UV grid."""
    x = u * px
    y = v * py
    ix = np.floor(x).astype(np.int32)
    iy = np.floor(y).astype(np.int32)
    fx = x - ix
    fy = y - iy
    ux = fx * fx * (3.0 - 2.0 * fx)
    uy = fy * fy * (3.0 - 2.0 * fy)
    x0 = np.mod(ix, px)
    x1 = np.mod(x0 + 1, px)
    y0 = np.mod(iy, py)
    y1 = np.mod(y0 + 1, py)

    def h2(a: np.ndarray, b: np.ndarray) -> np.ndarray:
        s = np.sin(a * 127.1 + b * 311.7 + seed * 74.7) * 43758.5453123
        return s - np.floor(s)

    a = h2(x0, y0)
    b = h2(x1, y0)
    c = h2(x0, y1)
    d = h2(x1, y1)
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy


def tile_fbm_2d(
    u: np.ndarray,
    v: np.ndarray,
    px: int,
    py: int,
    octaves: int = 4,
    seed: float = 1.0,
) -> np.ndarray:
    """Periodic multi-octave fBm on a [0, 1) UV grid."""
    acc = np.zeros_like(u)
    amp = 0.5
    norm = 0.0
    for i in range(octaves):
        acc += tile_noise_2d(u, v, px * (2**i), py * (2**i), seed + i * 13.7) * amp
        norm += amp
        amp *= 0.5
    return acc / norm


def height_to_normal_sobel(height: np.ndarray, strength: float) -> np.ndarray:
    """Convert a float heightfield into a [0, 1] float32 tangent-space normal map."""
    tl = np.roll(np.roll(height, 1, axis=0), 1, axis=1)
    t = np.roll(height, 1, axis=0)
    tr = np.roll(np.roll(height, 1, axis=0), -1, axis=1)
    left = np.roll(height, 1, axis=1)
    right = np.roll(height, -1, axis=1)
    bl = np.roll(np.roll(height, -1, axis=0), 1, axis=1)
    b = np.roll(height, -1, axis=0)
    br = np.roll(np.roll(height, -1, axis=0), -1, axis=1)

    dx = (tr + 2.0 * right + br - (tl + 2.0 * left + bl)) * strength
    dy = (bl + 2.0 * b + br - (tl + 2.0 * t + tr)) * strength
    dz = np.ones_like(dx)
    inv = 1.0 / np.sqrt(dx * dx + dy * dy + dz * dz)
    return np.stack(
        [(-dx * inv) * 0.5 + 0.5, (-dy * inv) * 0.5 + 0.5, (dz * inv) * 0.5 + 0.5],
        axis=-1,
    )
