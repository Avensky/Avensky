"""Rebuild palmShoreTrace.json from the same 2025 county EDGES zip as palm-grid.py."""
import json
import runpy
import sys
from collections import defaultdict
from pathlib import Path

grid = runpy.run_path(str(Path(__file__).with_name("palm-grid.py")))
geo, base = grid["source"], grid["CHAINS"]

# Travel order. Include the unnamed 12 m piece of IB Blvd between the
# two mouths of 7th. Turn before the beach access stubs at both ends.
routes = {
    "boulevard": [195678385, 195749643, 195309264, 195354938, 195354937, 195701037,
                  612890361, 612890360, 195354896, 655815417, 612868353, 612869472,
                  612869471, 612889650, 612889649, 612869193, 612869192, 195701672,
                  195354743, 195687992, 195354650],
    "seacoast": [612889645, 612889644, 612869074, 612869073, 612869036, 612869035,
                 612894423, 612894422, 612869057, 612869056, 612869071, 612869070,
                 612869165, 612869164, 612869033, 612869032, 195354592, 195354590],
    "oldPalm": [612869650, 612869651, 195354602, 195354614, 195354617, 195354703,
                195688060, 195652528, 195354720, 195354722, 195354858, 612868013,
                612868014, 612867944, 195704540, 195704541],
    # Follow 7th north to the eastbound carriageway. The one-way section
    # of Old Palm immediately east of 7th is not an eastbound shortcut.
    "return": [195704545, 612889611, 612889612, 612883678, 645483644, 195354881],
}

# Preserve the disconnected sections of Donax and the jog in Elm at 7th.
links = {
    "second": [195354604, 195354606, 612869171, 612869172, 612869045, 612869046,
               612869062, 612869063, 612869168, 612869169, 612869149, 612869150,
               612869037, 612869038, 612869075, 612869076, 612889646, 612889647],
    "third": [195354616, 195354619, 612869173, 612869174, 612869047, 612869048,
              612869064, 612869065, 612889652, 612889653, 612869151, 612869152,
              612869176, 612869177, 612890229, 612890230, 612894388, 612894389],
    "fourthNorth": [195690600, 195354697, 637382414, 195688190, 195688167],
    "fourthSouth": [195688111, 195354739, 195354741, 195354742, 195354747],
    "fifth": [195354723, 637382416, 637383261],
    "connecticut": [195354889, 195354898, 195354899],
    "seventh": [612867994, 612867995, 195354887, 195354890, 195701036, 195699212, 195354901, 195354903],
    "delaware": [195354910, 195354929, 195354931],
    "eighth": [195354913, 195414804, 195749054],
    "elmBeach": [195687898, 195687976, 195354668, 195354737, 195354749, 195354750,
                 195354886, 195354888, 612868338, 612868339],
    "elmEast": [612868327, 612868328, 612868348, 612868349, 612868293, 612868294],
    "encina": [612869445, 612890433, 612890434, 612869537, 612869538, 612868346, 612868347, 612868290, 612868291],
    "donaxBeach": [612869179, 612869180, 195687943, 195687965],
    "donaxEast": [612868329, 612868330, 195354916, 612868279, 612868280],
}


def extract(archive):
    # Only the endpoints of source roads define junctions. Keep the bearing
    # and name of each incident arm, including those outside the fitted grid.
    road = {}
    arms = defaultdict(list)
    for key, name, kind, pts in geo["streets"](archive, True):
        if not kind.startswith("S") or not any(-117.134 < x < -117.091 and 32.574 < y < 32.586
                                                for x, y in (pts[0], pts[-1])):
            continue
        road[key] = (name, pts)
        for p, q in ((pts[0], pts[1]), (pts[-1], pts[-2])):
            arms[tuple(p)].append((key, name, q))

    trace = geo["trace"]
    approach = base["coronadoWest"][base["coronadoWest"].index(195357710):] + base["imperialBeachWest"]
    path = approach + sum(routes.values(), [])
    line = trace(road, path)
    if line[-1] != trace(road, base["palmEast"][:2])[0]:
        raise ValueError("Return must meet eastbound Palm at 9th")
    project = geo["projected"]
    nodes = []
    for j, key in enumerate(path):
        pts = road[key][1]
        other = road[path[j+1] if j+1 < len(path) else path[j-1]][1]
        if (pts[-1] in (other[0], other[-1])) != (j+1 < len(path)):
            pts = pts[::-1]
        for p in ([pts[0], pts[-1]] if not j else [pts[-1]]):
            legs = []
            for edge, name, q in arms[tuple(p)]:
                if not name and edge not in path:
                    continue
                x, z = project(p)
                u, v = project(q)
                side = ("E" if u>x else "W") if abs(u-x)>abs(v-z) else ("S" if v>z else "N")
                legs.append([name or "Imperial Beach Blvd", side])
            if len(legs) > 2:
                nodes.append(dict(point=project(p), arms=sorted(legs)))
    return dict(routes={k: trace(road, v) for k, v in routes.items()},
                links={k: trace(road, v) for k, v in links.items()}, junctions=nodes)


if __name__ == "__main__":
    print(json.dumps(extract(sys.argv[1]), separators=(",", ":")))
