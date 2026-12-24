"""Build an authored 1:1 game road pilot from the pinned staged land mesh.

New causeway fill/grade is creative gameplay geometry, NOT survey data or
a claim that the marsh is dry. The rest of the staged land stays untouched.
Requires NumPy, SciPy and Shapely 2. Private output; no source archives needed.
"""
from __future__ import annotations
import argparse,copy,hashlib,json,math
from pathlib import Path
import numpy as np
from scipy.spatial import cKDTree
from shapely.geometry import Polygon,box
from shapely.ops import unary_union

BASE_SHA="5d333d74680c6f83a9ecbd014784b0eaf4c790a654104231b30e555f9b8b4403"
E0,N0=484724.6151178514,3619815.1366035114
ORIGIN=np.array([487191.,3609300.])
T=np.array([-.24,1.])/math.hypot(.24,1.)
R=np.array([1.,.24])/math.hypot(.24,1.)
# 4 x 3.6 m lanes; 1.2 m centre buffer; 2.0 m outer shoulders.
ROAD_HALF=9.8
BIKE_U=15.
BIKE_HALF=1.5
S0,S1=-122.,77.
ROAD_S0,ROAD_S1=-112.,67.
ACCESS_S=-20.
ACCESS_U0,ACCESS_U1=9.8,63.

def en(s,u): return ORIGIN + s*T + u*R
def su(e,n):
    v=np.array([e,n])-ORIGIN
    return float(v@T),float(v@R)
def smooth(x):
    x=np.clip(x,0,1);return x*x*(3-2*x)
def polygon(s0,s1,u0,u1):return Polygon([en(s0,u0),en(s1,u0),en(s1,u1),en(s0,u1)])
def cell(k):e,n=k;return box(e+.25,n-10.25,e+10.25,n-.25)
def cells_for(poly):
    x0,y0,x1,y1=poly.bounds
    return {(e,n) for e in range(math.floor((x0-.25)/10)*10,math.floor((x1-.25)/10)*10+1,10)
            for n in range(math.ceil((y0+.25)/10)*10,math.ceil((y1+.25)/10)*10+1,10)
            if poly.intersection(cell((e,n))).area>1e-7}
def hroad(s):return 2.12 + .0015*s

def tri_height(vertices,e,n):
    # The native terrain has the same fixed diagonal as the renderer.
    x=e-.25; z=-n-.25
    i,j=math.floor(x),math.floor(z)
    a,b=x-i,z-j
    keys=[(i,-j),(i+1,-j),(i,-j-1),(i+1,-j-1)]
    # Exact vertices at exterior borders need only their own value.
    if a<1e-8 and b<1e-8 and keys[0] in vertices:return vertices[keys[0]]
    va,vb,vc,vd=[vertices[k] for k in keys]
    return va+(vb-va)*a+(vc-va)*b if a+b<=1 else vd+(vc-vd)*(1-a)+(vb-vd)*(1-b)

def grid_object(id,name,rows,color,*,offset=.018,surface="firm"):
    xyz=np.asarray(rows,dtype=float).reshape(-1,3)
    # rows are world E,H,N; transform to the actual game frame.
    xyz[:,0]-=E0;xyz[:,2]=N0-xyz[:,2];xyz[:,1]+=offset
    low=xyz.min(axis=0);high=xyz.max(axis=0)
    size=np.maximum((high-low)+.002,.05)
    center=(low+high)/2; center[1]=low[1]-.001
    points=(xyz-center)/size
    return {"id":id.replace(".","_"),"name":name,"piece":"terrain-grid","position":center.tolist(),
        "size":size.tolist(),"yaw":0,"color":color,"solid":False,"locked":True,"parts":[],
        "terrain":{"surface":surface,"columns":len(rows[0]),"points":points.tolist()}}

def build(base):
    original={(e,n):h for e,n,h in base["cells"]}
    old={}
    for (e,n),heights in original.items():
        for j in range(11):
            for i in range(11):
                k=(e+i,n-j);v=heights[11*j+i]
                if k in old and old[k]!=v:raise ValueError("old seam mismatch")
                old[k]=v
    if len(original)!=351:raise ValueError("Staged baseline is not the pinned 351-window component")
    causeway=polygon(S0,S1,-16.,23.)
    access=polygon(ACCESS_S-11.,ACCESS_S+11.,ROAD_HALF-3.,75.)
    keys=set(original)|cells_for(causeway)|cells_for(access)
    # The causeway is one clean land component. No private raw terrain is embedded.
    visited={min(keys)};pending=list(visited)
    while pending:
        e,n=pending.pop()
        for k in [(e+10,n),(e-10,n),(e,n+10),(e,n-10)]:
            if k in keys and k not in visited:visited.add(k);pending.append(k)
    if visited!=keys:raise ValueError("Disconnected authored land")
    lattice=sorted({(e+i,n-j) for e,n in keys for i in range(11) for j in range(11)})
    oldcoords=np.array(list(old));oldheights=np.array(list(old.values()))
    tree=cKDTree(oldcoords)
    kpts=np.array(lattice)
    distance,indices=tree.query(kpts,k=4)
    nearest=distance[:,0]
    # Interpolate only for a short decorative tie-in collar, never extend as 'measured'.
    weights=1/np.maximum(distance,.01)**2
    old_guess=np.sum(weights*oldheights[indices],axis=1)/weights.sum(axis=1)
    v=kpts+np.array([.25,-.25])-ORIGIN
    ss=v@T;uu=v@R
    road_y=hroad(ss)
    # Raised flat roadway and bikeway on narrow authored fill. Sloping outer
    # embankments leave the surrounding marsh unfilled and have no road lanes.
    lateral=np.maximum(np.maximum((-10.5-uu)/5.5,(uu-17.5)/5.5),0.)
    authored=road_y-.95*smooth(lateral)
    blend=smooth(nearest/8.)
    baseline=old_guess*(1-blend)+authored*blend
    for i,k in enumerate(lattice):
        if k in old:baseline[i]=old[k]
    # 40 m smooth rise after a level, marked bike crossing. Ramped surface is
    # full strength across 8m travelled width then feathered into the land.
    # Endpoint target comes from the verified old land at the connector's exit.
    target_e,target_n=en(ACCESS_S,60.)
    end_h=tri_height(old,target_e,target_n)
    rise=end_h-hroad(ACCESS_S)
    ramp=road_y+rise*smooth((uu-18.)/40.)
    width_weight=1-smooth((np.abs(ss-ACCESS_S)-4.)/7.)
    end_weight=1-smooth((uu-57.)/18.)
    start_weight=smooth((uu-(ROAD_HALF-1.5))/1.5)
    a=width_weight*end_weight*start_weight
    heights=baseline*(1-a)+ramp*a
    # Preserve the entire travelled roadway and bike strip at their authored
    # smooth grade. The intersection overlaps at exactly the same level.
    core=(ss>=S0)&(ss<=S1)&(uu>=-ROAD_HALF-1.0)&(uu<=BIKE_U+BIKE_HALF+.8)
    heights[core]=road_y[core]
    verts={k:float(np.float32(h)) for k,h in zip(lattice,heights)}
    if not all(.5<=h<=5 for h in verts.values()):raise ValueError("Authored height out of bounds")
    changed=[k for k in old if abs(old[k]-verts[k])>1e-6]
    # Detect changes beyond the intentionally feathered connector zone.
    if any(not (abs(su(k[0]+.25,k[1]-.25)[0]-ACCESS_S)<11.01
                and ROAD_HALF-1.51<su(k[0]+.25,k[1]-.25)[1]<75.01)
           for k in changed):raise ValueError("Unexpected edit to staged terrain")
    allcells=[[e,n,[verts[e+i,n-j] for j in range(11) for i in range(11)]] for e,n in sorted(keys)]
    walls=sum((e+dx,n+dn) not in keys for e,n in keys for dx,dn in [(-10,0),(10,0),(0,-10),(0,10)])
    layout=copy.deepcopy(base["document"])
    layout["cell"]=[2*(max(abs(k[0]+.25-E0) for k in verts)+20),
                    2*(max(abs(N0-k[1]+.25) for k in verts)+20)]
    layout["authored_layout"]["title"]="Silver Strand – authored causeway pilot"
    overlays=[]
    def strip(name,s0,s1,u0,u1,color,step=2.,offset=.018,flip=False):
        # All vertices are exact native surface samples with a tiny paint lift.
        if not flip:
            rows=[]
            for s in np.linspace(s1,s0,max(2,math.ceil((s1-s0)/step)+1)):
                row=[]
                for u in [u0,u1]:
                    e,n=en(s,u);row.append([e,tri_height(verts,e,n),n])
                rows.append(row)
        else:
            rows=[]
            for u in np.linspace(u0,u1,max(2,math.ceil((u1-u0)/step)+1)):
                row=[]
                for s in [s0,s1]:
                    e,n=en(s,u);row.append([e,tri_height(verts,e,n),n])
                rows.append(row)
        overlays.append(grid_object("ss1-road-pilot-"+name,name,rows,color,offset=offset))
    # Four lanes and outer shoulders, narrow centre double yellow, distinct
    # purple-grey separated multi-use trail. Native height is common terrain;
    # no duplicated floating pavement or hidden wheel collider.
    strip("highway",ROAD_S0,ROAD_S1,-ROAD_HALF,ROAD_HALF,"#30383d")
    strip("bike-trail",ROAD_S0,ROAD_S1,BIKE_U-BIKE_HALF,BIKE_U+BIKE_HALF,"#80736b")
    strip("access",ACCESS_S-4.,ACCESS_S+4.,ACCESS_U0,ACCESS_U1,"#444b4c",step=.5,offset=.026,flip=True)
    for u in [-.6,.6]:strip("median-"+str(u),ROAD_S0,ROAD_S1,u-.075,u+.075,"#e7bd4d",offset=.045)
    for u in [-7.8,7.8]:
        # Gap in east shoulder at the authored access intersection.
        intervals=[(ROAD_S0,ROAD_S1)] if u<0 else [(ROAD_S0,ACCESS_S-4.),(ACCESS_S+4.,ROAD_S1)]
        for j,(a,b) in enumerate(intervals):strip(f"edge-{u}-{j}",a,b,u-.075,u+.075,"#eeeeea",offset=.045)
    for u in [-4.2,4.2]:
        for j,a in enumerate(np.arange(ROAD_S0+1,ROAD_S1-3,12.)):
            strip(f"lane-{u}-{j}",float(a),float(min(a+3,ROAD_S1)),u-.075,u+.075,"#eeeeea",offset=.045)
    for u in np.arange(BIKE_U-BIKE_HALF+.2,BIKE_U+BIKE_HALF-.1,.55):
        strip(f"bike-crossing-{u:.2f}",ACCESS_S-3.8,ACCESS_S+3.8,float(u),float(u+.25),"#f3e9d1",step=1.,offset=.058)
    for s in [ACCESS_S-3.2,ACCESS_S+3.2]:
        strip(f"access-edge-{s}",s-.07,s+.07,ACCESS_U0+.5,ACCESS_U1-.5,"#eeeae0",step=.5,offset=.049,flip=True)
    def spawn(team,s,u,sign):
        e,n=en(s,u);y=tri_height(verts,e,n);yaw=math.atan2(sign*T[0],-sign*T[1])
        x,z=e-E0,N0-n
        return {"chunk":[0,0],"local":[x,z],"surface_y":y,"yaw":yaw}, {"id":"spawn-silver-strand-"+team,"team":team,"position":[x,y,z],"yaw":math.degrees(yaw)}
    # Both road spawns are on separate inner lanes, facing opposite directions.
    red,red_layout=spawn("red",-65,2.4,1)
    blue,blue_layout=spawn("blue",35,-2.4,-1)
    layout["team_spawns"]={"red":[red],"blue":[blue]}
    layout["authored_layout"]["spawns"]=[red_layout,blue_layout]
    layout["authored_layout"]["objects"]=overlays
    layout["authored_layout"]["groups"]=None
    pack={"format":"avensky-authored-road-pilot","version":1,"map_id":"binational_practice",
          "horizontal_scale":1,"vertical_scale":1,"vertex_interval_m":1,"tile_m":10,
          "visual_interval_m":1,"terrain_frame":base["terrain_frame"],"max_native_error_m":0,
          "max_visual_error_m":0,"document":layout,"cells":allcells}
    # Actual native mesh interpolation sampled at 0.5m along both travel
    # directions, bike path and transverse connector. Check swept envelopes.
    bearing_rows=[]
    def profile(name,points):
        hs=[];pts=[]
        for s,u in points:
            e,n=en(s,u);h=tri_height(verts,e,n);hs.append(h);pts.append([float(e),float(n),float(h)])
            # Independent geometric halo: no unsupported holes within a 3.05m body.
            p=__import__("shapely.geometry",fromlist=["Point"]).Point(e,n)
            halo=p.buffer(3.1)
            if any(k not in keys for k in cells_for(halo)):raise ValueError(f"Unsupported swept {name}: {s},{u}")
        lengths=np.linalg.norm(np.diff(np.array(pts)[:,:2],axis=0),axis=1)
        grades=np.diff(hs)/lengths
        peak=float(np.abs(grades).max()*100)
        bearing_rows.append({"id":name,"length_m":float(lengths.sum()),"max_grade_pct":peak,"min_y":min(hs),"max_y":max(hs),"sample_count":len(hs),"samples_en_y":pts})
        return peak
    for u in [-6.,-2.4,2.4,6.]:assert profile(f"lane-{u}",[(s,u) for s in np.linspace(-100,50,301)])<1.
    assert profile("bike",[(s,15.) for s in np.linspace(-100,50,301)])<1.
    assert profile("access",[(ACCESS_S,u) for u in np.linspace(11.,63.,105)])<9.
    # Choose terrain visual resolution independently from physics. Refine
    # touching borders until the native-grid edge mismatch is <= 1.5cm.
    # This preserves the existing shape-count guard instead of raising it.
    matrices={(e,n):np.asarray(h).reshape(11,11) for e,n,h in allcells}
    rr,cc=np.indices((11,11))
    def interpolate(m,stride):
        r0=np.minimum(rr//stride,10//stride-1)*stride
        c0=np.minimum(cc//stride,10//stride-1)*stride
        y=(rr-r0)/stride;x=(cc-c0)/stride
        a=m[r0,c0];b=m[r0,c0+stride];c=m[r0+stride,c0];d=m[r0+stride,c0+stride]
        return np.where(x+y<=1,a+(b-a)*x+(c-a)*y,d+(c-d)*(1-x)+(b-d)*(1-y))
    cache={(k,stride):interpolate(m,stride) for k,m in matrices.items() for stride in [1,2,5,10]}
    allowed={k:[stride for stride in [10,5,2,1] if np.abs(m-cache[k,stride]).max()<=.09999]
             for k,m in matrices.items()}
    strides={k:options[0] for k,options in allowed.items()}
    def refine(k):
        strides[k]=next(s for s in allowed[k] if s<strides[k])
    def visual_height(e,n):
        k=(math.floor((e-.25)/10)*10,math.ceil((n+.25)/10)*10)
        if k not in strides:raise ValueError("Overlay outside visual terrain")
        step=strides[k]; m=matrices[k]
        x=(e-(k[0]+.25))/step; y=((k[1]-.25)-n)/step
        i=min(math.floor(x),10//step-1)*step;j=min(math.floor(y),10//step-1)*step
        x-=i/step;y-=j/step
        a,b,c,d=m[j,i],m[j,i+step],m[j+step,i],m[j+step,i+step]
        h=a+(b-a)*x+(c-a)*y if x+y<=1 else d+(c-d)*(1-x)+(b-d)*(1-y)
        return k,h
    # Compare visual ribbon triangles to the authoritative mesh at vertices,
    # centroids and edge midpoints. No ribbon support can be below the ground.
    worst=0.
    ribbon_points=[]
    for o in overlays:
        pts=np.asarray(o["terrain"]["points"])*o["size"]+o["position"]
        for i in range(0,len(pts)-2,2):
            for tri in [(i,i+2,i+1),(i+1,i+2,i+3)]:
                a,b,c=pts[list(tri)]
                for f in [(a+b+c)/3,(a+b)/2,(a+c)/2,(b+c)/2]:
                    q=tri_height(verts,f[0]+E0,N0-f[2]);delta=f[1]-q
                    ribbon_points.append((f[0]+E0,N0-f[2],f[1]))
                    worst=max(worst,abs(delta))
                    if not -.035<=delta<=.085:raise ValueError(f"Visual/ground mismatch {o['id']} {delta}")
    # Refine any cells whose underlying visual surface would obscure a
    # pavement ribbon. Edge conformity is recomputed after every refinement.
    while True:
        changed_lod=False
        for e,n,h in ribbon_points:
            k,v=visual_height(e,n)
            if v>h+.003 and strides[k]>1:
                refine(k);changed_lod=True
        for k,h in matrices.items():
            e,n=k
            for k2,d in [((e+10,n),0),((e,n-10),1)]:
                if k2 not in matrices:continue
                a,b=strides[k],strides[k2]
                if a==b:continue
                p,q=cache[k,a],cache[k2,b]
                err=np.abs(p[:,-1]-q[:,0]).max() if d==0 else np.abs(p[-1,:]-q[0,:]).max()
                if err>.015:
                    refine(k if a>b else k2);changed_lod=True
        if not changed_lod:break
    visual_triangles=sum(2*(10//stride)**2 for stride in strides.values())
    paint_triangles=sum(2*(len(o["terrain"]["points"])//2-1) for o in overlays)
    if visual_triangles+paint_triangles+walls>20480:raise ValueError(f"Visual layout shape guard {visual_triangles+paint_triangles+walls}")
    road_occlusion=max(visual_height(e,n)[1]-h for e,n,h in ribbon_points)
    if road_occlusion>.035:raise ValueError(f"Visual terrain obscures pavement {road_occlusion}")
    pack["visual_interval_m"]=0 # explicitly adaptive, not uniform 1m
    paved=polygon(ROAD_S0,ROAD_S1,-ROAD_HALF,ROAD_HALF).union(
        polygon(ROAD_S0,ROAD_S1,BIKE_U-BIKE_HALF,BIKE_U+BIKE_HALF)).union(
        polygon(ACCESS_S-4.,ACCESS_S+4.,ACCESS_U0,ACCESS_U1))
    pack["pavement_keys"]=[list(k) for k in sorted(cells_for(paved))]
    if any(tuple(k) not in keys for k in pack["pavement_keys"]):raise ValueError("Pavement key outside authored ground")
    pack["visual_strides"]=[[e,n,strides[e,n]] for e,n in sorted(strides)]
    pack["max_visual_error_m"]=float(max(np.abs(m-cache[k,strides[k]]).max() for k,m in matrices.items()))
    report={"state":"AUTHORED_CANDIDATE_NOT_SURVEY","baseline_sha":BASE_SHA,
            "windows":len(keys),"original_windows":len(original),"new_windows":len(keys-original.keys()),
            "perimeter_walls":walls,"native_triangles_per_window":200,"visual_terrain_triangles":visual_triangles,"visual_layout_shape_charge":visual_triangles+paint_triangles+walls,"visual_max_error_m":pack["max_visual_error_m"],"max_visual_underlay_above_road_m":max(0.,road_occlusion),
            "preserved_original_vertices":len(old)-len(changed),"modified_original_vertices":len(changed),
            "connector_rise_m":float(rise),"widths_m":{"lanes":4,"lane_width":3.6,"center_buffer":1.2,"shoulders_each":2.,"highway_total":19.6,"bike_width":3.,"bike_clear_gap":3.7},
            "overlay_objects":len(overlays),"pavement_tag_windows":len(pack["pavement_keys"]),"worst_visual_surface_lift_or_error_m":worst,
            "profiles":bearing_rows}
    return pack,report

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("base",type=Path);p.add_argument("out",type=Path);args=p.parse_args()
    raw=args.base.read_bytes()
    if hashlib.sha256(raw).hexdigest()!=BASE_SHA:raise ValueError("Unexpected staged mesh hash")
    pack,report=build(json.loads(raw))
    args.out.mkdir(exist_ok=False,parents=True)
    payload=json.dumps(pack,separators=(",",":"),allow_nan=False).encode()
    (args.out/"authored-road-pilot.json").write_bytes(payload)
    report["pack_sha256"]=hashlib.sha256(payload).hexdigest();report["pack_bytes"]=len(payload)
    (args.out/"review.json").write_text(json.dumps(report,indent=2)+"\n")
    print(json.dumps({k:v for k,v in report.items() if k!="profiles"},indent=2))
    print([(r["id"],round(r["max_grade_pct"],3)) for r in report["profiles"]])
if __name__=="__main__":main()
