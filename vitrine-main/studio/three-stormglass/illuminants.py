"""Share the WebGPU light directions with both Blender bakes."""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
AXES = json.loads((ROOT / "src/scenes/three-stormglass/config/illuminants.json").read_text())


def axis(name):
    x, y, z = AXES[name]
    return x, -z, y
