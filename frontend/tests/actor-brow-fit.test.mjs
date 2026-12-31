import assert from "node:assert/strict";
import test from "node:test";
import { BufferGeometry, Float32BufferAttribute, Group, MeshStandardMaterial, ShaderLib, SkinnedMesh } from "three";
import { createServer } from "vite";

let vite, prepareActorEyeShape, prepareBrowStyle, addVillagerFaceShapes;
test.before(async () => {
  vite = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true }, appType: "custom", logLevel: "error" });
  const load = name => vite.ssrLoadModule("/src/game/characters/" + name + ".ts");
  ({ prepareActorEyeShape } = await load("actorEyeShape"));
  ({ prepareBrowStyle } = await load("browStyle"));
  ({ addVillagerFaceShapes } = await load("villagerFace"));
});
test.after(async () => { await vite?.close(); });

const attr = values => new Float32BufferAttribute(values, 3);
function forehead(z = .1) {
  // A sloped patch and a second, deeper surface in the same projection.
  return new BufferGeometry().setAttribute("position", attr([
    .01, 1.55, z - .005, .06, 1.55, z - .005, .035, 1.60, z + .020,
    .01, 1.55, .06, .06, 1.55, .06, .035, 1.60, .06,
  ])).setIndex([0, 1, 2, 3, 4, 5]);
}
function actor(skin, strands, native = false) {
  const root = new Group();
  if (native) root.userData.avenskyRig = "rook-dorian-v1";
  else root.name = "HEAD_FACE4";
  const part = (g, name) => new SkinnedMesh(g, new MeshStandardMaterial({ name }));
  const face = part(skin, native ? "Rook_SkinFace" : "MAT_SkinFace");
  const brow = part(strands, native ? "Rook_Brows" : "MAT_LashBrow");
  root.add(face, brow);
  return { root, face, brow };
}

test("each style clears the front skin, preserving the lashes, free strands and source geometry", () => {
  const strand = new BufferGeometry().setAttribute("position", attr([
    .036, 1.56, .099, .036, 1.56, .099, .036, 1.56, .110,
  ])).setAttribute("uv", new Float32BufferAttribute([.9, .8, .65, .8, .92, .8], 2));
  const skin = forehead(), a = actor(skin, strand), b = actor(skin, strand), c = actor(forehead(.105), strand);
  const [one, two, other] = [a, b, c].map(({ root }) => prepareActorEyeShape(root, true));
  assert.equal(one.browMaterial, a.brow.material);
  assert.equal(a.brow.geometry, b.brow.geometry);
  assert.notEqual(a.brow.geometry, c.brow.geometry);
  const original = a.brow.geometry;
  assert.equal(original.getAttribute("position").getZ(2), strand.getAttribute("position").getZ(2));
  assert.ok(c.brow.geometry.getAttribute("position").getZ(0) > original.getAttribute("position").getZ(0) + .004);
  const select = prepareBrowStyle([a.brow.material], true, false, one.browMaterial);
  const shader = { uniforms: {}, vertexShader: ShaderLib.standard.vertexShader };
  a.brow.material.onBeforeCompile(shader, null);
  // Skinned and shadow passes see the same geometry, with no second shader offset.
  assert.equal(shader.vertexShader, ShaderLib.standard.vertexShader);
  for (const style of ["original", "arched", "straight", "rounded", "angled", "lifted", "tapered", "bold", "slim"]) {
    select(style);
    one.apply(undefined, style);
    const fitted = a.brow.geometry.getAttribute("position");
    const lift = fitted.getY(0) - 1.56;
    const gap = fitted.getZ(0) - (.1 + .5 * lift);
    assert.ok(gap > .0007 && gap < .0011, style);
    assert.deepEqual([...fitted.array.slice(3, 6)], [...strand.getAttribute("position").array.slice(3, 6)]);
    if (style === "arched") assert.ok(Math.abs(lift - .0045) < 1e-6);
    if (style === "straight") assert.ok(Math.abs(lift + .0035) < 1e-6);
  }
  one.apply();
  assert.equal(a.brow.geometry, original);
  let disposed = 0;
  a.brow.geometry.addEventListener("dispose", () => disposed++);
  one.apply("hooded");
  assert.ok(a.brow.geometry.getAttribute("position").getZ(0) > .1);
  assert.notEqual(a.brow.geometry, b.brow.geometry);
  assert.equal(disposed, 0);
  two.dispose();
  assert.equal(disposed, 1);
  one.dispose(); other.dispose();
  assert.equal(a.brow.geometry, strand);
  assert.equal(a.face.geometry, skin);
});

test("native blink and brow raise use independent morph indices without changing live expressions", () => {
  const skin = forehead(), strands = new BufferGeometry().setAttribute("position", attr([.036, 1.56, .101]));
  for (const [geometry, order] of [[skin, ["eyeBlinkLeft", "eyeBlinkRight", "browInnerUp", "browOuterUpLeft", "browOuterUpRight"]],
      [strands, ["browInnerUp", "eyeBlinkLeft", "eyeBlinkRight"]]]) {
    geometry.morphTargetsRelative = true;
    geometry.morphAttributes.position = order.map(name => {
      const delta = attr(new Float32Array(geometry.getAttribute("position").count * 3));
      delta.name = name;
      if (geometry === skin && name === "eyeBlinkLeft") for (let i = 0; i < delta.count; i++) delta.setZ(i, .001);
      if (geometry === strands && name === "browInnerUp") delta.setY(0, .004);
      return delta;
    });
  }
  const { root, brow } = actor(skin, strands, true);
  brow.morphTargetInfluences[0] = .32;
  const eyes = prepareActorEyeShape(root, false, true);
  assert.ok(brow.geometry.getAttribute("position").getZ(0) > .1037);
  assert.equal(brow.morphTargetInfluences[0], .32);
  eyes.dispose();
  assert.equal(brow.geometry, strands);
});

test("a low brow tip never enters the blink or eyelid morph on either villager or a static portrait", () => {
  for (const female of [true, false]) for (const animated of [true, false]) {
    const y = (female ? 1.5583 : 1.7219) + .009, z = female ? .09 : .11;
    const strands = new BufferGeometry().setAttribute("position", attr([.03, y, z, .03, y, z]))
      .setAttribute("uv", new Float32BufferAttribute([.91, .9, .67, .9], 2));
    const { root, brow } = actor(forehead(), strands);
    const release = addVillagerFaceShapes(root, female, animated);
    const eyes = prepareActorEyeShape(root, female);
    eyes.apply("round");
    const targets = brow.geometry.morphAttributes.position;
    assert.equal(targets.at(-1).getY(0), 0);
    assert.ok(targets.at(-1).getY(1) > 0);
    if (animated) {
      for (const name of ["blink", "blinkLeft", "blinkRight"]) assert.equal(targets[brow.morphTargetDictionary[name]].getY(0), 0);
      assert.ok(targets[brow.morphTargetDictionary.brow].getY(0) > 0);
    }
    eyes.dispose(); release();
  }
});

test("slider changes affect only the chosen actor, preserve eye geometry and reset without drift", () => {
  const skin = forehead();
  const source = new BufferGeometry().setAttribute("position", attr([
    .031, 1.56, .099, .031, 1.566, .099, -.031, 1.56, .099, -.031, 1.566, .099,
  ])).setAttribute("uv", new Float32BufferAttribute(new Float32Array(8).fill(.9), 2));
  const a = actor(skin, source), b = actor(skin, source);
  const [first, second] = [a, b].map(({ root }) => prepareActorEyeShape(root, true));
  const neutral = { height: 0, thickness: 0, curvature: 0, spacing: 0 };
  const original = b.brow.geometry;
  first.apply("round", "bold");
  const lids = a.face.geometry;
  function adjust(patch) {
    first.apply("round", "bold", { ...neutral, ...patch });
    assert.equal(a.face.geometry, lids);
    assert.equal(b.brow.geometry, original);
    return a.brow.geometry.getAttribute("position");
  }
  const base = adjust({});
  const tall = adjust({ height: 1 });
  assert.ok(tall.getY(0) > base.getY(0) + .002);
  const wide = adjust({ spacing: 1 });
  assert.ok(wide.getX(0) > base.getX(0) && wide.getX(2) < base.getX(2));
  const thin = adjust({ thickness: -1 });
  assert.ok(thin.getY(1) < base.getY(1) && thin.getY(0) > base.getY(0));
  assert.ok(adjust({ curvature: -1 }).getY(1) < base.getY(1));
  assert.deepEqual([...adjust({}).array], [...base.array]);
  first.apply();
  assert.equal(a.brow.geometry, original);
  first.dispose(); second.dispose();
  assert.equal(a.brow.geometry, source);
});

test("a long card crossing a ridge clears the skin even when both endpoints already clear", () => {
  const skin = new BufferGeometry().setAttribute("position", attr([
    .020, 1.55, .09, .030, 1.55, .105, .030, 1.59, .105, .040, 1.55, .09,
  ])).setIndex([0, 1, 2, 1, 3, 2]);
  const source = new BufferGeometry().setAttribute("position", attr([
    .024, 1.56, .100, .036, 1.56, .100, .024, 1.562, .100,
  ]));
  const a = actor(skin, source, true);
  const eyes = prepareActorEyeShape(a.root, false, true);
  const p = a.brow.geometry.getAttribute("position");
  assert.ok((p.getZ(0) + p.getZ(1)) / 2 > .105);
  eyes.dispose();
});
