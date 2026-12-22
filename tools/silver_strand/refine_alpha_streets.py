"""Refine fictional Silver Strand local streets and hills on the pinned #728 land candidate.
Private source-to-draft geometry only; no runtime or survey claim.
"""
from __future__ import annotations
import argparse,hashlib,json,math
from pathlib import Path
import numpy as np
from scipy.interpolate import CubicSpline,splprep,splev
from scipy.ndimage import gaussian_filter1d
from scipy.spatial import cKDTree
from shapely.geometry import LineString,Point,Polygon,box
from shapely.ops import unary_union

BASE="36b438535a4019c8f0237929032b09aa98112376dda1ae6f32fabd470d1a1ca8"
E,N=487191.,3609300.
T=np.array([-.24,1.])/math.hypot(.24,1.);R=np.array([1.,.24])/math.hypot(.24,1.)
def smooth(x):
    x=np.clip(x,0.,1.);return x*x*x*(10.+x*(-15.+6.*x))
def tabletop(s,start,rise,flat,end,h):
    return h*smooth((s-start)/rise)*(1-smooth((s-start-rise-flat)/(end-start-rise-flat)))
def resample(fn,lo,hi,spacing=.25):
    t=np.linspace(lo,hi,8001);q=fn(t)
    dist=np.r_[0,np.cumsum(np.linalg.norm(np.diff(q,axis=0),axis=1))]
    s=np.linspace(0,dist[-1],int(math.ceil(dist[-1]/spacing))+1)
    u=np.interp(s,dist,t)
    return s,u,fn(u)
def normals(d):
    d=d/np.linalg.norm(d,axis=1)[:,None];return np.column_stack([-d[:,1],d[:,0]])
def curvature(d,a):
    return (d[:,0]*a[:,1]-d[:,1]*a[:,0])/(np.linalg.norm(d,axis=1)**3)
def geo(poly):
    return [{"outer":[[float(a),float(b)] for a,b in p.exterior.coords],"holes":[[[float(a),float(b)] for a,b in ring.coords] for ring in p.interiors]} for p in ([poly] if poly.geom_type=="Polygon" else poly.geoms) if p.geom_type=="Polygon"]
def repair_pad(line,radius):
    return line.buffer(radius,cap_style=1,join_style=1)
def main(source,output):
    raw=Path(source).read_bytes()
    if hashlib.sha256(raw).hexdigest()!=BASE:raise ValueError("Wrong pinned game-terrain candidate")
    p=json.loads(raw);els={}
    for e,n,h in p['cells']:
        for j in range(11):
            for i in range(11):
                k=(e+i,n-j);z=h[j*11+i]
                if k in els and els[k]!=z:raise ValueError("Baseline seam conflict")
                els[k]=z
    keys=sorted(els);v=np.array(keys,float)+[.25-E,-.25-N];old=np.array([els[k] for k in keys])
    footprint=unary_union([box(e+.25-E,n-10.25-N,e+10.25-E,n-.25-N) for e,n,h in p['cells']])
    def native(x,y,vals=els):
        e=x+E-.25;n=y+N+.25;i=math.floor(e);j=math.ceil(n);a=e-i;b=j-n
        q=[(i,j),(i+1,j),(i,j-1),(i+1,j-1)]
        if not all(k in vals for k in q):raise ValueError(f"Unsupported sample {x:.3f},{y:.3f}")
        va,vb,vc,vd=(vals[k] for k in q)
        return va+(vb-va)*a+(vc-va)*b if a+b<=1 else vd+(vc-vd)*(1-a)+(vb-vd)*(1-b)
    def sample(q,vals=els):return np.array([native(x,y,vals) for x,y in q])
    # 1:1 closed race course moves slightly inward to give the public street clear separation.
    pts=np.array([[86,-28],[108,-30],[132,-27],[151,-18],[158,2],[153,28],[141,47],[116,58],[91,54],[79,43],[73,29],[77,14],[84,1],[80,-12],[86,-28]],float)
    tck,_=splprep(pts.T,s=28,per=True,k=3)
    rs,ru,rq=resample(lambda u:np.array(splev(u,tck)).T,0,1,.35)
    rd=np.array(splev(ru,tck,der=1)).T;ra=np.array(splev(ru,tck,der=2)).T
    rl=normals(rd);rk=curvature(rd,ra);rline=LineString(rq)
    assert rline.is_simple and footprint.covers(rline.buffer(10.5))
    # Grade transitions use a quintic with zero grade and vertical curvature at feature ends.
    # Preserve tabletop heights; lengthen takeoff/landing and whoops for smoother profiles.
    base=gaussian_filter1d(sample(rq)[:-1],9.,mode="wrap")
    base=np.r_[base,base[0]]
    jumps=tabletop(rs,12,13,4,44,1.85)+tabletop(rs,104,9,3,127,1.20)
    for start in [167.,174.,181.,188.]:jumps+=tabletop(rs,start,3.0,.35,start+6.65,.43)
    rz=base+jumps;rz[-1]=rz[0]
    bank=gaussian_filter1d(np.clip(rk[:-1]*3.0,-.17,.17),5.,mode="wrap")
    bank=np.r_[bank,bank[0]]
    # Level the full jump zone before arrival; do not snap the bank when the tire leaves the ground.
    bank*=smooth((rs[-1]-rs-13.)/8.)*smooth((rs-9.)/5.)
    for a,b in [(12.,44.),(104.,127.),(167.,194.65)]:
        bank*=1-smooth((rs-(a-7.))/7.)*(1-smooth((rs-b)/7.))
    dist,ix=cKDTree(rq).query(v);lat=np.sum((v-rq[ix])*rl[ix],axis=1)
    raceweight=smooth((10.5-dist)/5.4)
    h=old*(1-raceweight)+(rz[ix]-bank[ix]*lat)*raceweight
    # C2 horizontal alignment of the continuous local frontage, running through the old access socket.
    socket=-20.*T+63.*R
    points=np.array([[66.,-30.],[65.9,-19.],[66.1,-12.],socket,[64.5,4.],[60.8,15.],[58.2,29.],
                     [55.5,42.],[58.,55.],[67.,66.],[84.,71.8],[105.,73.5],[126.,71.],[135.,69.]])
    u=np.r_[0,np.cumsum(np.linalg.norm(np.diff(points,axis=0),axis=1))]
    spline=CubicSpline(u,points,bc_type="natural")
    ss,su,q=resample(spline,0,u[-1],.25)
    sd=spline(su,1);sa=spline(su,2);left=normals(sd);k=curvature(sd,sa)
    st=LineString(q)
    assert st.is_simple and footprint.covers(st.buffer(7.9))
    sock_s=float(np.interp(u[3],su,ss));anchor=float(native(*socket))
    assert st.distance(rline)>12.5
    assert max(abs(k))<1/20.
    # Smooth crest and sag elevations from native terrain, pinned level at the T junction.
    original=sample(q)
    pre=gaussian_filter1d(original,10./(ss[1]-ss[0]),mode="nearest")
    # Restore the old socket elevation and flatten vertical grade only in the junction flare.
    z=anchor+(pre-anchor)*smooth((abs(ss-sock_s)-4.)/12.)
    # Match end pockets without imposing a hard flattening break at their edges.
    z=z[0]+(z-z[0])*smooth((ss-7.4)/9.)
    z=z[-1]+(z-z[-1])*smooth((ss[-1]-ss-7.4)/9.)
    # Low crossfall, no step at the native surface; trim to preserve existing access and trails.
    d,ii=cKDTree(q).query(v);signed=np.sum((v-q[ii])*left[ii],axis=1)
    half=3.2;walk=1.5
    desired=z[ii]-.014*np.minimum(abs(signed),half)*smooth((abs(ss[ii]-sock_s)-5.)/8.)
    # Level sidewalk beyond road edge; gentle shoulder grade extends into the original hillside.
    weight=smooth((7.9-d)/(7.9-4.9))
    h=h*(1-weight)+desired*weight
    # Two parking lay-bys. Stationed beyond the through lane, peeled into the same terrain.
    stops=[("paddock-layby",4.,20.,1),("park-layby",117.,145.,1)]
    pads=[];walks=[];park_markings=[]
    for name,a,b,side in stops:
        subset=(ss>=a)&(ss<=b)
        sq=q[subset];sl=left[subset]*side;seg=ss[subset]
        # Taper the widened parallel bay at both ends; 2.65m x 6m marked stalls.
        w=2.65*smooth((seg-a)/3.2)*smooth((b-seg)/3.2)
        poly=Polygon(np.vstack([sq+sl*(half-.05), (sq+sl*(half+w)[:,None])[::-1]]))
        walk_poly=Polygon(np.vstack([sq+sl*(half+w)[:,None], (sq+sl*(half+w+walk)[:,None])[::-1]]))
        assert poly.is_valid and walk_poly.is_valid
        assert footprint.covers(walk_poly.buffer(.45)) and poly.distance(rline)>4.5
        pads.append((name,poly));walks.append(walk_poly)
        # Maintain the centerline street grade, offset a low crossfall.
        for at in np.arange(a+3.2,b-3.2-6.0+.01,6.0):
            i=int(np.argmin(abs(ss-at)));j=int(np.argmin(abs(ss-(at+6.0))))
            park_markings.append({"id":f"{name}-{len(park_markings)+1}","corners": [list(q[i]+left[i]*side*half),list(q[j]+left[j]*side*half),list(q[j]+left[j]*side*(half+2.65)),list(q[i]+left[i]*side*(half+2.65))]})
        # Widen the same grade field into the bay/sidewalk without hard boundary.
        widening=np.interp(ss[ii],seg,w,left=0,right=0)
        eps=np.where(signed*side>0,widening,0.)
        wt=smooth((7.9+eps-d)/(7.9-4.9))
        # Only widen for this lay-by. Verify no extra fill outside the dry support later.
        active=eps>0
        h[active]=h[active]*(1-wt[active])+desired[active]*wt[active]
    # Rounded end pockets, not automatic vehicle-turn acceptance. Both remain on dry land.
    pockets=[("paddock-turnout",Point(*q[0]).buffer(5.8)),("bayview-turnout",Point(*q[-1]).buffer(6.0))]
    for name,poly in pockets:
        assert footprint.covers(poly.buffer(1.0)) and poly.distance(rline)>4.0
        c=np.array(poly.centroid.coords[0]);dd=np.linalg.norm(v-c,axis=1)
        zc=z[0] if name=="paddock-turnout" else z[-1]
        w=smooth((7.2-dd)/1.4)
        h=h*(1-w)+zc*w
    # Union the road socket and local through road; round inside corners into one T junction.
    access=LineString([(-20*T+59.5*R),socket])
    road=st.buffer(half,cap_style=2,join_style=1)
    junc0=unary_union([road,access.buffer(half,cap_style=2,join_style=1)])
    junc=junc0.buffer(2.25,join_style=1).buffer(-2.25,join_style=1)
    pavement=unary_union([junc]+[p for _,p in pads+pockets])
    assert pavement.is_valid and pavement.geom_type=="Polygon"
    assert footprint.covers(pavement.buffer(.20))
    assert pavement.covers(access.interpolate(.80,normalized=True)) and pavement.covers(Point(*socket))
    # Flatten a shared junction grade; do not override measured prior approach farther than the socket.
    jd=np.linalg.norm(v-socket,axis=1)
    w=smooth((7.-jd)/3.)*smooth(((v@R)-59.5)/3.)
    h=h*(1-w)+anchor*w
    # Gated gravel connector from the paved south turnaround to the race's first straight.
    # Join the direction of the race, before the first jump. Do not grade over the running ribbon.
    # The entry is one lane; control is a future gameplay gate, not a claimed working object.
    gidx=int(np.argmin(abs(rs-7.0))); gend=rq[gidx];gt=rd[gidx]/np.linalg.norm(rd[gidx])
    g0=q[0];g1=g0+np.array([8.,1.]);g2=gend-9.*gt
    def bez(t):
        t=np.asarray(t)[:,None];return (1-t)**3*g0+3*(1-t)**2*t*g1+3*(1-t)*t*t*g2+t**3*gend
    gs,gu,gq=resample(bez,0,1,.25);gline=LineString(gq)
    assert footprint.covers(gline.buffer(4.5))
    gz=z[0]+(rz[gidx]-z[0])*smooth(gs/gs[-1])
    gd,gi=cKDTree(gq).query(v)
    # Prioritize the existing race and paved turnaround where routes overlap.
    gw=smooth((4.5-gd)/2.25)*smooth((dist-2.9)/2.5)*smooth((np.linalg.norm(v-g0,axis=1)-5.8)/2.5)
    h=h*(1-gw)+gz[gi]*gw
    gravel=gline.buffer(2.0,cap_style=2,join_style=1).difference(pavement)
    assert gravel.is_valid and footprint.covers(gravel)
    # Keep previous highway/bikeway and already approved access approach unchanged.
    protected=((v@T>=-112)&(v@T<=67)&(abs(v@R)<=17.))|((abs(v@T+20.)<4.2)&((v@R)<=59.5)&((v@R)>=17.))
    h[protected]=old[protected]
    # Every value is a single shared native vertex; the 10m tile footprint has not changed.
    h=h.astype(np.float32);outv={key:float(hi) for key,hi in zip(keys,h)}
    assert np.array_equal(h[protected],old[protected].astype(np.float32))
    assert np.all(np.isfinite(h)) and np.min(h)>.5 and np.max(h)<8.
    def grade(s,values):return np.diff(values)/np.diff(s)
    metrics=[]
    for name,offset in [("southbound",-.8*half),("centerline",0.),("northbound",.8*half)]:
        vq=q+left*offset;yy=sample(vq,outv);gg=np.diff(yy)/np.linalg.norm(np.diff(vq,axis=0),axis=1)
        metrics.append({"route":"frontage-"+name,"max_grade_pct":float(100*np.max(abs(gg))),"samples":len(yy)})
    for name,offset in [("outer",-3.),("middle",0.),("inner",3.)]:
        vq=rq+rl*offset;yy=sample(vq,outv)
        metrics.append({"route":"baja-"+name,"max_grade_pct":float(100*np.max(abs(np.diff(yy)/np.linalg.norm(np.diff(vq,axis=0),axis=1)))),"samples":len(yy)})
    # Sample junction continuity along existing access center and each lane.
    js=np.linspace(55.,63.,33)
    for off in [-2.3,0.,2.3]:
        qq=(-20.+off)*T+js[:,None]*R
        yy=sample(qq,outv)
        metrics.append({"route":f"junction-access-{off:+.1f}","max_grade_pct":float(100*np.max(abs(grade(js,yy)))),"samples":len(yy)})
    gy=sample(gq,outv)
    metrics.append({"route":"paddock-gravel-merge","max_grade_pct":float(100*np.max(abs(grade(gs,gy)))),"samples":len(gy)})
    # Exclude jumps from ordinary street comfort requirements.
    assert max(x["max_grade_pct"] for x in metrics if x["route"].startswith("frontage"))<5.
    assert max(x["max_grade_pct"] for x in metrics if x["route"].startswith("junction"))<8.
    assert metrics[-1]["max_grade_pct"]<9.
    # Seam is checked by reading each shared changed height through the existing cell inventory.
    changes=[[int(e),int(n),outv[(e,n)]] for e,n in keys if outv[(e,n)]!=els[(e,n)]]
    # Rendering plan as separate polygon ribbons, no duplicate collider. Sidwalks cut back at junctions/parking.
    sidewalks=st.buffer(half+walk,cap_style=2,join_style=1).difference(pavement)
    if walks:sidewalks=unary_union([sidewalks]+walks).difference(pavement)
    # Sample center and edge marks conform to exact native mesh. Paint should be decor only.
    ribbons=[]
    for name,off in [("center",0.),("left-edge",half-.13),("right-edge",-half+.13)]:
        a=q+left*off;yy=sample(a,outv);coords=np.c_[a,yy+.015]
        keep=(abs(ss-sock_s)>7.0) if name in ("center","left-edge") else np.ones(len(ss),dtype=bool)
        indices=np.flatnonzero(keep)
        segments=[coords[g].tolist() for g in np.split(indices,np.flatnonzero(np.diff(indices)>1)+1) if len(g)>=2]
        ribbons.append({"id":name,"position_xy_y":coords.tolist(),"draw_segments":segments})
    result={"schema":"avensky-private-alpha-local-draft-v2","map_id":p["map_id"],"state":"AUTHORED_GEOMETRY_NOT_INSTALLED",
      "baseline_sha256":BASE,"frame":p["terrain_frame"],"local_preview_origin_e_n":[E,N],
      "protected_previous_road_and_bike":True,"street":{"id":"strand-local-frontage-v2","station_m":ss.tolist(),"xy":q.tolist(),"design_y":z.tolist(),"native_y":sample(q,outv).tolist(),
      "width_m":6.4,"lane_width_m":3.2,"sidewalk_each_m":1.5,"crossfall":.014,"junction_station_m":sock_s,
      "pavement_polygons":geo(pavement),"sidewalk_polygons":geo(sidewalks),"parking":[{"id":name,"polygons":geo(poly)} for name,poly in pads],
      "turnouts":[{"id":name,"polygons":geo(poly)} for name,poly in pockets],"stalls":park_markings,"marking_traces":ribbons,
      "min_horizontal_radius_m":float(1/max(abs(k))),"length_m":float(ss[-1]),"min_dry_edge_m":float(min(footprint.boundary.distance(Point(*pt)) for pt in q)),
      "min_race_center_separation_m":float(st.distance(rline)),"max_design_vertical_grade_pct":float(max(abs(grade(ss,z)))*100)},
      "race":{"id":"strand-baja-01","station_m":rs.tolist(),"xy":rq.tolist(),"design_y":rz.tolist(),"native_y":sample(rq,outv).tolist(),"width_m":7.,"length_m":float(rs[-1]),
      "min_horizontal_radius_m":float(1/max(abs(rk))),"jumps_m":[1.85,1.20,.43],"min_dry_edge_m":float(min(footprint.boundary.distance(Point(*pt)) for pt in rq))},
      "gravel_entry":{"id":"strand-baja-gated-merge","station_m":gs.tolist(),"xy":gq.tolist(),"native_y":gy.tolist(),"width_m":4.,"gate_station_m":8.,"polygons":geo(gravel),"length_m":float(gs[-1]),"merge_race_station_m":float(rs[gidx])},
      "terrain":{"changed_shared_native_vertices_e_n_y":changes,"dry_window_count":len(p["cells"]),"max_abs_cut_fill_m":float(np.max(abs(h-old))),"changed_count":len(changes),"water_footprint_unchanged":True},
      "validation":metrics,"constraints":{"strand_at_grade":True,"only_immediate_side_streets":True,"no_water_or_world_id_change":True,"road_surface_and_paint_are_not_a_second_collider":True}}
    Path(output).write_text(json.dumps(result,separators=(",",":")))
    print(json.dumps({"street":{k:result["street"][k] for k in ["length_m","min_horizontal_radius_m","min_dry_edge_m","min_race_center_separation_m","max_design_vertical_grade_pct"]},
                      "race":{k:result["race"][k] for k in ["length_m","min_horizontal_radius_m","min_dry_edge_m"]},"parking_stalls":len(park_markings),"changed_vertices":len(changes),"validation":metrics},indent=2))
if __name__=="__main__":
    a=argparse.ArgumentParser();a.add_argument("source");a.add_argument("output");args=a.parse_args();main(args.source,args.output)
