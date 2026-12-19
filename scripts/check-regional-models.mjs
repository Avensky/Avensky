import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "../frontend/node_modules/vite/dist/node/index.js";
import { checkWeatherGl, webGL } from "../frontend/tests/helpers/weatherGl.mjs";
import { exactRegionalCatalogs } from "../frontend/scripts/exact-regional-catalogs.mts";

// Main's read-only delivery gate supplies the two exact private files in a
// temporary directory. Only this bounded report leaves the runner. The local
// road-only check cannot produce a successful publication receipt.
const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2), roadOnly = args.includes("--road-only");
const receiptIndex = args.indexOf("--receipt");
const receiptPath = receiptIndex < 0 ? null : args[receiptIndex + 1];
assert(receiptIndex < 0 || receiptPath, "--receipt needs a file path");
assert(!webGL.skip, "Chrome is required for regional model publication");
assert(process.env.REGIONAL_MODEL_SOURCE_ROOT, "REGIONAL_MODEL_SOURCE_ROOT is required");
const fixture = JSON.parse(readFileSync(resolve(repo, "frontend/tests/fixtures/regional-model-contract.json"), "utf8"));
const dependencies = fixture.regional_manifest.asset_dependencies.filter(item => !roadOnly || item.kind === "road");
assert.equal(dependencies.length, roadOnly ? 1 : 2, "The model gate is limited to its reviewed pair");
const sourceRoot = resolve(process.env.REGIONAL_MODEL_SOURCE_ROOT);
const models = dependencies.map(dependency => {
  assert(/^\/models\/[A-Za-z0-9_./-]+\.glb$/.test(dependency.url) && !dependency.url.split("/").includes(".."));
  const bytes = readFileSync(resolve(sourceRoot, "." + dependency.url));
  assert.equal(bytes.length, dependency.size, "Regional model file size mismatch");
  assert.equal(createHash("sha256").update(bytes).digest("hex"), dependency.sha256, "Regional model file hash mismatch");
  return { dependency, base64: bytes.toString("base64") };
});

const entry = "virtual:regional-private-model-check";
const source = `
  import { AmbientLight, Box3, DirectionalLight, Group, Mesh, PerspectiveCamera, Scene, Vector3,
    WebGLRenderer, WebGLRenderTarget } from "three";
  import { createRegionalByteTransport } from "/src/world/regionalByteTransport.ts";
  import { createRegionalModelPool } from "/src/world/regionalPreparedModels.ts";
  import { observeRegionalRenderedFrame } from "/src/world/regionalRenderedFrame.ts";
  import { modelAsset } from "/src/worldBuilder/models/modelCatalog.ts";
  import { roadAsset } from "/src/worldBuilder/roads/roadCatalog.ts";

  globalThis.__regionalModelCheck = async (models, gl) => {
    const responses = new Map(models.map(({dependency, base64}) => [dependency.url,
      Uint8Array.from(atob(base64), character => character.charCodeAt(0))]));
    let requests = 0;
    const transport = createRegionalByteTransport({
      cache: { read: async () => undefined, write: async () => {}, remove: async () => {} },
      resolveUrl: url => url,
      fetch: async url => {
        requests++;
        if (!responses.has(url)) throw Error("An undeclared model fetch was attempted");
        const body = responses.get(url);
        return new Response(body, { headers: { "content-length": String(body.length) } });
      },
    });
    const pool = createRegionalModelPool({ load: transport.load, resolveUrl: url => url });
    const renderer = new WebGLRenderer({ canvas: document.querySelector("canvas"), context: gl });
    renderer.setSize(240, 160, false); renderer.setClearColor(0x010203);
    const scene = new Scene(), camera = new PerspectiveCamera(48, 1.5, .1, 3000);
    scene.add(new AmbientLight(0xffffff, 2));
    const sun = new DirectionalLight(0xffffff, 4); sun.position.set(40, 100, 60); scene.add(sun);
    let canvasFrames = 0;
    const stop = observeRegionalRenderedFrame(scene, renderer, () => camera, () => canvasFrames++);
    const target = new WebGLRenderTarget(16, 16), reports = [];
    const require = (value, message) => { if (!value) throw Error(message); };
    try {
      for (const { dependency } of models) {
        const started = performance.now();
        const [first, second] = await Promise.all([
          pool.acquire(dependency, new AbortController().signal),
          pool.acquire(dependency, new AbortController().signal),
        ]);
        require(first.resource === second.resource, "Sector owners duplicated decoded resources");
        const resource = first.resource, mountedRelease = resource.retain();
        const group = new Group(), measured = dependency.kind === "road" ? roadAsset(dependency.asset) : modelAsset(dependency.asset);
        group.scale.fromArray(measured.size);
        let geometryDisposals = 0, materialDisposals = 0, textureDisposals = 0;
        const geometries = new Set(resource.draws.map(draw => draw.geometry));
        const materials = new Set(resource.draws.map(draw => draw.material)), textures = new Set();
        resource.scene.traverse(node => {
          if (!node.isMesh) return;
          geometries.add(node.geometry);
          for (const material of Array.isArray(node.material) ? node.material : [node.material]) materials.add(material);
        });
        for (const geometry of geometries) geometry.addEventListener("dispose", () => geometryDisposals++);
        for (const material of materials) {
          material.addEventListener("dispose", () => materialDisposals++);
          for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
        }
        for (const texture of textures) texture.addEventListener("dispose", () => textureDisposals++);
        for (const draw of resource.draws) {
          const mesh = new Mesh(draw.geometry, draw.material);
          if (draw.rows) { mesh.onBeforeRender = draw.rows.before; mesh.onAfterRender = draw.rows.restore; }
          group.add(mesh);
        }
        scene.add(group); scene.updateMatrixWorld(true);
        const box = new Box3().setFromObject(group), size = box.getSize(new Vector3()), center = box.getCenter(new Vector3());
        const distance = Math.max(size.x, size.y, size.z) * 1.45;
        camera.position.copy(center).add(new Vector3(.55, .75, .75).multiplyScalar(distance));
        camera.lookAt(center); camera.updateMatrixWorld();
        const before = canvasFrames;
        renderer.setRenderTarget(target); renderer.render(scene, camera);
        require(canvasFrames === before, "Offscreen model rendering authorized readiness");
        renderer.setRenderTarget(null); renderer.render(scene, camera);
        require(canvasFrames === before + 1, "The parsed model missed the actual canvas callback");
        const pixels = new Uint8Array(240 * 160 * 4);
        gl.readPixels(0, 0, 240, 160, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        let lit = 0;
        for (let i = 0; i < pixels.length; i += 4) if (Math.max(pixels[i], pixels[i + 1], pixels[i + 2]) > 24) lit++;
        require(renderer.info.render.calls > 0 && lit > 30, "Verified model did not reach the framebuffer");
        require(gl.getError() === gl.NO_ERROR, "Verified model produced a WebGL error");
        const allocated = renderer.info.memory.geometries;
        first.release(); second.release();
        require(geometryDisposals === 0 && materialDisposals === 0 && textureDisposals === 0,
          "Sector retirement disposed a mounted model");
        require(pool.snapshot().entries === 1 && pool.snapshot().owners === 1, "Mounted ownership was lost");
        renderer.render(scene, camera);
        scene.remove(group); mountedRelease();
        require(geometryDisposals === geometries.size, "Source or prepared geometry did not release exactly once");
        require(materialDisposals === materials.size, "Source or derived material did not release exactly once");
        require(textureDisposals === textures.size, "Texture resources did not release exactly once");
        require(renderer.info.memory.geometries === 0, "GPU geometry remained after the final owner released");
        require(pool.snapshot().entries === 0 && pool.snapshot().owners === 0, "Decoded model pool leaked an owner");
        reports.push({ url: dependency.url, draws: resource.draws.length, litPixels: lit, allocatedGeometries: allocated,
          releasedGeometries: geometryDisposals, releasedMaterials: materialDisposals, releasedTextures: textureDisposals,
          prepareAndDrawMs: Math.round((performance.now() - started) * 100) / 100 });
      }
      require(requests === models.length, "Concurrent owners duplicated model network work");
      return { models: reports, networkRequests: requests, canvasFrames,
        checks: { productionResourceParse: true, productionDraws: true, sharedResourceOwnership: true } };
    } finally { stop(); target.dispose(); renderer.dispose(); }
  };
`;
const result = await build({ root: resolve(repo, "frontend"), configFile: false, logLevel: "error",
  plugins: [exactRegionalCatalogs(), { name: "regional-private-model-check", resolveId: id => id === entry ? "\0" + entry : undefined,
    load: id => id === "\0" + entry ? source : undefined }],
  build: { write: false, minify: true, rollupOptions: { input: entry, output: { format: "iife" } } },
});
const output = Array.isArray(result) ? result[0].output : result.output;
const bundle = output.find(item => item.type === "chunk").code;
const observed = await checkWeatherGl({ bundle, models }, async ({ gl }, data) => {
  (0, eval)(data.bundle);
  return await globalThis.__regionalModelCheck(data.models, gl);
});
const receipt = {
  schemaVersion: 1, status: roadOnly ? "partial" : "verified", verified: !roadOnly,
  sourceCommit: process.env.GITHUB_SHA ?? execFileSync("git", ["rev-parse", "HEAD"], { cwd: repo, encoding: "utf8" }).trim(),
  workflowRunId: process.env.GITHUB_RUN_ID ?? "local",
  dependencies: dependencies.map(({ url, sha256, size }) => ({ url, sha256, size })),
  ...observed,
};
if (receiptPath) {
  mkdirSync(dirname(resolve(receiptPath)), { recursive: true });
  writeFileSync(receiptPath, JSON.stringify(receipt, null, 2) + "\n");
}
console.log(JSON.stringify(receipt));
