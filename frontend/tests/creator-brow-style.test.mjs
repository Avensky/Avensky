import assert from "node:assert/strict";
import test from "node:test";
import { MeshStandardMaterial, ShaderLib } from "three";
import { readFileSync } from "node:fs";
import { browProfile, browTransform } from "../src/game/characters/browShape.ts";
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
  assert.match(shader.fragmentShader, /texture2D\(map, browUv\)/);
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
