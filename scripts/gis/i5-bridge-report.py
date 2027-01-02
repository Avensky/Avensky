"""Conservative terrain candidates, independent of the installed road mesh."""
import json
from collections import Counter
from pathlib import Path


def classify(rows, i):
    side,s,x,z,_,center,a,b,c,source = rows[i]
    # Never convert an abrupt depression, a known crossing, older data
    # or the bridge approach directly to a planting or grading instruction.
    if (source != "DDDD" or center <= 0 or s < 150 or 875 <= s <= 1175
            or 7120 <= z <= 7400 or s >= 15600):
        return "review"
    if any(abs(other[5]-center)>2.5 for other in rows[i-1:i+2]):
        return "review"
    lo,hi = min(a,b,c)-center, max(a,b,c)-center
    if lo > .75:
        return "cut"
    if hi < -.75:
        return "fill"
    if max(abs(lo),abs(hi)) <= .75:
        return "level"
    return "mixed"


def nearest(row, trace):
    return min(range(len(trace)), key=lambda j:
               (row[2]-trace[j][2])**2 + (row[3]-trace[j][3])**2)


def facing(trace, i, other, sign):
    # Both traces run northward (negative Z). Reject end caps and
    # oblique pairs, including nearest points along a diverging ramp.
    if not 0 < i < len(trace)-1:
        return False
    x = other[2] - trace[i][2]
    z = other[3] - trace[i][3]
    dx = trace[i+1][2] - trace[i-1][2]
    dz = trace[i+1][3] - trace[i-1][3]
    length = (dx*dx + dz*dz)**.5
    return (length > 0 and 8 <= (x*x + z*z)**.5 <= 80
            and sign*(dx*z-dz*x) > 0
            and abs(x*dx+z*dz) <= 13*length)


def paired_runs(west, east):
    # Distances on the two independently sampled curves are not equivalent.
    # Require reciprocal neighbours and consecutive stations on BOTH sides.
    runs = []
    for i, row in enumerate(west):
        label = classify(west, i)
        if label not in ("cut", "fill", "level"):
            continue
        j = nearest(row, east)
        if (not facing(west, i, east[j], 1) or not facing(east, j, row, -1)
                or nearest(east[j], west) != i or classify(east, j) != label):
            continue
        if runs and runs[-1][0] == label and runs[-1][2] == i-1 and runs[-1][4] == j-1:
            runs[-1][2], runs[-1][4] = i, j
        else:
            runs.append([label, i, i, j, j])
    for label, i, end, j, last in runs:
        if end-i >= 4:
            yield label, west[i][1], west[end][1], east[j][1], east[last][1]


def check_pairs():
    # A bend can put corresponding ground a full station apart.
    def trace(side, x, shift):
        return [[side, 200+25*i, x, 12000-25*i+shift, 0, 8, 10, 11, 10, "DDDD"]
                for i in range(8)]
    west, east = trace("west", 0, 0), trace("east", 30, 25)
    assert list(paired_runs(west, east)) == [("cut", 225, 325, 250, 350)]
    assert not list(paired_runs(west, trace("east", -30, 25)))
    assert not list(paired_runs(west, trace("east", 95, 25)))
    east[4][9] = "DDCD"
    assert not list(paired_runs(west, east))
    east[4][9] = "DDDD"
    east[4][6:9] = [5, 6, 7]
    assert not list(paired_runs(west, east))


def main():
    check_pairs()
    traces = {}
    data = json.loads((Path(__file__).parent/"data/i5-bridge-screen.json").read_text())
    for side, count in (("west",650),("east",652)):
        rows = [r for r in data["rows"] if r[0]==side]
        if len(rows)!=count or any(r[1]!=25*i for i,r in enumerate(rows)):
            raise ValueError("Missing, duplicate or out-of-order section")
        if any(None in row or len(row[9])!=4 or set(row[9])-set("DC") for row in rows):
            raise ValueError("Unverified ground")
        traces[side] = rows
        labels = [classify(rows,i) for i in range(len(rows))]
        print(side,Counter(labels))
        start = 0
        for i in range(1,len(rows)+1):
            if i<len(rows) and labels[i]==labels[start]:
                continue
            if i-start >= 5 and labels[start] in ("cut","fill","level"):
                print(side,labels[start],rows[start][1],rows[i-1][1])
            start = i
    print("Paired terrain | west metres | east metres")
    for run in paired_runs(traces["west"], traces["east"]):
        print(*run)


if __name__ == "__main__":
    main()
