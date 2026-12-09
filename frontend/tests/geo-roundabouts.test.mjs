import test from "node:test";
import assert from "node:assert/strict";
import RAPIER from "@dimforge/rapier3d-compat";
import { emptyLayout, layoutJSON, makePieceObject, parseLayoutText } from "../src/worldBuilder/document/layoutDocument.ts";
import { terrainIndices } from "../src/worldBuilder/document/terrainGrid.ts";
import { circleKits, fourArmRoundabout } from "../src/worldBuilder/generation/roundabouts.ts";
import { placeSceneKit } from "../src/worldBuilder/generation/sceneKits.ts";
import { roadProfile } from "../src/worldBuilder/roads/roadProfiles.ts";
import { controlledApproach, controlFaces, streetControls } from "../src/worldBuilder/roads/streetControls.ts";
import { buildDrivingMap } from "../src/navigation/lanes/drivingLanes.ts";
import { lanePath } from "../src/navigation/lanes/laneRoute.ts";
import { makeWorld } from "./fixtures/threeCityCollisionWorld.mjs";

await RAPIER.init();
const origin=[145,8,-63];
const radius=p=>Math.hypot(p.x-origin[0],p.z-origin[2]);
const place=id=>parseLayoutText(layoutJSON(placeSceneKit(emptyLayout("circles"),id,null,origin,37).layout));

for(const {id,lanes:n} of circleKits) {
  test(id+" preserves counterclockwise lanes, priority and every exit after rotation and save",()=>{
    const layout=place(id), graph=buildDrivingMap(layout.objects);
    const names=new Map(layout.objects.map(o=>[o.id,o.name]));
    const rings=graph.lanes.filter(l=>names.get(l.road).startsWith("Circulating lane"));
    assert.equal(new Set(rings.map(l=>l.road)).size,n);
    for(const l of rings) {
      const a=graph.junctions[l.from], b=graph.junctions[l.to];
      assert.ok((a.x-origin[0])*(b.z-origin[2])-(a.z-origin[2])*(b.x-origin[0])<0);
      assert.ok(l.next.some(k=>graph.lanes[k].road===l.road));
    }
    const merges=graph.lanes.filter(l=>l.yieldTo);
    assert.equal(merges.length,4*n);
    for(const l of merges) {
      assert.equal(l.yieldTo.length,1);
      assert.ok(rings.includes(graph.lanes[l.yieldTo[0]]));
    }
    const arms=graph.lanes.filter(l=>names.get(l.road)==="Roundabout approach");
    assert.equal(arms.length,n*8);
    const incoming=arms.filter(l=>radius(l.start)>radius(l.end));
    const outgoing=arms.filter(l=>radius(l.start)<radius(l.end));
    assert.equal(incoming.length,4*n);
    for(const l of incoming) {
      const reachable=outgoing.filter(goal=>lanePath(graph,
        {lane:graph.lanes.indexOf(l),t:.5},{lane:graph.lanes.indexOf(goal),t:.5}));
      assert.equal(new Set(reachable.map(g=>g.road)).size,4);
    }
    for(const {terrain,name} of layout.objects.filter(o=>o.terrain)) {
      const indices=terrainIndices(terrain);
      for(let i=0;i<indices.length;i+=3) {
        const [a,b,c]=indices.slice(i,i+3).map(j=>terrain.points[j]);
        assert.ok((b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2])>0,name+" faces up");
      }
    }
    const world=makeWorld(layout);
    try {
      for(const l of graph.lanes) {
        const {start:a,end:b}=l, dx=b.x-a.x, dz=b.z-a.z, len=Math.hypot(dx,dz);
        for(const off of [-.85,.85]) for(const t of [0,.5,1]) {
          const at={x:a.x+t*dx-dz*off/len,y:origin[1]+1,z:a.z+t*dz+dx*off/len};
          const hit=world.castRayAndGetNormal(new RAPIER.Ray(at,{x:0,y:-1,z:0}),1.08,true);
          assert.ok(hit?.normal.y>.98 && Math.abs(hit.toi-1)<.055, l.road+" "+names.get(l.road)+" "+t);
        }
      }
    } finally {world.free();}
  });

  test(id+" snaps to a matching street and rejects mismatched lane counts",()=>{
    const socketDistance=4+8*n+3.65*n+19+36;
    for(const lanes of [2,4,6]){
      const profile=roadProfile("section-street-"+lanes);
      const road=makePieceObject(profile.piece,"existing","Existing",[0,0,0],0);
      const z=socketDistance+18;
      const placed=placeSceneKit({...emptyLayout("snap"),objects:[road]},id,null,[1,.55,z+.25],1,3);
      if (lanes!==n*2) {assert.equal(placed.origin[0],1);continue;}
      assert.ok(Math.hypot(placed.origin[0],placed.origin[1]-profile.pavement,placed.origin[2]-z)<.01);
      const inside=[0,.55,z-36];
      const skipped=placeSceneKit({...emptyLayout("fork"),objects:[road]},id,null,inside,0,3);
      assert.deepEqual(skipped.origin,inside,"do not snap the internal fork to a second street");
      const graph=buildDrivingMap(placed.layout.objects);
      const inbound=graph.lanes.filter(l=>l.road==="existing" && l.start.z<l.end.z);
      assert.equal(inbound.length,n);
      assert.ok(inbound.every(l=>l.next.some(i=>graph.lanes[i].road!=="existing")));
    }
  });
}

test("three-lane metering holds cross traffic through amber and clearance, then releases to yield",()=>{
  assert.throws(()=>fourArmRoundabout(4));
  assert.throws(()=>fourArmRoundabout(5));
  for(const {id,lanes} of circleKits) {
    const {objects}=place(id), controls=objects.flatMap(streetControls);
    assert.equal(controls.filter(h=>h.rule==="yield").length,4);
    const meters=controls.filter(h=>h.rule==="signal");
    assert.equal(meters.length,lanes===3?4:0);
    if(lanes!==3) continue;
    assert.equal(objects.flatMap(o=>controlFaces(o,true)).filter(h=>h.rule==="signal").length,12);
    assert.equal(meters.filter(m=>m.group===0).length,2);
    for(const m of meters){
      const [x,y,z]=m.stopLine, [dx,dz]=m.inbound;
      const opposite=meters.find(o=>o.inbound[0]*dx+o.inbound[1]*dz<-.99);
      assert.equal(opposite.group,m.group);
      for(const lane of [-1,0,1]) {
        const at=[x-6*dx-lane*m.pitch*dz,y,z-6*dz+lane*m.pitch*dx];
        for(const [time,expected] of [[0,"green"],[22,"amber"],[26,"red"],[28,"red"],[55,"red"]]) {
          const hit=controlledApproach(controls,at,m.inbound,time+28*m.group);
          assert.equal(hit?.control,m);
          assert.equal(hit.indication,expected);
        }
      }
      assert.equal(controlledApproach(controls,[x+4*dx,y,z+4*dz],m.inbound,0)?.indication,"yield");
    }
  }
});
