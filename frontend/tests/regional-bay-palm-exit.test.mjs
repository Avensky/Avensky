import test from "node:test";
import assert from "node:assert/strict";
import { buildPalmExit, palmExitDefaults, palmExitCaption } from "../src/worldBuilder/roads/palmExit.ts";
import { buildDrivingMap } from "../src/navigation/lanes/drivingLanes.ts";
import { checkLiveDistrict } from "../src/worldBuilder/generation/liveDistrict.ts";
import { prepareRoad } from "../src/world/regionalRoadPreparation.ts";

const draft=buildPalmExit();
test("Exit 5A fits one 1:1 editor update and keeps two directed lane chains clear",()=>{
  const {layout,sector,paths}=draft;
  assert.equal(layout.map_id,"binational_practice");
  console.log("Exit 5A editor",checkLiveDistrict(layout,palmExitCaption));
  const graph=buildDrivingMap(layout.objects);
  assert.deepEqual(sector.inventory.map(s=>s.lanes.length),[5,3,3,2,3,2]);
  assert.deepEqual(layout.spawns.map(s=>s.position),[paths[1].points[1],paths[0].points[1]]);
  for(const {lanes,points} of paths) {
    const first=graph.lanes.find(l=>l.road===lanes[0]);
    assert.ok(first);
    const seen=new Set([first]);
    for(const current of seen) for(const next of current.next) seen.add(graph.lanes[next]);
    assert.deepEqual([...new Set(Array.from(seen,l=>l.road))],lanes);
    assert.equal(seen.size,points.length-1);
    assert.ok(points[1][2]>points[0][2]);
    assert.ok(points.at(-1)[0]<points.at(-2)[0]);
  }
  assert.ok(paths[1].points.at(-1)[2]<paths[0].points.at(-1)[2]);
  assert.ok(paths[1].metres<paths[0].metres);
  for(const l of graph.lanes.filter(l=>l.road.startsWith("p5-main")||l.road.startsWith("p5-under")))
    for(const n of l.next) assert.match(graph.lanes[n].road,/^p5-(main|under)-lane/);
  assert.ok(!graph.lanes.some(l=>l.road.includes("bike")));
  const layers=prepareRoad({id:1,surface:sector.surface,paint:sector.paint});
  try {
    assert.deepEqual(layers.map(l=>l.layer),[1,2,3,4]);
    assert.deepEqual([...layers[1].geometry.index.array],sector.roadTriangles.indices);
  } finally { for(const l of layers)l.geometry.dispose(); }
});

// Geometric support only. Sample a rigid four-wheel footprint at half-metre
// intervals over road triangles, excluding paint, the verge and the GPS line.
function pavement({positions:p,indices}) {
  const triangles=[];
  for(let i=0;i<indices.length;i+=3) {
    const a=indices[i]*3,b=indices[i+1]*3,c=indices[i+2]*3;
    const ax=p[b]-p[a],az=p[b+2]-p[a+2],bx=p[c]-p[a],bz=p[c+2]-p[a+2];
    const det=ax*bz-bx*az;
    assert.ok(Math.abs(det)>1e-9);
    triangles.push({a,b,c,ax,az,bx,bz,det,lo:Math.min(p[a+2],p[b+2],p[c+2]),hi:Math.max(p[a+2],p[b+2],p[c+2])});
  }
  return (x,z)=>{
    let y=-Infinity;
    for(const t of triangles) {
      if(z<t.lo-.001||z>t.hi+.001)continue;
      const {a,b,c,ax,az,bx,bz,det}=t;
      const dx=x-p[a],dz=z-p[a+2];
      const u=(dx*bz-dz*bx)/det,v=(ax*dz-az*dx)/det;
      if(u>=-1e-5&&v>=-1e-5&&u+v<=1.00001)
        y=Math.max(y,p[a+1]+u*(p[b+1]-p[a+1])+v*(p[c+1]-p[a+1]));
    }
    return y;
  };
}

test("both right turns keep four wheel probes on the matching pavement level",()=>{
  const yAt=pavement(draft.sector.roadTriangles);
  for(const {name,points,metres,maxGrade} of draft.paths) {
    assert.ok(maxGrade<.06 && metres>800 && metres<1100);
    let probes=0;
    for(let i=1;i<points.length;i++) {
      const [x,y,z]=points[i-1], [u,h,v]=points[i], d=Math.hypot(u-x,v-z);
      const dx=(u-x)/d,dz=(v-z)/d;
      for(let s=0;s<d;s+=.5) {
        if((i===1&&s<1.3)||(i===points.length-1&&s>d-1.3))continue;
        for(const f of [-1.285,1.285]) for(const w of [-.78,.78]) {
          const top=yAt(x+dx*(s+f)-dz*w,z+dz*(s+f)+dx*w);
          assert.ok(Math.abs(top-y-(h-y)*s/d)<.12,name+" segment "+i+" at "+s+" m found "+top);
          probes++;
        }
      }
    }
    console.log({name,metres,maxGrade,probes});
    assert.ok(probes>6000);
  }
});

test("editable rise and radius retain both turns and swap the driver start",()=>{
  for(const [radius,rise] of [[24,11.5],[36,9]]) {
    const {layout,paths}=buildPalmExit({radius,rise,outside:false});
    checkLiveDistrict(layout,palmExitCaption);
    assert.deepEqual(layout.spawns[0].position,paths[0].points[1]);
    assert.ok(paths.every(p=>p.maxGrade<.06));
  }
  for(const radius of [23,37,NaN])assert.throws(()=>buildPalmExit({...palmExitDefaults,radius}),/radius/);
});
