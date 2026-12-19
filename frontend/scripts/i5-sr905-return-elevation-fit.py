"""Offline elevation-only study of the pinned 4291 to 3608 return mesh."""
import hashlib
import json
import sys

import numpy as np
from scipy.optimize import linprog
from scipy.sparse import lil_matrix

PARENT = "4340827a751004655f47cbb0dfa91b5655cceb11ae99e4b6ef086597f7a682b1"
PARENT_F64 = "82286293b3b4ea07507c3e38e117c4ada3fdfa26aad321994d85b196928389cf"


# Pin the coordinates and topology used to identify the five fixed seams.
ALTERNATIVES = {
    "704ffd925ae68dfe0abcbd1891515b55b0f6f4e029715a85c404d00b0a2a16de":
        ("62cf7a883934c05aa2d8a6e8c25656db721ccd05313d42d6a5d54ac013a6c55b", "south-bay-i5-return-quarter-lane-inner-v1", 84, 101),
    "61eefabf9a95584484f06a20a6c92626b7ebc77e160c9c851c8c05ac4c1f9248":
        ("cb5301dfc89e67cc6085c7a090750b36e42475945a1d30bbe1710ef95e938c65", "south-bay-i5-return-quarter-lane-outer-v1", 84, 101),
    "c1a5785a216affde001160860343e3a8760aa7b3f19c05752b4b625ad45828e9":
        ("4970fa781b16e19945f6aca7b29835d00e388437da5c05e8e2563c8e3ea7263b",
         "south-bay-i5-return-downstream-mesh-v1", 86, 105),
}


def fit(parent, ramp_constraints=None):
    digest = parent["geometrySha256"]
    expected_bytes, fixture_id, strip_faces, total_faces = ALTERNATIVES.get(
        digest, (PARENT_F64, None, 84, 101))
    if digest != PARENT and (not fixture_id or ramp_constraints is None):
        raise ValueError("Unexpected parent geometry for the pinned seam indices")
    faces = np.asarray(parent["triangles"], dtype=float)
    if (faces.shape != (total_faces, 3, 3) or
            hashlib.sha256(faces.astype("<f8").tobytes()).hexdigest() != expected_bytes or
            parent["gradeLimitPct"] != 3 or parent["sourceAdjacency"] != [4291, 3608]):
        raise ValueError("Input disagrees with the pinned triangle or grade contract")
    vertices, indices = np.unique(faces.reshape(-1, 3), axis=0, return_inverse=True)
    indices = indices.reshape(-1, 3)
    count = len(vertices)
    # Preserve both entry and exit corners and the outer receiving pavement seam.
    fixed = set([*indices[0, :2], *indices[strip_faces - 1, 1:], indices[-1, 1]])
    wing = set(indices[strip_faces:].flat)
    # Heights are shared across faces. Each nonnegative slack bounds the
    # absolute change to one height so the objective minimizes total adjustment.
    bounds = [(y, y) if i in fixed else (y if i in wing else None, None)
              for i, (_, y, _) in enumerate(vertices)] + [(0, None)] * count
    directions = 32
    angles = np.arange(directions) * (2 * np.pi / directions)
    unit = np.column_stack((np.cos(angles), np.sin(angles)))
    rows = len(faces) * directions
    tie = ramp_constraints is not None
    ramp_rows = len(ramp_constraints) if tie else 0
    if tie and not ramp_rows:
        raise ValueError("Missing source ramp constraints")
    lhs = lil_matrix((rows + 2 * count + ramp_rows, 2 * count + int(tie)))
    # Inscribe the allowable gradient polygon in the 3% disk. Thus even the
    # gradient between two sampled directions respects the Euclidean limit.
    rhs = np.full(lhs.shape[0], (parent["gradeLimitPct"] - 1e-6) / 100 * np.cos(np.pi / directions))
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
    objective = np.r_[np.zeros(count), np.ones(count)]
    if tie:
        # First minimize worst source intrusion (m). Among equally good
        # surfaces, prefer the one requiring the least total height change.
        for row, (face, weights, source_y) in enumerate(ramp_constraints, rows + 2 * count):
            lhs[row, indices[face]] = -np.asarray(weights)
            lhs[row, -1] = -1
            rhs[row] = -source_y
        bounds.append((0, None))
        constraints = lhs.tocsr()
        def minimize_intrusion(limits):
            result = linprog(np.r_[np.zeros(2 * count), 1], A_ub=constraints,
                             b_ub=limits, bounds=bounds, method="highs")
            if not result.success:
                raise ValueError("Ramp overlap constraints failed: " + result.message)
            return float(result.fun)

        # The circumscribed polygon contains the exact circular grade limit.
        # Its more permissive optimum is a lower bound for that limit.
        relaxed_rhs = rhs.copy()
        relaxed_rhs[:rows] = parent["gradeLimitPct"] / 100
        lower_bound = minimize_intrusion(relaxed_rhs)
        inner_optimum = minimize_intrusion(rhs)
        bounds[-1] = (0, inner_optimum + 1e-9)
        objective = np.r_[objective, 0]
    result = linprog(objective, A_ub=lhs.tocsr(),
                     b_ub=rhs, bounds=bounds, method="highs")
    if not result.success:
        raise ValueError("Return elevation constraints failed: " + result.message)
    vertices[:, 1] = result.x[:count]
    fitted = vertices[indices]
    fixture = "south-bay-i5-return-constrained-elevations-v1"
    if fixture_id:
        fixture = fixture_id
    elif tie:
        fixture = "south-bay-i5-return-ramp-tie-v1"
    return {**{k: parent[k] for k in ("worldRevision", "worldId", "sourceAdjacency",
                                       "collisionSha256", "navigationSha256", "gradeLimitPct")},
            "fixtureId": fixture,
            **({"rampIntrusionLowerBoundM": lower_bound, "innerPolygonOptimumM": inner_optimum,
                "rampConstraintCount": ramp_rows} if tie else {}),
            "parentGeometrySha256": digest,
            "triangleFloat64LeSha256": hashlib.sha256(fitted.astype("<f8").tobytes()).hexdigest(),
            "triangles": fitted.tolist(),
            "status": "inactive-blocked-ramp-intrusion" if tie and lower_bound > 1e-8
                      else "inactive-pending-support-and-contact"}


if __name__ == "__main__":
    data = json.load(sys.stdin)
    if sys.argv[1:] == ["--ramp-tie"]:
        result = fit(data["parent"], data["constraints"])
    elif not sys.argv[1:]:
        result = fit(data)
    else:
        sys.exit("Expected no argument or --ramp-tie")
    print(json.dumps(result, allow_nan=False))
