"""Audit Palm–Coronado terrain with the same pinned USGS D24 tiles as the road."""
import argparse
import json
from pathlib import Path
import runpy
import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
ROAD = ROOT / "frontend/src/worldBuilder/roads"

def main(cache, fetch):
    grade = runpy.run_path(str(HERE / "i5-north-grade.py"))
    dem = runpy.run_path(str(HERE / "coronado-street-grades.py"))
    pins = {f"USGS_OPR_CA_SanDiegoCo_D24_11SMS{k}.tif":v for k,v in grade["TILES"].items()}
    plan = json.loads((ROOT / "avenlab-server/src/world/palmExit4.json").read_text())
    rows = json.loads((ROAD / "i5BendBank.json").read_text())
    rows.extend(json.loads((ROAD / "i5ExitBank.json").read_text()))
    queries = [(x+nx*d,z+nz*d) for x,y,z,nx,nz,*_ in rows for d in (3,7,11)]
    divider = plan["divider"]
    for i,(z,x,y,w) in enumerate(divider):
        a,b = divider[max(i-1,0)], divider[min(i+1,len(divider)-1)]
        dx,dz = b[1]-a[1],b[0]-a[0]
        n = np.hypot(dx,dz)
        for sign in (-1,1):
            queries.extend((x+sign*d*dz/n,z-sign*d*dx/n) for d in (32,40,48))
    heights,_ = dem["tile_samples"](*np.transpose(queries),cache,fetch,pins)
    if not np.isfinite(heights).all():
        raise ValueError("Missing terrain return")
    heights -= .765
    split = len(rows)*3
    error = np.max(np.abs(heights[:split].reshape(-1,3)-np.asarray(rows)[:,5:]))
    if error > .0002:
        raise ValueError(f"Changed bend bank controls: {error} m")
    # These are reconnaissance samples. An adjacent ramp or street can
    # occupy a probe. Do not infer a bridge from a change of grade.
    report = []
    for (z,x,y,w),pair in zip(divider, heights[split:].reshape(-1,2,3), strict=True):
        record = {"z":z}
        for side,h in zip(("west","east"),pair):
            delta = round(float(np.median(h))-y,3)
            record[side] = {"groundMinusRoad":delta,
                "kind":"cut" if delta>.45 else "fill" if delta<-.45 else "level"}
        report.append(record)
    print(json.dumps(report,indent=2))

if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache",type=Path)
    parser.add_argument("--fetch",action="store_true")
    args=parser.parse_args()
    main(args.cache,args.fetch)
