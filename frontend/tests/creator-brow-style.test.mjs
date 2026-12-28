import assert from "node:assert/strict";
import test from "node:test";
import { MathUtils, MeshStandardMaterial, ShaderLib, Texture } from "three";
import { readFileSync } from "node:fs";
import { browProfile, browTransform } from "../src/game/characters/browShape.ts";
import { browAtlases, lashLimits } from "../src/game/characters/browAtlas.ts";
import { prepareCurlyScalp } from "../src/game/characters/fittedWardrobe/curlyScalp.ts";
import { prepareTiedLocsFade } from "../src/game/characters/fittedWardrobe/tiedLocsContact.ts";
import { prepareBrowStyle } from "../src/game/characters/browStyle.ts";
import { tintNativeIrisPixels } from "../src/game/characters/irisPigment.ts";

const catalog = JSON.parse(readFileSync(new URL("../../packages/wardrobe-catalog/character-appearance.json", import.meta.url)));

test("brow shapes survive color shader installation and act only on the owning material and actor", () => {
  for (const [female, dorian, name] of [[true, false, "MAT_LashBrow"], [false, true, "Rook_Brows"]]) {
    const brow = new MeshStandardMaterial(), eye = new MeshStandardMaterial();
    brow.name = name;
    brow.onBeforeCompile = shader => { shader.uniforms.preparedTint = { value: 1 }; };
    const org = eye.onBeforeCompile;
    const select = prepareBrowStyle([brow, eye], female, dorian);
    const shader = { uniforms: {}, vertexShader: ShaderLib.standard.vertexShader };
    brow.onBeforeCompile(shader, null);
    assert.equal(eye.onBeforeCompile, org);
    assert.equal(shader.uniforms.preparedTint.value, 1);
    if (female) assert.match(shader.vertexShader, /step\(0\.8, uv\.x\)/);
    assert.equal(shader.uniforms.browStyleStrength.value, 0);
    select("arched"); assert.ok(shader.uniforms.browStyleStrength.value > 0);
    select("straight"); assert.ok(shader.uniforms.browStyleStrength.value < 0);
    select(undefined); assert.equal(shader.uniforms.browStyleStrength.value, 0);
    brow.dispose(); eye.dispose();
  }
});

test("Vesper's painted brow responds to both controls without replacing her skin or makeup shader", () => {
  const face = new MeshStandardMaterial(); face.name = "MAT_SkinFace";
  face.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", "#include <map_fragment>\n// existing makeup");
  };
  const apply = prepareBrowStyle([face], true, false);
  const shader = { uniforms: {}, fragmentShader: ShaderLib.standard.fragmentShader, vertexShader: ShaderLib.standard.vertexShader };
  face.onBeforeCompile(shader, null);
  assert.match(shader.fragmentShader, /textureGrad\(map, browUv,/);
  assert.match(shader.fragmentShader, /textureGrad\(roughnessMap, browDonor,/);
  assert.match(shader.fragmentShader, /textureGrad\(normalMap, browDonor,/);
  assert.match(shader.fragmentShader, /smoothstep\(lash - 0.005, lash, vMapUv.y\)/);
  assert.doesNotMatch(shader.fragmentShader, /clamp\(desired/);
  assert.match(shader.fragmentShader, /existing makeup/);
  assert.equal(shader.uniforms.bakedBrowTintStrength.value, 0);
  apply("arched", "#633c80");
  assert.equal(shader.uniforms.bakedBrowTint.value.getHexString(), "633c80");
  assert.ok(shader.uniforms.browStyleStrength.value > 0 && shader.uniforms.bakedBrowTintStrength.value === 1);
  apply("straight");
  assert.ok(shader.uniforms.browStyleStrength.value < 0);
  assert.equal(shader.uniforms.bakedBrowTintStrength.value, 0);
  apply("angled", "#633c80", { height: 1, thickness: -.5, spacing: -.3, curvature: -1 });
  assert.ok(shader.uniforms.browCurve.value.y > 0 && shader.uniforms.browCurve.value.x < 0);
  const size = shader.uniforms.browSize.value;
  assert.ok(size.x < 1 && size.z > 0 && size.w < 0);
  apply(); assert.equal(shader.uniforms.browStyleStrength.value, 0);
  assert.deepEqual(size.toArray(), [1, 0, 0, 0]);
  assert.deepEqual(shader.uniforms.browCurve.value.toArray(), [0, 0, 0]);
  face.dispose();
});

test("both eye and brow color pickers include the six shared accent pigments", () => {
  for (const id of ["silver-fox", "black-cherry", "midnight-teal", "icy-blue", "violet-dusk", "rose-quartz"]) {
    const iris = catalog.eye_color.find(item => item.id === id);
    const brow = catalog.brow_color.find(item => item.id === id);
    assert.ok(iris && brow); assert.equal(iris.color, brow.color); assert.equal(iris.label, brow.label);
  }
  assert.equal(new Set(catalog.brow_color.map(option => option.id)).size, 19);
});

test("the 2D pigment chip leaves the same outer iris ring unchanged for every tint", () => {
  const width = 40;
  const original = new Uint8ClampedArray(width * width * 4);
  for (let i = 0; i < original.length; i += 4) original.set([104, 66, 43, 255], i);
  const result = tintNativeIrisPixels(original, "#5987b3", width);
  const sample = (image, x, y) => image.slice(4 * (y * width + x), 4 * (y * width + x) + 4);
  for (const [x, y] of [[0, 20], [39, 20], [20, 39], [20, 0]]) assert.deepEqual(sample(result, x, y), sample(original, x, y));
  assert.notDeepEqual(sample(result, 31, 20), sample(original, 31, 20));
});

test("every preset has a distinct profile and the lowest Straight brow eases clear of the eyelid", () => {
  const shapes = catalog.brow_style.map(({ id }) =>
    [.012, .025, .038, .05].map(x => browTransform(browProfile(id), x)));
  assert.equal(new Set(shapes.map(profile => JSON.stringify(profile))).size, 9);
  const low = { height: -1, curvature: -1, thickness: 1, spacing: -1 };
  for (let x = .001; x <= .054; x += .001) {
    const fitted = browTransform(browProfile("straight", low), x);
    assert.ok(fitted.lift > -.0055 && x + fitted.shift > 0);
    assert.ok(fitted.lift < browTransform(browProfile("straight", { ...low, height: -.9 }), x).lift);
  }
});

function compileFace(face) {
  const shader = { uniforms: {}, fragmentShader: ShaderLib.standard.fragmentShader, vertexShader: ShaderLib.standard.vertexShader };
  face.onBeforeCompile(shader, null);
  return shader;
}

test("Dorian removes the static imprint only when separate brows are present and preserves makeup and locs", () => {
  const map = new Texture();
  const face = new MeshStandardMaterial({ name: "Rook_SkinFace", map });
  const brows = new MeshStandardMaterial({ name: "Rook_Brows" });
  const bare = face.clone(), eye = new MeshStandardMaterial({ name: "Rook_Iris" });
  const original = bare.onBeforeCompile;
  prepareBrowStyle([bare, eye], false, true);
  assert.equal(bare.onBeforeCompile, original);
  assert.equal(eye.onBeforeCompile, original);
  face.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>",
      "#include <map_fragment>\n#ifdef USE_MAP\nfloat makeupDetail = sampledDiffuseColor.r;\n#endif");
  };
  prepareBrowStyle([face, brows, eye].values(), false, true, brows);
  prepareTiedLocsFade(face);
  const { fragmentShader, uniforms } = compileFace(face);
  assert.match(fragmentShader, /browCentre = 0.4878/);
  assert.match(fragmentShader, /#ifdef USE_MAP[\s\S]*sampledDiffuseColor.rgb = mix\(sampledDiffuseColor.rgb, skin, coverage\)[\s\S]*diffuseColor \*= sampledDiffuseColor;[\s\S]*makeupDetail/);
  assert.match(fragmentShader, /avenskyLocRoot/);
  assert.doesNotMatch(fragmentShader, /browUv|browRelief|bakedBrowTint|sampledDiffuseColor\.a\s*=/);
  assert.equal(uniforms.browSize, undefined);
  assert.equal(brows.onBeforeCompile, original);
  assert.equal(face.map, map);
  for (const material of [face, brows, bare, eye, map]) material.dispose();
});

test("painted pigment and roughness stay isolated across Vesper, curly scalp and fallback actors", () => {
  const map = new Texture();
  const faces = [true, true, false].map(female => {
    const face = new MeshStandardMaterial({ name: "MAT_SkinFace", map });
    const select = prepareBrowStyle([face], female, false);
    if (female) prepareCurlyScalp("Curly_01", face, map, true);
    return { face, select, ...compileFace(face) };
  });
  const [first, second, fallback] = faces;
  assert.equal(first.face.customProgramCacheKey(), second.face.customProgramCacheKey());
  assert.notEqual(first.face.customProgramCacheKey(), fallback.face.customProgramCacheKey());
  assert.match(first.fragmentShader, /float browRelief =/);
  assert.equal(first.fragmentShader.match(/float relief\s*=/g)?.length, 1, "scalp and face do not redeclare relief");
  assert.doesNotMatch(fallback.fragmentShader, /browRelief/);
  assert.match(fallback.fragmentShader, /browBounds\(sourceX\)/);
  first.select("angled", "#dfcc9a", { height: 1, spacing: -1, curvature: 1, thickness: -1 });
  assert.ok(first.uniforms.browSize.value.z > 0);
  for (const actor of [second, fallback]) {
    assert.equal(actor.uniforms.bakedBrowTintStrength.value, 0);
    assert.deepEqual(actor.uniforms.browSize.value.toArray(), [1, 0, 0, 0]);
  }
  first.select();
  assert.equal(first.uniforms.bakedBrowTintStrength.value, 0);
  for (const { face } of faces) { assert.equal(face.map, map); face.dispose(); }
  map.dispose();
});

test("the donor edges surround the original ink and stay above lid and lash landmarks on both sides", () => {
  // Independent samples on each original head. U, brow V and protected V.
  const probes = {
    dorian: [[.4688, .6489, .669], [.5371, .6396, .6501], [.4205, .6401, .651], [.5598, .6400, .651]],
    vesper: [[.456, .519, .552], [.561, .512, .549], [.590, .505, .538], [.36, .496, .532], [.654, .497, .531]],
    villager: [[.477, .228, .250], [.545, .226, .245], [.405, .231, .251]],
  };
  for (const [rig, samples] of Object.entries(probes)) {
    const { centre, columns, feather } = browAtlases[rig];
    for (const [u, ink, lid] of samples) {
      const x = Math.abs(u - centre);
      const end = columns.findIndex(([d]) => d >= x);
      assert.ok(end > 0);
      const [left, top, bottom] = columns[end - 1], [right, nextTop, nextBottom] = columns[end];
      const t = (x - left) / (right - left);
      const low = bottom + t * (nextBottom - bottom);
      assert.ok(top + t * (nextTop - top) <= ink && ink <= low && low + feather < lid, rig + " U=" + u);
    }
  }
});

test("lowering a thick brow cannot paint over the upper lash tips on either villager head", () => {
  const lashes = {
    vesper: [[.05, .553], [.061, .549], [.066, .545], [.071, .543], [.081, .541],
      [.086, .538], [.106, .536], [.121, .533], [.14, .532], [.151, .531]],
    villager: [[.04, .259], [.08, .259]],
  };
  for (const [rig, samples] of Object.entries(lashes)) {
    const { outer, drop, start, end } = lashLimits[rig];
    for (const [x, tip] of samples) {
      const lastRow = outer + drop * (1 - MathUtils.smoothstep(x, start, end));
      assert.ok(lastRow + 1 / 512 < tip, rig + " at " + x);
    }
  }
});
