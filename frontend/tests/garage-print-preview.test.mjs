import assert from "node:assert/strict";
import test from "node:test";
import { BoxGeometry, Mesh, MeshStandardMaterial, Texture, TextureLoader } from "three";
import { mountGarageWrap } from "../src/vehicles/cosmetics/garageWrap.ts";
import { garageWrap } from "../src/vehicles/cosmetics/garageStyles.ts";
import { printFrame } from "../src/vehicles/cosmetics/printCrop.ts";

const door = () => new Mesh(new BoxGeometry(), new MeshStandardMaterial({ name: "body" }));
function compile(mesh) {
  const shader = { uniforms: {}, vertexShader: "#include <begin_vertex>", fragmentShader: "#include <color_fragment>" };
  mesh.material.onBeforeCompile(shader);
  return shader;
}

test("studio prints sharpen only the ink and share the original image with road and crop views", async t => {
  const texture = new Texture();
  let disposed = 0;
  texture.addEventListener("dispose", () => disposed++);
  const load = t.mock.method(TextureLoader.prototype, "loadAsync", async () => texture);
  const id = "catrina-de-oro";
  const views = [];
  for (const studio of [true, false]) for (const crop of ["factory", "centerpiece", "portrait", "circle", "diamond"]) {
    const mesh = door();
    const view = mountGarageWrap(mesh, "brz", id, { studio, crop });
    views.push(view);
    assert.equal(await view.ready, true);
    const { uniforms, fragmentShader } = compile(mesh);
    assert.equal(uniforms.avenskyPrint.value, texture);
    if (studio) {
      assert.match(fragmentShader, crop === "factory" ? /avStudioPrint\(avenskyPrint, vPanel.xy\)/ : /avStudioPrint\(art, uv\)/);
      assert.match(fragmentShader, /if \(ink.a > 0.0\)[^}]*textureLod\(art, uv, coarse\)/);
      assert.match(fragmentShader, /ink.rgb \+= clamp/);
    } else {
      assert.doesNotMatch(fragmentShader, /avStudioPrint|textureLod/);
    }
  }
  assert.equal(load.mock.callCount(), 1);
  assert.equal(load.mock.calls[0].arguments[0], garageWrap(id).url);
  assert.equal(texture.generateMipmaps, true);
  for (const view of views) view.dispose();
  await Promise.resolve();
  assert.equal(disposed, 1);
});

test("a cached portrait shader receives the next print's own focal point", async t => {
  t.mock.method(TextureLoader.prototype, "loadAsync", async () => new Texture());
  const mesh = door();
  const options = { studio: true, crop: "portrait" };
  const first = mountGarageWrap(mesh, "brz", "catrina-de-oro", options);
  await first.ready;
  const key = mesh.material.customProgramCacheKey();
  const { uniforms } = compile(mesh);
  const old = uniforms.avenskyPrint.value;
  assert.deepEqual(uniforms.avSideFrame.value, printFrame("catrina-de-oro", "portrait"));
  first.dispose();
  const next = mountGarageWrap(mesh, "brz", "sakura-rush", options);
  await next.ready;
  assert.equal(mesh.material.customProgramCacheKey(), key);
  assert.ok(uniforms.avenskyPrint.value && uniforms.avenskyPrint.value !== old);
  assert.deepEqual(uniforms.avSideFrame.value, printFrame("sakura-rush", "portrait"));
  next.dispose();
  assert.equal(uniforms.avenskyPrint.value, null);
});
