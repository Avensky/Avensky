import assert from "node:assert/strict";
import test from "node:test";
import { coastHeight } from "../src/world/regionalRelief.ts";

test("native east/south coordinates retain land at locations across both surveys", () => {
  // Bounds cover the estimated neighbourhood relief, not the local drive surface.
  for (const [name, x, z, low, high] of [
    ["Point Loma", -6380, -2298, 20, 40],
    ["Barrio Logan", 2980, 1615, 20, 40],
    ["Imperial Beach", 4518, 14751, 2, 15],
  ]) {
    const y = coastHeight(x, z);
    assert.ok(y > low && y < high, `${name} height ${y}`);
  }
});

test("Coronado Bridge has a submerged bed between dry approaches", () => {
  assert.ok(coastHeight(-550, 2650) > 0);
  assert.ok(coastHeight(1800, 2100) > 0);
  for (const [x, z] of [[100, 2700], [500, 2650], [740, 2570], [1006, 2775]]) {
    assert.ok(coastHeight(x, z) < -1, `bay at ${x},${z}`);
  }
});

test("Silver Strand remains dry across the coarse marine gap without closing the bay", () => {
  // Transect from the northern beach to the approach into Imperial Beach.
  for (let i = 0; i <= 100; i++) {
    const x = 2080 + 11.5 * i, z = 9200 + 37 * i;
    assert.ok(coastHeight(x, z) > 0, `strand at ${x},${z}`);
    assert.ok(coastHeight(x - 850, z) < 0, `ocean at z=${z}`);
    assert.ok(coastHeight(x + 1400, z) < 0, `bay at z=${z}`);
  }
});

test("the southern survey seam and the sandbar ends have no height steps", () => {
  for (const x of [1820, 2110, 2319, 2640, 2900, 3000, 4400, 5700]) {
    let previous = coastHeight(x, 8900);
    for (let z = 8901; z <= 13400; z++) {
      const y = coastHeight(x, z);
      assert.ok(Math.abs(previous - y) < 0.05, `step at ${x},${z}`);
      previous = y;
    }
  }
});
