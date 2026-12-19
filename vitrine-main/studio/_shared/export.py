"""Shared Draco-compressed GLB export and asset budget reporting helpers."""

from __future__ import annotations

import os
from typing import Any

import bpy


def save_blend_file(filepath: str) -> None:
    """Save the current Blender scene to `filepath`, creating parent directories."""
    parent = os.path.dirname(os.path.abspath(filepath))
    if parent:
        os.makedirs(parent, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=filepath)


def export_draco_glb(
    filepath: str,
    *,
    use_selection: bool = False,
    export_yup: bool = True,
    export_apply: bool = True,
    export_texcoords: bool = True,
    export_normals: bool = True,
    export_tangents: bool | None = None,
    export_vertex_color: str = "ACTIVE",
    export_all_vertex_colors: bool = False,
    export_active_vertex_color_when_no_material: bool | None = None,
    export_attributes: bool | None = None,
    export_materials: str = "EXPORT",
    export_image_format: str | None = None,
    export_lights: bool | None = None,
    export_cameras: bool | None = None,
    export_extras: bool = False,
    compression_level: int = 6,
    position_quantization: int = 14,
    normal_quantization: int = 10,
    texcoord_quantization: int = 12,
    color_quantization: int = 8,
) -> None:
    """Export the scene (or selection) as a Draco-compressed binary glTF (.glb)."""
    parent = os.path.dirname(os.path.abspath(filepath))
    if parent:
        os.makedirs(parent, exist_ok=True)

    kwargs: dict[str, Any] = {
        "filepath": filepath,
        "export_format": "GLB",
        "export_yup": export_yup,
        "export_apply": export_apply,
        "export_texcoords": export_texcoords,
        "export_normals": export_normals,
        "export_extras": export_extras,
        "export_vertex_color": export_vertex_color,
        "export_all_vertex_colors": export_all_vertex_colors,
        "export_materials": export_materials,
        "export_draco_mesh_compression_enable": True,
        "export_draco_mesh_compression_level": compression_level,
        "export_draco_position_quantization": position_quantization,
        "export_draco_normal_quantization": normal_quantization,
        "export_draco_texcoord_quantization": texcoord_quantization,
        "export_draco_color_quantization": color_quantization,
    }
    if use_selection:
        kwargs["use_selection"] = True
    if export_tangents is not None:
        kwargs["export_tangents"] = export_tangents
    if export_active_vertex_color_when_no_material is not None:
        kwargs["export_active_vertex_color_when_no_material"] = (
            export_active_vertex_color_when_no_material
        )
    if export_attributes is not None:
        kwargs["export_attributes"] = export_attributes
    if export_image_format is not None:
        kwargs["export_image_format"] = export_image_format
    if export_lights is not None:
        kwargs["export_lights"] = export_lights
    if export_cameras is not None:
        kwargs["export_cameras"] = export_cameras

    bpy.ops.export_scene.gltf(**kwargs)


def dir_size_bytes(directory: str) -> int:
    """Return total byte size of all files under `directory` recursively."""
    total = 0
    if not os.path.isdir(directory):
        return 0
    for root, _, files in os.walk(directory):
        for fn in files:
            total += os.path.getsize(os.path.join(root, fn))
    return total
