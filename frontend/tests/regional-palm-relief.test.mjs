import assert from "node:assert/strict";
import test from "node:test";
import { BufferAttribute, BufferGeometry } from "three";
import station from "../../avenlab-server/src/world/palmStation.json" with { type: "json" };
import { palmStation } from "../src/world/palmStation.ts";
import { buildBackdrop, reliefSampler } from "../src/world/regionalBackdrop.ts";

test("the station fill clears the rails and walks before the signed ground sector arrives", t => {
  const layers = palmStation();
  t.after(() => layers.forEach(l => l.geometry.dispose()));
  assert.deepEqual(layers.filter(l => l.reliefGround).map(l => l.layer), [5]);
  const { rail, deck, walks, soil } = station;
  // Recenter the near grid across the crossing and over the north lot.
  // Also test the 16 m lattice looking east from the I-5 approach.
  for (const [cx, cz, distant] of [
    [7360, 14656, false], [7424, 14656, false], [7424, 14528, false], [7104, 14656, true],
  ]) {
    const background = buildBackdrop(cx, cz, [layers], distant);
    t.after(() => background.forEach(l => l.geometry.dispose()));
    const surface = reliefSampler(background[0].geometry);
    function check(x, y, z) {
      if (!distant && (Math.abs(x - cx) > 160 || Math.abs(z - cz) > 160)) return;
      assert.ok(surface(x, z) < y - .11, `relief at ${x}, ${z} reaches ${y} from ${cx}, ${cz}`);
    }
    for (const triangles of [deck, walks, soil]) {
      for (const [a, b, c] of triangles) {
        for (const p of [a, b, c]) check(...p);
        check(...a.map((v, i) => (v + b[i] + c[i]) / 3));
      }
    }
    for (const side of [-1, 1]) for (const head of [-1, 1]) {
      const x = rail.x + side * rail.spacing / 2 + head * (1.435 + .07) / 2;
      for (let z = rail.north; z <= rail.south; z++) check(x, rail.y, z);
    }
  }
});

test("narrow earthworks cap a whole relief cell without promoting ordinary scenery", t => {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array([
    7409, 4, 14657, 7409, 4, 14663, 7410, 4, 14657
  ]), 3));
  t.after(() => geometry.dispose());
  for (const reliefGround of [false, true]) {
    const background = buildBackdrop(7424, 14656, [[{ layer: 5, geometry, reliefGround }]], false);
    t.after(() => background.forEach(l => l.geometry.dispose()));
    const terrain = reliefSampler(background[0].geometry);
    for (const x of [7408, 7416]) for (const z of [14656, 14664]) {
      if (reliefGround) assert.ok(Math.abs(terrain(x, z) - 3.88) < .001);
      else assert.ok(terrain(x, z) > 4);
    }
  }
});
