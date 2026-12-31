import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { checkWeatherGl, webGL } from './helpers/weatherGl.mjs';

// Exercise the installed Three addon against real depth and alpha-test output.
// SwiftShader establishes correctness and resource ownership, not device speed.
test('sun flare respects scene depth, leaf holes, mirrors and repeated disposal', webGL, async () => {
  const entry = 'virtual:sun-flare-check';
  const source = `
    import { DataTexture, DoubleSide, Mesh, MeshBasicMaterial, NearestFilter, PerspectiveCamera,
      PlaneGeometry, Scene, Vector3, Vector4, WebGLRenderer, WebGLRenderTarget } from 'three';
    import { createSunFlare } from '/src/world/sunFlare.ts';
    const gl = globalThis.__sunGl;
    const renderer = new WebGLRenderer({ canvas: document.querySelector('canvas'), context: gl });
    renderer.setSize(240, 160, false);
    const scene = new Scene(), camera = new PerspectiveCamera(60, 1.5, .1, 1000);
    const direction = new Vector3(.2, .1, -1).normalize();
    const sun = { direction: direction.toArray(), visibility: 1, sunset: 0, warmth: 0 };
    const flare = createSunFlare();
    scene.add(flare.object); flare.update(sun, .8);
    const target = new WebGLRenderTarget(240, 160);
    renderer.setRenderTarget(target);
    const bytes = () => {
      const data = new Uint8Array(240 * 160 * 4);
      renderer.readRenderTargetPixels(target, 0, 0, 240, 160, data);
      return data;
    };
    const energy = data => data.reduce((sum, value, i) => sum + (i % 4 === 3 ? 0 : value), 0);
    const draw = () => { renderer.render(scene, camera); return energy(bytes()); };
    const clear = draw();
    const texture = new DataTexture(new Uint8Array([255, 255, 255, 0]), 1, 1);
    texture.magFilter = texture.minFilter = NearestFilter; texture.needsUpdate = true;
    const geometry = new PlaneGeometry(4, 4);
    const material = new MeshBasicMaterial({ map: texture, color: 0x000000, alphaTest: .5, side: DoubleSide });
    const blocker = new Mesh(geometry, material);
    blocker.position.copy(direction).multiplyScalar(5); scene.add(blocker);
    const hole = draw();
    texture.image.data[3] = 255; texture.needsUpdate = true;
    const blocked = draw();
    scene.remove(blocker);
    texture.dispose(); geometry.dispose(); material.dispose();

    flare.update(sun, 0); const disabled = draw();
    flare.update(sun, .8, 0); const cloud = draw();
    flare.update({ ...sun, direction: [0, 0, 1] }, .8); const behind = draw();
    const behindDrawn = flare.object.userData.sunFlare.rendered;
    flare.update({ ...sun, direction: [1, 0, -.01] }, .8); const outside = draw();
    const outsideDrawn = flare.object.userData.sunFlare.rendered;
    flare.update(sun, .8);

    const mirror = new PerspectiveCamera(55, 2, .1, 500);
    mirror.position.set(200, 70, 30); mirror.lookAt(mirror.position.clone().add(direction));
    mirror.updateMatrixWorld();
    const small = new WebGLRenderTarget(192, 96);
    small.viewport.set(16, 8, 160, 80); small.scissor.set(20, 12, 152, 72); small.scissorTest = true;
    renderer.setRenderTarget(small); renderer.setScissorTest(true);
    const state = () => ({ target: renderer.getRenderTarget() === small,
      viewport: renderer.getCurrentViewport(new Vector4()).toArray(),
      scissor: renderer.getScissor(new Vector4()).toArray(), scissorTest: renderer.getScissorTest(),
      xr: renderer.xr.enabled, shadowAuto: renderer.shadowMap.autoUpdate, depthWrite: gl.getParameter(gl.DEPTH_WRITEMASK) });
    const before = state(); renderer.render(scene, mirror); const after = state();
    const smallBytes = new Uint8Array(192 * 96 * 4);
    renderer.readRenderTargetPixels(small, 0, 0, 192, 96, smallBytes);
    const mirrorEnergy = energy(smallBytes);
    const mirrorDirection = flare.object.position.clone().sub(mirror.position).normalize().toArray();
    const mirrorCameraUsed = flare.object.userData.sunFlare.lastCamera === mirror.uuid;
    renderer.setRenderTarget(target); renderer.setScissorTest(false);
    const resumed = draw();
    const resumedDirection = flare.object.position.clone().sub(camera.position).normalize().toArray();
    const residentTextures = renderer.info.memory.textures;
    scene.remove(flare.object); flare.dispose(); flare.dispose();
    renderer.render(scene, camera);
    const memory = () => ({ ...renderer.info.memory, programs: renderer.info.programs.length });
    const baseline = memory(), repeats = [];
    for (let i = 0; i < 4; i++) {
      const next = createSunFlare(); scene.add(next.object); next.update(sun, .8);
      renderer.render(scene, camera);
      scene.remove(next.object); next.dispose(); renderer.render(scene, camera);
      repeats.push(memory());
    }
    globalThis.__sunReport = { clear, hole, blocked, disabled, cloud, behind, behindDrawn, outside, outsideDrawn,
      mirrorEnergy, mirrorCameraUsed, mirrorDirection, resumedDirection, expected: sun.direction, resumed,
      before, after, residentTextures, baseline, repeats, disposed: flare.object.userData.sunFlare.disposed,
      error: gl.getError() };
    target.dispose(); small.dispose(); renderer.dispose();
  `;
  const result = await build({ root: fileURLToPath(new URL('..', import.meta.url)), configFile: false, logLevel: 'error',
    plugins: [{ name: 'sun-flare-check', resolveId: id => id === entry ? '\0' + entry : undefined,
      load: id => id === '\0' + entry ? source : undefined }],
    build: { write: false, minify: true, rollupOptions: { input: entry, output: { format: 'iife' } } },
  });
  const output = Array.isArray(result) ? result[0].output : result.output;
  const bundle = output.find(item => item.type === 'chunk').code;
  const report = await checkWeatherGl({ bundle }, ({ gl }, { bundle }) => {
    globalThis.__sunGl = gl;
    (0, eval)(bundle);
    return globalThis.__sunReport;
  });
  assert(report.clear > 0);
  assert.equal(report.hole, report.clear, 'alpha-tested leaf holes transmit sunlight');
  assert(report.blocked < report.clear * .02, 'opaque scene depth suppresses the halo and both ghosts');
  for (const key of ['disabled', 'cloud', 'behind', 'outside']) assert.equal(report[key], 0, key);
  assert.equal(report.behindDrawn, false);
  assert.equal(report.outsideDrawn, false);
  assert(report.mirrorEnergy > 0);
  assert.equal(report.mirrorCameraUsed, true);
  assert.deepEqual(report.after, report.before, 'the target, viewport, scissor and renderer state survive mirror rendering');
  for (const actual of [report.mirrorDirection, report.resumedDirection]) {
    actual.forEach((value, i) => assert(Math.abs(value - report.expected[i]) < 1e-10));
  }
  assert.equal(report.resumed, report.clear, 'returning from the mirror restores the main view');
  assert.equal(report.residentTextures - report.baseline.textures, 5, 'three element textures and two probe textures are released');
  for (const memory of report.repeats) assert.deepEqual(memory, report.baseline, 'remounts do not accumulate GPU resources');
  assert.equal(report.disposed, true);
  assert.equal(report.error, 0);
});
