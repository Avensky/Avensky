import assert from "node:assert/strict";
import test from "node:test";
import { pieceById } from "../src/worldBuilder/document/layoutDocument.ts";
import { terrainPatch } from "../src/worldBuilder/document/terrainGrid.ts";
import { colliderBox } from "../src/worldBuilder/generation/excavation.ts";
import { geographicTreeDefinition } from "../src/worldBuilder/generation/geographicTrees.ts";
import { landSurvey } from "../src/worldBuilder/generation/landSurvey.ts";
import { furnishWaterfront, isWaterfrontGround } from "../src/worldBuilder/generation/waterfrontPlanting.ts";

function parcel(id, surface, cx = 0, elevation = 3) {
  const rows = [-90, 0, 90].map(z => [-28, 0, 28].map(x => [cx + x, elevation, z]));
  return terrainPatch(id, id, rows, "#b9ad7d", "terrain-grid", surface);
}

test("three waterfront landscapes use editable, measured plants and furnishings appropriate to the shore", () => {
  const park = parcel("waterfront-park", "grass"), beach = parcel("waterfront-beach", "sand", 80);
  const inputs = [park, beach];
  for (const [style, required] of [
    ["yacht-basin", ["coastal-feather-palm", "stage-tree-sycamore", "stage-prop-23"]],
    ["marina-cove", ["stage-prop-9", "harbor-chair", "stage-prop-166", "stage-tree-pine-torrey-bluff"]],
    ["dune-beach", ["scenic-grass-grid-light", "stage-tree-pine-torrey-bluff"]],
  ]) {
    const out = furnishWaterfront(inputs, style, 17);
    assert.deepEqual(out, furnishWaterfront(inputs, style, 17));
    assert.notDeepEqual(out.map(o=>o.position), furnishWaterfront(inputs, style, 29).map(o=>o.position));
    assert.equal(new Set(out.map(o=>o.id)).size, out.length);
    for (const kind of required) assert.ok(out.some(o=>o.piece === kind), style + " " + kind);
    if (style === "dune-beach") assert.ok(out.every(o=>required.includes(o.piece)));
    for (const o of out) {
      assert.equal(o.locked, false);
      assert.equal(o.position[1], 3);
      if (o.piece.startsWith("stage-tree-")) assert.equal(geographicTreeDefinition(o).kind, "tree");
      if (o.piece === "scenic-grass-grid-light") { assert.equal(o.solid, false); continue; }
      const piece = pieceById(o.piece);
      assert.deepEqual(o.parts, piece.parts);
      assert.equal(o.solid, piece.solid !== false);
    }
    // Editing an individual seat or tree does not make a replacement appear on the next pass.
    const edited = out.map((o, i) => i === 0 ? {...o, position:[o.position[0]+.5,3,o.position[2]]} : o);
    assert.deepEqual(furnishWaterfront([...inputs,...edited], style, 17), []);
  }
});

test("selected existing terrain uses its rotated triangles, excludes infrastructure, and protects spawns", () => {
  const patch = parcel("outer-bay-grass", "grass");
  patch.yaw = 38;
  patch.size[1] = 2;
  patch.terrain.points.forEach(p => p[1] = .5 + p[0] * .45);
  assert.equal(isWaterfrontGround(patch), true);
  for (const id of ["waterfront-bed", "district-2-waterfront-bed"])
    assert.equal(isWaterfrontGround({...patch, id, terrain:{...patch.terrain, surface:"sand"}}), false);
  assert.deepEqual(furnishWaterfront([patch], "yacht-basin", 42), []);
  const original = furnishWaterfront([patch], "yacht-basin", 42, patch.id);
  const survey = landSurvey([patch]);
  assert.ok(original.length > 15);
  for (const prop of original) assert.equal(prop.position[1], survey(prop.position[0],prop.position[2]));
  const anchors = original.filter(o => o.id.endsWith("-0"));
  const [target, peer, trail, blocked] = [1,3,5,7].map(i=>anchors[i]);
  const water = colliderBox("water","coastal-water-visual",[target.position[0],1,target.position[2]],[.5,4,.5],"#22778e",28,false);
  const walkway = colliderBox("existing-gangway", "gangway",[peer.position[0],0,peer.position[2]],[2,.6,10],"#9f8c72",-63,false);
  const [x,y,z] = trail.position;
  const track = terrainPatch("trail","Existing access",[[[x-2,y,z-4],[x+2,y,z-4]],[[x-2,y,z+4],[x+2,y,z+4]]],"#886c49","terrain-grid","dirt");
  const out = furnishWaterfront([patch,water,walkway,track], "yacht-basin", 42, patch.id, [blocked.position]);
  for (const closed of [target, peer, trail, blocked]) assert.ok(!out.some(o => o.id === closed.id), closed.id);
  assert.ok(out.length > 0 && out.length < original.length);
  // A saved access trail cannot itself be selected as a beach.
  assert.equal(isWaterfrontGround({...patch, terrain:{...patch.terrain, trail:true}}), false);
  assert.deepEqual(furnishWaterfront([patch,track], "marina-cove", 9, track.id), []);
});

test("a submerged or steep sand parcel stays open and dry beach objects stay on the upper strand", () => {
  const sand = parcel("waterfront-beach","sand");
  const flood = colliderBox("rising-water","excavated-water",[0,2,0],[80,1.6,200],"#22778e",0,false);
  assert.deepEqual(furnishWaterfront([sand, flood],"dune-beach",19), []);
  sand.size[1] = 80;
  sand.terrain.points.forEach(p=>p[1] = p[0]+.5);
  assert.deepEqual(furnishWaterfront([sand],"yacht-basin",19), []);
  sand.size[1] = 1.8;
  const dry = furnishWaterfront([sand],"marina-cove",19);
  assert.ok(dry.length);
  for (const o of dry) assert.ok(o.position[1] >= sand.position[1] + .38*sand.size[1]);
});

test("two appended parks preserve independent placements when furnishing an existing district again", () => {
  const p = parcel("waterfront-park","grass");
  const a = furnishWaterfront([p], "marina-cove", 8);
  const move = (o,n) => ({...o,id:"district-"+n+"-"+o.id,position:[o.position[0]+200*n,o.position[1],o.position[2]]});
  const first = [p,...a].map(o=>move(o,1)), second = move(p,2);
  assert.deepEqual(furnishWaterfront([...first,second],"marina-cove",8,first[0].id), []);
  const next = furnishWaterfront([...first,second],"marina-cove",8,second.id);
  assert.deepEqual(next.map(o=>o.id),a.map(o=>move(o,2).id));
  assert.equal(new Set([...first,...next].map(o=>o.id)).size,first.length+next.length);
});

test("seating follows the water on either side of an existing shore", () => {
  const patch = parcel("harbor-lawn", "grass");
  for (const side of [-1,1]) {
    const water = colliderBox("bay", "coastal-water-visual",[side*60,-3,0],[20,2,330],"#22778e",0,false);
    const planting = furnishWaterfront([patch,water], "yacht-basin", 7, patch.id);
    const benches = planting.filter(o=>o.piece === "stage-prop-166" && o.id.endsWith("-0"));
    assert.ok(benches.length >= 2);
    for (const bench of benches) assert.ok(side*Math.sin(bench.yaw*Math.PI/180) > .99);
  }
});
