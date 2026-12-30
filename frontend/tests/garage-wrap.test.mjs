import { printFrame, cropIndex } from "../src/vehicles/cosmetics/printCrop.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { BoxGeometry, Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, ShaderLib, Texture, TextureLoader, Vector3 } from "three";
import { excludesSideWrap, supportsGarageWraps, GARAGE_WRAPS, WRAP_FITS } from "../src/vehicles/cosmetics/garageStyles.ts";
import { applyPanelPrint, mountGarageWrap, projectPanel } from "../src/vehicles/cosmetics/garageWrap.ts";
import { prepareGaragePointLights } from "../src/game/preview/garagePointLights.ts";
import { bindGarageWrap, STRIPES } from "../src/game/preview/garageWraps.ts";
import { applyShowroomHighlights, applyShowroomPaint } from "../src/game/preview/garageVehiclePaint.ts";

test("Camaro Two-tone belt and garage reflections share a physical shader without redeclaring side", () => {
  const root = new Group();
  const paint = new MeshPhysicalMaterial();
  paint.name = "ext.001";
  root.add(new Mesh(new BoxGeometry(2,1.4,4.8),paint));
  const release = prepareGaragePointLights(root,"vehicle");
  const lit = paint.onBeforeCompile;
  const wrap = bindGarageWrap(root,"camaro");
  assert.ok(wrap);
  const shader = { ...ShaderLib.physical, uniforms:{} };
  wrap.apply({id:"camaro",style:STRIPES.indexOf("Two-tone belt"),ink:"#ee5a16",accent:"#121a36"});
  paint.onBeforeCompile(shader,{});
  assert.equal(shader.uniforms.avStyle.value,8);
  assert.match(shader.fragmentShader,/mix\(avInk, avAccent, stripe\)/);
  assert.match(shader.fragmentShader,/shoulder \* side/);
  assert.equal(shader.fragmentShader.match(/\bfloat\s+side\b/g)?.length,1);
  wrap.dispose();
  assert.equal(paint.onBeforeCompile,lit);
  release();
});

test("all 32 prints and thumbnails are present with alpha and map to both sides of every fit", () => {
  assert.equal(new Set(GARAGE_WRAPS.map(w => w.id)).size, 32);
  for (const wrap of GARAGE_WRAPS) {
    for (const url of [wrap.url, wrap.thumbnail]) {
      const bytes = readFileSync(new URL("../public" + url, import.meta.url));
      assert.equal(bytes.toString("ascii", 8, 16), "WEBPVP8X");
      assert.ok(bytes[20] & 0x10, "Missing transparency in " + url);
      assert.equal(bytes.readUIntLE(24, 3) + 1, url === wrap.url ? 2048 : 232);
    }
    const source = WRAP_FITS[wrap.source];
    for (const car of Object.values(WRAP_FITS)) {
      for (const side of [-1, 1]) for (const z of ["center", "front", "rear"]) for (const y of ["top", "bottom"]) {
        const point = new Vector3(side * car.side, car[y], -car[z]);
        const uv = projectPanel(point, car, source);
        assert.ok(Math.abs(uv.x - (.5 + source[z] / source.length)) < 1e-7);
        assert.ok(Math.abs(uv.y - (source[y] - source.floor) / source.height) < 1e-7);
        assert.equal(uv.z, side);
      }
    }
  }
});

test("CX-30 paint is opaque under the print while the window retains transmission", () => {
  const body = new MeshPhysicalMaterial({ name: "body", transmission: 1 });
  const glass = new MeshPhysicalMaterial({ name: "windowglass", transmission: 1 });
  const mesh = new Mesh(new BoxGeometry(), [body, glass]);
  applyShowroomHighlights(mesh, .45, "gloss", .42, "cx30");
  assert.equal(body.transmission, 0);
  assert.equal(glass.transmission, 1);
});

function fixture() {
  const root = new Group(), door = new Group();
  root.position.set(-8, 1, 0);
  root.rotation.y = Math.PI / 2;
  root.scale.setScalar(2);
  const body = new MeshStandardMaterial({ name: "body" });
  const glass = new MeshStandardMaterial({ name: "glass" });
  const geometry = new BoxGeometry(1.6, .45, 1.7);
  door.position.y = .35;
  const panel = new Mesh(geometry, body);
  const window = new Mesh(geometry, glass);
  door.add(panel, window);
  root.add(door);
  return { root, door, body, glass, panel, window, geometry };
}

test("the print follows a door, preserves paint and lights, and never modifies shared geometry or glass", () => {
  const {root, door, body, glass, panel, window, geometry} = fixture();
  const lightHook = shader => { shader.lamps = true; };
  body.onBeforeCompile = lightHook;
  body.customProgramCacheKey = () => "lights";
  const glassKey = glass.customProgramCacheKey();
  const texture = new Texture();
  const remove = applyPanelPrint(root, "brz", WRAP_FITS.charger70, texture);
  const uv = panel.geometry.attributes.avenskyPanel;
  assert.notEqual(panel.geometry, geometry);
  assert.equal(panel.geometry.index, geometry.index);
  assert.equal(window.geometry, geometry);
  assert.equal(geometry.attributes.avenskyPanel, undefined);
  assert.equal(glass.customProgramCacheKey(), glassKey);
  const shader = { uniforms: {}, vertexShader: "#include <begin_vertex>",
    fragmentShader: "#include <color_fragment>\n#include <metalnessmap_fragment>" };
  body.onBeforeCompile(shader);
  assert.ok(shader.lamps);
  assert.match(body.customProgramCacheKey(), /^lights\|garage-side-print/);
  assert.equal(shader.uniforms.avenskyPrint.value, texture);
  assert.match(shader.fragmentShader, /mix\(diffuseColor.rgb, vinyl.rgb, ink\)/);
  const before = uv.array.slice();
  door.rotation.y = 1.2;
  root.updateMatrixWorld(true);
  applyShowroomPaint(root, "brz", "factory", "#22ccaa");
  assert.deepEqual(uv.array, before);
  let disposed = 0;
  panel.geometry.addEventListener("dispose", () => disposed++);
  remove();
  remove();
  assert.equal(disposed, 1);
  assert.equal(body.color.getHexString(), "22ccaa");
  assert.equal(body.customProgramCacheKey(), "lights");
  assert.equal(body.onBeforeCompile, lightHook);
  assert.equal(shader.uniforms.avenskyPrint.value, null);
  assert.equal(panel.geometry, geometry);
  assert.ok(geometry.index && geometry.attributes.position);
});

test("a late download cannot overwrite a newer choice, and a shared print lives until its final release", async t => {
  const { root, panel, geometry } = fixture();
  const pending = [];
  t.mock.method(TextureLoader.prototype, "loadAsync", () => new Promise(resolve => pending.push(resolve)));
  assert.equal(mountGarageWrap(root, "brz", "factory"), undefined);
  assert.equal(mountGarageWrap(root, "unknown", "arctic-wink"), undefined);
  const old = mountGarageWrap(root, "brz", "kitsune-fire");
  old.dispose();
  let redraws = 0, disposed = 0;
  const latest = mountGarageWrap(root, "brz", "jade-dynasty", { studio: true, invalidate: () => redraws++ });
  const portrait = mountGarageWrap(fixture().root, "brz", "jade-dynasty");
  assert.equal(pending.length, 2);
  const shared = new Texture();
  shared.addEventListener("dispose", () => disposed++);
  pending[1](shared);
  assert.equal(await latest.ready, true);
  assert.equal(await portrait.ready, true);
  const selected = panel.geometry;
  pending[0](new Texture());
  assert.equal(await old.ready, false);
  assert.equal(panel.geometry, selected);
  assert.equal(redraws, 1);
  latest.dispose();
  latest.dispose();
  await Promise.resolve();
  assert.equal(disposed, 0);
  assert.equal(panel.geometry, geometry);
  portrait.dispose();
  await Promise.resolve();
  assert.equal(disposed, 1);
});


test("motorcycles keep paint but never recall or request side prints", async t => {
  const { normalizeHeroAppearance, heroAppearanceForSave } = await import("../src/vehicles/cosmetics/heroLoadouts.ts");
  const fetch = t.mock.method(TextureLoader.prototype, "loadAsync", async () => new Texture());
  const paint = { body:"#409f52", finish:"satin", wrap:"pixel-crush" };
  for (const id of ["kawasaki-ninja-zx-6r", "kawasaki-ninja-cyberpunk", "concept-motorcycle"]) {
    assert.equal(excludesSideWrap(id), true);
    assert.equal(supportsGarageWraps(id), false);
    assert.equal(mountGarageWrap(new Group(), id, paint.wrap), undefined);
    const restored = normalizeHeroAppearance(paint, id);
    assert.equal(restored.wrap, "factory");
    assert.equal(restored.body, paint.body);
    assert.equal(restored.finish, paint.finish);
    assert.equal(heroAppearanceForSave(paint, id).wrap, undefined);
  }
  assert.equal(excludesSideWrap("other", "motorcycle"), true);
  assert.equal(fetch.mock.callCount(), 0);
  for (const model of Object.keys(WRAP_FITS)) assert.ok(supportsGarageWraps(model));
});

test("stretched door art keeps its proportions without reversing any part of the print", () => {
  const {brz} = WRAP_FITS;
  for (const source of Object.values(WRAP_FITS)) for (const target of Object.values(WRAP_FITS)) {
    const sample = z => projectPanel(new Vector3(target.side, target.top, -z), target, source).x;
    let last = -Infinity;
    for (let i = -100; i <= 100; i++) {
      const z = target.center + i * target.length / 200;
      const u = sample(z);
      assert.ok(u > last);
      if (target === source) assert.ok(Math.abs(u - (.5 + z / source.length)) < 1e-8);
      last = u;
    }
  }
  // An SUV with a short door height previously widened a coupe portrait.
  const target = WRAP_FITS.landcruiser;
  const at = (y,z) => projectPanel(new Vector3(target.side, y, -target.center-z), target, brz);
  const a = at(0,0), b = at(.1,.1);
  assert.ok(Math.abs((b.x-a.x)*brz.length - (b.y-a.y)*brz.height) < .0001);
});

test("each illustration has a focal point and a distinct centerpiece framing", () => {
  for (const {id} of GARAGE_WRAPS) {
    const [x,y,r,aspect] = printFrame(id,"portrait");
    assert.ok(x>r && x<1-r && y>0 && y<1 && aspect>2, id);
    assert.ok(printFrame(id,"centerpiece")[2] > r);
  }
  assert.equal(cropIndex("constructor"),0);
  const {root,body,panel} = fixture();
  const remove = applyPanelPrint(root,"brz",WRAP_FITS.sierra,new Texture(),true,"portrait","rodeo-rose");
  const shader = {uniforms:{},vertexShader:"#include <begin_vertex>",fragmentShader:"#include <color_fragment>"};
  body.onBeforeCompile(shader);
  assert.deepEqual(shader.uniforms.avSideFrame.value,printFrame("rodeo-rose","portrait"));
  assert.match(shader.fragmentShader,/avSideCrop\(avenskyPrint/);
  remove();
  assert.equal(panel.geometry.attributes.avenskyPanel,undefined);
});
