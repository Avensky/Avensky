import test from "node:test";
import assert from "node:assert/strict";
import { BufferAttribute, BufferGeometry } from "three";
import { rookHairDensity } from "../src/game/characters/fittedWardrobe/rookHairDensity.ts";
import { hairPortraitFitRevision } from "../src/game/characters/catalogHairImage.ts";

function fixture(count) {
  const source = new BufferGeometry();
  const p = new Float32Array(count * 3);
  for (const [i, y] of [1.767, 1.702, 1.608].entries()) {
    const x = i === 1 ? .077 : 0;
    p.set([x, y, .05, x + .003, y, .05, x, y, .054], i * 9);
  }
  source.setAttribute("position", new BufferAttribute(p, 3));
  source.setAttribute("uv", new BufferAttribute(new Float32Array(count * 2).fill(.375), 2));
  source.setAttribute("skinIndex", new BufferAttribute(new Uint16Array(count * 4).fill(8), 4));
  const weights = new Uint8Array(count * 4);
  for (let i = 0; i < count; i++) weights[4 * i] = 255;
  source.setAttribute("skinWeight", new BufferAttribute(weights, 4, true));
  source.setIndex([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  return source;
}

for (const [name, count] of [["RCut_01", 10680], ["RCut_10", 22815], ["RCut_04", 27064], ["natural", 28535]]) {
  test(name + " fills crown and ear areas, preserving nape, weights and source", () => {
    const source = fixture(count);
    const original = source.attributes.position.array.slice();
    const result = rookHairDensity(name, source);
    assert.equal(result, rookHairDensity(name, source));
    assert.deepEqual([...result.index.array], [...source.index.array, count, count+1, count+2, count+3, count+4, count+5]);
    assert.deepEqual(source.attributes.position.array, original);
    const shaped = name === "RCut_01";
    const fitted = result.attributes.position.array;
    assert.deepEqual(fitted.slice(shaped ? 9 : 0, original.length), original.slice(shaped ? 9 : 0));
    if (shaped) {
      assert.ok(fitted[1] > original[1]);
      assert.notEqual(fitted[2], original[2]);
    }
    for (let i = 0; i < 6; i++) {
      const j = i + count;
      assert.notEqual(result.attributes.position.getZ(j), source.attributes.position.getZ(i));
      assert.equal(result.attributes.skinIndex.getX(j), 8);
      assert.equal(result.attributes.skinWeight.getX(j), 1);
      assert.equal(result.attributes.uv.getX(j), .375);
    }
    assert.equal(result.attributes.skinWeight.normalized, true);
    assert.equal(hairPortraitFitRevision(name), shaped || name === "natural" ? "rook-density-v2" : "rook-density-v1");
    source.dispose();
    assert.notEqual(rookHairDensity(name, source), result);
  });
}

test("other rigs, changed exports and unsupported geometry pass through", () => {
  const g = fixture(10680);
  for (const name of ["VCut_01", "RCut_02", "RCut_04"]) assert.equal(rookHairDensity(name, g), g);
  assert.equal(hairPortraitFitRevision("RCut_02"), "shared-cut-dye-v1");
  g.deleteAttribute("skinWeight");
  assert.equal(rookHairDensity("RCut_01", g), g);
});

test("fringe fitting lifts the center while leaving the outer locks in place", () => {
  for (const [name, count] of [["natural", 28535], ["RCut_01", 10680]]) {
    const source = fixture(count);
    const p = source.attributes.position;
    p.setXYZ(6, .005, 1.658, .152);
    p.setXYZ(7, .072, 1.658, .152);
    const q = rookHairDensity(name, source).attributes.position;
    assert.ok(q.getY(6) > p.getY(6) && q.getY(6) < p.getY(6) + .03);
    assert.ok(name === "natural" ? q.getX(6) < p.getX(6) : q.getX(6) > p.getX(6));
    assert.equal(q.getZ(6), p.getZ(6));
    assert.equal(q.getX(7), p.getX(7));
    assert.equal(q.getY(7), p.getY(7));
  }
});
