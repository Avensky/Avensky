import assert from "node:assert/strict";
import test from "node:test";
import { build } from "vite";
import { checkWeatherGl, webGL } from "./helpers/weatherGl.mjs";

// A small real WebGL draw complements the R3F resource ownership test. Chrome
// uses SwiftShader here; this is shader/callback evidence, not phone timing.
test("regional readiness observes actual canvas submission and primitive GPU disposal", webGL, async () => {
  const entry = "virtual:regional-render-check";
  const source = `
    import { Mesh, MeshBasicMaterial, PerspectiveCamera, Scene, WebGLRenderer, WebGLRenderTarget } from "three";
    import { observeRegionalRenderedFrame } from "/src/world/regionalRenderedFrame.ts";
    import { terrainGeometry } from "/src/worldBuilder/scene/terrainSurface.ts";
    import fixture from "/tests/fixtures/regional-contract.json";
    const renderer = new WebGLRenderer({ canvas: document.querySelector("canvas"), context: globalThis.__regionalGl });
    renderer.setSize(240, 160, false);
    const scene = new Scene(), camera = new PerspectiveCamera(70, 1.5, .1, 500);
    camera.position.set(-48, 55, 50); camera.lookAt(-48, 3, 0);
    const item = fixture.authored_layout.objects.find(item => item.id === "u4-road-west");
    const geometry = terrainGeometry(item, "plain"), material = new MeshBasicMaterial({ color: "#ffffff" });
    const mesh = new Mesh(geometry, material);
    mesh.position.fromArray(item.position); mesh.scale.fromArray(item.size); scene.add(mesh);
    let canvasFrames = 0, previousFrames = 0;
    scene.onAfterRender = () => previousFrames++;
    const stop = observeRegionalRenderedFrame(scene, renderer, () => camera, () => canvasFrames++);
    const target = new WebGLRenderTarget(16, 16);
    renderer.setRenderTarget(target); renderer.render(scene, camera);
    const offscreenFrames = canvasFrames;
    renderer.setRenderTarget(null); renderer.render(scene, camera);
    const drawn = canvasFrames, resident = renderer.info.memory.geometries, calls = renderer.info.render.calls;
    stop(); renderer.render(scene, camera);
    const stopped = canvasFrames;
    const pixels = new Uint8Array(240 * 160 * 4);
    globalThis.__regionalGl.readPixels(0, 0, 240, 160, globalThis.__regionalGl.RGBA, globalThis.__regionalGl.UNSIGNED_BYTE, pixels);
    const lit = pixels.filter((value, index) => index % 4 !== 3 && value > 0).length;
    geometry.dispose();
    const released = renderer.info.memory.geometries;
    globalThis.__regionalGpuReport = { offscreenFrames, drawn, stopped, previousFrames, resident, released, calls, lit };
    material.dispose(); target.dispose(); renderer.dispose();
  `;
  const result = await build({ configFile: false, logLevel: "error",
    plugins: [{ name: "regional-render-check", resolveId: id => id === entry ? "\0" + entry : undefined,
      load: id => id === "\0" + entry ? source : undefined }],
    build: { write: false, minify: true, rollupOptions: { input: entry, output: { format: "iife" } } },
  });
  const output = Array.isArray(result) ? result[0].output : result.output;
  const bundle = output.find(item => item.type === "chunk").code;
  const report = await checkWeatherGl({ bundle }, ({ gl }, data) => {
    globalThis.__regionalGl = gl;
    (0, eval)(data.bundle);
    return globalThis.__regionalGpuReport;
  });
  assert.equal(report.offscreenFrames, 0);
  assert.equal(report.drawn, 1);
  assert.equal(report.stopped, 1);
  assert.equal(report.previousFrames, 3, "the previous scene callback is preserved and restored");
  assert.equal(report.calls, 1);
  assert(report.lit > 0, "the fixture's actual primitive reaches the framebuffer");
  assert.equal(report.resident, 1);
  assert.equal(report.released, 0, "the terrain BufferGeometry frees its real renderer allocation");
});
