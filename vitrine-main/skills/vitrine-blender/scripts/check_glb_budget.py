#!/usr/bin/env python3
"""Audit web-delivered 3D asset folders against a per-scene byte budget.

Each positional directory is one budget unit (one scene). Every shipped file
(.glb/.gltf/.bin geometry and .webp/.ktx2/.png/.jpg/.jpeg/.avif textures) under
it is counted recursively and compared with --limit-mb.

Hygiene checks (failures):
  * total shipped bytes above --limit-mb
  * stray authoring files: .blend, .blend1..N, .psd, .exr, .tif/.tiff, .pyc, __pycache__/
  * PNG/JPG textures larger than --max-texture-kb (transcode to WebP or KTX2)
  * GLB/glTF meshes without KHR_draco_mesh_compression or EXT/KHR_meshopt_compression
  * Draco and Meshopt declared in the same file (double compression, decoder bloat)
  * malformed GLB container

Warnings (failures with --strict):
  * more than one vertex color set (COLOR_1+) - usually a duplicated bake layer
  * images embedded in a GLB/glTF via bufferView or data: URI (cannot be cached or swapped)

Exit codes: 0 pass, 1 audit failure, 2 usage error (missing path, bad arguments).
Python 3.9+, standard library only.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import struct
import sys
from typing import Any

PRESETS: dict[str, tuple[float, float]] = {
    "diorama": (3.5, 256.0),
    "hero": (10.0, 1024.0),
    "world": (15.0, 1024.0),
}

GEOMETRY_EXT = {".glb", ".gltf", ".bin"}
TEXTURE_EXT = {".webp", ".ktx2", ".png", ".jpg", ".jpeg", ".avif"}
UNCOMPRESSED_TEXTURE_EXT = {".png", ".jpg", ".jpeg"}
STRAY_EXT = {".blend", ".psd", ".exr", ".tif", ".tiff", ".pyc", ".kra", ".xcf"}
STRAY_BLEND_BACKUP = re.compile(r"\.blend\d+$", re.IGNORECASE)
DRACO = "KHR_draco_mesh_compression"
MESHOPT = {"EXT_meshopt_compression", "KHR_meshopt_compression"}
GLB_MAGIC = 0x46546C67  # b'glTF'
CHUNK_JSON = 0x4E4F534A  # b'JSON'


def read_glb_json(path: str) -> dict[str, Any]:
    """Return the JSON chunk of a binary glTF without reading the BIN chunk."""
    with open(path, "rb") as fh:
        header = fh.read(12)
        if len(header) < 12:
            raise ValueError("file shorter than 12-byte GLB header")
        magic, version, length = struct.unpack("<III", header)
        if magic != GLB_MAGIC:
            raise ValueError("bad magic (not a GLB container)")
        if version != 2:
            raise ValueError(f"unsupported GLB version {version:d}")
        if length != os.path.getsize(path):
            raise ValueError(f"header length {length:d} != file size {os.path.getsize(path):d}")
        chunk_head = fh.read(8)
        if len(chunk_head) < 8:
            raise ValueError("missing JSON chunk header")
        chunk_len, chunk_type = struct.unpack("<II", chunk_head)
        if chunk_type != CHUNK_JSON:
            raise ValueError("first chunk is not JSON")
        return json.loads(fh.read(chunk_len).decode("utf-8"))


def inspect_gltf(path: str) -> tuple[list[str], list[str], dict[str, Any]]:
    """Return (errors, warnings, info) for one .glb/.gltf file."""
    errors: list[str] = []
    warnings: list[str] = []
    info: dict[str, Any] = {}
    try:
        if path.lower().endswith(".glb"):
            doc = read_glb_json(path)
        else:
            with open(path, encoding="utf-8") as fh:
                doc = json.load(fh)
    except (ValueError, OSError, UnicodeDecodeError) as exc:
        return [f"malformed glTF: {exc}"], warnings, info

    used = set(doc.get("extensionsUsed", []))
    meshes = doc.get("meshes", [])
    prims = [p for m in meshes for p in m.get("primitives", [])]
    info["meshes"] = len(meshes)
    info["primitives"] = len(prims)
    info["extensions"] = sorted(used)
    has_draco = DRACO in used
    has_meshopt = bool(used & MESHOPT)
    if prims and not (has_draco or has_meshopt):
        errors.append("mesh data is uncompressed (no Draco or Meshopt extension)")
    if has_draco and has_meshopt:
        errors.append("both Draco and Meshopt declared; pick one codec per file")
    color_sets = set()
    for prim in prims:
        for attr in prim.get("attributes", {}):
            if attr.startswith("COLOR_"):
                color_sets.add(attr)
    if len(color_sets) > 1:
        warnings.append(
            f"{len(color_sets):d} vertex color sets {sorted(color_sets)}; keep only COLOR_0"
        )
    embedded = [
        img
        for img in doc.get("images", [])
        if "bufferView" in img or str(img.get("uri", "")).lower().startswith("data:")
    ]
    if embedded:
        warnings.append(
            f"{len(embedded):d} image(s) embedded (bufferView or data: URI); ship textures as external files"
        )
    return errors, warnings, info


def classify(name: str) -> str | None:
    lower = name.lower()
    ext = os.path.splitext(lower)[1]
    if ext in STRAY_EXT or STRAY_BLEND_BACKUP.search(lower):
        return "stray"
    if ext in GEOMETRY_EXT:
        return "geometry"
    if ext in TEXTURE_EXT:
        return "texture"
    return None


def audit_dir(
    root: str,
    limit_mb: float,
    max_texture_kb: float,
    strict: bool,
    preset: str | None = None,
) -> dict[str, Any]:
    files: list[dict[str, Any]] = []
    errors: list[str] = []
    warnings: list[str] = []
    ignored: list[str] = []
    totals = {"geometry": 0, "texture": 0}

    for dirpath, dirnames, filenames in os.walk(root):
        dirnames.sort()
        for d in list(dirnames):
            if d == "__pycache__":
                errors.append(
                    f"stray cache directory: {os.path.relpath(os.path.join(dirpath, d), root)}"
                )
                dirnames.remove(d)
        for fn in sorted(filenames):
            full = os.path.join(dirpath, fn)
            rel = os.path.relpath(full, root)
            kind = classify(fn)
            try:
                size = os.path.getsize(full)
            except OSError as exc:
                errors.append(f"unreadable file or broken symlink: {rel} ({exc})")
                files.append(
                    {
                        "path": rel,
                        "kind": kind or "unreadable",
                        "bytes": 0,
                        "issues": ["unreadable"],
                    }
                )
                continue
            if kind is None:
                ignored.append(rel)
                continue
            entry: dict[str, Any] = {"path": rel, "kind": kind, "bytes": size, "issues": []}
            if kind == "stray":
                errors.append(f"stray authoring file: {rel}")
                entry["issues"].append("stray")
            else:
                totals[kind] += size
                ext = os.path.splitext(fn.lower())[1]
                if ext in UNCOMPRESSED_TEXTURE_EXT and size > max_texture_kb * 1024:
                    msg = f"{rel} is {size / 1024:.0f} KB > {max_texture_kb:.0f} KB; transcode to WebP/KTX2"
                    errors.append(msg)
                    entry["issues"].append("large-uncompressed-texture")
                if ext in (".glb", ".gltf"):
                    g_err, g_warn, g_info = inspect_gltf(full)
                    entry["gltf"] = g_info
                    errors.extend(f"{rel}: {e}" for e in g_err)
                    warnings.extend(f"{rel}: {w}" for w in g_warn)
                    entry["issues"].extend(g_err + g_warn)
            files.append(entry)

    total = totals["geometry"] + totals["texture"]
    limit_bytes = int(limit_mb * 1024 * 1024)
    if total > limit_bytes:
        errors.append(f"total {total / 1048576:.2f} MB exceeds limit {limit_mb:.2f} MB")
    failed = bool(errors) or (strict and bool(warnings))
    return {
        "root": root,
        "preset": preset,
        "limit_mb": limit_mb,
        "max_texture_kb": max_texture_kb,
        "total_bytes": total,
        "geometry_bytes": totals["geometry"],
        "texture_bytes": totals["texture"],
        "headroom_bytes": limit_bytes - total,
        "files": files,
        "ignored": ignored,
        "errors": errors,
        "warnings": warnings,
        "status": "FAIL" if failed else "PASS",
    }


def print_report(rep: dict[str, Any]) -> None:
    print(f"== {rep['root']}")
    print(f"  {'file':<48s} {'kind':<9s} {'KB':>10s}")
    for f in rep["files"]:
        flag = "  !" if f["issues"] else ""
        print(f"  {f['path']:<48s} {f['kind']:<9s} {f['bytes'] / 1024:10.1f}{flag}")
    mb = 1048576.0
    print(
        f"  geometry {rep['geometry_bytes'] / mb:.2f} MB"
        f" + textures {rep['texture_bytes'] / mb:.2f} MB"
        f" = {rep['total_bytes'] / mb:.2f} MB / {rep['limit_mb']:.2f} MB"
        f" (headroom {rep['headroom_bytes'] / mb:.2f} MB)"
    )
    if rep["ignored"]:
        print(f"  not counted (non-asset types): {len(rep['ignored']):d} file(s)")
    for e in rep["errors"]:
        print(f"  ERROR {e}")
    for w in rep["warnings"]:
        print(f"  WARN  {w}")
    print(f"  => {rep['status']}")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description=__doc__.split("\n\n")[0],
        epilog=(
            "Budget presets:\n"
            "  diorama : limit 3.5 MiB,  max uncompressed PNG/JPG 256 KB\n"
            "  hero    : limit 10.0 MiB, max uncompressed PNG/JPG 1024 KB (default)\n"
            "  world   : limit 15.0 MiB, max uncompressed PNG/JPG 1024 KB\n\n"
            "Examples:\n"
            "  check_glb_budget.py assets/my-scene --preset diorama\n"
            "  check_glb_budget.py assets/my-cockpit --preset hero\n"
            "  check_glb_budget.py assets/* --limit-mb 3 --max-texture-kb 256 --json\n"
            "Exit codes: 0 pass, 1 audit failure, 2 usage error."
        ),
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    parser.add_argument(
        "dirs", nargs="+", help="scene asset directories; each is audited as one budget"
    )
    parser.add_argument(
        "--preset",
        choices=tuple(PRESETS.keys()),
        default="hero",
        help="scale-adaptive budget tier: diorama (3.5 MB), hero (10.0 MB, default), or world (15.0 MB)",
    )
    parser.add_argument(
        "--limit-mb",
        type=float,
        default=None,
        help="per-directory budget in MiB (overrides --preset limit)",
    )
    parser.add_argument(
        "--max-texture-kb",
        type=float,
        default=None,
        help="largest allowed PNG/JPG before it must be transcoded (overrides --preset threshold)",
    )
    parser.add_argument("--strict", action="store_true", help="treat warnings as failures")
    parser.add_argument(
        "--json", action="store_true", help="emit one JSON document instead of tables"
    )
    args = parser.parse_args(argv)

    preset_limit_mb, preset_max_tex_kb = PRESETS[args.preset]
    limit_mb = preset_limit_mb if args.limit_mb is None else args.limit_mb
    max_texture_kb = preset_max_tex_kb if args.max_texture_kb is None else args.max_texture_kb

    if limit_mb <= 0 or max_texture_kb <= 0:
        parser.error("--limit-mb and --max-texture-kb must be positive")
    missing = [d for d in args.dirs if not os.path.isdir(d)]
    if missing:
        print(f"error: not a directory: {', '.join(missing)}", file=sys.stderr)
        return 2

    preset_label = (
        "custom" if (args.limit_mb is not None or args.max_texture_kb is not None) else args.preset
    )
    reports = [audit_dir(d, limit_mb, max_texture_kb, args.strict, preset_label) for d in args.dirs]
    failed = any(r["status"] == "FAIL" for r in reports)
    if args.json:
        print(json.dumps({"status": "FAIL" if failed else "PASS", "reports": reports}, indent=2))
    else:
        for rep in reports:
            print_report(rep)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
