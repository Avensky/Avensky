"""Offline elevation-only study of the pinned 4291 to 3608 return mesh."""
import hashlib
import json
import sys

import numpy as np
from scipy.optimize import linprog
from scipy.sparse import lil_matrix

PARENT = "4340827a751004655f47cbb0dfa91b5655cceb11ae99e4b6ef086597f7a682b1"
PARENT_F64 = "82286293b3b4ea07507c3e38e117c4ada3fdfa26aad321994d85b196928389cf"


def fit(parent):
    if parent["geometrySha256"] != PARENT:
        raise ValueError("Unexpected parent geometry for the pinned seam indices")
    faces = np.asarray(parent["triangles"], dtype=float)
    if (faces.shape != (101, 3, 3) or
            hashlib.sha256(faces.astype("<f8").tobytes()).hexdigest() != PARENT_F64 or
            parent["gradeLimitPct"] != 3 or parent["sourceAdjacency"] != [4291, 3608]):
        raise ValueError("Input disagrees with the pinned triangle or grade contract")
    vertices, indices = np.unique(faces.reshape(-1, 3), axis=0, return_inverse=True)
    indices = indices.reshape(-1, 3)
    count = len(vertices)
    # Preserve both entry and exit corners and the outer receiving pavement seam.
    fixed = set([*indices[0, :2], *indices[83, 1:], indices[-1, 1]])
    wing = set(indices[84:].flat)
    # Heights are shared across faces. Each nonnegative slack bounds the
    # absolute change to one height so the objective minimizes total adjustment.
    bounds = [(y, y) if i in fixed else (y if i in wing else None, None)
              for i, (_, y, _) in enumerate(vertices)] + [(0, None)] * count
    directions = 32
    angles = np.arange(directions) * (2 * np.pi / directions)
    unit = np.column_stack((np.cos(angles), np.sin(angles)))
    rows = len(faces) * directions
    lhs = lil_matrix((rows + 2 * count, 2 * count))
    # Inscribe the allowable gradient polygon in the 3% disk. Thus even the
    # gradient between two sampled directions respects the Euclidean limit.
    rhs = np.full(rows + 2 * count, (parent["gradeLimitPct"] - 1e-6) / 100 * np.cos(np.pi / directions))
    for i, (face, corners) in enumerate(zip(faces, indices)):
        plan_edges = (face[1:] - face[0])[:, [0, 2]]
        slopes = unit @ np.linalg.inv(plan_edges)
        weights = np.column_stack((-slopes.sum(axis=1), slopes))
        for side, vertex in enumerate(corners):
            lhs[i * directions:(i + 1) * directions, vertex] = weights[:, side, None]
    for i, (_, y, _) in enumerate(vertices):
        row = rows + 2 * i
        lhs[row, i], lhs[row + 1, i] = 1, -1
        lhs[row:row + 2, count + i] = -1
        rhs[row:row + 2] = [y, -y]
    result = linprog(np.r_[np.zeros(count), np.ones(count)], A_ub=lhs.tocsr(),
                     b_ub=rhs, bounds=bounds, method="highs")
    if not result.success:
        raise ValueError("Return elevation constraints failed: " + result.message)
    vertices[:, 1] = result.x[:count]
    fitted = vertices[indices]
    return {**{k: parent[k] for k in ("worldRevision", "worldId", "sourceAdjacency",
                                       "collisionSha256", "navigationSha256", "gradeLimitPct")},
            "fixtureId": "south-bay-i5-return-constrained-elevations-v1",
            "parentGeometrySha256": PARENT,
            "triangleFloat64LeSha256": hashlib.sha256(fitted.astype("<f8").tobytes()).hexdigest(),
            "triangles": fitted.tolist(), "status": "inactive-pending-support-and-contact"}


if __name__ == "__main__":
    print(json.dumps(fit(json.load(sys.stdin)), allow_nan=False))
