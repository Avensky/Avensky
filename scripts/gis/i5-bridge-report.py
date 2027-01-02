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


def main():
    data = json.loads((Path(__file__).parent/"data/i5-bridge-screen.json").read_text())
    for side, count in (("west",650),("east",652)):
        rows = [r for r in data["rows"] if r[0]==side]
        if len(rows)!=count or any(r[1]!=25*i for i,r in enumerate(rows)):
            raise ValueError("Missing, duplicate or out-of-order section")
        if any(None in row or len(row[9])!=4 or set(row[9])-set("DC") for row in rows):
            raise ValueError("Unverified ground")
        labels = [classify(rows,i) for i in range(len(rows))]
        print(side,Counter(labels))
        start = 0
        for i in range(1,len(rows)+1):
            if i<len(rows) and labels[i]==labels[start]:
                continue
            if i-start >= 5 and labels[start] in ("cut","fill","level"):
                print(side,labels[start],rows[start][1],rows[i-1][1])
            start = i


if __name__ == "__main__":
    main()
