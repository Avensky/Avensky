import assert from "node:assert/strict";
import test from "node:test";
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { createServer } from "vite";

// Substitute small meshes and a renderer probe for private assets and WebGL.
// Exercise the production paint, assembly, framing and disposal paths.
const hook = "virtual:ae86-portrait";
const fixture = {
  name: "ae86-portrait", enforce: "pre",
  resolveId(id) { if (id === hook) return "\0" + hook; },
  transform(source, id) {
    if (id.endsWith("/game/preview/bakeHeroPortrait.ts")) {
      for (const path of ["three", "three/examples/jsm/loaders/GLTFLoader.js", "three/examples/jsm/loaders/DRACOLoader.js",
        "../../vehicles/loadAe86Parts", "../../vehicles/ae86Installed"])
        source = source.replace(JSON.stringify(path), JSON.stringify(hook));
      return source;
    }
    if (id.endsWith("/vehicles/tools/ae86Parts.ts")) return source.replace('"./ae86PartGeometry.ts"', JSON.stringify(hook));
  },
  load(id) {
    if (id !== "\0" + hook) return;
    return `
      export { AmbientLight, Box3, Color, DirectionalLight, Group, HemisphereLight,
        OrthographicCamera, Scene, SRGBColorSpace, Vector3, ACESFilmicToneMapping } from "three";
      export const probe = { loads: [], renders: 0 };
      export const ae86Installed = true;
      export const ae86Donors = parts => Object.keys(parts ?? {}).length ? 1 : 0;
      export const ae86PartNodes = { pandem: { wing: [1], skirts: [2] } };
      export const ae86Surfaces = [
        { slot: "wing", node: 1, material: 12 }, { slot: "skirts", node: 2, material: 7 }
      ];
      export const fitAe86Surface = mesh => mesh.geometry.clone();
      export const heroPaint = root => root.getObjectByName("body").material;
      export async function loadAe86Parts(parts) {
        probe.loads.push(parts);
        probe.onLoad?.();
        return { pandem: probe.donor };
      }
      export class DRACOLoader { setDecoderPath() { return this; } dispose() {} }
      export class GLTFLoader { setDRACOLoader() { return this; } async loadAsync() { return {scene: probe.hero()}; } }
      export class PMREMGenerator { fromScene() { return {texture: null, dispose() {}}; } dispose() {} }
      export class WebGLRenderer {
        constructor() { probe.renders++; }
        setSize() {} setPixelRatio() {} setClearColor() {} dispose() {} forceContextLoss() {}
        render(scene, camera) { probe.inspect?.(scene, camera); }
        domElement = { toDataURL: () => "portrait" };
      }
    `;
  },
};

test("AE86 portrait identity, fitted framing, and cancellation", async t => {
  const vite = await createServer({ configFile: false, appType: "custom", logLevel: "error", plugins: [fixture],
    esbuild: { jsx: "automatic" }, optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  t.after(() => vite.close());
  const load = path => vite.ssrLoadModule("/src/" + path);
  const { FACTORY_APPEARANCE: factory } = await load("vehicles/cosmetics/heroLoadouts.ts");
  const { portraitStyleKey, needsStyledPortrait, createPortraitCache } = await load("game/alpha/heroPortraitCache.ts");
  const styled = ae86_parts => ({ ...factory, ae86_parts });
  const active = styled({ skirts: "pandem" });
  await t.test("every supported kit gets one stable cache entry regardless of selection order", async () => {
    const choices = { wing: "pandem", skirts: "pandem", hood: "mesa", fogs: "mesa", arches: "pandem" };
    const get = createPortraitCache(async (_, style) => JSON.stringify(style.ae86_parts));
    const keys = new Set();
    for (let mask = 0; mask < 32; mask++) {
      const slots = Object.entries(choices).filter((_, index) => mask & (1 << index));
      const style = styled(Object.fromEntries(slots));
      assert.equal(needsStyledPortrait(style), !!mask);
      keys.add(portraitStyleKey("ae86", style));
      assert.equal(get("ae86", style), get("ae86", styled(Object.fromEntries(slots.reverse()))));
    }
    assert.equal(keys.size, 32);
    assert.equal(portraitStyleKey("brz", active), portraitStyleKey("brz", factory));
    assert.equal(portraitStyleKey("ae86", styled({ hood: "unknown" })), portraitStyleKey("ae86", factory));
    assert.equal(needsStyledPortrait(styled({ wing: "mesa" })), false);
  });

  const { useUIStore } = await load("store/menus/uiStore.ts");
  const { bakeHeroPortrait } = await load("game/preview/bakeHeroPortrait.ts");
  const { probe } = await vite.ssrLoadModule(hook);
  useUIStore.setState({ screen: "heroes" });
  let released = 0;
  probe.hero = () => {
    const body = new Mesh(new BoxGeometry(2, 1, 4), new MeshStandardMaterial({ name: "Primary.002" }));
    body.name = "body";
    body.geometry.addEventListener("dispose", () => released++);
    return new Group().add(body);
  };
  probe.donor = new Group();
  for (const [node, slot, length] of [[1, 12, 40], [2, 7, 6]]) {
    const mesh = new Mesh(new BoxGeometry(1, 1, length), new MeshStandardMaterial());
    mesh.userData.avenlab = { id: "node_0000" + node };
    mesh.material.userData.avenlab = { id: "material_" + slot };
    mesh.material.addEventListener("dispose", () => assert.fail("cached donor disposed"));
    probe.donor.add(mesh);
  }
  await t.test("only active attachments affect the frame, follow the hero paint and release on failure", async () => {
    await bakeHeroPortrait("ae86", factory);
    await bakeHeroPortrait("brz", active);
    assert.deepEqual(probe.loads, []);
    let disposals = 0;
    probe.inspect = (scene, camera) => {
      const body = scene.getObjectByName("body");
      const panel = scene.getObjectByName("ae86-skirts").children[0];
      assert.equal(body.parent.parent.scale.x, 4.8 / 6);
      const front = body.localToWorld(new Vector3(0, 0, 2)).project(camera);
      const rear = body.localToWorld(new Vector3(0, 0, -2)).project(camera);
      assert.ok(front.x > rear.x && front.z < rear.z, "customized hero still shows the front facing right");
      assert.equal(panel.material.color.getHexString(), "21799a");
      assert.equal(panel.material.roughness, body.material.roughness);
      for (const resource of [panel.geometry, panel.material]) resource.addEventListener("dispose", () => disposals++);
      throw Error("render interrupted");
    };
    await assert.rejects(bakeHeroPortrait("ae86", { ...active, body: "#21799a" }), /render interrupted/);
    assert.deepEqual(probe.loads, [active.ae86_parts]);
    assert.equal(disposals, 2);
    probe.inspect = null;
  });
  await t.test("an obsolete asset request never starts the renderer", async () => {
    const count = probe.renders, before = released;
    const controller = new AbortController();
    probe.onLoad = () => controller.abort();
    await assert.rejects(bakeHeroPortrait("ae86", active, undefined, controller.signal), { name: "AbortError" });
    probe.onLoad = () => useUIStore.setState({ screen: "sandbox" });
    await assert.rejects(bakeHeroPortrait("ae86", active), /menus.*gameplay/);
    assert.equal(probe.renders, count);
    assert.equal(released, before + 2);
  });
});
