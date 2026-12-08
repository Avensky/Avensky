"""Review Rook private GLB fit candidates against companion garment meshes.

Measures nearest *vertex* distances in the shared original authoring
Y-up bind frame. A close vertex is a REVIEW SIGNAL, never proof of triangle
intersection or animated body clearance. Nothing is changed or uploaded.
"""
import argparse
import json
from pathlib import Path
import sys

import numpy as np
from scipy.spatial import cKDTree

sys.path.insert(0, str(Path(__file__).resolve().parent))
from refit_native_glb import parse_glb, position_array


def mesh_positions(path: Path) -> np.ndarray:
    doc, binary = parse_glb(path.read_bytes())
    blocks = []
    for mesh in doc["meshes"]:
        for primitive in mesh["primitives"]:
            accessor = primitive["attributes"].get("POSITION")
            if accessor is None:
                continue
            points, _, _ = position_array(doc, binary, accessor)
            blocks.append(points.copy())
    if not blocks:
        raise ValueError("GLB has no POSITION coordinates: " + path.name)
    return np.concatenate(blocks)


def sample_points(points: np.ndarray, maximum: int = 50000) -> np.ndarray:
    if len(points) <= maximum:
        return points
    return points[np.linspace(0, len(points) - 1, maximum, dtype=int)]


def proximity(source: np.ndarray, reference: np.ndarray):
    source = sample_points(source)
    reference = sample_points(reference)
    distances = cKDTree(reference).query(source, workers=1)[0]
    overlap = np.maximum(np.minimum(source.max(axis=0), reference.max(axis=0))
                         - np.maximum(source.min(axis=0), reference.min(axis=0)), 0)
    return {
        "sourceSamples": int(len(source)),
        "referenceSamples": int(len(reference)),
        "near2mm": int(np.count_nonzero(distances < .002)),
        "near5mm": int(np.count_nonzero(distances < .005)),
        "near10mm": int(np.count_nonzero(distances < .010)),
        "minimumMm": round(float(distances.min() * 1000), 3),
        "medianMm": round(float(np.median(distances) * 1000), 3),
        "aabbOverlapCm3": round(float(np.prod(overlap) * 1e6), 2),
    }


def inspect_pair(original: Path, candidate: Path, companion: Path):
    baseline = mesh_positions(original)
    revised = mesh_positions(candidate)
    other = mesh_positions(companion)
    if baseline.shape != revised.shape:
        raise ValueError("Candidate vertex count differs from its source")
    before = proximity(baseline, other)
    after = proximity(revised, other)
    higher_close = after["near5mm"] > before["near5mm"]
    return {
        "piece": original.stem, "companion": companion.stem,
        "before": before, "after": after,
        "changeNear5mm": after["near5mm"] - before["near5mm"],
        "review": "HOLD: increased close-contact vertices" if higher_close
                  else "NO NEW 5mm PROXIMITY SIGNAL (not a fit approval)",
        "limitations": "Unposed source-relative vertex distances, not triangle intersections, skin contact, or animation clearance",
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--original", required=True, type=Path)
    parser.add_argument("--candidate", required=True, type=Path)
    parser.add_argument("--companion", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    report = inspect_pair(args.original, args.candidate, args.companion)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    if args.output.exists():
        raise FileExistsError("Existing report will not be overwritten")
    args.output.write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
