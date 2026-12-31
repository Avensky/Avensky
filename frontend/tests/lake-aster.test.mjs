import assert from "node:assert/strict";
import test from "node:test";
import { lakeDefault, lakeAlignment, lakeAster, lakeMap } from "../src/worldBuilder/generation/lakeAster.ts";
import { terrainIndices, validateTerrain } from "../src/worldBuilder/document/terrainGrid.ts";
import { parseLayout, parseLayoutText, layoutJSON } from "../src/worldBuilder/document/layoutDocument.ts";
import { mapExport, parseMapText } from "../src/worldBuilder/document/mapDocument.ts";
import { makeWorldProject, parseStoredWorldProject } from "../src/worldBuilder/state/worldProjectStorage.ts";
import { rainShelter } from "../src/world/rainCover.ts";
import { waterSurfaceAt } from "../src/worldBuilder/generation/waterRegions.ts";
import { excavationRun } from "../src/worldBuilder/generation/excavationProfile.ts";
import { buildDrivingMap } from "../src/navigation/lanes/drivingLanes.ts";

import { liveDrivingMap } from "../src/navigation/lanes/liveDrivingMap.ts";
import { drivingDirections } from "../src/navigation/lanes/drivingDirections.ts";
import { districtPlaces } from "../src/navigation/lanes/districtPlaces.ts";
import { landSurvey } from "../src/worldBuilder/generation/landSurvey.ts";
import { placeLandscape } from "../src/worldBuilder/generation/landscapePlacement.ts";
import { checkLiveDistrict } from "../src/worldBuilder/generation/liveDistrict.ts";
import { emptyLayout } from "../src/worldBuilder/document/layoutDocument.ts";

const doc = lakeAster(), source = lakeMap(doc);
test("Lake Aster is repeatable and survives standalone export and local project reopen", () => {
  assert.deepEqual(doc,lakeAster());
  assert.equal(doc.ground,false);
  assert.equal(doc.repeat,false);
  assert.equal(doc.base,"replace");
  assert.deepEqual(parseLayoutText(layoutJSON(doc)),doc);
  assert.deepEqual(parseMapText(mapExport(source)).authored_layout,doc);
  const draft = makeWorldProject({name:doc.title,source});
  const copy = parseStoredWorldProject(JSON.parse(JSON.stringify(draft)));
  assert.deepEqual(copy.document.authored_layout,doc);
  assert.equal(copy.project.kind,"local-draft");
  assert.equal(copy.project.savedWorldId,undefined);
  assert.equal(new Set(doc.groups.flatMap(group=>group.objectIds)).size,doc.objects.length);
  assert.throws(() => lakeAlignment(-1));
  assert.throws(() => lakeAlignment(1.5));
  const sparse = lakeAster({...lakeDefault,forest:"sparse"});
  const physics = layout => layout.objects.filter(o => o.solid);
  assert.deepEqual(physics(doc),physics(sparse));
  assert(sparse.objects.length < doc.objects.length);
  assert.notDeepEqual(lakeAlignment(18).map(r=>r.center),lakeAlignment(17).map(r=>r.center));
});

test("Both directed laps close, with supported grades and dry road edges across seeds", () => {
  for (const seed of [0,1,2,3,11,17,42,123,125555,4294967295]) {
    const layout = lakeAster({...lakeDefault,seed,relief:seed%2 ? "peaks" : "hills"});
    const objects = layout.objects, route = lakeAlignment(seed);
    assert(objects.length <= 2048);
    assert(Buffer.byteLength(mapExport(lakeMap(layout))) < 2*1024*1024);
    const lanes = buildDrivingMap(objects).lanes;
    assert.equal(lanes.length,2*route.length);
    const starts = lanes.flatMap((lane,i) => lane.road === "aster-road-0" ? [i] : []);
    assert.equal(starts.length,2);
    for (const start of starts) {
      const visited = new Set();
      let i = start;
      while (!visited.has(i)) {
        visited.add(i);
        assert.equal(lanes[i].next.length,1);
        i = lanes[i].next[0];
      }
      assert.equal(i,start);
      assert.equal(visited.size,route.length);
    }
    const water = objects.filter(o => o.piece === "excavated-water" && o.id.startsWith("aster-water-"));
    assert.equal(waterSurfaceAt(water,0,0),-6);
    assert.equal(waterSurfaceAt(water,0,0,19),-6);
    const beds = new Set(objects.filter(o=>o.piece==="harbor-seabed" && o.solid).map(o=>o.id));
    assert.ok(water.every(o=>beds.has("bed-"+o.id)));
    const shelter = rainShelter(lakeMap(layout));
    const roads = objects.filter(o => o.piece === "excavated-road");
    for (const [i,r] of route.entries()) {
      const {a,b} = excavationRun(roads[i]);
      const close = (p,q) => Math.hypot(...p.map((v,j) => v-q[j])) < .0001;
      assert(close(a,r.center) && close(b,route[(i+1)%route.length].center));
      assert(Math.abs(a[1]-b[1])/Math.hypot(a[0]-b[0],a[2]-b[2]) < .12);
      assert.equal(roads[i].parts.filter(p => p.solid !== false).length,1);
      for (const offset of [-5,0,5]) {
        const [x,,z] = r.at(offset,a[1]);
        assert.equal(waterSurfaceAt(water,x,z),null);
        const [nx,,nz] = route[(i+1)%route.length].at(offset,b[1]);
        assert.equal(shelter((x+nx)/2,(a[1]+b[1])/2+1.5,(z+nz)/2),r.tunnel ? "tunnel" : "street");
      }
      const [x,,z] = r.shore;
      assert.equal(waterSurfaceAt(water,x,z),-6);
    }
  }
});

test("Grids are bounded, reject broken imports and leave both portal openings clear", () => {
  assert.throws(() => validateTerrain({columns:0,points:[]}));
  const bad = structuredClone(doc);
  const grid = bad.objects.find(o=>o.terrain).terrain;
  grid.points[0] = grid.points[1];
  assert.throws(() => parseLayout(bad),/Collapsed/);
  const patches = doc.objects.filter(o => o.terrain);
  assert.equal(patches.filter(o=>/^aster-hills-\d+$/.test(o.id)).length,6);
  assert(patches.some(o=>o.id.endsWith("-summits")));
  assert(patches.some(o=>o.id==="aster-duck-pond-bank"));
  for (const patch of patches) {
    assert.equal(validateTerrain(patch.terrain),terrainIndices(patch.terrain).length/3);
    assert.equal(patch.parts.length,0);
  }
  const route = lakeAlignment(lakeDefault.seed);
  const portals = patches.filter(o => o.id.startsWith("aster-portal-"));
  assert.equal(portals.length,2);
  const first = route.findIndex(r=>r.tunnel), last = route.findLastIndex(r=>r.tunnel)+1;
  for (const [index,portal] of portals.entries()) {
    const c = route[index ? last : first].center;
    for (const p of portal.terrain.points) {
      const [x,y,z] = p.map((v,i) => v*portal.size[i]+portal.position[i]-c[i]);
      assert(Math.hypot(x,z)>6 || y>4.4);
    }
  }
});

test("Road sweep stays under the vault and above the bank through both turns", () => {
  const route = lakeAlignment(lakeDefault.seed);
  const triangles = [];
  for (const item of doc.objects.filter(o => o.terrain)) {
    const indices = terrainIndices(item.terrain);
    const vertices = item.terrain.points.map(p => p.map((v,i) => v*item.size[i]+item.position[i]));
    for (let i=0; i<indices.length; i+=3)
      triangles.push([item.id,vertices[indices[i]],vertices[indices[i+1]],vertices[indices[i+2]]]);
  }
  let clearance = Infinity;
  for (const [i,r] of route.entries()) for (const offset of [-4,0,4]) for (const t of [.01,.5,.99]) {
    const next = route[(i+1)%route.length];
    const a = r.at(offset,r.center[1]), b = next.at(offset,next.center[1]);
    const [x,y,z] = a.map((v,j) => v*(1-t)+b[j]*t);
    let vaulted = false, ground = false;
    for (const [name,p,q,s] of triangles) {
      if (x<Math.min(p[0],q[0],s[0]) || x>Math.max(p[0],q[0],s[0]) ||
          z<Math.min(p[2],q[2],s[2]) || z>Math.max(p[2],q[2],s[2])) continue;
      const u=q[0]-p[0], v=q[2]-p[2], m=s[0]-p[0], n=s[2]-p[2], det=u*n-v*m;
      if (Math.abs(det)<1e-8) continue;
      const f=((x-p[0])*n-(z-p[2])*m)/det, g=(u*(z-p[2])-v*(x-p[0]))/det;
      if (f<0 || g<0 || f+g>1) continue;
      const height = p[1]+f*(q[1]-p[1])+g*(s[1]-p[1])-y;
      assert(height<-.04 || height>4.5, name+" enters roadway at "+i);
      if (name==="aster-vault") {
        vaulted = true;
        clearance = Math.min(clearance,height);
      }
      if (name.startsWith("aster-hills-")) ground = true;
    }
    assert.equal(vaulted,r.tunnel);
    assert(ground);
  }
  assert(clearance > 6.4);
});

test("Places leads both legal laps into the supported overlook bay, including an appended lake", () => {
  const appended = placeLandscape({...emptyLayout("coastal_district"),ground:false},doc,"East");
  for (const [layout,prefix] of [[doc,""],[appended.doc,"land-1-"]]) {
    const world=lakeMap(layout), bay=layout.objects.find(o=>o.id===prefix+"aster-overlook");
    const map=liveDrivingMap(world,"",null,null), [stop]=districtPlaces(map);
    assert.equal(stop.name,"Lake Aster Overlook");
    assert.equal(stop.category,"Parks");
    assert.equal(stop.placeId,bay.id);
    assert.equal(stop.parkingBayId,bay.id);
    assert.equal(stop.roadId,prefix+"aster-road-32");
    assert.deepEqual([stop.x,stop.y,stop.z],bay.position);
    const floor=landSurvey(layout.objects);
    assert.ok(Math.abs(stop.y-floor(stop.x,stop.z)-.003)<.001);
    assert.equal(waterSurfaceAt(layout.objects,stop.x,stop.z),null);
    for(const spawn of layout.spawns) for(const reverse of [0,Math.PI]) {
      const [x,y,z]=spawn.position;
      const route=drivingDirections(map,{x,y,z},spawn.yaw*Math.PI/180+reverse,stop);
      assert.ok(route?.length>2);
      assert.deepEqual(route.at(-1),stop);
    }
    const closed=liveDrivingMap(world,stop.roadId,null,null);
    assert.equal(districtPlaces(closed).some(p=>p.placeId===bay.id),false);
    assert.equal(drivingDirections(closed,stop,0,stop),null);
  }
});

test("the park is cut into the bank with a continuous walk from the gravel pull-off to the bridge", () => {
  const bay=doc.objects.find(o=>o.id==="aster-overlook"), angle=bay.yaw*Math.PI/180;
  const at=(forward,side=0)=>[bay.position[0]+Math.sin(angle)*forward+Math.cos(angle)*side,
    bay.position[2]+Math.cos(angle)*forward-Math.sin(angle)*side];
  const floor=landSurvey(doc.objects);
  const backdrop=landSurvey(doc.objects.filter(o=>!o.id.startsWith("aster-duck-pond-")));
  const water=waterSurfaceAt(doc.objects,...at(15.6,2));
  assert.equal(backdrop(...at(15.6,2)),undefined);
  assert.ok(water!=null && water-floor(...at(15.6,2))>.6);
  const bridge=doc.objects.find(o=>o.id==="aster-duck-pond-footbridge");
  assert.equal(bridge.piece,"kit-stone_middle");
  assert.ok(bridge.solid);
  let last=bay.position[1];
  for(let d=0;d<=11;d+=.25) {
    const next=floor(...at(d));
    assert.ok(next!==undefined && Math.abs(next-last)<.025);
    last=next;
  }
  assert.ok(Math.abs(bridge.position[1]-last)<.02);
});

test("the distant skyline rises beyond the lake, the pines and spruce root on the hills, and the scene fits live",()=>{
  const bay=doc.objects.find(o=>o.id==="aster-overlook");
  const summits=doc.objects.filter(o=>o.id.endsWith("-summits"));
  assert.ok(summits.length && summits.some(o=>o.position[1]+o.size[1]>120));
  for(const ridge of summits)
    assert.ok(Math.hypot(ridge.position[0]-bay.position[0],ridge.position[2]-bay.position[2])>275);
  const floor=landSurvey(doc.objects);
  const trees=doc.objects.filter(o=>o.id.startsWith("aster-pine-"));
  assert.ok(trees.some(o=>o.piece==="stage-tree-pine-2") && trees.some(o=>o.piece==="stage-tree-spruce-2"));
  for (const tree of trees) {
    const [x,y,z]=tree.position;
    assert.ok(!tree.solid && Math.abs(floor(x,z)-y-.35)<.02,tree.id);
  }
  assert.ok(checkLiveDistrict(doc).bytes<1024*1024);
});
