import assert from "node:assert/strict";
import test from "node:test";
import { emptyLayout, layoutShapeCount, makePieceObject, MAX_LAYOUT_OBJECTS, MAX_LAYOUT_PARTS, parseLayout, pieceById } from "../src/worldBuilder/document/layoutDocument.ts";
import { terrainPatch } from "../src/worldBuilder/document/terrainGrid.ts";
import { colliderBox } from "../src/worldBuilder/generation/excavation.ts";
import { geographicTreeDefinition } from "../src/worldBuilder/generation/geographicTrees.ts";
import { landSurvey } from "../src/worldBuilder/generation/landSurvey.ts";
import { landscapeRoad } from "../src/worldBuilder/generation/lakeAster.ts";
import { furnishWaterfront, isWaterfrontGround, furnishWaterfrontAreas, planWaterfrontAreaFurnishings, planWaterfrontPatchFurnishings, waterfrontAreaSites } from "../src/worldBuilder/generation/waterfrontPlanting.ts";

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

test("area automation finds scoped shoreline terrain and preserves all-map access, spawns and neighboring parcels", () => {
  const park = parcel("grass-beside-bay", "grass"), beach = parcel("small-beach", "sand", 104);
  const duplicate = {...park, id:"overlapping-lawn"};
  const inland = parcel("inland-grass", "grass", -260), high = parcel("clifftop", "sand", 104, 40);
  high.position[2] += 155;
  const named = parcel("district-west-waterfront-park", "grass", 590);
  const basin = colliderBox("basin", "coastal-water-visual", [52,-1,0], [48,1,200], "#22778e", 0, false);
  const objects = [inland, park, beach, duplicate, high, named, basin];
  assert.deepEqual(waterfrontAreaSites(objects).map(s=>s.id), [park.id,beach.id,duplicate.id,named.id]);
  assert.deepEqual(waterfrontAreaSites(objects, new Set()), []);
  const scope = new Set([park.id,beach.id,duplicate.id,inland.id]);
  const initial = furnishWaterfrontAreas(objects, "marina-cove", 19, scope);
  assert.deepEqual(initial.map(s=>s.site.id), [park.id,beach.id,duplicate.id]);
  assert.ok(initial[0].addedPieces.length && initial[1].addedPieces.length);
  assert.deepEqual(initial[2].addedPieces, []);
  const beachAnchor = initial[1].addedPieces.find(o=>o.id.endsWith("-0"));
  const parkAnchor = initial[0].addedPieces.find(o=>o.id.endsWith("-0"));
  const access = colliderBox("outside-scope-ramp","gangway",beachAnchor.position,[6,.5,7],"#aa9977",25,false);
  const added = furnishWaterfrontAreas([...objects,access], "marina-cove", 19, scope,[parkAnchor.position]).flatMap(s=>s.addedPieces);
  assert.ok(added.length);
  assert.ok(!added.some(o => o.id===parkAnchor.id || o.id===beachAnchor.id));
  assert.deepEqual(furnishWaterfrontAreas([...objects,access,...added],"marina-cove",19,scope,[parkAnchor.position]).flatMap(s=>s.addedPieces),[]);
  assert.deepEqual(initial, furnishWaterfrontAreas(objects, "marina-cove", 19, scope));
  assert.notDeepEqual(initial, furnishWaterfrontAreas(objects, "marina-cove", 91, scope));
});

test("a broad ocean tile only furnishes land with an actual shoreline and leaves its remote interior clear", () => {
  const ocean = colliderBox("offshore", "excavated-water", [0,-1,0], [1200,1,800], "#22778e", 31, false);
  const unrelated = parcel("land-over-buried-water", "grass", 250);
  const submerged = parcel("submerged-sand", "sand", 400,-3);
  // Two ocean tiles run beneath flat dry land. Their shared seam is not a beach.
  const buriedLawn = parcel("inland-lawn-above-ocean-seam", "grass");
  const seaHalf = side => colliderBox("sea-"+side,"coastal-water-visual",[250*side,-1,0],[500,1,500],"#22778e",0,false);
  assert.deepEqual(waterfrontAreaSites([buriedLawn,seaHalf(-1),seaHalf(1)]), []);
  const rows = [-75,0,75].map(z=>[-120,-100,-80,-40,0,40,100,160].map(x=>[x,x < -90 ? -2 : 2,z]));
  const sand = terrainPatch("wide-intertidal-mesh", "Wide sandy beach", rows, "#b9ad7d","terrain-grid","sand");
  assert.deepEqual(waterfrontAreaSites([unrelated,submerged,sand,ocean]), [sand]);
  const added = furnishWaterfrontAreas([unrelated,submerged,sand,ocean], "marina-cove", 7)[0].addedPieces;
  assert.ok(added.length > 0);
  for (const prop of added) {
    assert.ok(prop.position[0] >= -90 && prop.position[0] <= -58);
    assert.ok(prop.position[1] >= .9);
  }
});

test("whole amenity groups share remaining object and shape budgets across shoreline parcels", () => {
  const north = parcel("north-waterfront-park","grass"), south = parcel("south-waterfront-park","grass",160);
  const full = furnishWaterfrontAreas([north,south],"marina-cove",23).flatMap(s=>s.addedPieces);
  const slot = item => item.id.slice(0,item.id.lastIndexOf("-"));
  const spare = colliderBox("other","floor",[800,1,800],[4,1,4],"#556677");
  const inputs = [north,south];
  for (const piece of ["glb-road_narrow","fuel-station","kit-highway_25_wide_straight_level","vehicle-ae86"])
    inputs.push(makePieceObject(pieceById(piece), piece, piece, [720,0,720],0));
  // The catalog road has five solid roles, the model has three, and the highway kit
  // consumes one kit, six runtime lamps and 42 fitted rail panels; a parked car uses zero.
  assert.deepEqual(inputs.slice(2).map(o=>layoutShapeCount([o])),[5,3,49,0]);
  const byObjects = [...inputs];
  while (byObjects.length < MAX_LAYOUT_OBJECTS-8) byObjects.push({...spare,id:"existing-"+byObjects.length});
  const byShapes = [...inputs];
  let fill = MAX_LAYOUT_PARTS - 8 - layoutShapeCount(byShapes);
  while (fill > 0) {
    const count = Math.min(512,fill);
    byShapes.push({...spare,id:"compound-"+byShapes.length,parts:Array(count).fill(spare.parts[0])});
    fill -= count;
  }
  for (const [objects,limit] of [[byObjects,"objects"],[byShapes,"shapes"]]) {
    const scope = new Set([north.id,south.id]);
    const plan = planWaterfrontAreaFurnishings(objects,"marina-cove",23,scope);
    assert.deepEqual(plan.limits,[limit]);
    assert.equal(plan.possibleCount,full.length);
    assert.equal(plan.capacityLimited,true);
    assert.ok(plan.sites.every(s=>s.addedPieces.length));
    const admitted = plan.sites.flatMap(s=>s.addedPieces);
    for (const key of new Set(admitted.map(slot))) {
      assert.deepEqual(admitted.filter(o=>slot(o)===key).map(o=>o.id),full.filter(o=>slot(o)===key).map(o=>o.id));
    }
    const doc = parseLayout({...emptyLayout("test"),objects:[...objects,...admitted]});
    const repeat = planWaterfrontAreaFurnishings(doc.objects,"marina-cove",23,scope);
    assert.equal(repeat.sites.flatMap(s=>s.addedPieces).length,0);
    assert.deepEqual(repeat.limits,[limit]);
    const manual = planWaterfrontPatchFurnishings(objects,"marina-cove",23,north.id);
    assert.deepEqual(manual.limits,[limit]);
    assert.equal(manual.sites.length,1);
    parseLayout({...emptyLayout("test"),objects:[...objects,...manual.sites[0].addedPieces]});
  }
});

test("coastal furnishings on a valid terrain near the supported coordinate boundary can be exported", () => {
  const edge = parcel("waterfront-park","grass",99998);
  const {sites} = planWaterfrontPatchFurnishings([edge],"marina-cove",15,edge.id);
  const added = sites[0].addedPieces;
  assert.ok(added.length);
  assert.ok(added.every(o => o.position[0] <= 100000));
  parseLayout({...emptyLayout("test"),objects:[edge,...added]});
});

test("a full visitor lot shares the park preview budget and cannot be partially admitted", () => {
  const lawn = parcel("bay-waterfront-park", "grass");
  const road = landscapeRoad([[-23,3,-89],[-23,3,89]], "park-street", () => "Park access");
  const original = [lawn, ...road];
  const propose = objects => planWaterfrontPatchFurnishings(objects, "yacht-basin", 17, lawn.id, [], true);
  const full = propose(original);
  const lot = full.sites[0].addedPieces.filter(piece => piece.id.includes("-shore-parking-"));
  assert.equal(full.parkingLots, 1);
  assert.ok(lot.some(piece => piece.piece === "parking-bay"));
  const spare = colliderBox("spare", "floor", [600,0,600], [2,1,2], "#778899");
  for (const limit of ["objects", "shapes"]) {
    const objects = [...original];
    if (limit === "objects") {
      while (objects.length <= MAX_LAYOUT_OBJECTS - lot.length) objects.push({...spare, id:"spare-" + objects.length});
    } else {
      let fill = MAX_LAYOUT_PARTS - layoutShapeCount(objects) - layoutShapeCount(lot) + 1;
      while (fill > 0) {
        const count = Math.min(512, fill);
        objects.push({...spare, id:"spare-" + objects.length, parts:Array(count).fill(spare.parts[0])});
        fill -= count;
      }
    }
    const result = propose(objects);
    assert.deepEqual(result.limits, [limit]);
    assert.equal(result.parkingLots, 0);
    const additions = result.sites[0].addedPieces;
    assert.ok(additions.length > 0 && additions.every(piece => !piece.id.includes("-shore-parking-")));
    parseLayout({...emptyLayout("test"), objects:[...objects, ...additions]});
  }
});

test("an area pass keeps an inland road on a broad waterfront parcel free of visitor parking", () => {
  const rows = [-50,50].map(z => [[-220,3,z],[0,3,z],[100,3,z]]);
  const lawn = terrainPatch("wide-lawn", "Regional shoreline", rows, "#839369", "terrain-grid", "grass");
  const sea = colliderBox("bay", "excavated-water", [121,-1,0], [42,1,110], "#578e87", 0, false);
  const road = landscapeRoad([[-150,3,-50],[-150,3,50]], "inland", () => "Inland access");
  const base = [lawn, sea, ...road];
  assert.equal(planWaterfrontPatchFurnishings(base, "marina-cove", 17, lawn.id, [], true).parkingLots, 1);
  const area = planWaterfrontAreaFurnishings(base, "marina-cove", 17, undefined, [], true);
  assert.equal(area.sites.length, 1);
  assert.equal(area.parkingLots, 0);
  const beach = {...lawn, terrain:{...lawn.terrain,surface:"sand"}};
  assert.equal(planWaterfrontPatchFurnishings([beach, ...road], "marina-cove", 17, beach.id, [], true).parkingLots, 0);
});
