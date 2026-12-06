import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, Color, InstancedMesh, Matrix4, MeshDepthMaterial, MeshStandardMaterial,
  PerspectiveCamera, Raycaster, Scene, Vector3 } from 'three';
import { WebGLObjects } from 'three/src/renderers/webgl/WebGLObjects.js';
import { WebGLAttributes } from 'three/src/renderers/webgl/WebGLAttributes.js';
import { registerForwardBoxes } from '../src/world/forwardBoxDraw.ts';
import { createInstanceVisibility } from '../src/worldBuilder/scene/instanceVisibility.ts';
import { registerRearBoxes, withRearSceneView } from '../src/world/rearSceneView.ts';

function fixture(t, buildingLod = false) {
  const scene = new Scene(), camera = new PerspectiveCamera(60, 1, .1, 100);
  const geometry = new BoxGeometry(), material = new MeshStandardMaterial();
  const source = new InstancedMesh(geometry, material, buildingLod ? 609 : 2048);
  source.castShadow = source.receiveShadow = true;
  scene.add(source, camera);
  const m = new Matrix4(), color = new Color();
  for (let i = 0; i < source.count; i++) {
    source.setMatrixAt(i, m.makeTranslation(i % 2 ? 0 : 120, 0, -(3 + i % 12)));
    source.setColorAt(i, color.setRGB(i / 2048, .5, 1));
  }
  source.computeBoundingSphere();
  const draws = [], info = { render: { frame: 0 } };
  let target = null, fail = false, buffer;
  const direct = (cam, sc, geom, mat, mesh) => {
    if (fail) throw Error('test draw failed');
    draws.push({ cam, sc, geom, mat, mesh, count: mesh.count, receivesShadow: mesh.receiveShadow });
  };
  const renderer = { renderBufferDirect: direct, xr: { isPresenting: false }, getRenderTarget: () => target };
  // Three's actual per-frame upload cache and versioned WebGL attribute path.
  const gl = { canvas: new EventTarget(), isContextLost: () => false,
    getExtension: () => ({ UNMASKED_RENDERER_WEBGL: 37446 }), getParameter: () => 'ANGLE (Google, SwiftShader Device)',
    ARRAY_BUFFER: 1, FLOAT: 2, createBuffer: () => ({}), bindBuffer: (_, b) => { buffer = b; },
    bufferData: (_, data) => { buffer.data = data.slice(); }, deleteBuffer() {},
    bufferSubData: (_, offset, data, start = 0, count = data.length) => buffer.data.set(data.subarray(start, start + count), offset / 4) };
  renderer.getContext = () => gl;
  const attrs = WebGLAttributes(gl);
  const objects = WebGLObjects(gl, { get: (_, g) => g, update() {} }, attrs, info);
  const previous = scene.onBeforeRender, stop = registerForwardBoxes(scene, renderer, source, buildingLod);
  assert.equal(typeof stop, 'function');
  const proxy = scene.getObjectByName(buildingLod ? 'forward-visible-building-boxes' : 'forward-visible-boxes');
  const prepare = (upload = true, cam = camera) => {
    scene.updateMatrixWorld(true);
    scene.onBeforeRender(renderer, scene, cam, target);
    if (upload) {
      objects.update(source);
      if (proxy.visible) objects.update(proxy);
      info.render.frame++;
    }
  };
  const draw = (cam = camera, mat = material) => {
    source.modelViewMatrix.multiplyMatrices(cam.matrixWorldInverse, source.matrixWorld);
    source.normalMatrix.getNormalMatrix(source.modelViewMatrix);
    mat.onBeforeRender(renderer, scene, cam, geometry, source, null);
    renderer.renderBufferDirect(cam, scene, geometry, mat, source, null);
    return draws.at(-1);
  };
  t.after(() => { stop(); source.dispose(); material.dispose(); geometry.dispose(); });
  return { source, scene, camera, geometry, material, renderer, attrs, direct, prepare, draw, proxy, stop, previous,
    target: value => { target = value; }, fail: value => { fail = value; } };
}

test('projects ordered slots into acknowledged native buffers and leaves gameplay geometry untouched', t => {
  const f = fixture(t), { source, proxy, camera, scene, attrs } = f;
  const matrices = source.instanceMatrix.array.slice(), colors = source.instanceColor.array.slice();
  f.prepare(false);
  assert.equal(f.draw().mesh, source, 'GPU buffers have not uploaded yet');
  f.prepare();
  const result = f.draw();
  assert.equal(result.mesh, proxy); assert.equal(result.count, 1024); assert.equal(result.mat, f.material);
  assert.equal(result.receivesShadow, true); assert.equal(proxy.receiveShadow, false);
  assert.equal(f.renderer.renderBufferDirect, f.direct);
  assert(proxy.matrixWorld.equals(source.matrixWorld) && proxy.modelViewMatrix.equals(source.modelViewMatrix) && proxy.normalMatrix.equals(source.normalMatrix));
  const gpuMatrix = attrs.get(proxy.instanceMatrix).buffer.data, gpuColor = attrs.get(proxy.instanceColor).buffer.data;
  for (let slot = 0; slot < proxy.count; slot++) {
    const original = slot * 2 + 1;
    assert.deepEqual(gpuMatrix.slice(slot * 16, slot * 16 + 16), matrices.slice(original * 16, original * 16 + 16));
    assert.deepEqual(gpuColor.slice(slot * 3, slot * 3 + 3), colors.slice(original * 3, original * 3 + 3));
  }
  const versions = [proxy.instanceMatrix.version, proxy.instanceColor.version];
  f.prepare(); f.draw();
  assert.deepEqual([proxy.instanceMatrix.version, proxy.instanceColor.version], versions);
  const ray = new Raycaster(camera.position, new Vector3(0, 0, -1));
  assert(ray.intersectObject(scene).every(hit => hit.object === source)); assert(ray.intersectObject(source).length > 0);
  assert.deepEqual(source.instanceMatrix.array, matrices); assert.deepEqual(source.instanceColor.array, colors);
});

test('nested monitor, shadow, override, disabled and changed cameras keep the source and restore on exceptions', t => {
  const f = fixture(t), rear = new PerspectiveCamera(60, 1, .1, 100), depth = new MeshDepthMaterial();
  const unregister = registerRearBoxes(f.scene, f.source); t.after(unregister); t.after(() => depth.dispose());
  f.prepare();
  f.target({});
  withRearSceneView(f.scene, rear, () => { f.prepare(true, rear); assert.equal(f.draw(rear).mesh, f.source); });
  assert.equal(f.draw(f.camera, depth).count, 2048);
  f.target(null); assert.equal(f.draw().mesh, f.proxy);
  f.scene.overrideMaterial = depth; assert.equal(f.draw().mesh, f.source);
  f.scene.overrideMaterial = null; f.proxy.visible = false; assert.equal(f.draw().mesh, f.source);
  f.proxy.visible = true;
  f.camera.position.setX(20); f.camera.updateMatrixWorld(true);
  assert.equal(f.draw().mesh, f.source, 'camera moved after collection');
  f.camera.position.setX(0); f.prepare();
  f.fail(true);
  assert.throws(() => f.draw(), /test draw failed/);
  assert.equal(f.renderer.renderBufferDirect, f.direct); assert.equal(f.proxy.receiveShadow, false); assert.equal(f.source.count, 2048);
  f.fail(false); assert.equal(f.draw().mesh, f.proxy);
  f.material.onBeforeRender(f.renderer, f.scene, f.camera, f.geometry, f.source, null);
  f.stop();
  assert.equal(f.renderer.renderBufferDirect, f.direct); assert.equal(f.scene.onBeforeRender, f.previous);
  assert.equal(f.scene.getObjectByName('forward-visible-boxes'), undefined);
});

test('damage and color revisions invalidate uploads, and unchanged counts cannot substitute for exact state', t => {
  const f = fixture(t);
  f.prepare(); assert.equal(f.draw().mesh, f.proxy);
  const m = new Matrix4().makeTranslation(12, 17, 5);
  f.source.setMatrixAt(1, m); f.source.instanceMatrix.needsUpdate = true;
  f.source.setColorAt(3, new Color(0x123456)); f.source.instanceColor.needsUpdate = true;
  assert.equal(f.draw().mesh, f.source);
  f.prepare(false); assert.equal(f.draw().mesh, f.source);
  f.prepare(); assert.equal(f.draw().count, 1023);
  const a = f.attrs.get(f.proxy.instanceColor).buffer.data;
  assert.deepEqual(a.slice(0, 3), f.source.instanceColor.array.slice(9, 12));
  f.source.position.z = -7; f.source.updateMatrixWorld(true); assert.equal(f.draw().mesh, f.source);
  f.prepare(); assert.equal(f.draw().mesh, f.proxy);
  f.renderer.xr.isPresenting = true; assert.equal(f.draw().mesh, f.source);
});

test('only identified SwiftShader installs a proxy, once per context, and context loss removes it', t => {
  const geometry = new BoxGeometry(), material = new MeshStandardMaterial(), scene = new Scene();
  const mesh = new InstancedMesh(geometry, material, 2048);
  mesh.setColorAt(0, new Color(0xffffff)); scene.add(mesh);
  t.after(() => { mesh.dispose(); material.dispose(); geometry.dispose(); });
  const current = scene.onBeforeRender, colorHook = material.onBeforeRender;
  for (const identity of ['ANGLE (Apple, Apple M1)', 'llvmpipe', 'ANGLE (masked)', null, new Error('restricted')]) {
    let reads = 0;
    const gl = { canvas: new EventTarget(), isContextLost: () => false, getExtension: () => identity === null ? null : { UNMASKED_RENDERER_WEBGL: 37446 },
      getParameter() { reads++; if (identity instanceof Error) throw identity; return identity; } };
    const renderer = { getContext: () => gl, renderBufferDirect() {} };
    for (let i = 0; i < 2; i++) assert.equal(registerForwardBoxes(scene, renderer, mesh), undefined);
    assert.equal(reads, identity === null ? 0 : 1);
    assert.equal(scene.children.length, 1);
    assert.equal(scene.onBeforeRender, current); assert.equal(material.onBeforeRender, colorHook);
  }
  let name = 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)', reads = 0, lost = false;
  const canvas = new EventTarget();
  const gl = { canvas, isContextLost: () => lost, getExtension: () => ({ UNMASKED_RENDERER_WEBGL: 37446 }),
    getParameter() { reads++; return name; } };
  const renderer = { getContext: () => gl, renderBufferDirect() {} };
  const stop = registerForwardBoxes(scene, renderer, mesh);
  assert.equal(typeof stop, 'function'); assert.equal(scene.children.length, 2);
  lost = true; canvas.dispatchEvent(new Event('webglcontextlost'));
  assert.equal(scene.children.length, 1); assert.equal(scene.onBeforeRender, current); assert.equal(material.onBeforeRender, colorHook);
  stop();
  assert.equal(registerForwardBoxes(scene, renderer, mesh), undefined);
  lost = false; name = 'ANGLE (AMD, Radeon)';
  assert.equal(registerForwardBoxes(scene, renderer, mesh), undefined);
  assert.equal(reads, 2); assert.equal(scene.children.length, 1);
});

test('the 609-slot building tiers omit only collapsed or out-of-frustum slots and follow LOD restoration', t => {
  const f = fixture(t, true);
  const ids = Array.from({ length: f.source.count }, (_, i) => String(i));
  // A flat but nonzero rectangle still covers pixels.
  const wall = new Matrix4().makeScale(1, 1, 0).setPosition(0, 0, -4);
  f.source.setMatrixAt(1, wall);
  const visibility = createInstanceVisibility(f.source, ids);
  const selected = () => {
    f.prepare();
    const draw = f.draw();
    assert.equal(draw.mesh, f.proxy);
    const colors = f.attrs.get(f.proxy.instanceColor).buffer.data;
    return Array.from({ length: draw.count }, (_, i) => Math.round(colors[i * 3] * 2048));
  };
  const inView = ids.map(Number).filter(i => i % 2 === 1);
  const near = new Set(ids.filter(id => Number(id) % 3 === 0));
  const far = new Set(ids.filter(id => !near.has(id)));
  visibility.setHidden(near);
  assert.deepEqual(selected(), inView.filter(i => !near.has(String(i))));
  visibility.setHidden(far);
  assert.deepEqual(selected(), inView.filter(i => near.has(String(i))));
  visibility.setHidden(new Set());
  assert.deepEqual(selected(), inView);
  f.target({});
  f.prepare();
  assert.equal(f.draw().mesh, f.source);
  assert.equal(f.draw().count, 609);
});
