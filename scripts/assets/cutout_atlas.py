"""Inspect the public portable canopy atlas offline with Pillow."""
import json
import math
from pathlib import Path

from PIL import Image

FOLIAGE = Path(__file__).resolve().parents[2] / "frontend/src/assets/terrain/city-foliage.webp"


def cutout_cost(path: Path, alpha_test: float = 0.30) -> dict:
    """Base-level texel coverage before filtering, lighting and alpha-to-coverage."""
    if not 0 < alpha_test <= 1:
        raise ValueError("Invalid alpha threshold")
    with Image.open(path) as image:
        if "A" not in image.getbands():
            raise ValueError("Missing alpha channel")
        width, height = image.size
        histogram = image.getchannel("A").histogram()
    pixels = width * height
    discarded = sum(histogram[:math.ceil(255 * alpha_test)])
    if discarded == 0 or discarded == pixels:
        raise ValueError("Cutout has no visible or no discarded texels")
    return {
        "fileBytes": path.stat().st_size,
        "width": width,
        "height": height,
        "rgba8BaseBytes": pixels * 4,
        "alphaTest": alpha_test,
        "discarded": discarded,
        "visible": pixels - discarded,
    }


if __name__ == "__main__":
    print(json.dumps(cutout_cost(FOLIAGE), indent=2))
