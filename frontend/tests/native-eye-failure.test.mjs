import assert from "node:assert/strict";
import test from "node:test";
import { Group, Mesh, MeshStandardMaterial, SphereGeometry, Texture } from "three";
import { createServer } from "vite";

const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};
const look = id => Object.freeze({ appearance: Object.freeze({ eye_color: id }), iris: "#4c8db8" });
const response = () => ({ ok: true, blob: async () => new Blob() });
let vite, eyes, native, status;
test.before(async () => {
  vite = await createServer({ appType: "custom", logLevel: "error", define: { __STAGING_ASSET_RELEASE__: "null" },
    optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false, ws: false } });
  eyes = await vite.ssrLoadModule("/src/game/characters/authoredEyes.ts");
  native = await vite.ssrLoadModule("/src/game/characters/rookDorian.ts");
  status = await vite.ssrLoadModule("/src/game/characters/authoredEyeStatus.ts");
});
test.after(async () => { await vite?.close(); });

test("native Rook recovers original detail after a failed variant, preserves saved selection, and retries safely", async t => {
  const requests = [];
  t.mock.method(globalThis, "fetch", url => {
    const request = { url, ...deferred() }; requests.push(request); return request.promise;
  });
  const previous = globalThis.createImageBitmap;
  globalThis.createImageBitmap = async () => ({ width: 1024, height: 1024, closed: 0, close() { this.closed++; } });
  t.after(() => { if (previous) globalThis.createImageBitmap = previous; else delete globalThis.createImageBitmap; });
  const original = new Texture(), material = new MeshStandardMaterial({ map: original });
  material.userData.appearanceRole = "iris";
  const root = new Group(), geometry = new SphereGeometry(); root.add(new Mesh(geometry, material));
  const select = native.prepareRookIrisColors(root);
  const shader = { uniforms: {}, vertexShader: "#include <begin_vertex>", fragmentShader: "#include <map_fragment>" };
  material.onBeforeCompile(shader);
  let originalDisposals = 0;
  original.addEventListener("dispose", () => originalDisposals++);
  t.after(() => { select.dispose(); geometry.dispose(); material.dispose(); original.dispose(); });
  select(look("original"));
  assert.equal(material.map, original);
  select(look("dorian-eye-02")); await Promise.resolve();
  requests.at(-1).resolve(response()); await select.ready();
  const first = material.map;
  assert.notEqual(first, original);
  let firstDisposals = 0; first.addEventListener("dispose", () => firstDisposals++);

  const saved = look("dorian-eye-18"), requested = eyes.authoredEye(saved.appearance.eye_color).url;
  select(saved); await Promise.resolve();
  assert.equal(material.map, first, "keep valid eyes until the pending decoder completes");
  assert.equal(status.authoredEyeLoadStatus(requested), "loading");
  requests.at(-1).reject(new Error("private texture unavailable")); await select.ready();
  assert.equal(material.map, original, "a failed selected variant returns Rook to his native PNG");
  assert.equal(shader.uniforms.rookIrisStrength.value, 0);
  assert.equal(firstDisposals, 1);
  assert.equal(first.image.closed, 1);
  assert.equal(originalDisposals, 0, "the borrowed GLTF texture is never disposed by the selector");
  assert.equal(saved.appearance.eye_color, "dorian-eye-18", "failure cannot rewrite persisted appearance");
  assert.equal(status.authoredEyeLoadStatus(requested), "unavailable");

  select(saved); await Promise.resolve();
  assert.equal(requests.filter(row => row.url === requested).length, 2, "selecting the same saved ID can retry");
  requests.at(-1).resolve(response()); await select.ready();
  const retried = material.map;
  assert.notEqual(retried, original); assert.notEqual(retried, first);
  assert.equal(retried.name, requested);
  assert.equal(status.authoredEyeLoadStatus(requested), "loaded");

  select(look("dorian-eye-02")); await Promise.resolve();
  const obsolete = select.ready(), staleRequest = requests.at(-1);
  select(look("blue"));
  assert.equal(material.map, original);
  assert.equal(shader.uniforms.rookIrisStrength.value, 1);
  assert.equal(retried.image.closed, 1);
  staleRequest.reject(new Error("late obsolete failure")); await obsolete;
  assert.equal(material.map, original);
  assert.equal(shader.uniforms.rookIrisStrength.value, 1, "a stale failure cannot reset newer natural pigment");
  assert.equal(shader.uniforms.rookIrisColor.value.getHexString(), "4c8db8");
  select.dispose(); select.dispose();
  assert.equal(originalDisposals, 0);
});

test("decoder errors are observable and a released stale load cannot overwrite a successful retry", async t => {
  const url = eyes.authoredEye("dorian-eye-17").url;
  t.mock.method(globalThis, "fetch", async () => response());
  const previous = globalThis.createImageBitmap;
  const decodes = [];
  globalThis.createImageBitmap = () => { const next = deferred(); decodes.push(next); return next.promise; };
  t.after(() => { if (previous) globalThis.createImageBitmap = previous; else delete globalThis.createImageBitmap; });
  const events = [];
  const unsubscribe = status.subscribeAuthoredEyeLoads(() => events.push(status.authoredEyeLoadStatus(url)));
  t.after(unsubscribe);
  const old = eyes.loadEyeTexture(url);
  const oldResult = assert.rejects(old, /decode failed/);
  await Promise.resolve(); await Promise.resolve();
  const retry = eyes.loadEyeTexture(url);
  await Promise.resolve(); await Promise.resolve();
  const bitmap = { close() {} };
  decodes[1].resolve(bitmap);
  const texture = await retry;
  assert.equal(status.authoredEyeLoadStatus(url), "loaded");
  decodes[0].reject(new Error("decode failed")); await oldResult;
  assert.equal(status.authoredEyeLoadStatus(url), "loaded", "the obsolete decoder cannot mark the retry unavailable");
  texture.dispose();

  const failure = eyes.loadEyeTexture(url), rejected = assert.rejects(failure, /decode failed/);
  await Promise.resolve(); await Promise.resolve();
  decodes[2].reject(new Error("decode failed")); await rejected;
  assert.equal(status.authoredEyeLoadStatus(url), "unavailable");
  assert.ok(events.includes("loading")); assert.ok(events.includes("loaded"));
  assert.equal(events.at(-1), "unavailable");
});
