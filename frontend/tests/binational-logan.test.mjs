import {withSweetwaterGirders} from '../src/worldBuilder/generation/sweetwaterGirders.mjs';
import test from "node:test";
import assert from "node:assert/strict";
import map from "../../avenlab-server/src/assets/blocks/binational_practice_colliders.json" with {type:"json"};
import fixtures from "../../avenlab-server/src/assets/barrio-fixtures.json" with {type:"json"};
import { barrioLogan, at, deck } from "../../scripts/barrio-logan.mjs";
import { parseLayout, layoutShapeCount, layoutShapeLimit } from "../src/worldBuilder/document/layoutDocument.ts";
import { railObjects } from "../src/worldBuilder/fences/railRuns.ts";

const doc = map.authored_layout;
const pieces = doc.objects.filter(o=>o.id.startsWith("logan-court-"));
const byId = id=>pieces.find(o=>o.id==="logan-court-"+id);
test("Logan Court adds a single dry block to the existing region and keeps all six catalog shells", () => {
  const template = barrioLogan();
  for(const o of template) {
    for(const key of ["position","size"]) o[key]=o[key].map(n=>+n.toFixed(5));
    o.yaw=+o.yaw.toFixed(6);
  }
  assert.deepEqual(pieces,template);
  assert.equal(new Set(pieces.map(o=>o.id)).size,pieces.length);
  assert.equal(pieces.filter(o=>o.model).length,6);
  for(const id of ["pool","fitness","rack-west","rack-east","grill","table","bench-west","bench-east"])
    assert.ok(byId(id)?.solid && byId(id).parts.length>0,id);
  assert.doesNotThrow(()=>parseLayout(doc));
  // The separate tornado rehearsal still fits on the same copy.
  assert.ok(layoutShapeCount(doc.objects)+3+7<=layoutShapeLimit(doc));
  const base=byId("deck");
  assert.equal(base.size[0],72);
  assert.ok(Math.abs(base.position[1]+base.size[1]-deck)<.0001);
  const shells=pieces.filter(o=>o.model);
  const a=base.yaw*Math.PI/180;
  const local=o=>[(o.position[0]-base.position[0])*Math.cos(a)-(o.position[2]-base.position[2])*Math.sin(a),
    (o.position[0]-base.position[0])*Math.sin(a)+(o.position[2]-base.position[2])*Math.cos(a)];
  for(const o of shells) {
    const [u,v]=local(o);
    assert.ok(Math.abs(u)+o.size[0]/2<36 && Math.abs(v)+o.size[2]/2<24);
    for(const b of shells)if(o!==b){
      const [x,z]=local(b);
      assert.ok(Math.abs(x-u)>(b.size[0]+o.size[0])/2 || Math.abs(z-v)>(b.size[2]+o.size[2])/2);
    }
  }
  const road=doc.objects.find(o=>o.id==="bin-city-logan-west"),apron=byId("walk-in");
  for(const [x,y] of apron.terrain.points.slice(0,2)){
    const grade=road.position[1]+road.size[1]*(road.parts[0].position[1]+road.parts[0].size[1]/2+
      (road.parts[0].rise??0)*(6*x/road.size[0]-road.parts[0].position[0])/road.parts[0].size[0]);
    assert.ok(Math.abs(grade-(apron.position[1]+apron.size[1]*y))<.001);
  }
});
test("Logan wind eligibility contains exactly 12 independent parking strip objects",()=>{
  const expanded=railObjects(pieces);
  for(const kind of ["bin","bag","rail","mail"])assert.equal(fixtures.filter(f=>f.kind===kind).length,3);
  assert.equal(new Set(fixtures.map(f=>f.id)).size,12);
  for(const f of fixtures){
    const o=expanded.find(o=>o.id===f.id);
    assert.ok(o?.solid && !o.model && !o.vehicle);
    assert.ok(at(f.u,f.v).every((n,i)=>Math.abs(n-o.position[i])<.0001));
    assert.ok(f.v-2.2>24 && f.v+2.2<29.5 && f.u-2>3);
    assert.ok(!expanded.some(q=>q.id.startsWith("@"+f.id+":")));
  }
  for(const o of pieces.filter(o=>o.piece==="wall"))assert.ok(!o.destruction?.enabled && o.solid);
});

import { centralDistricts, cityStreets } from "../../scripts/central-san-diego.mjs";
import { excavationRun } from "../src/worldBuilder/generation/excavationProfile.ts";
import { landSurvey } from "../src/worldBuilder/generation/landSurvey.ts";
import { liveDrivingMap } from "../src/navigation/lanes/liveDrivingMap.ts";
import { drivingDirections } from "../src/navigation/lanes/drivingDirections.ts";
import { districtPlaces } from "../src/navigation/lanes/districtPlaces.ts";
import { crossesLoganGate, onLoganCourse, nearLoganStart, lapGates, lapStreets } from "../src/game/hub/loganLap.ts";

test("the combined source retains all storefronts, parks, breakaways and navigation",()=>{
  const generated=centralDistricts();
  const ids=new Map(doc.objects.map(o=>[o.id,o]));
  for(const o of generated){
    o.yaw=+o.yaw.toFixed(6);
    for(const key of ["position","size"])o[key]=o[key].map(x=>+x.toFixed(5));
    assert.deepEqual(ids.get(o.id),o,o.id);
  }
  const props=generated.filter(o=>o.id.startsWith("sd-core-break-"));
  assert.equal(props.length,17);
  assert.ok(props.every(o=>o.solid&&o.destruction?.enabled));
  assert.equal(generated.filter(o=>o.model).length,45);
  assert.equal(generated.filter(o=>o.piece.startsWith("stage-tree-")||o.piece==="coastal-feather-palm").length,126);
  const graph=liveDrivingMap({...map,chunks:[]},"",0,0);
  const streets=graph.lanes.filter(l=>l.road.startsWith("bin-city-"));
  assert.equal(streets.length,68);
  for(const l of streets){
    const exits=graph.lanes.filter(t=>t.from===l.to && t.to!==l.from);
    assert.ok(exits.length,l.road+" dead end");
    assert.deepEqual(l.next.map(i=>graph.lanes[i].road),exits.map(t=>t.road),l.road+" missing turn");
  }
  const places=districtPlaces(graph);
  const origin=places.find(o=>o.placeId==="bin-gps-downtown-san-diego");
  assert.ok(origin);
  for(const name of ["logan-heights","east-village","little-italy","balboa-park","animal-park","hillcrest","airport-view","logan-circuit"]){
    const stop=places.find(p=>p.placeId==="bin-gps-"+name);
    assert.ok(stop,name);
    assert.ok(drivingDirections(graph,origin,undefined,stop)?.length,name+" outbound");
    assert.ok(drivingDirections(graph,stop,undefined,origin)?.length,name+" inbound");
  }
});

test("inland foundation, pavement and I-5 clearance use the installed terrain",t=>{
  const land=landSurvey(doc.objects.filter(o=>o.id.startsWith("binational-land-")));
  const elevated=landSurvey(doc.objects.filter(o=>o.id.startsWith("bi-i5-3-")));
  const court=byId("deck");
  const [cx,,cz]=court.position;
  const bounds=land.footprint(cx,cz,72,48,0);
  assert.ok(bounds.low>0 && bounds.high<deck,JSON.stringify(bounds));
  let separation=Infinity,overlap=0,minimum=Infinity,samples=0;
  for(const o of cityStreets()){
    const {a,b}=excavationRun(o);
    const length=Math.hypot(b[0]-a[0],b[2]-a[2]);
    for(let i=0;i<=Math.ceil(length);i++)for(let j=-6;j<=6;j++){
      const d=Math.min(i,length),f=d/length;
      const x=a[0]+(b[0]-a[0])*f-(b[2]-a[2])*j/length;
      const z=a[2]+(b[2]-a[2])*f+(b[0]-a[0])*j/length;
      const y=a[1]+(b[1]-a[1])*Math.max(0,Math.min(1,(d-6.4)/(length-12.8)));
      const terrain=land(x,z),roof=elevated(x,z);
      assert.ok(terrain!==undefined&&terrain<y-.3,o.id+" "+[x,y,z,terrain]);
      minimum=Math.min(minimum,y-terrain);samples++;
      if(roof!==undefined){separation=Math.min(separation,roof-y);overlap++;}
    }
  }
  assert.ok(overlap>0&&separation>5.5);
  t.diagnostic(JSON.stringify({samples,minimum,overlap,separation}));
});
test("Logan circuit has one painted start and eight directional checks, a clear line and no wrong-level crossings",()=>{
  assert.equal(lapGates.length,8);
  assert.ok(nearLoganStart([265,5.4,-15]));
  assert.equal(nearLoganStart([265,3.9,82]),false);
  assert.equal(onLoganCourse([318,4.5,33]),false);
  lapGates.forEach((g,i)=>{
    const road=doc.objects.find(o=>o.id===lapStreets[i]);
    assert.ok(road&&road.solid&&road.piece==="excavated-road");
    const {a,b}=excavationRun(road);
    assert.ok(Math.hypot(g.x-(a[0]+b[0])/2,g.y-(a[1]+b[1])/2,g.z-(a[2]+b[2])/2)<.001);
    const at=(u,v=2.5,h=1)=>[g.x+g.dx*u-g.dz*v,g.y+h,g.z+g.dz*u+g.dx*v];
    assert.equal(crossesLoganGate(at(-1),at(1),i),true);
    assert.equal(crossesLoganGate(at(1),at(-1),i),false);
    assert.equal(crossesLoganGate(at(-1,-2),at(1,-2),i),false);
    assert.equal(crossesLoganGate(at(-1,2,8),at(1,2,8),i),false);
  });
});

import { freewaySurfaceParts } from "../src/worldBuilder/generation/freewayPaint.ts";
import { createHash } from "node:crypto";
test("all 873 decorative ribs match the expanded Sweetwater bridge geometry, including rise",()=>{
  const rendered=withSweetwaterGirders(doc.objects);
  const spans=rendered.slice(doc.objects.length);
  assert.ok(spans.every(o=>o.id.startsWith("south-bay-river-girder-")&&!o.solid));
  assert.equal(withSweetwaterGirders(rendered),rendered,'Repeated expansion duplicated a rib');
  const section=doc.objects.find(o=>o.id===('south-bay-'+spans[0].id.slice('south-bay-river-girder-'.length,spans[0].id.lastIndexOf('-'))));
  assert.ok(section);
  assert.deepEqual(withSweetwaterGirders([section]).slice(1),spans.filter(a=>a.id.startsWith('south-bay-river-girder-'+section.id.slice(10)+'-')));
  assert.equal(spans.length,291);
  const expanded=spans.map(o=>{
    assert.equal(o.parts.length,1);
    const parts=freewaySurfaceParts(o);
    assert.equal(parts.length,4);
    assert.ok(parts.every(p=>!p.solid));
    for(const [i,z] of [-.39,0,.39].entries()){
      assert.deepEqual(parts[i+1],{...parts[0],position:[0,-.31,z],size:[1,.36,.085],color:"#a8a79f"});
    }
    assert.deepEqual(freewaySurfaceParts({...o,parts}),parts);
    return parts;
  });
  // The right fork spans the lower cycle path, leaving the new hill open.
  const fork=spans.filter(o=>o.id.includes("ramp-sr54-e-street-"));
  assert.ok(fork.some(o=>o.position[2]>1140&&o.position[2]<1158));
  assert.ok(!fork.some(o=>o.position[2]>1035&&o.position[2]<1109));
  // Full part arrays including the two-lane approach to the south bank.
  assert.equal(createHash("sha256").update(JSON.stringify(expanded)).digest("hex"),
    "882caae540fd39bd811cc8cbcd9c1e27c767e066e0813140653b2d42452a1b69");
});

import { authoredSurfaceHeight } from "../src/worldBuilder/generation/authoredSurfaceHeight.ts";
test("a car can round the four Logan bends in sequence without losing pavement",()=>{
  const surface=doc.objects.filter(o=>lapStreets.includes(o.id));
  const crossings=[];
  let previous;
  function sample(x,z,heading){
    const c=Math.cos(heading),s=Math.sin(heading);
    const height=(u,v)=>authoredSurfaceHeight(surface,x+u*c-v*s,z+u*s+v*c);
    for(const u of [-2.5,0,2.5])for(const v of [-1.05,0,1.05])
      assert.ok(Number.isFinite(height(u,v)),"pavement at "+[x,z,heading,u,v]);
    const point=[x,height(0,0)+.95,z];
    assert.ok(onLoganCourse(point));
    if(previous && crossesLoganGate(previous,point,crossings.length))
      crossings.push(crossings.length%lapGates.length);
    previous=point;
  }
  // Clockwise, 2.5 m inside each road centerline, 8 m corner radii.
  const z0=lapGates[0].z+2.5,z1=82.5;
  let x=265,z=z0;
  function straight(x1,z2,heading){
    const n=Math.ceil(Math.hypot(x1-x,z2-z)*5);
    for(let k=0;k<n;k++)sample(x+(x1-x)*k/n,z+(z2-z)*k/n,heading);
    x=x1;z=z2;
  }
  for(const [i,[cx,cz]] of [[400.5,z0+8],[400.5,z1-8],[235.5,z1-8],[235.5,z0+8]].entries()){
    const start=i*Math.PI/2;
    straight(cx+8*Math.sin(start),cz-8*Math.cos(start),start);
    for(let k=0;k<=64;k++){
      const a=start+k*Math.PI/128;
      x=cx+8*Math.sin(a);z=cz-8*Math.cos(a);
      sample(x,z,a);
    }
  }
  straight(274,z0,0);
  assert.deepEqual(crossings,[0,1,2,3,4,5,6,7,0]);
});
test("a closed I-5 underpass still leaves a legal route home by the park",()=>{
  const graph=liveDrivingMap(map,"bin-city-passage",0,0);
  assert.ok(!graph.lanes.some(l=>l.road==="bin-city-passage"));
  const lookup=id=>districtPlaces(graph).find(p=>p.placeId==="bin-gps-"+id);
  const court=lookup("logan-heights"),downtown=lookup("downtown-san-diego");
  for(const [from,to] of [[court,downtown],[downtown,court]]){
    const route=drivingDirections(graph,from,undefined,to);
    assert.ok(route?.some(p=>p.z<-145),"route uses the Balboa promenade");
  }
});
