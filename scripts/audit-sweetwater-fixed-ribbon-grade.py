"""Optional independent feasibility study (NumPy/SciPy, never world generation).

Feed the exact physical row receipt from audit-sweetwater-vertical-support.mjs.
Keep both edges and each existing row's XZ, the first and last two row levels
(port heights and end grades), and the two-triangle diagonal. The LP minimizes
the worst physical face-grade change per metre over all three tracks. This
does NOT solve the source curve, authorize a new mesh schema, or install it.
"""
import argparse
import json
import numpy as np
from scipy.optimize import linprog

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("receipt")
parser.add_argument("--out")
args = parser.parse_args()
source = json.load(open(args.receipt, encoding="utf-8"))
piece = next(r for r in source["candidate"]["pieces"] if r["id"] == "swr-i5-north-east-feeder")
screen = source["screen"]
vertices = np.array([[v["left"], v["center"], v["right"]] for v in piece["rows"]])
assert np.max(np.abs(vertices[:, 0, 1] - vertices[:, 2, 1])) < 1e-8
xz, y = vertices[:, :, [0, 2]], vertices[:, 1, 1]
n = len(y)
constraints, observed = [], {}
for j, track in enumerate(("left", "center", "right")):
    intervals = []
    for i in range(n - 1):
        a, b = xz[i, j], xz[i + 1, j]
        length = np.linalg.norm(b - a)
        co = np.zeros(n)
        co[i], co[i + 1] = -1, 1
        if j != 1:
            intervals.append((co / length, length))
            continue
        # Actual fixed terrainIndices diagonal (right at row i to left
        # at row i+1). t along the centre chord; u along the diagonal.
        c, d = xz[i, 2], xz[i + 1, 0]
        t, u = np.linalg.solve(np.column_stack([b - a, c - d]), c - a)
        assert 0 < t < 1 and 0 < u < 1
        intervals.extend(
            [(co * u / (t * length), t * length),
             (co * (1 - u) / ((1 - t) * length), (1 - t) * length)]
        )
    for co, _ in intervals:
        for sign in (-1, 1):
            constraints.append((np.r_[sign * co, 0], screen["maxGrade"]))
    steps, rates = [], []
    for (a, la), (b, lb) in zip(intervals, intervals[1:]):
        delta, separation = b - a, (la + lb) / 2
        steps.append(abs(delta @ y))
        rates.append(abs(delta @ y / separation))
        for sign in (-1, 1):
            constraints.append((np.r_[sign * delta, 0], screen["maxStep"]))
            constraints.append((np.r_[sign * delta, -separation], 0))
    observed[track] = {
        "grade": max(abs(co @ y) for co, _ in intervals),
        "step": max(steps),
        "rate": max(rates),
    }
    for key, raw in (("grade", "absFaceGrade"), ("step", "maxFaceStep"), ("rate", "maxFaceRate")):
        assert abs(observed[track][key] - piece["trackExtrema"][track][raw]) < 1e-6, (track, key)
A, b = map(np.array, zip(*constraints))
cost = np.zeros(n + 1)
cost[-1] = 1
trials = []
for correction in (.01, .03, .1, .3, None):
    bounds = [
        (v, v) if i in (0, 1, n - 2, n - 1)
        else (None, None) if correction is None
        else (v - correction, v + correction)
        for i, v in enumerate(y)
    ] + [(0, None)]
    solution = linprog(cost, A_ub=A, b_ub=b, bounds=bounds, method="highs")
    if not solution.success:
        raise RuntimeError(solution.message)
    trials.append({
        "maximumPermittedCorrectionMetres": correction,
        "minimumWorstFaceRate": solution.fun,
        "maxRealizedCorrectionMetres": max(abs(solution.x[:-1] - y)),
        "meetsProvisionalRate": bool(solution.fun <= screen["maxRate"]),
    })
output = {
    "activation": False, "road": piece["id"], "packedRows": n,
    "pinnedLevelRows": [0, 1, n - 2, n - 1],
    "fixedGeometry": "both exact shoulder XZ positions, centre chord and current two-column terrainIndices diagonal",
    "screen": screen, "observed": observed, "trials": trials,
    "limitation": "Fixed packed row geometry only; no assertion about different packing, cross-section tessellation, raw source or runtime.",
}
# Separate, independent crossfall study. The prior pinned-row result above
# is unchanged. Allow small deliberate bank and +/-0.1 pp end chord grades,
# pin the two exact endpoint cross sections, keep every XZ and packed row.
# This is NOT yet a road contract: shared consumers still assume level rows.
eye = np.eye(2 * n)
left, right = eye[:n], eye[n:]
center = (left + right) / 2
bank_constraints = []
for j, track in enumerate((left, center, right)):
    intervals = []
    for i in range(n - 1):
        a, b = xz[i, j], xz[i + 1, j]
        length = np.linalg.norm(b - a)
        if j != 1:
            intervals.append(((track[i + 1] - track[i]) / length, length))
            continue
        c, d = xz[i, 2], xz[i + 1, 0]
        t, u = np.linalg.solve(np.column_stack([b - a, c - d]), c - a)
        diag = right[i] * (1 - u) + left[i + 1] * u
        intervals.extend([((diag - center[i]) / (t * length), t * length),
                          ((center[i + 1] - diag) / ((1 - t) * length), (1 - t) * length)])
    for co, length in intervals:
        for sign in (-1, 1):
            bank_constraints.append((np.r_[sign * co, 0], screen["maxGrade"]))
    for (a, la), (b, lb) in zip(intervals, intervals[1:]):
        for sign in (-1, 1):
            bank_constraints.append((np.r_[sign * (b - a), 0], screen["maxStep"] - .00005))
            bank_constraints.append((np.r_[sign * (b - a), -(la + lb) / 2], 0))
width = np.linalg.norm(xz[:, 0] - xz[:, 2], axis=1)
dist = np.linalg.norm(xz[1:, 1] - xz[:-1, 1], axis=1)
for i in range(n):
    for sign in (-1, 1):
        bank_constraints.append((np.r_[sign * center[i], 0], .01 + sign * y[i]))
        bank_constraints.append((np.r_[sign * (right[i] - left[i]) / width[i], 0], .02))
for i in range(n - 1):
    for sign in (-1, 1):
        bank_constraints.append((np.r_[sign * ((right[i + 1] - left[i + 1]) / width[i + 1]
                                               - (right[i] - left[i]) / width[i]), 0], .002 * dist[i]))
for i, j in ((0, 1), (n - 2, n - 1)):
    for track, k in ((left, 0), (center, 1), (right, 2)):
        length = np.linalg.norm(xz[j, k] - xz[i, k])
        grade = (y[j] - y[i]) / length
        for sign in (-1, 1):
            bank_constraints.append((np.r_[sign * (track[j] - track[i]) / length, 0], .001 + sign * grade))
A, b = map(np.array, zip(*bank_constraints))
cost = np.zeros(2 * n + 1)
cost[-1] = 1
bounds = [(y[i % n], y[i % n]) if i % n in (0, n - 1) else (None, None)
          for i in range(2 * n)] + [(0, None)]
solution = linprog(cost, A_ub=A, b_ub=b, bounds=bounds, method="highs")
if not solution.success:
    raise RuntimeError(solution.message)
l, r = solution.x[:n], solution.x[n:2 * n]
sections = [[[float(xz[i, 0, 0]), float(l[i]), float(xz[i, 0, 1])],
             [float(xz[i, 2, 0]), float(r[i]), float(xz[i, 2, 1])]] for i in range(n)]
output["independentCrossfallTrial"] = {
    "activation": False, "physicalRows": sections, "pinnedEndpointRows": [0, n - 1],
    "maxCentreCorrectionMetres": max(abs((l + r) / 2 - y)),
    "maxCrossfall": max(abs((r - l) / width)),
    "maxCrossfallChangePerMetre": max(abs(np.diff((r - l) / width) / dist)),
    "permittedEndChordGradeChange": .001,
    "minimumWorstFaceRate": solution.fun,
    "meetsProvisionalRate": bool(solution.fun <= screen["maxRate"]),
    "limitation": "Independent candidate only; requires serialized surface and joints, lateral wheel tracks, all clearances and level-row consumer reconciliation before use.",
}
data = json.dumps(output, indent=2) + "\n"
if args.out:
    with open(args.out, "w", encoding="utf-8") as file:
        file.write(data)
else:
    print(data)
