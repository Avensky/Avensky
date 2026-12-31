"""Independent signed pavement-height extrema for the pinned downstream return mesh."""
import hashlib
import json
import subprocess
import sys

import numpy as np
from scipy.optimize import linprog

WORLD = "e5538aceb9724de52be45b7444d93a65ec425bff"
MESH_HASH = "d0d5580cb80f06f20a51098a37848076e790f322d4c5eca2609ef81ea8fe9cbe"


def document(path, digest):
    data = subprocess.check_output(["git", "show", f"{WORLD}:avenlab-server/src/assets/{path}"])
    assert hashlib.sha256(data).hexdigest() == digest
    return json.loads(data)


def separation(mesh, obj):
    assert obj["solid"] and obj["yaw"] == 0 and obj["terrain"]["surface"] == "firm"
    assert obj["terrain"]["columns"] == 2
    points = np.array(obj["position"]) + np.array(obj["size"]) * obj["terrain"]["points"]
    low, high = None, None
    for i in range(0, len(points) - 2, 2):
        for indices in ((i, i+2, i+1), (i+1, i+2, i+3)):
            src = points[list(indices)]
            for face, candidate in enumerate(mesh):
                # Equal plan position, independent convex weights on each surface.
                # Shift the origin to keep the equality constraints well scaled.
                origin = src[0, (0, 2)]
                a = src[:, [0, 2]] - origin
                b = candidate[:, [0, 2]] - origin
                if np.any(a.max(0) < b.min(0)) or np.any(b.max(0) < a.min(0)):
                    continue
                constraints = np.vstack(([1,1,1,0,0,0], [0,0,0,1,1,1], np.c_[a.T, -b.T]))
                heights = np.r_[src[:, 1], -candidate[:, 1]]
                for sign in (1, -1):
                    result = linprog(sign * heights, A_eq=constraints, b_eq=[1,1,0,0], method="highs")
                    if result.status == 2:  # Disjoint projected triangles.
                        break
                    assert result.success, result.message
                    gap = float(sign * result.fun)
                    witness = dict(deltaM=gap, face=face, xyz=(result.x[:3] @ src).tolist())
                    if sign == 1 and (low is None or gap < low["deltaM"]):
                        low = witness
                    if sign == -1 and (high is None or gap > high["deltaM"]):
                        high = witness
    assert low is not None and high is not None, obj["id"]
    return low, high


def main():
    fit = json.load(sys.stdin)
    assert fit["fixtureId"] == "south-bay-i5-return-downstream-mesh-v1"
    assert fit["worldRevision"] == WORLD and fit["sourceAdjacency"] == [4291, 3608]
    mesh = np.asarray(fit["triangles"], dtype="<f8")
    assert mesh.shape == (105,3,3) and hashlib.sha256(mesh.tobytes()).hexdigest() == MESH_HASH
    lanes = document("navigation/binational_practice.json",
                     "361d9424ddedd0cefd751174e4da857a7dc44049a6857aa694e585ee6a32c99f")["lanes"]
    assert lanes[4291]["road"] == "bi-i5-905-ramp-0" and lanes[3608]["road"] == "bi-i5-1-0"
    assert 3608 in lanes[4291]["next"] and lanes[4291]["to"] == lanes[3608]["from"]
    objects = document("blocks/binational_practice_colliders.json",
                       "afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9")["authored_layout"]["objects"]
    for index, name, expected in [(214, lanes[4291]["road"], (-0.052654, 0)),
                                  (193, lanes[3608]["road"], (-0.396399, 0)),
                                  (208, "bi-sr905-west-0", (0.007274, 0.186568))]:
        assert objects[index]["id"] == name
        low, high = separation(mesh, objects[index])
        print(json.dumps(dict(index=index, road=name, minimum=low, maximum=high)))
        if index in (214, 193):
            assert abs(high["deltaM"]) <= 1e-8, "source pavement protrudes above the proposed return"
        np.testing.assert_allclose([low["deltaM"], high["deltaM"]], expected, atol=1e-6, rtol=0)


if __name__ == "__main__":
    main()
