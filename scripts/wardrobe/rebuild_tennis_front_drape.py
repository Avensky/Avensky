"""Carry the authored tennis folds down a straighter front foundation.

Requires NumPy. Input is the private output of restore_tennis_ruffles.py.
Subtract only the measured broad upper-front envelope, retaining the original
folds, overlapping layers, x/y coordinates, UVs and topology. Compensate the
relative Seated morph so its fully seated endpoint keeps the previous shape.
Then run bake_tennis_walk_drape.py against this new foundation and matched actor.
"""
import argparse
import json
from pathlib import Path
import struct

import numpy as np

from restore_tennis_ruffles import FitError, RESTORED_SHA256, digest, read_glb, write_private


FRONT_DRAPE_SHA256 = "b92dac9a5bfc956144beb4c2021c0e6911f934207cb0d88f65ef1c8af69e3068"
HEIGHTS = np.array([.825, .835, .845, .855, .865, .875, .885, .895, .905, .915, .925, .935, .945, .952])
# Central original-minus-flat envelope, measured from front cross sections.
# The remaining depth variation is the authored cloth detail, not fitting error.
DEPTHS = np.array([0, 0, 1.96, 3.82, 6.22, 9.76, 12.98, 14.08, 11.09, 7.51, 3.88, 1.41, 0, 0]) / 1000
SIDE_START, SIDE_END = .110, .165


def envelope(height):
    """Monotone cubic interpolation and derivative; zero outside the measured band."""
    h, delta = np.diff(HEIGHTS), np.diff(DEPTHS) / np.diff(HEIGHTS)
    slopes = np.zeros(len(HEIGHTS))
    for i in range(1, len(HEIGHTS) - 1):
        if delta[i - 1] * delta[i] > 0:
            w1, w2 = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]
            slopes[i] = (w1 + w2) / (w1 / delta[i - 1] + w2 / delta[i])
    # Both measured endpoints have a flat zero segment, hence zero derivatives.
    row = np.clip(np.searchsorted(HEIGHTS, height, side="right") - 1, 0, len(h) - 1)
    t = np.clip((height - HEIGHTS[row]) / h[row], 0, 1)
    low, high, width = DEPTHS[row], DEPTHS[row + 1], h[row]
    a, b = slopes[row], slopes[row + 1]
    value = ((2*t**3 - 3*t**2 + 1)*low + (t**3 - 2*t**2 + t)*width*a
             + (-2*t**3 + 3*t**2)*high + (t**3 - t**2)*width*b)
    derivative = ((6*t**2 - 6*t)*low / width + (3*t**2 - 4*t + 1)*a
                  + (-6*t**2 + 6*t)*high / width + (3*t**2 - 2*t)*b)
    return value, derivative


def warp(position, normal, seated_position, seated_normal):
    x, y, z = position.astype(float).T
    side = abs(x)
    t = np.clip((side - SIDE_START) / (SIDE_END - SIDE_START), 0, 1)
    window = 1 - t*t*(3 - 2*t)
    window_dx = -6*t*(1 - t) / (SIDE_END - SIDE_START) * np.sign(x)
    # The active side window ends before the arch's zero at x=0.1668115 m.
    # Clamp outside it as well so this field can never add an outward bulge.
    arch = np.maximum(0, 1 - .23 * (x / .08)**2)
    arch_dx = np.where(arch > 0, -2 * .23 * x / .08**2, 0)
    active = (y >= HEIGHTS[0]) & (y <= HEIGHTS[-1]) & (z > .025) & (side < SIDE_END)
    value, derivative = envelope(y)
    value = np.where(active, value, 0)
    derivative = np.where(active, derivative, 0)
    shift = value * arch * window
    dx = value * (arch_dx * window + arch * window_dx)
    dy = derivative * arch * window
    changed = shift != 0
    fitted_position = position.copy()
    fitted_position[:, 2] -= shift
    # Inverse transpose of z' = z - E(x,y), retaining each authored crease.
    fitted_normal = normal.astype(float).copy()
    fitted_normal[:, 0] += normal[:, 2] * dx
    fitted_normal[:, 1] += normal[:, 2] * dy
    fitted_normal[changed] /= np.linalg.norm(fitted_normal[changed], axis=1)[:, None]
    fitted_normal = fitted_normal.astype("<f4")
    fitted_seated_position = seated_position.copy()
    fitted_seated_normal = seated_normal.copy()
    fitted_seated_position[changed] = ((position.astype(float) + seated_position)[changed]
                                       - fitted_position[changed]).astype("<f4")
    fitted_seated_normal[changed] = ((normal.astype(float) + seated_normal)[changed]
                                     - fitted_normal[changed]).astype("<f4")
    return fitted_position, fitted_normal, fitted_seated_position, fitted_seated_normal


def vector(doc, binary, accessor_id):
    a = doc["accessors"][accessor_id]
    v = doc["bufferViews"][a["bufferView"]]
    if (a.get("type") != "VEC3" or a.get("componentType") != 5126 or a.get("sparse")
            or a.get("normalized") or v.get("buffer") != 0):
        raise FitError("Expected an ordinary embedded float vector")
    result = np.ndarray((a["count"], 3), dtype="<f4", buffer=binary,
                        offset=v.get("byteOffset", 0) + a.get("byteOffset", 0),
                        strides=(v.get("byteStride", 12), 4))
    if not np.isfinite(result).all():
        raise FitError("Non-finite input geometry")
    return result


def rebuild(data):
    if digest(data) != RESTORED_SHA256:
        raise FitError("Use the reviewed restored tennis dress")
    doc, start, _ = read_glb(data)
    p = doc["meshes"][0]["primitives"][0]
    accessors = [p["attributes"]["POSITION"], p["attributes"]["NORMAL"],
                 p["targets"][0]["POSITION"], p["targets"][0]["NORMAL"]]
    original = [vector(doc, data[start:], accessor).copy() for accessor in accessors]
    fitted = warp(*original)
    binary = bytearray(data[start:])
    changed = {}
    for name, accessor, before, after in zip(("POSITION", "NORMAL", "Seated POSITION", "Seated NORMAL"),
                                           accessors, original, fitted):
        changed[name] = int(np.any(before != after, axis=1).sum())
        vector(doc, binary, accessor)[:] = after
        for bound, values in (("min", after.min(axis=0)), ("max", after.max(axis=0))):
            if bound in doc["accessors"][accessor]:
                doc["accessors"][accessor][bound] = values.tolist()
    position_error = float(np.max(np.linalg.norm((fitted[0].astype(float) + fitted[2])
                                                - (original[0].astype(float) + original[2]), axis=1)))
    normal_error = float(np.max(abs((fitted[1].astype(float) + fitted[3])
                                    - (original[1].astype(float) + original[3]))))
    if position_error > 1e-7 or normal_error > 1e-7 or any(count != 167 for count in changed.values()):
        raise FitError("Front scope or seated endpoint differs from the reviewed result")
    encoded = json.dumps(doc, separators=(",", ":"), ensure_ascii=False).encode()
    encoded += b" " * (-len(encoded) % 4)
    output = (struct.pack("<4sIIII", b"glTF", 2, 28 + len(encoded) + len(binary), len(encoded), 0x4e4f534a)
              + encoded + struct.pack("<II", len(binary), 0x004e4942) + binary)
    if digest(output) != FRONT_DRAPE_SHA256:
        raise FitError("Front drape does not match the reviewed foundation")
    return output, {"id": "local-tennis-dress", "input_sha256": RESTORED_SHA256,
                    "sha256": FRONT_DRAPE_SHA256, "size": len(output), "changed_vertices": changed,
                    "maximum_shift_mm": round(float(np.linalg.norm(fitted[0] - original[0], axis=1).max()) * 1000, 6),
                    "seated_position_sum_error_mm": position_error * 1000, "seated_normal_sum_error": normal_error,
                    "preserved": ["x/y positions", "fold layers", "UVs and topology", "skin weights and rig",
                                  "upper body and sleeves", "existing pose library"],
                    "next_step": "Bake the supported walking corrections against this foundation."}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("dress", "output"):
        parser.add_argument("--" + name, type=Path, required=True)
    parser.add_argument("--receipt", type=Path)
    args = parser.parse_args()
    output = args.output.resolve()
    receipt = (args.receipt or output.with_suffix(".receipt.json")).resolve()
    repository = Path(__file__).resolve().parents[2]
    if any(p.is_relative_to(repository) for p in (output, receipt)):
        raise FitError("Keep private outputs outside the public repository")
    if len({output, receipt, args.dress.resolve()}) != 3:
        raise FitError("Input, output and receipt paths must be distinct")
    result, evidence = rebuild(args.dress.read_bytes())
    write_private(output, result)
    write_private(receipt, (json.dumps(evidence, indent=2) + "\n").encode())
    print(json.dumps(evidence, indent=2))


if __name__ == "__main__":
    try:
        main()
    except (FitError, OSError, KeyError, IndexError) as error:
        raise SystemExit(str(error)) from None
