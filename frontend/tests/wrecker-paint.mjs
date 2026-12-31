import test from "node:test";
import assert from "node:assert/strict";
import {
  BufferAttribute, BufferGeometry, Group, MeshPhysicalMaterial, RepeatWrapping,
  SkinnedMesh, SRGBColorSpace, Texture,
} from "three";
import { fitWreckerPaint } from "../src/vehicles/tools/wreckerPaint.ts";

function fixture(red, image = {width: 4096, height: 4096}) {
  const root = new Group(), n = red ? 6403 : 635;
  root.name = "towtruck_LOD0";
  const geometry = new BufferGeometry();
  geometry.setIndex(new BufferAttribute(new Uint16Array(red ? 15648 : 1740), 1));
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(n * 3), 3));
  const uv = new BufferAttribute(new Float32Array(n * 2), 2);
  uv.setX(0, red ? .92029917 : .462641);
  uv.setY(n - 1, .19898196);
  geometry.setAttribute("uv", uv);
  const map = new Texture(image), normalMap = new Texture(), roughnessMap = new Texture();
  map.name = "body Material AlbedoTransparency";
  map.colorSpace = SRGBColorSpace;
  map.flipY = false;
  map.wrapS = map.wrapT = RepeatWrapping;
  normalMap.name = "body Material Normal";
  roughnessMap.name = "body Material roughness";
  const original = new MeshPhysicalMaterial({
    name: "Tow | body Material", map, normalMap, roughnessMap, metalnessMap: roughnessMap, clearcoat: .3,
  });
  original.customProgramCacheKey = () => "garage";
  original.onBeforeCompile = shader => { shader.fragmentShader = "// garage\n" + shader.fragmentShader; };
  const mesh = new SkinnedMesh(geometry, original);
  mesh.name = "Mesh";
  root.add(mesh);
  return {root, mesh, geometry, original, map};
}

test("W09 paint retains the shared image, UVs, garage hook and separate sampler ownership", () => {
  const red = fixture(true), trx = fixture(false, red.map.image);
  const undo = [fitWreckerPaint(red.root), fitWreckerPaint(trx.root)];
  assert.notEqual(red.mesh.material.map.source, trx.mesh.material.map.source);
  for (const [i, {root, mesh, geometry, original, map}] of [red, trx].entries()) {
    assert.equal(typeof undo[i], "function");
    assert.equal(fitWreckerPaint(root), undefined);
    const paint = mesh.material, detail = paint.map;
    assert.notEqual(paint, original);
    assert.notEqual(detail.source, map.source);
    assert.equal(detail.image, red.map.image);
    assert.equal(mesh.geometry, geometry);
    assert.equal(paint.normalMap, original.normalMap);
    assert.equal(paint.metalnessMap, original.metalnessMap);
    assert.equal(paint.clearcoat, .3);
    assert.equal(detail.anisotropy, 8);
    assert.equal(map.anisotropy, 1);
    assert.equal(map.source.version, 0);
    for (const key of ["flipY", "colorSpace", "minFilter", "magFilter", "wrapS", "wrapT", "generateMipmaps"])
      assert.equal(detail[key], map[key]);
    const shader = {fragmentShader: "#include <map_fragment>"};
    paint.onBeforeCompile(shader, {});
    assert.match(shader.fragmentShader, /garage[\s\S]*texture2D/);
    assert.match(paint.customProgramCacheKey(), /^garage\|w09-paint/);
    let disposed = 0;
    for (const item of [paint, detail]) item.addEventListener("dispose", () => disposed++);
    for (const item of [original, map, geometry, original.normalMap]) item.addEventListener("dispose", () => assert.fail());
    undo[i](); undo[i]();
    assert.equal(mesh.material, original);
    assert.equal(disposed, 2);
  }
});

test("Unrecognized geometry, UVs, atlas and sampler settings fail closed", () => {
  for (const drift of [
    x => { x.mesh.name = "RAM09_Livery"; },
    x => { x.geometry.index = null; },
    x => { x.geometry.attributes.uv.setX(0, .5); },
    x => { x.map.image.width = 1024; },
    x => { x.map.channel = 1; },
    x => { x.map.generateMipmaps = false; },
    x => { x.original.transparent = true; },
  ]) {
    const x = fixture(true);
    drift(x);
    assert.equal(fitWreckerPaint(x.root), undefined);
    assert.equal(x.mesh.material, x.original);
  }
});
