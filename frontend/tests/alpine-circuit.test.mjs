import { createHash } from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import { alpineAlignment, capSteps, north, south, portalScale } from "../src/worldBuilder/generation/alpineAlignment.ts";
import { buildDrivingMap } from "../src/navigation/lanes/drivingLanes.ts";
import { layoutCircuit, bindCircuit } from "../src/navigation/lanes/quayCircuit.ts";
import { repairAlpine } from "../src/worldBuilder/generation/repairAlpine.ts";
import { alpineCircuit, alpineLandscape, legacyAlpineCircuit } from "../src/worldBuilder/generation/alpineCircuit.ts";
import { excavationRun } from "../src/worldBuilder/generation/excavationProfile.ts";
import { railObjects } from "../src/worldBuilder/fences/railRuns.ts";
import { checkLiveDistrict } from "../src/worldBuilder/generation/liveDistrict.ts";
import { lakeMap } from "../src/worldBuilder/generation/lakeAster.ts";
import { mapExport, parseMapText } from "../src/worldBuilder/document/mapDocument.ts";
import { cutRoadTerrain } from "../src/worldBuilder/generation/terrainCuts.ts";
import { terrainIndices } from "../src/worldBuilder/document/terrainGrid.ts";
import { parkingReturns } from "../src/worldBuilder/generation/passParking.ts";
import { partTransform } from "../src/worldBuilder/document/layoutDocument.ts";
import { roadSocket } from "../src/worldBuilder/generation/transport.ts";

const recipe = {seed:41, biome:"forest", levels:2, flicker:false};
const doc = alpineCircuit(recipe);
const get = id => doc.objects.find(o=>o.id===id);
const same = (a,b) => assert.ok(a.every((n,i)=>Math.abs(n-b[i])<.0001), a+" vs "+b);

test("seeded ridge climbs with gentle grade transitions and sweeping turns", () => {
  for (const seed of [-1,1.5,0x100000000,NaN]) assert.throws(()=>alpineAlignment(seed), /seed/);
  assert.notDeepEqual(alpineAlignment(41),alpineAlignment(42));
  for (const seed of [...Array(256).keys(),0xffffffff]) {
    const path=alpineAlignment(seed);
    same(path[0],[0,0,north]);
    same(path.at(-1),[0,0,south]);
    const crest=Math.max(...path.map(p=>p[1]));
    assert(crest>=31 && crest<=45);
    let yaw=0, grade=0;
    for (let i=1; i<path.length; i++) {
      const [x,y,z]=path[i].map((v,j)=>v-path[i-1][j]), d=Math.hypot(x,z);
      const heading=Math.atan2(x,z), change=Math.acos(Math.cos(heading-yaw));
      assert(d>5 && d<11 && change<.19 && change*32<d);
      assert(Math.abs(y/d)<.074 && Math.abs(y/d-grade)<.007);
      // At a wheel track 3.5 m off center the two planar slabs meet
      // at opposite longitudinal offsets along the angle bisector.
      assert(3.5*Math.tan(change/2)*Math.abs(grade+y/d)<.025);
      grade=y/d;
      yaw=heading;
    }
    assert(Math.abs(yaw)<.04 && Math.abs(grade)<.005);
  }
});

test("both long approaches keep full depth, aligned cover and powered lighting", () => {
  const route = [["viaduct",false],["descent",false],["bore",false],["evacuation",false],["ascent",true]];
  let previous;
  for (const [id,reverse] of route) {
    const start=roadSocket(get(id),reverse), end=roadSocket(get(id),!reverse);
    if (previous) same(previous,start.point);
    if (id==="descent" || id==="ascent") {
      same([end.point[2]-start.point[2], Math.abs(end.point[1]-start.point[1])],[210,6.17653]);
    }
    previous=end.point;
  }
  same(previous,[0,0,north]);
  const roof=25+60*portalScale, open=north-60*portalScale, cover=get("mountain-cover");
  same([cover.position[2]-cover.size[2]/2,cover.position[2]+cover.size[2]/2],[roof,open]);
  for (const side of [0,2]) {
    const lights=doc.objects.filter(o=>o.id.startsWith("bore-light-"+side+"-"));
    assert.equal(lights.length,19);
    lights.forEach(({position:[,,z]},i)=>{
      assert(z>roof && z<open);
      if (i) same([z-lights[i-1].position[2]],[12]);
      if (!(i%2)) same([get("feed-bore-light-"+side+"-"+i).position[2]],[z]);
    });
  }
  for (const id of ["ridge-bank","river-bank"]) {
    const section=(suffix,first)=>{
      const item=get(id+suffix), {columns,points}=item.terrain;
      return (first?points.slice(0,columns):points.slice(-columns)).flatMap(p=>p.map((x,i)=>item.position[i]+x*item.size[i]));
    };
    same(section("-south",false),section("-north",true));
  }
});

test("paint, pavement and breakaway shoulders follow the same elevation through every join", () => {
  const path=alpineAlignment(recipe.seed);
  same(roadSocket(get("ascent"),false).point,path[0]);
  same(roadSocket(get("viaduct"),false).point,[0,0,south+12]);
  for (let i=0; i<path.length-1; i++) {
    const road=get("alpine-road-"+i), run=excavationRun(road);
    same(run.a,path[i]);
    same(run.b,path[i+1]);
    assert.equal(road.parts.length,5);
    const axis = road.parts[0].rise ? 0 : 2;
    const floor = road.parts[0], span = road.size[axis];
    const runLength = Math.hypot(run.b[0]-run.a[0],run.b[2]-run.a[2]);
    // The old floor extended 72 cm past each socket, even on straight runs.
    assert(floor.size[axis]*span < runLength+1.1);
    assert(road.parts.slice(1).every(p=>!p.solid && Math.abs((p.rise??0)/p.size[0] - (floor.rise??0)/floor.size[0])<1e-8));
    function stripeEnd(item,index,sign) {
      const part=item.parts[index], {position:[x,,z],size,yaw}=partTransform(item,part);
      const long=part.rise ? 0 : 2, angle=yaw+(long===0 ? Math.PI/2 : 0);
      const d=sign*(size[long]/2-.02);
      return [x+d*Math.sin(angle),z+d*Math.cos(angle)];
    }
    if (i) for (let j=1;j<=4;j++) {
      same(stripeEnd(get("alpine-road-"+(i-1)),j,1),stripeEnd(road,j,-1));
    }
    for (const side of ["in","out"]) {
      const edge=get("ridge-rail-"+side+"-"+i);
      assert(edge.solid && edge.destruction.enabled);
      same([edge.position[1],edge.parts[0].rise*edge.size[1]],
        [(run.a[1]+run.b[1])/2,run.b[1]-run.a[1]]);
    }
  }
  const panels=railObjects(doc.objects).filter(o=>o.piece==="highway-guardrail");
  assert(panels.length>1200 && panels.every(o=>o.solid && o.destruction?.enabled && o.size[0]<3.601));
  assert.equal(new Set(panels.map(o=>o.id)).size,panels.length);
});

test("solid terrain faces point up and leave both tunnel mouths open", () => {
  const terrain=doc.objects.filter(o=>o.terrain);
  let triangles=0;
  for (const o of terrain) {
    assert(o.solid);
    // The ridge grid already spans the meadow between the two turns.
    if (o.id.startsWith("meadow-")) assert(o.size[2] <= 20.001);
    const ids=terrainIndices(o.terrain);
    triangles+=ids.length/3;
    const points=o.terrain.points.map(p=>p.map((v,i)=>v*o.size[i]+o.position[i]));
    for(let i=0; i<ids.length; i+=3) {
      const a=points[ids[i]], b=points[ids[i+1]], c=points[ids[i+2]];
      assert((b[2]-a[2])*(c[0]-a[0])>(b[0]-a[0])*(c[2]-a[2]),o.id);
      const xs=[a[0],b[0],c[0]], zs=[a[2],b[2],c[2]];
      if (Math.min(...xs)>=5.99 || Math.max(...xs)<=-5.99) continue;
      for(const [from,to] of [[25,25+60*portalScale],[north-60*portalScale,north]])
        assert(Math.min(...zs)>=to-.001 || Math.max(...zs)<=from+.001,o.id);
    }
  }
  assert(triangles>8000);
  assert(get("mountain-cover").size[1]>45);
  assert(!get("pass-river").solid);
  const path=alpineAlignment(41);
  const trees=doc.objects.filter(o=>o.piece==="scenic-pine");
  assert(trees.length>700);
  for (const {position:[x,,z]} of trees) {
    assert(!path.some(p=>Math.hypot(x-p[0],z-p[2])<16));
    assert(!(x>=0 && x<75 && z>-235 && z<-200));
  }
});

test("the project is reproducible, fits live editor admission and keeps stable return poses", () => {
  assert.deepEqual(alpineCircuit(recipe),doc);
  const map=parseMapText(mapExport(lakeMap(doc)));
  assert.deepEqual(map.authored_layout,JSON.parse(JSON.stringify(doc)));
  assert(!doc.ground && !doc.repeat && doc.base==="replace");
  assert.ok(checkLiveDistrict(doc).bytes<=1024*1024);
  const [red,blue]=doc.spawns;
  assert.equal(red.position[0],blue.position[0]);
  assert.ok(red.position[2]-blue.position[2]>6);
  assert.deepEqual(map.layout.size,[1,1]);
  for(const team of ["red","blue"]) assert.equal(map.team_spawns[team][0].surface_y,0);
  const bays=parkingReturns(doc.objects);
  assert.equal(bays.length,64);
  for(const biome of ["hills","desert"]) {
    const other=alpineCircuit({...recipe,biome,levels:1,flicker:true,seed:0xffffffff});
    assert.deepEqual(parkingReturns(other.objects),bays.slice(0,32));
    assert.equal(other.objects.some(o=>o.piece==="scenic-pine"),biome==="hills");
    assert(other.objects.some(o=>o.piece==="pass-flicker"));
  }
});

test("race terrain carries the biome grip across export without tagging the road", () => {
  for (const [biome, surface] of [["forest", "grass"], ["desert", "dirt"]]) {
    const circuit = alpineCircuit({...recipe, biome});
    const grids = circuit.objects.filter(o => o.piece === "terrain-grid");
    assert(grids.length > 0 && grids.every(o => o.terrain.surface === surface));
    assert.equal(circuit.objects.find(o => o.id === "alpine-road-0").terrain, undefined);
  }
});

test("outer ridges attach to every existing bank and bend without moving the forest or roads", () => {
  const expanded=alpineCircuit({...recipe,outerRidges:true});
  const map=parseMapText(mapExport(lakeMap(expanded)));
  const layout=map.authored_layout;
  assert.deepEqual(layout.objects.slice(0,doc.objects.length),JSON.parse(JSON.stringify(doc.objects)));
  assert.deepEqual(layout.spawns,doc.spawns);
  const outer=layout.objects.slice(doc.objects.length);
  assert.equal(outer.length,8);
  assert.deepEqual(layout.groups.at(-1).objectIds,outer.map(o=>o.id));
  assert.ok(checkLiveDistrict(layout).bytes<=1024*1024);
  function rows(o) {
    const {points,columns}=o.terrain;
    const vertices=points.map(p=>p.map((v,i)=>v*o.size[i]+o.position[i]));
    return Array.from({length:points.length/columns},(_,i)=>vertices.slice(i*columns,(i+1)*columns));
  }
  const ends=[];
  for (const tile of outer) {
    assert(tile.solid && tile.terrain.surface==="grass");
    const [,side,half]=tile.id.split("-");
    const bank=Number(half) ? "north" : "south";
    const inner=get({west:"ridge-bank-"+bank,east:"river-bank-"+bank,
      north:"bend-1-"+half,south:"bend--1-"+half}[side]);
    const border=rows(inner), strip=rows(tile);
    assert.equal(strip.length,border.length);
    for (const [i,row] of strip.entries()) {
      const a=row[0], b=row.at(-1);
      same(side==="west" ? b : a,border[i].at(side==="west" ? 0 : -1));
      assert(Math.abs(Math.hypot(b[0]-a[0],b[2]-a[2])-180)<.001);
    }
    ends.push(strip[0],strip.at(-1));
    const indices=terrainIndices(tile.terrain), vertices=strip.flat();
    for (let i=0;i<indices.length;i+=3) {
      const [a,b,c]=indices.slice(i,i+3).map(k=>vertices[k]);
      assert((b[2]-a[2])*(c[0]-a[0])>(b[0]-a[0])*(c[2]-a[2]),tile.id);
    }
  }
  // Each complete transverse edge pairs with exactly one neighboring patch.
  for (const row of ends) {
    const matches=other=>row.every((p,i)=>p.every((v,k)=>Math.abs(v-other[i][k])<.0001));
    assert.equal(ends.filter(r=>r!==row && (matches(r)||matches([...r].reverse()))).length,1);
  }
});

test("switchbacks survey the seeded slope and preserve both original bend sockets", () => {
  const plans = new Set();
  for (const seed of [...Array(24).keys(),41,0xffffffff]) {
    const {alignment:path} = alpineLandscape({...recipe,seed,switchbacks:true},true).terrain;
    const original = alpineAlignment(seed,true);
    assert.deepEqual(path.slice(0,capSteps+1),original.slice(0,capSteps+1));
    assert.deepEqual(path.slice(-capSteps-1),original.slice(-capSteps-1));
    const turns=[];
    let grade=0, heading=0;
    for (let i=1;i<path.length;i++) {
      const [dx,dy,dz]=path[i].map((v,k)=>v-path[i-1][k]);
      const run=Math.hypot(dx,dz), yaw=Math.atan2(dx,dz);
      assert(run>4 && run<14);
      assert(Math.abs(dy/run)<.0961 && Math.abs(dy/run-grade)<.02);
      assert(Math.acos(Math.cos(yaw-heading))<.15);
      grade=dy/run;
      heading=yaw;
      if (dy===0 && path[i-2]?.[1]!==path[i-1][1]) turns.push(i-1);
    }
    assert.equal(turns.length,2);
    for (const i of turns) {
      const [x,y,z]=path[i];
      assert(path.slice(i,i+25).every(p=>p[1]===y));
      assert(Math.abs(path[i+24][2]-z)<.001 && x-path[i+24][0]>=68-.001);
    }
    plans.add(turns.map(i=>path[i][0]+","+path[i][2]).join("/"));
  }
  assert(plans.size>1);
});

test("the BRZ approach and end bends limit vertical steps at the outer tire track", () => {
  for (const seed of [0,41,0xffffffff]) {
    const {alignment:path}=alpineLandscape({...recipe,seed,switchbacks:true},true).terrain;
    const firstTurn=path.findIndex((p,i)=>p[1]===path[i+1]?.[1]);
    assert(firstTurn>capSteps);
    const spans=path.slice(1).map(([x,y,z],i)=>{
      const [a,b,c]=path[i];
      return {yaw:Math.atan2(x-a,z-c),grade:(y-b)/Math.hypot(x-a,z-c)};
    });
    for (let i=1;i<spans.length;i++) {
      if (i>firstTurn && i<spans.length-capSteps) continue;
      // At a miter the two planes extend in opposite directions from
      // the socket. Evaluate both at 3 m from the road centerline.
      const a=spans[i-1], b=spans[i];
      const step=Math.abs(3*Math.tan((a.yaw-b.yaw)/2)*(a.grade+b.grade));
      assert(step<.009,`seed ${seed}, joint ${i}, step ${step} m`);
    }
  }
});

test("switchback roads export the preview in both directions and a closed bend breaks the lap", () => {
  for (const biome of ["forest","desert","hills"]) {
    const options = {...recipe,biome,switchbacks:true,outerRidges:true};
    const {alignment:path} = alpineLandscape(options,true).terrain;
    const layout = alpineCircuit(options);
    const map = parseMapText(mapExport(lakeMap(layout)));
    const {objects,spawns} = map.authored_layout;
    assert.ok(checkLiveDistrict(layout).bytes<=1024*1024);
    assert.deepEqual(spawns,doc.spawns);
    assert.deepEqual(parkingReturns(objects),parkingReturns(doc.objects));
    const roads=objects.filter(o=>/^alpine-road-\d+$/.test(o.id));
    assert.equal(roads.length,path.length-1);
    for (const [i,o] of roads.entries()) {
      const run=excavationRun(o);
      same(run.a,path[i]);
      same(run.b,path[i+1]);
    }
    const banks=objects.filter(o=>o.id.startsWith("switchback-bank-"));
    assert(banks.length>1 && banks.every(o=>o.solid && o.terrain.surface==="dirt"));
    // A second clearance pass across both full shoulders should be a no-op.
    const cut=cutRoadTerrain(objects,path.slice(capSteps,-capSteps),7,1,8,false);
    assert.equal(cut.changed,0);
    assert.equal(cut.removed.size,0);
    const graph=buildDrivingMap(objects), course=layoutCircuit(layout);
    const forward=bindCircuit(graph,objects,course);
    const reverse=bindCircuit(graph,objects.map(o=>o.id===course.start ? {...o,yaw:180} : o),
      {...course,roads:course.roads.toReversed()});
    assert(forward.metres>2700 && reverse.metres>2700);
    const closed=roads[Math.floor(roads.length/2)].id;
    assert.equal(bindCircuit(buildDrivingMap(objects,new Set([closed])),objects,course),null);
  }
});

test("original Alpine saves repair stock starts and preserve hand-edited or locked layouts", () => {
  // Independently captured from the pre-repair generator at e727fbd.
  for(const [options,digest] of [
    [{seed:14,levels:1,biome:"desert",flicker:false},"613f49ad606c07f6c8041851a655c8e4bf26dbaa45f530b5480ee69d3f5a5a5a"],
    [{...recipe,flicker:true,switchbacks:true,outerRidges:true},"dcdcaf5838bae994766ac22c7ee3a514a107079cc3199fbb5d447bff5a1dd402"],
  ]) {
    const raw=legacyAlpineCircuit(options);
    assert.equal(createHash("sha256").update(JSON.stringify(raw)).digest("hex"),digest);
    const before=parseMapText(mapExport(lakeMap(raw))).authored_layout;
    const after=repairAlpine(before);
    assert.ok(checkLiveDistrict(after).bytes<=1024*1024);
    assert.deepEqual(after.spawns,alpineCircuit(options).spawns);
    assert.deepEqual(after.groups,before.groups);
    assert.deepEqual(parkingReturns(after.objects),parkingReturns(before.objects));
    if(options.biome==="desert") assert.equal(after.objects,before.objects);
    else assert.throws(()=>checkLiveDistrict(before),/1 MiB/);
    assert.throws(()=>repairAlpine(after),/original start pads/);
    for(const edit of [
      o=>{o.locked=true;},o=>{o.position[0]+=.00001;},
    ]) {
      const changed=structuredClone(before);
      edit(changed.objects[5]);
      assert.throws(()=>repairAlpine(changed),/custom edits/);
    }
  }
});
