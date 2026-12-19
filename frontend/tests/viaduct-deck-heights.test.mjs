import assert from "node:assert/strict";
import test from "node:test";
import { terrainPatch } from "../src/worldBuilder/document/terrainGrid.ts";
import { measureDeckHeights } from "../../scripts/validation/viaduct-deck-heights.mjs";

test("all four GPS traces follow both collision faces through each viaduct diagonal", () => {
  const report=measureDeckHeights();
  assert.equal(report.sections,15);
  assert.equal(report.panels,170);
  assert.equal(report.breaks,4*report.panels);
  assert.equal(report.samples,5*report.breaks);
  assert.ok(report.worst.errorM<1e-6,JSON.stringify(report.worst));
});

// Synthetic, deliberately twisted deck with tall parapets and one raised corner.
function twisted(id,y) {
  const deck=terrainPatch(id,id,[
    [[-5,4,0],[-4,0,0],[4,0,0],[5,4,0]],
    [[-5,4,16],[-4,0,16],[4,2,16],[5,4,16]],
  ],"#444444","terrain-grid","firm");
  deck.yaw=37;
  deck.position=[123,y,-45];
  return deck;
}

test("stacked decks keep independent heights and an unsplit line measurably misses the diagonal", () => {
  const lower=twisted("lower",3), upper=twisted("upper",12);
  for (const order of [[lower,upper],[upper,lower]]) {
    const report=measureDeckHeights(order);
    assert.equal(report.samples,40);
    assert.ok(report.worst.errorM<1e-6);
    // At 3/8 and 5/8 of the width, linear error is 2 * 3/8 * 5/8.
    assert.ok(Math.abs(report.worstUnsplit.errorM-.46875)<1e-6);
  }
});

test("missing or collapsed panels cannot pass by sampling a neighboring level", () => {
  const upper=twisted("upper",12), lower=twisted("lower",3);
  assert.throws(()=>measureDeckHeights([]), /No viaduct/);
  lower.solid=false;
  assert.throws(()=>measureDeckHeights([upper,lower]), /Invalid deck lower/);
  lower.solid=true;
  lower.size[2]=0;
  assert.throws(()=>measureDeckHeights([upper,lower]), /Missing diagonal/);
});
