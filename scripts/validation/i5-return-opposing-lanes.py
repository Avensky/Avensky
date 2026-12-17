"""Independently measure directed GPS lane coverage by the downstream I-5 return."""
import argparse
import hashlib
import json
import math
import struct
import subprocess
import sys


ROAD_REVISION = "9479b2b2decc37b6282715e3434eac4d6ee29353"
WORLD_REVISION = "e5538aceb9724de52be45b7444d93a65ec425bff"
NAVIGATION_SHA256 = "361d9424ddedd0cefd751174e4da857a7dc44049a6857aa694e585ee6a32c99f"
MESH_SHA256 = "d0d5580cb80f06f20a51098a37848076e790f322d4c5eca2609ef81ea8fe9cbe"
RAMP_LANE_INDEX = 4291
ROAD_ID = "bi-sr905-west-0"


def pinned_document(path, digest):
    data = subprocess.check_output(
        ["git", "show", f"{WORLD_REVISION}:avenlab-server/src/assets/{path}"]
    )
    assert hashlib.sha256(data).hexdigest() == digest
    return json.loads(data)


def cross(a, b):
    return a[0] * b[1] - a[1] * b[0]


def segment_triangle_interval(start, end, triangle, epsilon=1e-12):
    """Clip a segment to a convex projected triangle using edge half-planes."""
    twice_area = cross(
        (triangle[1][0] - triangle[0][0], triangle[1][1] - triangle[0][1]),
        (triangle[2][0] - triangle[0][0], triangle[2][1] - triangle[0][1]),
    )
    assert abs(twice_area) > epsilon
    orientation = 1 if twice_area > 0 else -1
    direction = (end[0] - start[0], end[1] - start[1])
    lower, upper = 0.0, 1.0
    for edge_start, edge_end in zip(triangle, triangle[1:] + triangle[:1]):
        edge = (edge_end[0] - edge_start[0], edge_end[1] - edge_start[1])
        offset = (start[0] - edge_start[0], start[1] - edge_start[1])
        intercept = orientation * cross(edge, offset)
        slope = orientation * cross(edge, direction)
        if abs(slope) <= epsilon:
            if intercept < -epsilon:
                return None
            continue
        boundary = (-epsilon - intercept) / slope
        if slope > 0:
            lower = max(lower, boundary)
        else:
            upper = min(upper, boundary)
        if lower > upper:
            return None
    return max(0.0, lower), min(1.0, upper)


def union_length(intervals, segment_length, epsilon=1e-12):
    if not intervals:
        return 0.0
    covered = 0.0
    low, high = sorted(intervals)[0]
    for next_low, next_high in sorted(intervals)[1:]:
        if next_low <= high + epsilon:
            high = max(high, next_high)
        else:
            covered += high - low
            low, high = next_low, next_high
    return (covered + high - low) * segment_length


def triangle_height(triangle, plan, epsilon=1e-12):
    """Interpolate Y on one non-vertical triangle at an X/Z plan point."""
    x, z = plan
    x0, y0, z0 = triangle[0]
    x1, y1, z1 = triangle[1]
    x2, y2, z2 = triangle[2]
    denominator = (z1 - z2) * (x0 - x2) + (x2 - x1) * (z0 - z2)
    assert abs(denominator) > epsilon
    a = ((z1 - z2) * (x - x2) + (x2 - x1) * (z - z2)) / denominator
    b = ((z2 - z0) * (x - x2) + (x0 - x2) * (z - z2)) / denominator
    c = 1 - a - b
    return a * y0 + b * y1 + c * y2


def lane_measurements(lane, triangles):
    start = (lane["start"]["x"], lane["start"]["z"])
    end = (lane["end"]["x"], lane["end"]["z"])
    length = math.hypot(end[0] - start[0], end[1] - start[1])
    assert length > 0
    intervals = []
    witnesses = []
    for face, triangle in enumerate(triangles):
        plan_triangle = [(vertex[0], vertex[2]) for vertex in triangle]
        interval = segment_triangle_interval(start, end, plan_triangle)
        if interval is not None and interval[1] > interval[0]:
            intervals.append(interval)
            for station in (interval[0], (interval[0] + interval[1]) / 2, interval[1]):
                plan = (
                    start[0] + station * (end[0] - start[0]),
                    start[1] + station * (end[1] - start[1]),
                )
                lane_y = lane["start"]["y"] + station * (
                    lane["end"]["y"] - lane["start"]["y"]
                )
                candidate_y = triangle_height(triangle, plan)
                witnesses.append({
                    "face": face,
                    "station": station,
                    "plan": list(plan),
                    "laneY": lane_y,
                    "candidateY": candidate_y,
                    "candidateMinusGpsM": candidate_y - lane_y,
                })
    low = min(witnesses, key=lambda row: row["candidateMinusGpsM"], default=None)
    high = max(witnesses, key=lambda row: row["candidateMinusGpsM"], default=None)
    return {
        "coveredM": union_length(intervals, length),
        "minimumCandidateMinusGps": low,
        "maximumCandidateMinusGps": high,
    }


def synthetic_level_control():
    """Prove plan overlap alone does not collapse a separated upper surface."""
    lane = {
        "start": {"x": 0, "y": 0, "z": 0},
        "end": {"x": 2, "y": 0, "z": 0},
    }
    upper = [
        [(0, 5, -1), (2, 5, -1), (0, 5, 1)],
        [(2, 5, -1), (2, 5, 1), (0, 5, 1)],
    ]
    measured = lane_measurements(lane, upper)
    assert math.isclose(measured["coveredM"], 2, abs_tol=1e-9)
    assert math.isclose(
        measured["minimumCandidateMinusGps"]["candidateMinusGpsM"], 5, abs_tol=1e-9
    )
    assert math.isclose(
        measured["maximumCandidateMinusGps"]["candidateMinusGpsM"], 5, abs_tol=1e-9
    )


def parse_args():
    parser = argparse.ArgumentParser()
    parser.add_argument("--road-revision", required=True)
    return parser.parse_args()


def main():
    args = parse_args()
    assert args.road_revision == ROAD_REVISION
    assert subprocess.check_output(
        ["git", "rev-parse", args.road_revision], text=True
    ).strip() == ROAD_REVISION
    synthetic_level_control()

    fit = json.load(sys.stdin)
    assert fit["fixtureId"] == "south-bay-i5-return-downstream-mesh-v1"
    assert fit["worldRevision"] == WORLD_REVISION
    assert fit["sourceAdjacency"] == [RAMP_LANE_INDEX, 3608]
    triangles_3d = fit["triangles"]
    assert len(triangles_3d) == 105
    mesh_bytes = b"".join(
        struct.pack("<d", value)
        for triangle in triangles_3d
        for vertex in triangle
        for value in vertex
    )
    assert fit["triangleFloat64LeSha256"] == MESH_SHA256
    assert hashlib.sha256(mesh_bytes).hexdigest() == MESH_SHA256
    lanes = pinned_document(
        "navigation/binational_practice.json", NAVIGATION_SHA256
    )["lanes"]
    crossing_rows = []
    for lane_index, lane in enumerate(lanes):
        if lane["road"] != ROAD_ID:
            continue
        crossing_rows.append({
                "laneIndex": lane_index,
                "from": lane["from"],
                "to": lane["to"],
                "feedsRamp": RAMP_LANE_INDEX in lane["next"],
                **lane_measurements(lane, triangles_3d),
            })

    assert len(crossing_rows) == 12
    feeders = [row for row in crossing_rows if row["feedsRamp"]]
    covered = [row for row in crossing_rows if row["coveredM"] > 1e-8]
    assert [row["laneIndex"] for row in feeders] == [4154, 4155]
    assert all(row["from"] == 1257 and row["to"] == 1258 for row in feeders)
    assert all(row["coveredM"] <= 1e-8 for row in feeders)
    assert [row["laneIndex"] for row in covered] == [4156, 4157]
    assert all(row["from"] == 1258 and row["to"] == 1257 for row in covered)
    assert all(not row["feedsRamp"] for row in covered)
    expected = {4156: 45.335105053194184, 4157: 4.443920616884583}
    expected_levels = {
        4156: (-0.07870197412202629, -0.007868370767870836),
        4157: (-0.08656214492613845, -0.05482300939089946),
    }
    for row in covered:
        assert math.isclose(row["coveredM"], expected[row["laneIndex"]], abs_tol=1e-6)
        observed = (
            row["minimumCandidateMinusGps"]["candidateMinusGpsM"],
            row["maximumCandidateMinusGps"]["candidateMinusGpsM"],
        )
        assert all(value < 0 for value in observed)
        assert all(math.isclose(a, b, abs_tol=1e-6)
                   for a, b in zip(observed, expected_levels[row["laneIndex"]]))

    print(json.dumps({
        "roadRevision": ROAD_REVISION,
        "worldRevision": WORLD_REVISION,
        "fixtureId": fit["fixtureId"],
        "roadId": ROAD_ID,
        "rampFeeders": feeders,
        "opposingCoveredLanes": covered,
        "result": "opposing-directed-lanes-overlap-with-sub-0.1m-vertical-separation",
        "evidence": "offline-source-bound-plan-and-level-intersection",
    }, indent=2))


if __name__ == "__main__":
    main()
