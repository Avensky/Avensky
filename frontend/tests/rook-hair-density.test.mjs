import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BufferAttribute, BufferGeometry, MeshStandardMaterial, ShaderLib, SphereGeometry } from "three";
import { rookHairDensity } from "../src/game/characters/fittedWardrobe/rookHairDensity.ts";
import { hairPortraitFitRevision } from "../src/game/characters/catalogHairImage.ts";
import { scalpContactGeometry } from "../src/game/characters/fittedWardrobe/scalpContact.ts";
import { prepareSharedCutDye } from "../src/game/characters/fittedWardrobe/sharedCutDye.ts";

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
    assert.deepEqual(fitted.slice(shaped ? 18 : 0, original.length), original.slice(shaped ? 18 : 0));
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
    assert.equal(hairPortraitFitRevision(name), name === "natural" ? "rook-natural-v3" : name === "RCut_01" ? "rook-swept-v4" : "rook-contact-v3");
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

test("Natural preserves the original fringe and part while adding crown coverage", () => {
  const source = fixture(28535);
  const p = source.attributes.position;
  p.setXYZ(6, .005, 1.658, .152);  // center tip
  p.setXYZ(7, -.025, 1.685, .15); // other side of the fringe
  p.setXYZ(8, .0224, 1.724, .143); // upper part
  const authored = p.array.slice();
  const q = rookHairDensity("natural", source).attributes.position;
  assert.ok(q.count > p.count);
  assert.deepEqual(q.array.slice(0, authored.length), authored);
  assert.deepEqual(p.array, authored);
});

test("Swept Layers still lifts the center while leaving the outer locks in place", () => {
  const source = fixture(10680);
  const p = source.attributes.position;
  p.setXYZ(6, .005, 1.658, .152);
  p.setXYZ(7, .072, 1.658, .152);
  const q = rookHairDensity("RCut_01", source).attributes.position;
  assert.ok(q.getY(6) > p.getY(6) && q.getY(6) < p.getY(6) + .03);
  assert.ok(q.getX(6) > p.getX(6));
  assert.equal(q.getZ(6), p.getZ(6));
  assert.equal(q.getX(7), p.getX(7));
  assert.equal(q.getY(7), p.getY(7));
});

test("only Swept Layers on Rook softens the mask and matches the backing pigment", () => {
  const shader = (name, rook) => {
    const m = new MeshStandardMaterial({ name, alphaTest: name === "Under strands" ? 0 : .32 });
    prepareSharedCutDye(m, true, rook);
    const src = { uniforms: {}, vertexShader: "#include <begin_vertex>\n#include <skinning_vertex>",
      fragmentShader: "#include <color_fragment>\n#include <lights_physical_fragment>" };
    m.onBeforeCompile(src);
    if (rook) {
      assert.match(src.vertexShader, /cutPart = position.xy .*\n#include <skinning_vertex>/);
      assert.match(src.fragmentShader, /float root = .*cutPart.y.*abs\(cutPart.x\)/);
    } else {
      assert.doesNotMatch(src.vertexShader + src.fragmentShader, /cutPart/);
    }
    return [m.alphaTest, src.fragmentShader, m.customProgramCacheKey()];
  };
  const cards = shader("Chestnut STRAIGHT", true);
  const backing = shader("Under strands", true);
  const other = shader("Chestnut STRAIGHT", false);
  assert.equal(cards[0], .21);
  assert.equal(backing[0], 0);
  assert.equal(other[0], .32);
  assert.notEqual(cards[2], other[2]);
  assert.notEqual(cards[2], backing[2]);
  for (const stage of [cards, backing]) assert.ok(stage[1].includes("vec3(.076, .0284, .013)"));
  // Matching value multipliers in original and dyed modes prevent atlas
  // colors from leaking through. The single backing texel never shades a lock.
  assert.equal(cards[1].split("(1. + .62 * fiber)").length - 1, 2);
  assert.doesNotMatch(cards[1], /mix\([^;]+, diffuseColor\.rgb/);
  assert.match(backing[1], /diffuseColor\.rgb = pigment \* 1\.;/);
  assert.match(cards[1], /mix\(pigment, cutTips/);
  assert.match(cards[1], /mix\(pigment, cutLights/);
  for (const n of ["17", "19", "20"]) {
    assert.equal(hairPortraitFitRevision("RCut_" + n), "rook-contact-v3");
    assert.equal(hairPortraitFitRevision("VCut_" + n), "shared-cut-dye-v1");
  }
});

test("Swept Layers keeps both materials in sync across stock dyes and a reset", () => {
  const catalog = new URL("../../packages/wardrobe-catalog/character-appearance.json", import.meta.url);
  const dyes = JSON.parse(readFileSync(catalog, "utf8")).hair_color;
  const pair = ["Chestnut STRAIGHT", "Under strands"].map(name => {
    const material = new MeshStandardMaterial({ name });
    const set = prepareSharedCutDye(material, true, true);
    const shader = { ...ShaderLib.standard, uniforms: {} };
    material.onBeforeCompile(shader);
    return { set, uniforms: shader.uniforms };
  });
  for (const { id, color, zones } of [...dyes, dyes.find(d => d.id === "original")]) {
    const palette = { base: color, roots: color, highlights: color, tips: color, highlightStrength: 0, tipBlend: 0, ...zones };
    for (const { set, uniforms } of pair) {
      set(palette, id === "original");
      assert.equal(uniforms.cutOriginal.value, Number(id === "original"));
      assert.equal("#" + uniforms.cutBase.value.getHexString(), color);
      assert.equal("#" + uniforms.cutRoots.value.getHexString(), palette.roots);
    }
    assert.deepEqual(pair[0].uniforms, pair[1].uniforms, id);
  }
});

test("04 pulls outlying tips down and inward on both sides", () => {
  const g = fixture(27064);
  for (const [i, sign] of [[6, -1], [7, 1]]) {
    g.attributes.position.setXYZ(i, sign * .10, 1.64, -.014);
    g.attributes.uv.setY(i, 1);
  }
  const fitted = rookHairDensity("RCut_04", g).attributes.position;
  for (const i of [6, 7]) {
    assert.ok(Math.abs(fitted.getX(i)) < .075);
    assert.ok(fitted.getY(i) < 1.64);
  }
});

test("ear adjustment is bilateral and the ponytail length stays free", () => {
  const head = new SphereGeometry(.075, 64, 32).translate(-.0016, 1.682, .053);
  const g = fixture(9);
  const p = g.attributes.position;
  p.setXYZ(0, -.074, 1.66, .058);
  p.setXYZ(1, .071, 1.66, .058);
  p.setXYZ(2, 0, 1.567, -.105);
  p.setXYZ(3, -.0016, 1.699, -.050);
  const fit = id => scalpContactGeometry(id, g, "Chestnut STRAIGHT", head).attributes.position;
  for (const n of ["04", "10", "17", "19", "20"]) {
    const q = fit("RCut_" + n);
    for (const i of [0, 1]) assert.ok(q.getZ(i) > p.getZ(i), n);
  }
  const pony = fit("RCut_19");
  assert.equal(pony.getZ(2), p.getZ(2));
  assert.ok(pony.getZ(3) > fit("RCut_17").getZ(3));
});

test("01 and 04 ear locks follow the head but neck tips keep their spine blend", () => {
  for (const [name, count] of [["RCut_01", 10680], ["RCut_04", 27064]]) {
    const g = fixture(count);
    for (const i of [6, 7]) {
      g.attributes.skinIndex.setXY(i, 8, 5);
      g.attributes.skinWeight.setXY(i, .6, .4);
    }
    g.attributes.position.setXYZ(6, .06, 1.64, .057);
    g.attributes.position.setXYZ(7, .02, 1.58, -.015);
    const weights = rookHairDensity(name, g).attributes.skinWeight;
    assert.equal(weights.getX(6), 1);
    assert.equal(weights.getY(6), 0);
    assert.equal(weights.getY(7), g.attributes.skinWeight.getY(7));
    assert.equal(g.attributes.skinWeight.getY(6), .4);
  }
});
