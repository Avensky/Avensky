import assert from "node:assert/strict";
import test from "node:test";
import {terrainPatch} from "../src/worldBuilder/document/terrainGrid.ts";
import {fitThroughDeck,screenThroughDeck} from "../scripts/ysidro-through-deck.mjs";

function ribbon(name, a, b, half = 3) {
  const dx = b[0]-a[0], dz = b[2]-a[2], length = Math.hypot(dx,dz);
  const rows = [a,b].map(([x,y,z]) => [-1,1].map(s => [x+s*half*dz/length,y,z-s*half*dx/length]));
  const mesh = terrainPatch(name,name,rows,"#555","terrain-grid","firm");
  mesh.terrain.traffic = "two-way";
  return mesh;
}
const start = [-10,4,0], pin = [0,4,0];

test("the outside gap and inside overlap close on left and right turns", () => {
  for (const z of [-4,4]) {
    const input = [ribbon("a",start,pin),ribbon("b",pin,[10,4,z])];
    const original = structuredClone(input);
    const {seam,pavement} = fitThroughDeck(...input);
    const before = screenThroughDeck(input,seam), after = screenThroughDeck(pavement,seam);
    assert.ok(before.missing > 0 && before.doubleSupport > 0);
    assert.deepEqual(after,{samples:198,missing:0,doubleSupport:0,wrongHeight:0});
    assert.deepEqual(input,original);
    assert.deepEqual(pavement.map(p => [p.id,p.terrain.traffic]),[["a","two-way"],["b","two-way"]]);
  }
});

test("separate levels, different widths and a sloping tie require a different design", () => {
  const a = ribbon("a",start,pin);
  assert.throws(() => fitThroughDeck(a,ribbon("b",[0,7,0],[10,7,3])),/distinct deck pins/);
  assert.throws(() => fitThroughDeck(a,ribbon("b",pin,[10,4,3],5)),/taper/);
  assert.throws(() => fitThroughDeck(a,ribbon("b",pin,[10,5,3])),/level landing/);
  assert.throws(() => fitThroughDeck(a,ribbon("b",pin,[-10,4,0])));
});
