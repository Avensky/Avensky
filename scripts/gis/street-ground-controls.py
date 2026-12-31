"""Reduce the verified AVMIX001 installation to fitted grade controls on stdout."""
import hashlib
import json
import sys
from pathlib import Path
from struct import unpack_from

b = Path(sys.argv[1]).read_bytes()
if hashlib.sha256(b).hexdigest() != "3120008244452b3ae9a5c2d899f2563d4e42435ff78ba9e3e4a63b926ee2e14c":
    raise SystemExit("unexpected native installation")


def num(offset):
    return unpack_from("<I", b, offset)[0]


def f(offset):
    return unpack_from("<f", b, offset)[0]


def tiles():
    p = 32
    for _ in range(num(24)):
        x = num(p) - 484724
        z = 3619815 - num(p + 4)
        kind = num(p + 8)
        p += 12
        ground = p if kind != 2 else None
        if ground:
            p += 8 + 12 * (num(p) + num(p + 4))
        deck = p if kind != 1 else None
        if deck:
            p += 8 + 12 * (num(p) + num(p + 4))
        yield x, z, kind, ground, deck


# Fit centimetre-height controls to the lowest surface in each footprint.
# A projected upper bound keeps the graded nodes below existing pavement.
def controls(cuts):
    bins = {}
    samples = {}
    for x,z,k,g,d in tiles():
        logan = 2740 <= x <= 3120 and 1540 <= z <= 1770
        ib = 4220 <= x <= 6630 and 14180 <= z <= 15590
        if not logan and not ib:
            continue
        step = 5 if logan else 10
        for j in (g,d):
            if not j:
                continue
            vs = [(f(t)+.3651178514, f(t+4), f(t+8)-.3866035114)
                  for t in range(j+8, j+8+12*num(j), 12)]
            for a,h,c in vs:
                if ib and any(l <= a-.365 < r and n <= c+.387 < s for l,r,n,s in cuts):
                    continue
                if logan and h > 32:
                    continue
                # Round *down* to the safe side of the source. Keep the
                # original material above this foundation on shared faces.
                u,v = (a-6)/step,(c-5)/step
                i,jj = int(u),int(v)
                t,q = u-i,v-jj
                weights = [(i,jj,1-t-q),(i+1,jj,t),(i,jj+1,q)] if t+q<=1 else [
                    (i+1,jj+1,t+q-1),(i+1,jj,1-q),(i,jj+1,1-t)]
                cell = tuple((x1*step+6,z1*step+5) for x1,z1,w in weights)
                h -= .035 if j==d else .017
                key = (int(a*4),int(c*4))
                if key not in samples or samples[key][0]>h:
                    samples[key] = (h, list(zip(cell,[w for _,_,w in weights])))
    for h,weights in samples.values():
        for node,w in weights:
            if w > .0001:
                bins.setdefault(node,[]).append((w**3,h))
    heights = {key:sum(w*h for w,h in arr)/sum(w for w,h in arr)
               for key,arr in bins.items()}
    for h,weights in samples.values():
        e = sum(w*heights.get(k,h) for k,w in weights)-h
        if e > 0:
            norm = sum(w*w for k,w in weights)
            for k,w in weights:
                if k in heights:
                    heights[k] -= e*w/norm
    return [[x,z,int(h*100)] for (x,z),h in sorted(heights.items())]

print(json.dumps(controls(json.load(sys.stdin))))
