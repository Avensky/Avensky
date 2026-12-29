import test from "node:test";
import assert from "node:assert/strict";
import { buildBaySector } from "../src/worldBuilder/roads/baySector.ts";
import { prepareRoad } from "../src/world/regionalRoadPreparation.ts";

const flat = { positions: [-35,0,0, -35,0,80, 35,0,0, 35,0,80], indices: [0,1,2,2,1,3] };
const empty = { positions: [], indices: [] };
function piece(profile, width=19) {
  return { id:"study", source:"synthetic", structure:"road", profile,
    guide:[[0,.06,0],[0,.06,40],[0,.06,80]], availableWidths:[width,width,width] };
}
test("the regional client receives the authored lanes and solid geometry from one export", () => {
  for (const [profile, count, dashes] of [["i5Through",4,3],["strand",4,2],["coronado",5,3]]) {
    const out=buildBaySector([piece(profile)],flat);
    assert.equal(out.inventory[0].lanes.length,count);
    const layers=prepareRoad({id:1,surface:out.surface,paint:out.paint});
    assert.deepEqual(layers.map(l=>l.layer),[1,2,3,4]);
    assert.ok(layers.every(l=>l.geometry.getIndex()),"no estimated markings on the exported section");
    const pavement=layers[1].geometry;
    assert.deepEqual([...pavement.index.array], out.roadTriangles.indices);
    assert.deepEqual([...pavement.attributes.position.array],
      [...Float32Array.from(out.roadTriangles.positions)]);
    const white=layers[2].geometry;
    const marks=white.getAttribute("position");
    const interior = [];
    for (let i=0;i<marks.count;i++) {
      const x=marks.getX(i), z=marks.getZ(i);
      if (Math.abs(x)<6 && Math.abs(z-10)<.01) {
        if (!interior.some(t => Math.abs(x-t)<.2)) interior.push(x);
      };
    }
    assert.equal(interior.length,dashes);
  }
});

test("a named Palm entrance stays one-way on two graded lanes across the open span", () => {
  const ramp={...piece("palmNorthFlyover",10),structure:"span",guide:[[0,8,0],[0,8.3,40],[0,8,80]],
    leftShoulders:[.6,.6,.6],rightShoulders:[1.8,1.8,1.8]};
  const out=buildBaySector([ramp],empty);
  assert.equal(out.inventory[0].lanes.length,2);
  for (const l of out.inventory[0].lanes) assert.deepEqual(l.points.map(p=>p[1]), [8,8.3,8]);
  const layers=prepareRoad({id:1,surface:out.surface,paint:out.paint});
  assert.deepEqual(layers.map(l=>l.layer),[2,3,4]);
  const inner=layers[2].geometry.attributes.position;
  for(let i=0;i<inner.count;i++) assert.ok(inner.getX(i)>3,"yellow boundary stays inside, never down the center");
});

test("reject a missing profile, anonymous ownership, empty bank or narrowed shoulder", () => {
  assert.throws(()=>buildBaySector([piece(undefined)],flat),/Confirm/);
  assert.throws(()=>buildBaySector([{...piece("strand"),source:""}],flat),/ownership/);
  assert.throws(()=>buildBaySector([{...piece("strand"),structure:"bank"}],empty),/ground/);
  assert.throws(()=>buildBaySector([piece("i5Through",8)],flat),/wider pavement/);
  assert.throws(()=>buildBaySector([piece("strand",17.8)],flat),/wider pavement/);
  assert.throws(()=>buildBaySector([piece("palmNorthFlyover")],flat),/shoulder/);
});

test("support must be present under the actual road, and absent in the opening", () => {
  const moved={...flat, positions:flat.positions.map((v,i)=>i%3===0 ? v+100 : v)};
  assert.throws(()=>buildBaySector([piece("strand")],moved),/missing ground/);
  assert.throws(()=>buildBaySector([{...piece("coronado"),structure:"span"}],flat),/bridge opening/);
  const mound={...flat,positions:flat.positions.map((v,i)=>i%3===1 ? v+2 : v)};
  assert.throws(()=>buildBaySector([piece("strand")],mound),/intersects/);
});
