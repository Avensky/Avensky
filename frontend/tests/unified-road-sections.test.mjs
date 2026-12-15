import {authoredSurfaceHeight} from "../src/worldBuilder/generation/authoredSurfaceHeight.ts";
import test from "node:test";
import assert from "node:assert/strict";
import RAPIER from "@dimforge/rapier3d-compat";
import {makeWorld} from "./fixtures/threeCityCollisionWorld.mjs";
import {cityRoadPaint} from "../src/worldBuilder/scene/cityRoadPaint.ts";
import {laneCenters,regionalSection} from "../src/worldBuilder/roads/regionalSections.ts";
import {drivingCorridors} from "../src/navigation/lanes/drivingLanes.ts";
import {liveDrivingMap,parkingBays} from "../src/navigation/lanes/liveDrivingMap.ts";
import {excavationRun} from "../src/worldBuilder/generation/excavationProfile.ts";
import doc from "../../avenlab-server/src/assets/blocks/binational_practice_colliders.json" with {type:"json"};
import graph from "../../avenlab-server/src/assets/navigation/binational_practice.json" with {type:"json"};

const {objects}=doc.authored_layout;
const near=(a,b,eps=.002)=>assert.ok(Math.abs(a-b)<eps,a+" vs "+b);
const road=id=>objects.find(o=>o.id===id);
// South Bay replaces section2 with divided carriageways; the retained section3
// continues to exercise the original six-lane regional profile and shoulders.
const routes=["bi-i5-3-0","bi-sr905-0","bi-internacional-deck-0","bi-aeropuerto-deck-0","bi-soler-tunnel-0","bi-1d-rosarito-0"];
const mean=(p,q)=>p.map((n,i)=>(n+q[i])/2);
const project=(o,p)=>p.map((v,k)=>v*o.size[k]+o.position[k]);

test("every regional through lane has its own GPS path inside the solid shoulder lines",()=>{
  for(const id of routes){
    const o=road(id), section=regionalSection(id), centers=laneCenters(section);
    assert.equal(section.lanes,id.includes("i5-")?6:4,id);
    near(section.shoulder,3.35);
    const runs=drivingCorridors(o);
    const lanes=graph.lanes.filter(l=>l.road===id);
    assert.equal(lanes.length,runs.length*section.lanes,id);
    for(const run of runs){
      const {a,b}=run, dx=b.x-a.x,dz=b.z-a.z;
      const matching=lanes.filter(l=>{
        const start=graph.junctions[l.from],end=graph.junctions[l.to];
        return Math.hypot(start.x-a.x,start.z-a.z)<.02&&Math.hypot(end.x-b.x,end.z-b.z)<.02;
      });
      assert.equal(matching.length,centers.length,id);
      for(const [i,lane] of matching.entries()){
        const shift=((lane.start.z-a.z)*dx-(lane.start.x-a.x)*dz)/Math.hypot(dx,dz);
        near(shift,centers[i],.015);
        assert.ok(shift+.9<section.width/2-section.shoulder);
      }
    }
  }
});

test("the dash phase follows station across independently streamed I-5 panels",()=>{
  const key="bi-i5-3-", section=regionalSection(key+"1");
  assert.ok(section.station>300);
  // Shift the entire panel up by 5m and verify that no stripe uses cached world heights.
  const panel=road(key+"1"), shifted={...panel,position:panel.position.map((v,i)=>i===1?v+5:v)};
  const original=cityRoadPaint([panel]), moved=cityRoadPaint([shifted]);
  for(const color of ["yellow","white"]){
    assert.ok(original[color].length>18);
    assert.equal(original[color].length,moved[color].length);
    original[color].forEach((v,i)=>near(moved[color][i],v+(i%3===1?5:0),1e-6));
  }
  const sample=(id,x)=>{
    const o=road(id), r=regionalSection(id), {white}=cityRoadPaint([o]);
    const pts=o.terrain.points.map(p=>project(o,p));
    const a=mean(pts[0],pts[1]), b=mean(pts[2],pts[3]), d=Math.hypot(b[0]-a[0],b[2]-a[2]);
    const lateral=(i)=>((white[i+2]-a[2])*(b[0]-a[0])-(white[i]-a[0])*(b[2]-a[2]))/d;
    const along=i=>((white[i]-a[0])*(b[0]-a[0])+(white[i+2]-a[2])*(b[2]-a[2]))/d;
    const result=new Set();
    for(let i=0;i<white.length;i+=9){
      const distances=[i,i+3,i+6].map(along);
      if(Math.min(...distances)<=x && Math.max(...distances)>=x){
        const offset=lateral(i), k=[-11.75,-8.1,-4.45,4.45,8.1,11.75].find(v=>Math.abs(v-offset)<.09);
        assert.ok(k,offset);result.add(k);
      };
    }
    assert.deepEqual([...result].sort((a,b)=>a-b),((r.station+x)%14<4?[-11.75,-8.1,-4.45,4.45,8.1,11.75]:[-11.75,11.75]));
  };
  const next=14-section.station%14;
  sample(key+"1",next+2);
  sample(key+"1",next+9);
});

test("freeway, tunnel and viaduct shoulders support a stopped car on both edges",async t=>{
  await RAPIER.init();
  const world=makeWorld(doc.authored_layout);
  let samples=0;
  try{
    for(const id of routes){
      const {shoulder,width}=regionalSection(id);
      const o=road(id), points=o.terrain.points.map(p=>project(o,p));
      for(let i=0;i+3<points.length;i+=2){
        const [a,b,c,d]=points.slice(i,i+4);
        for(const side of [-1,1])for(const tire of [-.85,.85]){
          const f=.5+side*(width/2-shoulder/2+tire)/width;
          const [x,y,z]=a.map((v,k)=>f<.5?v+.5*(c[k]-v)+f*(b[k]-v):d[k]+.5*(b[k]-d[k])+(1-f)*(c[k]-d[k]));
          const hit=world.castRayAndGetNormal(new RAPIER.Ray({x,y:y+1.8,z},{x:0,y:-1,z:0}),2,true);
          assert.ok(hit?.normal.y>.85 && hit.collider.parent().userData.terrain?.traffic,id+" row "+i+" "+hit?.collider.parent().userData.id);
          near(hit.toi,1.8,.025);
          samples++;
        }
      }
    }
    t.diagnostic(samples+" shoulder wheel probes");
  }finally{world.free();}
});

test("curb approaches descend to the crossing grade and parallel bays leave room for passing cars",async()=>{
  await RAPIER.init();
  const world=makeWorld(doc.authored_layout);
  try{
    const walks=objects.filter(o=>o.piece==="sidewalk" && o.id.includes("-walk-")&&o.id.startsWith("bin-"));
    assert.equal(walks.length,28);
    for(const walk of walks){
      const id=walk.id.split("-walk-")[0], {a,b}=excavationRun(road(id));
      const len=Math.hypot(b[0]-a[0],b[2]-a[2]);
      const ramp=[[0,.15]];
      for(const end of [-1,1]){
        const part=walk.parts[0], run=walk.size[0];
        const limit=run*(.5-end*part.position[0]-part.size[0]/2);
        const grid=walk.parts.some(p=>p.solid && Math.sign(p.position[0])===end && Math.abs(p.size[0]*run-2)<.001);
        const samples=grid?[[2.875,.081],[4.6,.012],[(5.6+limit)/2,.081],[7.5,.15]]
          :[[1.65,.012],[(2.85+limit)/2,.081],[5,.15]];
        for(const [dist,h] of samples)
          ramp.push([end*(run/2-dist),h]);
      }
      for(const [s,height] of ramp){
        const x=walk.position[0]+(b[0]-a[0])*s/len,z=walk.position[2]+(b[2]-a[2])*s/len;
        const y=authoredSurfaceHeight([road(id)],(a[0]+b[0])/2+(b[0]-a[0])*s/len,(a[2]+b[2])/2+(b[2]-a[2])*s/len);
        const hit=world.castRay(new RAPIER.Ray({x,y:y+.55,z},{x:0,y:-1,z:0}),1,true,undefined,undefined,undefined,undefined,c=>c.parent().userData.id===walk.id);
        assert.ok(hit,walk.id);
        near(authoredSurfaceHeight([walk],x,z)-y,height,.0001);
        near(.55-hit.toi,height,s===0 ? .005 : .002);
        if(height===.012)near(authoredSurfaceHeight(walks,x,z)-y,height,.0001);
      }
    }
    const bays=parkingBays(liveDrivingMap(doc,"",0,0)).filter(o=>o.id.startsWith("curb-park-"));
    assert.equal(bays.length,20);
    for(const bay of bays){
      const id=bay.id.slice("curb-park-".length,-4);
      assert.ok(["bin-mid-city-0","bin-ib-palm-3"].includes(id));
      assert.equal(bay.solid,false);
      const [corridor]=drivingCorridors(road(id));
      assert.ok(corridor.width>=6);
      const [x,y,z]=bay.position;
      const [a,b]=[corridor.a,corridor.b];
      for(const p of [a,b])assert.ok(Math.hypot(x-p.x,z-p.z)>12+bay.size[2]/2);
      const hit=world.castRay(new RAPIER.Ray({x,y:y+.4,z},{x:0,y:-1,z:0}),1,true);
      assert.equal(hit?.collider.parent().userData.id,id);
      near(hit.toi,.403);
      for(const l of graph.lanes.filter(l=>l.road===id))assert.ok(Math.abs(l.start.z-z)>bay.size[0]/2+1);
    }
  }finally{world.free();}
});
