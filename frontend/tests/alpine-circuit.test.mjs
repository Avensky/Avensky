import test from "node:test";
import assert from "node:assert/strict";
import { alpineAlignment, north, south } from "../src/worldBuilder/generation/alpineAlignment.ts";
import { alpineCircuit } from "../src/worldBuilder/generation/alpineCircuit.ts";
import { excavationRun } from "../src/worldBuilder/generation/excavationProfile.ts";
import { railObjects } from "../src/worldBuilder/fences/railRuns.ts";
import { lakeMap } from "../src/worldBuilder/generation/lakeAster.ts";
import { mapExport, parseMapText } from "../src/worldBuilder/document/mapDocument.ts";
import { terrainIndices } from "../src/worldBuilder/document/terrainGrid.ts";
import { parkingReturns } from "../src/worldBuilder/generation/passParking.ts";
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
      assert(Math.abs(y/d)<.113 && Math.abs(y/d-grade)<.01);
      grade=y/d;
      yaw=heading;
    }
    assert(Math.abs(yaw)<.04 && Math.abs(grade)<.005);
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
    same([road.parts[2].size[axis]*road.size[axis]],[Math.hypot(run.b[0]-run.a[0],run.b[2]-run.a[2])+.1]);
    assert(road.parts.slice(1).every(p=>!p.solid && Math.abs((p.rise??0)/p.size[0] - (road.parts[0].rise??0))<1e-8));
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
      for(const [from,to] of [[25,85],[220,280]])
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
  assert(doc.objects.length<2048 && Buffer.byteLength(JSON.stringify(map))<2*1024*1024);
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
