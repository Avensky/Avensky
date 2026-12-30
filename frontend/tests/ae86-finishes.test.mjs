import assert from "node:assert/strict";
import test from "node:test";
import { LinearFilter, MeshPhysicalMaterial, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, Texture } from "three";
import { ae86PartFinish } from "../src/vehicles/tools/ae86Finishes.ts";

const pandem = "review-trueno-ae86-pandem-v1", mesa = "review-trueno-ae86-project-d";

test("the fitted Mesa hood preserves twill and normal UVs and releases only its own samplers", () => {
  const map = new Texture({ width: 128, height: 128 });
  map.colorSpace = SRGBColorSpace;
  const normalMap = new Texture({ width: 256, height: 256 });
  for (const texture of [map, normalMap]) {
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.flipY = false;
    texture.addEventListener("dispose", () => assert.fail("shared donor texture disposed"));
  }
  const original = new MeshPhysicalMaterial({ name: "sprinter:MAT_AE86_TRUENO_Carbon1",
    map, normalMap, roughness: 0, metalness: .5 });
  original.normalScale.set(1, -1);
  original.specularColor.setRGB(2, 2, 2);
  const hood = ae86PartFinish(original, mesa, new MeshStandardMaterial({ color: "red" }));
  assert.ok(hood.clearcoat > 0 && hood.clearcoatRoughness > 0 && hood.roughness > 0);
  assert.ok(hood.color.r === hood.color.g && hood.color.r > 1);
  assert.equal(hood.specularColor.r, 1);
  assert.equal(original.specularColor.r, 2);
  assert.ok(hood.normalScale.x > 0 && hood.normalScale.x === -hood.normalScale.y);
  assert.deepEqual(original.normalScale.toArray(), [1, -1]);
  let released = 0;
  for (const key of ["map", "normalMap"]) {
    assert.notEqual(hood[key], original[key]);
    assert.equal(hood[key].source, original[key].source);
    assert.equal(hood[key].colorSpace, original[key].colorSpace);
    assert.deepEqual([hood[key].wrapS, hood[key].wrapT, hood[key].flipY], [RepeatWrapping, RepeatWrapping, false]);
    assert.equal(hood[key].anisotropy, 8);
    assert.equal(original[key].anisotropy, 1);
    hood[key].addEventListener("dispose", () => released++);
  }
  hood.dispose();
  hood.dispose();
  assert.equal(released, 2);
});

test("the hero's paint transfers to panels while stock wing trim and fasteners retain their colors", () => {
  const paint = new MeshStandardMaterial({ color: "#13567b", roughness: .48, metalness: .38, map: new Texture() });
  const shell = new MeshStandardMaterial({ name: "AE86:MI_1163010001_002", color: "#d4d4d4" });
  const wing = new MeshStandardMaterial({ name: "AE86:MI_Decals_Paint1", color: "#282c32" });
  const fitting = new MeshStandardMaterial({ name: "AE86:MI_Exhaust1", map: new Texture(), transparent: true });
  const coated = ae86PartFinish(shell, pandem, paint);
  assert.ok(coated.color.equals(paint.color));
  assert.deepEqual([coated.roughness, coated.metalness, coated.map], [.48, .38, null]);
  assert.ok(ae86PartFinish(shell, pandem).color.equals(shell.color));
  assert.ok(ae86PartFinish(wing, pandem, paint).color.equals(wing.color));
  const bracket = ae86PartFinish(fitting, pandem, paint);
  assert.ok(bracket.depthWrite && !bracket.transparent && fitting.transparent);
  assert.equal(bracket.map, fitting.map);
  coated.color.setHex(0);
  assert.equal(paint.color.getHexString(), "13567b");
  assert.equal(shell.color.getHexString(), "d4d4d4");
});

test("Mesa fog glass remains dyed and transparent above an opaque reflector", () => {
  const lens = new MeshPhysicalMaterial({ name: "yellow", color: "#e9cb00", opacity: .45, transparent: true });
  const cover = ae86PartFinish(lens, mesa);
  assert.ok(cover.color.equals(lens.color) && cover.transparent && !cover.depthWrite);
  assert.equal(cover.opacity, lens.opacity);
  const map = new Texture();
  map.minFilter = LinearFilter;
  const cup = new MeshPhysicalMaterial({ name: "sprinter:MAT_Lights_093", map, roughness: 0 });
  const reflector = ae86PartFinish(cup, mesa);
  assert.ok(!reflector.transparent && reflector.depthWrite && reflector.roughness > 0);
  assert.equal(reflector.map, map);
  for (const [source, id] of [[lens, pandem], [cup, "other"],
    [new MeshStandardMaterial({ name: "AE86:MI_Glass1", transparent: true, opacity: .24 }), pandem]]) {
    const unchanged = ae86PartFinish(source, id);
    assert.notEqual(unchanged, source);
    for (const key of ["opacity", "transparent", "depthWrite", "roughness", "metalness", "map"])
      assert.equal(unchanged[key], source[key], key);
  }
});
