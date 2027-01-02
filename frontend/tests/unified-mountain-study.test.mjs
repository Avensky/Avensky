import test from "node:test";
import assert from "node:assert/strict";
import RAPIER from "@dimforge/rapier3d-compat";
import {makeWorld} from "./fixtures/threeCityCollisionWorld.mjs";
import {emptyLayout,parseLayout,pieceById} from "../src/worldBuilder/document/layoutDocument.ts";
import {buildDrivingMap} from "../src/navigation/lanes/drivingLanes.ts";
import {mountainStudy,mountainSites} from "../src/worldBuilder/generation/mountainStudy.ts";
import {lengthXZ,lerp} from "../src/worldBuilder/generation/railCrossings.ts";

await RAPIER.init();
for(const site of Object.keys(mountainSites)){
  test(site+" has two complete lane cycles and no terrain breaking through the road",()=>{
    const {stats,roads,land,waters,path}=mountainStudy(site);
    const layout=parseLayout({...emptyLayout("binational_practice"),objects:[...roads,...land,...waters]});
    assert.deepEqual(path[0],path.at(-1));
    assert.ok(stats.candidates>1 && stats.distance>900 && stats.verticalRange>24);
    assert.ok(stats.maxCenterCut<(site==="helix"?8:18));
    const {lanes}=buildDrivingMap(roads);
    assert.equal(lanes.length,roads.length*2);
    const seen=new Set();
    for(let start=0;start<lanes.length;start++){
      if(seen.has(start))continue;
      let i=start;
      for(let j=0;j<roads.length;j++){
        assert.ok(!seen.has(i));
        seen.add(i);
        assert.equal(lanes[i].next.length,1);
        i=lanes[i].next[0];
      }
      assert.equal(i,start);
    }
    const world=makeWorld(layout),baseline=makeWorld({...layout,objects:roads});
    try{
      for(let i=0;i<roads.length;i++){
        const a=path[i],b=path[i+1],span=lengthXZ(a,b);
        assert.ok(Math.abs(a[1]-b[1])/span<=.120001);
        for(const side of [-2.25,0,2.25])for(let j=0;j<Math.ceil(span);j++){
          const [x,y,z]=lerp(a,b,j/Math.ceil(span));
          const ray=new RAPIER.Ray({x:x+side*(b[2]-a[2])/span,y:y+3,z:z-side*(b[0]-a[0])/span},{x:0,y:-1,z:0});
          const deck=baseline.castRay(ray,6,true),full=world.castRay(ray,6,true);
          assert.ok(deck && full,"missing surface at "+[i,j,side]);
          assert.ok(Math.abs(deck.toi-3)<.16,"uneven road at "+[i,j,side,deck.toi]);
          assert.ok(Math.abs(deck.toi-full.toi)<.002,"raised ground at "+[i,j,side,deck.toi,full.toi]);
        }
      }
    }finally{world.free();baseline.free();}
  });
}
test("ridge lift and grade cap are adjustable within finite bounds",()=>{
  const study=mountainStudy("helix",1.28,.085);
  assert.ok(study.stats.maxGrade<=.085001);
  for(const [boost,grade] of [[NaN,.12],[1.51,.12],[1,Infinity],[1,.01]])
    assert.throws(()=>mountainStudy("helix",boost,grade),/grade/);
});

// Each row is a six-bit occupancy mask along Z, ordered by height then X.
// Pin the complete 12 m rock grid from each original fabrication recipe.
test("shared rock generation preserves the tunnel, canal bed and non-solid water", () => {
  const layouts = {
    "mountain-canal-cut": [63,63,0,0,63,63, 30,63,63,63,63,30, 0,12,30,30,12,0],
    "mountain-curved-tunnel": [15,15,3,1,32,60, 62,62,62,62,60,0, 24,60,60,24,0,0],
  };
  for (const [id, expected] of Object.entries(layouts)) {
    const parts = pieceById(id).parts;
    const rock = id === "mountain-canal-cut" ? parts.slice(0,-2) : parts;
    if (rock !== parts) {
      assert.deepEqual(parts.slice(-2).map(p => [p.position, p.size, p.solid !== false]), [
        [[0,.045,0],[.34,.09,1],true], [[0,.17,0],[.33,.015,1],false],
      ]);
    }
    const rows = Array(18).fill(0);
    for (const {position:[x,y,z], size:[width,height,length], solid} of rock) {
      assert.deepEqual([width,height,solid !== false],[1/6,1/3,true]);
      const row = Math.floor(3*y)*6 + Math.round(x*6+2.5);
      const start = Math.round(6*(z+.5-length/2));
      for (let i=start; i<start+Math.round(6*length); i++) {
        const bit = 1 << (5-i);
        assert.equal(rows[row] & bit, 0, "overlapping rock cells");
        rows[row] |= bit;
      }
    }
    assert.deepEqual(rows, expected, id);
  }
});
