"""Fit the fixture's shared vertex heights under per-triangle grade constraints."""
import json
import math
import sys

import numpy as np
from scipy.optimize import linprog


def fit(points, faces, grade_limit):
    count = len(points)
    # The final variable bounds the absolute error against the retained west road.
    rows, limits = [], []
    for i, point in enumerate(points):
        if point["target"] is None:
            continue
        for sign in (-1, 1):
            row = np.zeros(count + 1)
            row[i], row[-1] = sign, -1
            rows.append(row)
            limits.append(sign * point["target"])

    # An inscribed regular polygon bounds the full X/Z gradient norm,
    # including directions between the sampled normals.
    sides = 16
    angles = np.arange(sides) * (2 * math.pi / sides)
    directions = np.column_stack((np.cos(angles), np.sin(angles)))
    projected_limit = grade_limit * math.cos(math.pi / sides)
    for face in faces:
        xy = np.array([[points[i]["x"], points[i]["z"]] for i in face])
        # Solve for the gradient of the affine height across this triangle.
        gradient = np.linalg.solve(xy[1:] - xy[0], [[-1, 1, 0], [-1, 0, 1]])
        block = np.zeros((sides, count + 1))
        block[:, face] = directions @ gradient
        rows.extend(block)
        limits.extend([projected_limit] * sides)

    bounds = [(p["y"], p["y"]) if p["fixed"] else (None, None) for p in points]
    objective = np.zeros(count + 1)
    objective[-1] = 1
    result = linprog(objective, A_ub=rows, b_ub=limits, bounds=[*bounds, (0, None)],
                     method="highs")
    if not result.success:
        raise ValueError(f"West tie fit failed: {result.message}")

    # Among fits with the same worst west error, minimize total deviation
    # from the prior approach to avoid moving unconstrained infill by default.
    constraints = np.pad(np.array(rows), ((0, 0), (0, count)))
    dev_rows = np.zeros((2 * count, 2 * count + 1))
    dev_limits = []
    for i, point in enumerate(points):
        for row, sign in ((2 * i, 1), (2 * i + 1, -1)):
            dev_rows[row, i] = sign
            dev_rows[row, count + 1 + i] = -1
            dev_limits.append(sign * point["y"])
    refined = linprog(np.r_[np.zeros(count + 1), np.ones(count)],
                      A_ub=np.vstack([constraints, dev_rows]), b_ub=[*limits, *dev_limits],
                      bounds=[*bounds, (0, result.fun + 1e-8), *[(0, None)] * count],
                      method="highs")
    if not refined.success:
        raise ValueError(f"Approach refinement failed: {refined.message}")
    heights = refined.x[:count]
    residual = max(abs(heights[i] - p["target"]) for i, p in enumerate(points)
                   if p["target"] is not None)
    return {"heights": heights.tolist(), "residual": residual}


if __name__ == "__main__":
    fixture = json.load(sys.stdin)
    json.dump(fit(fixture["points"], fixture["faces"], fixture["gradeLimit"]), sys.stdout,
              allow_nan=False)
