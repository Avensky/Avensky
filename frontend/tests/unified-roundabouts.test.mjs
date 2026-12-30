import { gridDetails } from "../src/worldBuilder/scene/gridDetailGeometry.ts";
import test from "node:test";
import assert from "node:assert/strict";
import RAPIER from "@dimforge/rapier3d-compat";
import { degrees, emptyLayout, layoutJSON, makePieceObject, parseLayoutText } from "../src/worldBuilder/document/layoutDocument.ts";
import { colliderBox } from "../src/worldBuilder/generation/excavation.ts";
import { terrainPatch, terrainIndices } from "../src/worldBuilder/document/terrainGrid.ts";
import {
  circleKits, fourArmRoundabout, roundabout, roundaboutConnections, selectedRoundaboutAccess,
} from "../src/worldBuilder/generation/roundabouts.ts";
import { placeSceneKit } from "../src/worldBuilder/generation/sceneKits.ts";
import { profilePoint, roadProfile } from "../src/worldBuilder/roads/roadProfiles.ts";
import { controlledApproach, controlFaces, streetControls } from "../src/worldBuilder/roads/streetControls.ts";
import { buildDrivingMap } from "../src/navigation/lanes/drivingLanes.ts";
import { lanePath } from "../src/navigation/lanes/laneRoute.ts";
import { createScope } from "../src/worldBuilder/document/layoutScopes.ts";
import { makeWorld } from "./fixtures/threeCityCollisionWorld.mjs";

await RAPIER.init();
const origin=[145,8,-63];
const radius=p=>Math.hypot(p.x-origin[0],p.z-origin[2]);
const place=id=>parseLayoutText(layoutJSON(placeSceneKit(emptyLayout("circles"),id,null,origin,37).layout));

for(const {id,lanes:n,bearings} of circleKits) {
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
    assert.equal(merges.length,bearings.length*n);
    for(const l of merges) {
      assert.equal(l.yieldTo.length,1);
      assert.ok(rings.includes(graph.lanes[l.yieldTo[0]]));
    }
    const arms=graph.lanes.filter(l=>names.get(l.road)==="Roundabout approach");
    assert.equal(arms.length,n*2*bearings.length);
    const incoming=arms.filter(l=>radius(l.start)>radius(l.end));
    const outgoing=arms.filter(l=>radius(l.start)<radius(l.end));
    assert.equal(incoming.length,bearings.length*n);
    for(const l of incoming) {
      const reachable=outgoing.filter(goal=>lanePath(graph,
        {lane:graph.lanes.indexOf(l),t:.5},{lane:graph.lanes.indexOf(goal),t:.5}));
      assert.equal(new Set(reachable.map(g=>g.road)).size,bearings.length);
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
  for(const {id,lanes,bearings} of circleKits) {
    const {objects}=place(id), controls=objects.flatMap(streetControls);
    assert.equal(controls.filter(h=>h.rule==="yield").length,bearings.length);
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

test("T has no south arm and the fork and five-way preserve unequal angles",()=>{
  const find=id=>circleKits.find(k=>k.id===id);
  assert.deepEqual(find("circle-t").bearings,[0,90,180]);
  for(const [id,count] of [["circle-y",3],["circle-five",5]]) {
    const {bearings}=find(id);
    assert.equal(bearings.length,count);
    assert.ok(new Set(bearings.map((b,i)=>(bearings[i+1]??bearings[0]+360)-b)).size>1);
  }
  for(const bearings of [[15,60,185],[0,90,90],[0,90,295],[0,93,180],[0,90,Infinity]])
    assert.throws(()=>roundabout({...find("circle-t"),bearings}));
});

test("all seven saved roundabout kits expose stable approach connections", () => {
  for (const {id} of circleKits) {
    const kit = circleKits.find(candidate => candidate.id === id);
    const placed = placeSceneKit(emptyLayout("saved-junction-access"), id, null, origin, 37);
    const reopened = parseLayoutText(layoutJSON(placed.layout));
    const group = reopened.groups.find(candidate => candidate.id === placed.groupId);
    const members = reopened.objects.filter(item => group.objectIds.includes(item.id));
    const before = layoutJSON(reopened);
    const connections = roundaboutConnections(members);
    assert.equal(connections.length, kit.bearings.length);
    assert.deepEqual(connections.map(connection => connection.id),
      connections.map(connection => connection.objectId + ":road"));
    assert.deepEqual(connections.map(connection => connection.yaw),
      kit.bearings.map(bearing => degrees(37 + 90 + bearing)));
    for (const connection of connections) {
      const approach = members.find(item => item.id === connection.objectId);
      const profile = roadProfile(approach.piece);
      assert.deepEqual(connection.position,
        profilePoint(approach, profile, [0, profile.pavement, profile.piece.size[2] / 2]));
      assert.equal(connection.width, profile.width);
      const selected = selectedRoundaboutAccess(reopened, approach.id);
      assert.equal(selected.groupId, group.id);
      assert.deepEqual(selected.memberIds, group.objectIds);
      assert.deepEqual(selected.approaches, connections);
    }
    assert.equal(layoutJSON(reopened), before, "reading junction connections cannot edit the saved project");

    const renamed = structuredClone(members);
    for (const item of renamed) item.name = "Saved junction member";
    assert.deepEqual(roundaboutConnections(renamed), connections);
    assert.deepEqual(roundaboutConnections(members.toReversed()), connections,
      "saved object order cannot change junction connection identity");
    const missing = members.filter(item => item.id !== connections[0].objectId);
    assert.throws(() => roundaboutConnections(missing), /complete saved roundabout group/i);
    const incomplete = structuredClone(reopened);
    incomplete.objects = incomplete.objects.filter(item => item.id !== connections[0].objectId);
    assert.equal(selectedRoundaboutAccess(incomplete, connections[1].objectId), undefined);
    assert.equal(selectedRoundaboutAccess(reopened, "missing-approach"), undefined);
    const duplicateOwner = { ...group, id: group.id + "-copy" };
    assert.equal(selectedRoundaboutAccess({ ...reopened, groups: [group, duplicateOwner] },
      connections[0].objectId), undefined, "ambiguous ownership cannot authorize a sector edit");
    const damaged = structuredClone(members);
    damaged.find(item => item.id === connections[0].objectId).yaw += 1;
    assert.throws(() => roundaboutConnections(damaged), /junction bearings/i);
  }
});

test("two saved junctions in one building scope retain independent approach identities", () => {
  let layout = emptyLayout("shared-junction-scope"), parentId = null;
  for (const [id, kind] of [["district", "district"], ["block", "block"], ["site", "building"]]) {
    layout = createScope(layout, { id, name: id, kind, parentId });
    parentId = id;
  }
  const canyon = placeSceneKit(layout, "circle-t", parentId, [-120, 8, 0], 15);
  const coast = placeSceneKit(canyon.layout, "circle-y", parentId, [120, 8, 0], 37);
  const reopened = parseLayoutText(layoutJSON(coast.layout));
  const approaches = reopened.objects.filter(item => item.piece === "section-street-2");
  const selected = approaches.map(item => selectedRoundaboutAccess(reopened, item.id));
  assert.ok(selected.every(result => result?.groupId === parentId));
  assert.deepEqual([...new Set(selected.map(result => result.memberIds[0].split("-").slice(0, -1).join("-")))],
    ["scene-circle-t-1", "scene-circle-y-1"]);
  assert.deepEqual(selected.map(result => result.approaches.length), [3, 3, 3, 3, 3, 3]);
});

function worldPoint(o,p) {
  const [x,y,z]=p.map((v,j)=>v*o.size[j]);
  const a=o.yaw*Math.PI/180;
  return [o.position[0]+x*Math.cos(a)+z*Math.sin(a),o.position[1]+y,o.position[2]-x*Math.sin(a)+z*Math.cos(a)];
}
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
for(const {id,bearings} of circleKits) {
  test(id+" has a continuous outer walk, flush crossings and a clear circular apron",()=>{
    const layout=place(id), world=makeWorld(layout);
    const walks=layout.objects.filter(o=>o.name==="Curved outer sidewalk");
    const stripes=layout.objects.filter(o=>o.piece==="lane-paint");
    assert.equal(walks.length,bearings.length);
    assert.equal(stripes.length,bearings.length);
    const ends=[];
    function probe(a,b,target) {
      const n=Math.ceil(Math.hypot(a[0]-b[0],a[2]-b[2])/.24);
      for(let j=0;j<n;j++){
        const [x,y,z]=mix(a,b,(j+.5)/n);
        const hit=world.castRayAndGetNormal(new RAPIER.Ray({x,y:y+1,z},{x:0,y:-1,z:0}),1.09,true);
        assert.ok(hit?.normal.y>.985 && Math.abs(hit.toi-1)<.035,
          id+" walk gap or obstruction at "+[x,y,z]+", "+hit?.collider.parent().userData.name);
        if(target) assert.equal(hit.collider.parent().userData.id,target.id);
      }
    }
    try {
      for(const o of [...walks,layout.objects.find(o=>o.name==="Circular island walk")]){
        const p=o.terrain.points.map(v=>worldPoint(o,v));
        const path=[];
        // The last two columns span the flat walk, excluding the outer bevel.
        const {columns}=o.terrain;
        for(let i=columns-2;i<p.length;i+=columns){
          assert.ok(Math.hypot(p[i][0]-p[i+1][0],p[i][2]-p[i+1][2])>1.9);
          path.push(mix(p[i],p[i+1],.2));
        }
        for(let i=1;i<path.length;i++)probe(path[i-1],path[i],o);
        if(walks.includes(o)){
          const lowered=path.filter(p=>p[1]-origin[1]<.02);
          assert.equal(lowered.length,4);
          ends.push(mix(lowered[0],lowered[1],.5),mix(lowered[2],lowered[3],.5));
        }
      }
      for(const o of stripes){
        const endpoints=ends.filter(p=>{
          const a=o.yaw*Math.PI/180,dx=p[0]-o.position[0],dz=p[2]-o.position[2];
          return Math.abs(dx*Math.sin(a)+dz*Math.cos(a))<.01 && Math.hypot(dx,dz)<o.size[0]/2+1.2;
        });
        assert.equal(endpoints.length,2);
        probe(...endpoints);
      }
      const garden=layout.objects.find(o=>o.piece.startsWith("circle-garden-"));
      for(const low of [false,true]) {
        const {positions,owners}=gridDetails([garden],low);
        assert.ok(owners.length>100 && owners.every(k=>k===garden.id));
        for(let j=0;j<positions.length;j+=3)
          assert.ok(Math.hypot(positions[j]-origin[0],positions[j+2]-origin[2])<garden.size[0]/2);
      }
    } finally {world.free();}
  });
}

const draftWith = (...objects) => ({...emptyLayout("access-check"), objects});
const wall = (x, y, z) => colliderBox("Fence", "wall", [x,y,z], [.2,2,.2]);

test("roundabout preview checks curved walks without reserving the open side of a bend", () => {
  const center=[145,8,-63],yaw=37;
  const reference=placeSceneKit(draftWith(),"circle-y",null,center,yaw).layout;
  const walk=reference.objects.find(o=>o.name==="Curved outer sidewalk");
  const {columns,points}=walk.terrain;
  const rows=points.length/columns,row=Math.floor(rows*.58);
  const worldPoint=point=>{
    const local=point.map((value,axis)=>value*walk.size[axis]);
    const a=walk.yaw*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
    return [walk.position[0]+c*local[0]+s*local[2],walk.position[1]+local[1],
      walk.position[2]-s*local[0]+c*local[2]];
  };
  const ends=[worldPoint(points[row*columns]),worldPoint(points[row*columns+2])];
  const blocked=ends[0].map((value,axis)=>(value+ends[1][axis])/2);
  const dx=blocked[0]-center[0],dz=blocked[2]-center[2],length=Math.hypot(dx,dz);
  const inside=[blocked[0]-4*dx/length,blocked[1],blocked[2]-4*dz/length];
  const obstructed=draftWith(wall(blocked[0],center[1],blocked[2]));
  const before=structuredClone(obstructed);
  assert.throws(()=>placeSceneKit(obstructed,"circle-y",null,center,yaw),/sidewalk.*Fence/i);
  assert.deepEqual(obstructed,before);
  const canopy=wall(blocked[0],center[1]+3.08,blocked[2]);
  assert.throws(()=>placeSceneKit(draftWith(canopy),"circle-y",null,center,yaw),/sidewalk headroom/i);
  canopy.position[1]=center[1]+3.16;
  assert.doesNotThrow(()=>placeSceneKit(draftWith(canopy),"circle-y",null,center,yaw));
  const roof=terrainPatch("awning","Stone awning",[-.2,.2].map(dz=>[-.2,.2].map(dx=>
    [blocked[0]+dx,center[1]+3.08,blocked[2]+dz])),"#555555","terrain-grid","firm");
  assert.throws(()=>placeSceneKit(draftWith(roof),"circle-y",null,center,yaw),/sidewalk.*Stone awning/i);
  roof.position[1]+=.08;
  assert.doesNotThrow(()=>placeSceneKit(draftWith(roof),"circle-y",null,center,yaw));
  const crossing=wall(blocked[0],center[1],blocked[2]);
  crossing.name="Bike track";
  assert.throws(()=>placeSceneKit(draftWith(crossing),"circle-y",null,center,yaw),
    /sidewalk.*Bike track/i);
  // The point four metres inward is clear of the walk but lies in the circulating lane.
  assert.throws(()=>placeSceneKit(draftWith(wall(inside[0],center[1],inside[2])),
    "circle-y",null,center,yaw), /circulating lane.*Fence/i);
  const outside=wall(blocked[0]+4*dx/length,center[1],blocked[2]+4*dz/length);
  assert.doesNotThrow(()=>placeSceneKit(draftWith(outside),
    "circle-y",null,center,yaw));
});
