import assert from "node:assert/strict";
import test from "node:test";
import { hortonBlockPlan, hortonPlat } from "../src/worldBuilder/generation/cityPlanningBlocks.ts";

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, a + " differs from " + b);

test("a typical Horton block contains twelve street-facing 50 × 100 ft parcels and no internal streets", () => {
  const plan = hortonBlockPlan({ columns: 1, rows: 1 });
  const [block] = plan.blocks;
  near(block.width, 60.96);
  near(block.depth, 91.44);
  assert.equal(plan.streets.length, 4);
  for (const street of plan.streets) near(street.width, 24.384);
  assert.equal(plan.parcels.length, 12);
  near(plan.parcels.reduce((area, p) => area + p.width * p.depth, 0), block.width * block.depth);
  for (const frontage of ["west", "east"]) {
    const side = frontage === "west" ? -1 : 1;
    const row = plan.parcels.filter(p => p.frontage === frontage).sort((a, b) => a.z - b.z);
    assert.equal(row.length, 6);
    let next = -block.depth / 2;
    for (const lot of row) {
      assert.equal(lot.blockId, block.id);
      near(lot.width, 30.48);
      near(lot.depth, 15.24);
      near(lot.x + side * lot.width / 2, block.x + side * block.width / 2);
      near(lot.z - lot.depth / 2, next);
      next += lot.depth;
    }
    near(next, block.depth / 2);
  }
  assert.match(hortonPlat.source, /sandiego\.gov/);
});

test("neighboring blocks share street segments and compression keeps street width independent", () => {
  const options = { columns: 2, rows: 3, blockScale: 0.5, streetScale: 0.75 };
  const plan = hortonBlockPlan(options);
  assert.deepEqual(plan, hortonBlockPlan(options));
  assert.equal(plan.blocks.length, 6);
  assert.equal(plan.parcels.length, 72);
  assert.equal(plan.streets.length, 17);
  const nodes = new Map();
  const sq = p => p.join(",");
  for (const street of plan.streets) {
    near(street.width, 18.288);
    for (const point of [street.from, street.to]) nodes.set(sq(point), 1 + (nodes.get(sq(point)) ?? 0));
  }
  assert.equal(nodes.size, 12);
  assert.equal([...nodes.values()].filter(n => n === 4).length, 2);
  for (const block of plan.blocks) {
    near(block.width, 30.48);
    near(block.depth, 45.72);
  }
  near(plan.width, 2 * 30.48 + 3 * 18.288);
  near(plan.depth, 3 * 45.72 + 4 * 18.288);
});

test("invalid counts and scales are rejected before producing geometry", () => {
  for (const options of [{columns:0},{rows:-1},{columns:2.5},{rows:Infinity},{blockScale:0},{streetScale:NaN}]) {
    assert.throws(() => hortonBlockPlan(options), RangeError);
  }
});
