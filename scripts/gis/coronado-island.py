"""Extract the two directed Orange–bridge itineraries and nearby named streets.

    python3 scripts/gis/coronado-island.py tl_2025_06073_edges.zip > coronadoIsland.json

Public source: https://www2.census.gov/geo/tiger/TIGER2025/EDGES/tl_2025_06073_edges.zip
Use exactly connected endpoints. The two Orange carriageways meet the
existing Strand surveys separately at Avenida del Sol.
"""
import hashlib
import json
from pathlib import Path
import runpy
import sys

old = runpy.run_path(str(Path(__file__).with_name("coronado-route.py")))
census = old["source"]
DIGEST = "de5146d9b1b36aa4d5069ad7e1669dfad81c11a9af8d6bbdfdf9eb0034aecc77"
ORANGE_NORTH = [
    636006926, 636006923, 636006917, 636006566, 636006845, 636006841,
    636006819, 636006786, 636006766, 636006748, 636006739, 636006701,
]
FOURTH_EAST = [
    636006697, 612864297, 612889280, 612889281, 612864306, 612864307,
    195344545, 195698881, 195701050, 195344561, 195701084, 195749450,
    195753092, 195709847,
]
TO_BRIDGE = ORANGE_NORTH + FOURTH_EAST
FROM_BRIDGE = old["landing"] + old["pomona"] + old["third"] + old["orange"]


def extract(archive):
    if hashlib.sha256(archive.read_bytes()).hexdigest() != DIGEST:
        raise ValueError("Expected the 2025 San Diego County EDGES archive")
    records = {}
    for key, name, kind, points in census["streets"](archive, True):
        # Keep context inside the Coronado village. The route chains themselves
        # must pass the same spatial filter; missing edges are an import error.
        if not name or not kind.startswith("S"):
            continue
        if any(-117.188 < x < -117.162 and 32.672 < y < 32.704 for x, y in points):
            records[key] = (name, points)
    def directed(chain, start):
        ids = []
        for key in chain:
            line = records[key][1]
            if start == line[0]:
                ids.append(key)
                start = line[-1]
            elif start == line[-1]:
                ids.append(-key)
                start = line[0]
            else:
                raise ValueError(f"Disconnected source at {key}")
        return ids
    # Validate the ties to already registered Strand and bridge records.
    census["trace"](records, [census["FROM_ORANGE"][0]] + TO_BRIDGE + [census["CHAINS"][-1][0]])
    census["trace"](records, [old["bridge"][-1]] + FROM_BRIDGE + [census["STRAND"][0]])
    to_bridge = directed(TO_BRIDGE, [-117.175736, 32.679625])
    from_bridge = directed(FROM_BRIDGE, [-117.164079, 32.688688])
    routes = set(TO_BRIDGE + FROM_BRIDGE)
    # Two connected blocks of context across each junction. Never infer a
    # turn from this collection or invent an edge across a boulevard median.
    selected = routes.copy()
    for _ in range(2):
        ends = {tuple(records[k][1][i]) for k in selected for i in (0, -1)}
        selected.update(k for k, (_, line) in records.items() if
                        tuple(line[0]) in ends or tuple(line[-1]) in ends)
    return {
        "toBridge": to_bridge, "fromBridge": from_bridge,
        "streets": [{"tlid": k, "name": records[k][0],
                     "points": [census["projected"](p) for p in records[k][1]]} for k in sorted(selected)],
    }


if __name__ == "__main__":
    print(json.dumps(extract(Path(sys.argv[1])), separators=(",", ":")))
