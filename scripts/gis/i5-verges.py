"""Find low planting beds outside the two I-5 traces. Keep private meshes out of GIS."""
import json
import runpy
import sys
from pathlib import Path

import numpy as np
from osgeo import osr
from scipy.spatial import cKDTree

HERE = Path(__file__).resolve().parent
base = runpy.run_path(str(HERE / "i5-bridge-screen.py"))
classify = runpy.run_path(str(HERE / "i5-bridge-report.py"))["classify"]


def hazards(cache):
    # Include ramps, side roads, frontage streets and drainage. Sample at
    # most every 2 m, adding a metre to each clearance radius below.
    src, dst = osr.SpatialReference(), osr.SpatialReference()
    src.ImportFromEPSG(4269)
    src.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER)
    dst.ImportFromEPSG(6340)
    project = osr.CoordinateTransformation(src, dst)
    points = []
    for _,name,kind,line in base["edges"]["streets"](cache/base["ZIP"],county=True):
        if kind=="S1100" and name=="I- 5":
            continue
        if not any(-117.16<x< -117.075 and 32.54<y<32.72 for x,y in line):
            continue
        xy = (np.array(project.TransformPoints(line))[:,:2]-base["dem"]["ORIGIN"])*[1,-1]
        for a,b in zip(xy,xy[1:]):
            points.extend(np.linspace(a,b,2+int(np.linalg.norm(a-b)/2)))
    return cKDTree(points)


def main(cache):
    data = json.loads((HERE/"data/i5-bridge-screen.json").read_text())
    graph, lines = base["cuts"](cache, False)
    avoid = hazards(cache)
    probes, sites = [], []
    for side,seed,sign in (("west",637661932,1),("east",637660979,-1)):
        rows = [r for r in data["rows"] if r[0]==side]
        labels = [classify(rows,i) for i in range(len(rows))]
        for s,x,z,tlid,n in base["traverse"](graph,lines,seed):
            i = s//25
            # Require five consecutive 25 m stations of consistent terrain.
            # Keep the Palm interchange, water crossing and Logan ramps open.
            if not 1400<=s<=13500 or labels[i] not in ("fill","cut"):
                continue
            if len(set(labels[i-2:i+3]))!=1 or abs(n[0])<.75:
                continue
            # Screen actual root clearance independently of the centreline.
            # A parallel frontage street can be on the opposite bank.
            if avoid.query([x,z])[0]<22:
                continue
            n = n*sign
            tangent = np.array([-n[1],n[0]])*sign
            for j,(along,out) in enumerate(((-9,20),(-6,19),(-3,21),(0,19),(3,22),(6,20),(9,21),
                                            (-7,23),(-4,24),(1,23),(5,24))):
                root = np.array([x,z])+tangent*along+n*out
                if avoid.query(root)[0]<17:
                    continue
                sites.append([sign,s,j,round(x,2),round(z,2),round(root[0],2),round(root[1],2)])
                probes.extend([root,root-n,root+n,root-tangent,root+tangent])
    if not sites:
        raise ValueError("No eligible I-5 verges")
    h,_ = base["dem"]["tile_samples"](*np.transpose(probes),cache,False,data["d24"])
    beds = []
    for site,levels in zip(sites,(h-.765).reshape(-1,5),strict=True):
        if np.isfinite(levels).all() and min(levels)>.5 and np.ptp(levels)<.85:
            beds.append([*site,round(levels[0],2)])
    print("Eligible low plant roots",len(beds))
    path = HERE.parents[1]/"frontend/src/world/i5Verge.json"
    if beds != json.loads(path.read_text()):
        raise ValueError("Recheck the I-5 verge control positions before changing the inventory")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
