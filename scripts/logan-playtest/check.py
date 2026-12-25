"""Check every grid boundary, including the hole occupied by the home."""
import json
from collections import Counter
from pathlib import Path

def verify(grids, site):
    if not __debug__:
        raise RuntimeError("Run without -O")
    x0, z0 = site["x"], site["z"]
    w, l = site["width"]/2, site["depth"]/2
    edges = Counter()
    triangles = 0
    heights = {}
    for grid in grids:
        rows = grid["rows"]
        for row in rows:
            assert len(row) == len(rows[0])
            for x, y, z in row:
                key = (round(x-x0, 6), round(z-z0, 6))
                assert abs(heights.setdefault(key, y)-y) < 1e-6, ("vertical seam", key)
        for a, b in zip(rows, rows[1:]):
            for i in range(len(a)-1):
                poly = [a[i], a[i+1], b[i+1], b[i]]
                assert a[i][0] < a[i+1][0] and a[i][2] < b[i][2]
                triangles += 2
                for u, v in zip(poly, poly[1:]+poly[:1]):
                    edges[tuple(sorted(((u[0],u[2]),(v[0],v[2]))))] += 1
                if grid["surface"] == "firm":
                    assert abs(a[i][1]-b[i][1]) <= .06*(b[i][2]-a[i][2])
                    assert abs(a[i][1]-a[i+1][1]) < 1e-6
    outer = inner = 0
    for ((x,z),(xx,zz)), count in edges.items():
        if count == 2:
            continue
        assert count == 1
        dx, dz = round((x+xx)/2-x0,6), round((z+zz)/2-z0,6)
        length = xx-x+zz-z
        if abs(dx)==42 or dz in (-39,68):
            outer += length
        else:
            assert (abs(dx)==w and abs(dz)<=l) or (abs(dz)==l and abs(dx)<=w), ("gap",dx,dz)
            assert abs(heights[round(x-x0,6),round(z-z0,6)]) < 1e-6
            inner += length
    assert abs(outer-382)<1e-5 and abs(inner-4*(w+l))<1e-5
    assert triangles == 7688
    return triangles

if __name__ == "__main__":
    root = Path(__file__).resolve().parent
    grids, site = [json.loads((root/name).read_text()) for name in ("grids.json","Logan-Site.json")]
    print(verify(grids,site), "triangles, continuous boundaries and driveway grade OK")
    grids[0]["rows"][-1][0][1] += .1
    try:
        verify(grids,site)
    except AssertionError as exc:
        assert "vertical seam" in str(exc)
        print("Injected 10 cm seam rejected")
    else:
        raise RuntimeError("Corrupt seam accepted")
