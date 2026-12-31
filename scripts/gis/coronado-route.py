"""Extract the two connected I-5 ramp chains and the SR-75 island approach.
Pass the same 2025 San Diego EDGES archive as logan-census.py. Never use
nearby but unrelated edges to splice a broken trace.
"""
from pathlib import Path
import json
import runpy
import sys

source = runpy.run_path(str(Path(__file__).with_name("logan-census.py")))
north = [635919086, 648943132, 648943133, 647697218, 195755683, 195414687,
         195739533, 195739534, 635971544]
south = [195739518, 637685650, 638576877]
bridge = source["CHAINS"][-2][::-1]
landing = [195709843, 195709842, 195749450, 195701084, 195344561]
pomona = [195344549, 195344547, 195344532, 195747100]
third = [195747099, 612862568, 612862567, 612862590, 636006675, 636006674]
orange = [195344068, 195414592, 195344060, 195344063, 195344223, 195344225,
          195344195, 195682673, 195682674, 195344216, 195344220, 612889065,
          612889066, 195344283, 195344284]


def extract(archive):
    order = dict(northbound=north, southbound=south, bridge=bridge,
                 landing=landing, pomona=pomona, third=third, orange=orange)
    keys = set(sum(order.values(), []) + source["STRAND"])
    records = {key: (name, pts) for key, name, _, pts in source["streets"](archive, True) if key in keys}
    parts = {name: source["trace"](records, chain) for name, chain in order.items()}
    # Verify exact shared geographic nodes before projection and rounding.
    for ramp in (north, south):
        source["trace"](records, ramp + bridge + landing + pomona + third + orange + source["STRAND"])
    if parts["orange"][-1] != source["trace"](records, source["STRAND"])[0]:
        raise ValueError("Orange does not reach the north end of Silver Strand")
    return parts


if __name__ == "__main__":
    print(json.dumps(extract(sys.argv[1]), separators=(",", ":")))
