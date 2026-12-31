import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {
  BoxGeometry, BufferGeometry, Color, Float32BufferAttribute, Frustum, Group, InstancedMesh, InterleavedBuffer, InterleavedBufferAttribute, Matrix4,
  Mesh, MeshStandardMaterial, PerspectiveCamera, Plane, PlaneGeometry, Quaternion, Ray,
  Raycaster, Scene, Vector3, Vector4,
} from 'three';
import { createServer } from 'vite';
import { brzDriverFrameX, starterDriverCameraPreset } from '../src/utils/starterDriverCamera.ts';
import { applyCameraFraming } from '../src/components/camera/cameraPlacement.ts';
import { applyBrzWheelCenter, brzWheelLift } from '../src/vehicles/cockpit/brzWheelFit.ts';

let vite, api;
before(async () => {
  vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom', logLevel: 'error' });
  api = await vite.ssrLoadModule('/src/vehicles/cockpit/rearViewMirror.ts');
});
after(async () => { await vite?.close(); });

const measured = {
  eye: [.36, 1.028990285, -.105361969],
  preparedEye: [.360000209, .9786220021766789, -.105361969],
  center: [.000448182, 1.069690228, .199837118],
  normal: [.201468319, -.146210700, -.968521059],
  front: [.003275454, 1.098711252, .304109275],
  ball: [-.005475767, 1.089765549, .214976609],
};
const v = values => new Vector3().fromArray(values);

test('the native housing fits selected seated eyes while keeping both physical joints coherent', () => {
  const front = v(measured.front), pivot = v(measured.ball).sub(front), center = v(measured.center).sub(front);
  const normal = v(measured.normal).normalize();
  const target = v(api.BRZ_REAR_VIEW_TARGET);
  for (const eye of [v(measured.eye), v(measured.preparedEye), new Vector3(.36, 1.050718452, -.084905965)]) {
    const arm = new Quaternion(), rotation = new Quaternion();
    api.aimRearViewMount(front, v(measured.ball), v(measured.center), normal, eye, target, arm, rotation);
    const movedCenter = center.clone().sub(pivot).applyQuaternion(rotation).add(pivot).applyQuaternion(arm).add(front);
    const movedNormal = normal.clone().applyQuaternion(rotation).applyQuaternion(arm);
    assert(movedNormal.dot(eye.clone().sub(movedCenter).normalize()) > .85, 'the physical display faces the seated driver');
    assert(Math.abs(movedCenter.distanceTo(pivot.clone().applyQuaternion(arm).add(front)) - center.distanceTo(pivot)) < 1e-12,
      're-aiming rotates the complete housing around its unchanged physical ball');
    assert(Math.abs(movedCenter.y - (measured.center[1] - .0132)) < 1e-6,
      'prepared character height changes the physical joints without lowering the clear face band');
    const repeatedArm = new Quaternion(), repeated = new Quaternion();
    api.aimRearViewMount(front, v(measured.ball), v(measured.center), normal, eye, target, repeatedArm, repeated);
    assert(rotation.angleTo(repeated) < 1e-7, 'repeated frames do not accumulate housing rotation');
    assert(arm.angleTo(repeatedArm) < 1e-7);
  }
  const originalPlane = new Plane().setFromNormalAndCoplanarPoint(normal, v(measured.center));
  const originalEye = v(measured.eye), virtualEye = originalEye.clone().addScaledVector(normal, -2 * originalPlane.distanceToPoint(originalEye));
  const oldHit = new Ray(virtualEye, target.clone().sub(virtualEye).normalize()).intersectPlane(originalPlane, new Vector3());
  assert(oldHit.distanceTo(v(measured.center)) > .18, 'the old authored orientation misses the 23 cm face');
});

function surfaceFixture(withOwner = false) {
  const geometry = new PlaneGeometry(.23, .065, 3, 2);
  const normal = new Vector3(.2, -.14, -.969).normalize();
  geometry.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), normal));
  geometry.translate(.01, 1.07, .20);
  const positions = geometry.getAttribute('position');
  const interleaved = new Float32Array(positions.count * 6);
  for (let i = 0; i < positions.count; i++) {
    interleaved.set([positions.getX(i), positions.getY(i), positions.getZ(i), 7, 8, 9], i * 6);
  }
  geometry.setAttribute('position', new InterleavedBufferAttribute(new InterleavedBuffer(interleaved, 6), 3, 0));
  const source = new Mesh(geometry, new MeshStandardMaterial({ color: '#888888' }));
  source.position.set(.03, .02, -.04); source.rotation.set(.01, .03, -.02);
  const scene = new Scene(), root = new Group();
  root.position.set(20, 3, -14); root.rotation.set(.1, .7, -.03); root.scale.setScalar(1.2);
  root.add(source); scene.add(root); scene.updateMatrixWorld(true);
  const rearCamera = new PerspectiveCamera(27, 512 / 160, .025, 200);
  rearCamera.position.set(0, .767, -2.067); root.add(rearCamera); scene.updateMatrixWorld(true);
  const controller = api.createRearCameraSurface(source, rearCamera, undefined, withOwner ? root : undefined);
  assert(controller);
  scene.updateMatrixWorld(true);
  const center = controller.mirror.getWorldPosition(new Vector3());
  const facing = new Vector3(0, 0, 1).transformDirection(controller.mirror.matrixWorld);
  const camera = new PerspectiveCamera(50, 16 / 9, .01, 100);
  camera.position.copy(center).addScaledVector(facing, .5);
  camera.lookAt(center.clone().add(new Vector3(.22, -.15, 0))); camera.updateMatrixWorld();
  return { source, geometry, scene, root, controller, camera, rearCamera };
}

function fakeRenderer(onRender, { pixelRatio = 1, offscreen = true } = {}) {
  const originalTarget = offscreen ? { label: 'parent-target', viewport: new Vector4(21, 17, 96, 48),
    scissor: new Vector4(2, 3, 90, 40), scissorTest: false } : null;
  let target = originalTarget, cube = 3, mip = 2, scissorTest = true, currentScissorTest;
  const viewport = new Vector4(4, 5, 640, 360), scissor = new Vector4(8, 12, 320, 180);
  const currentViewport = new Vector4(), currentScissor = new Vector4();
  const bind = () => {
    currentViewport.copy(target?.viewport ?? viewport.clone().multiplyScalar(pixelRatio).floor());
    currentScissor.copy(target?.scissor ?? scissor.clone().multiplyScalar(pixelRatio).floor());
    currentScissorTest = target?.scissorTest ?? scissorTest;
  };
  bind();
  return {
    originalTarget, pixelRatio, properties: {}, xr: { enabled: true }, shadowMap: { autoUpdate: true }, autoClear: true,
    state: { buffers: { depth: { setMask() {} } } },
    getRenderTarget: () => target, getActiveCubeFace: () => cube, getActiveMipmapLevel: () => mip,
    setRenderTarget(next, nextCube = 0, nextMip = 0) { target = next; cube = nextCube; mip = nextMip; bind(); },
    getViewport: out => out.copy(viewport),
    setViewport(next) { viewport.copy(next); currentViewport.copy(next).multiplyScalar(pixelRatio).round(); },
    getScissor: out => out.copy(scissor),
    setScissor(next) { scissor.copy(next); currentScissor.copy(next).multiplyScalar(pixelRatio).round(); },
    getScissorTest: () => scissorTest,
    setScissorTest(next) { scissorTest = next; currentScissorTest = next; },
    getCurrentViewport: out => out.copy(currentViewport),
    getCurrentScissor: out => out.copy(currentScissor),
    getCurrentScissorTest: () => currentScissorTest,
    render(scene, camera) { onRender(this, scene, camera); },
  };
}

function assertRendererRestored(renderer) {
  assert.equal(renderer.getRenderTarget(), renderer.originalTarget);
  assert.equal(renderer.getActiveCubeFace(), 3); assert.equal(renderer.getActiveMipmapLevel(), 2);
  assert.equal(renderer.xr.enabled, true); assert.equal(renderer.shadowMap.autoUpdate, true);
  assert.deepEqual(renderer.getViewport(new Vector4()).toArray(), [4, 5, 640, 360]);
  assert.deepEqual(renderer.getScissor(new Vector4()).toArray(), [8, 12, 320, 180]);
  assert.equal(renderer.getScissorTest(), true);
  const target = renderer.originalTarget, dpr = renderer.pixelRatio;
  assert.deepEqual(renderer.getCurrentViewport(new Vector4()).toArray(),
    (target?.viewport ?? new Vector4(4, 5, 640, 360).multiplyScalar(dpr).floor()).toArray(), 'parent target viewport remains in its own raw pixels');
  assert.deepEqual(renderer.getCurrentScissor(new Vector4()).toArray(),
    (target?.scissor ?? new Vector4(8, 12, 320, 180).multiplyScalar(dpr).floor()).toArray());
  assert.equal(renderer.getCurrentScissorTest(), target?.scissorTest ?? true);
}

test('rear-camera capture keeps the last image and restores every renderer/head state after success or failure', async () => {
  const { source, geometry, scene, controller, camera, rearCamera } = surfaceFixture();
  const { readSecondaryVehicleViews } = await vite.ssrLoadModule('/src/vehicles/drivers/secondaryVehicleViews.ts');
  const { mirror } = controller;
  const mainProjection = camera.projectionMatrix.clone(), mainTransform = camera.matrixWorld.clone();
  const originalPositions = geometry.getAttribute('position').data.array.slice();
  let captures = 0, headVisible = false, headRestores = 0, fail = false;
  let frame = { active: true, elapsedSeconds: 1, compact: false, eye: measured.eye,
    withDriverVisible(render, sensor) {
      assert.equal(sensor.resources, renderer.properties);
      assert.equal(sensor.camera, rearCamera, 'use the live exterior sensor for the seated bound');
      headVisible = true;
      try { render(); } finally { headVisible = false; headRestores++; }
    } };
  const renderer = fakeRenderer((renderer, world, reflectedCamera) => {
    assert.equal(world, scene, 'the same live scene, including following cars, is rendered');
    assert.equal(reflectedCamera, rearCamera); assert.notEqual(reflectedCamera, camera); assert.equal(renderer.getRenderTarget(), mirror.getRenderTarget());
    assert.equal(mirror.visible, false); assert.equal(source.visible, false); assert.equal(headVisible, true);
    assert.equal(renderer.xr.enabled, false); assert.equal(renderer.shadowMap.autoUpdate, false);
    assert.equal(renderer.getScissorTest(), false, 'main HUD scissor cannot slice the rear image');
    assert.deepEqual(renderer.getCurrentViewport(new Vector4()).toArray(), [0, 0, mirror.getRenderTarget().width, mirror.getRenderTarget().height]);
    assert.deepEqual(camera.projectionMatrix.elements, mainProjection.elements, 'the sensor does not alter the main projection');
    assert.deepEqual(camera.matrixWorld.elements, mainTransform.elements, 'the sensor never moves the seated eye');
    captures++;
    renderer.setViewport(new Vector4(1, 2, 3, 4)); renderer.setScissor(new Vector4(5, 6, 7, 8)); renderer.setScissorTest(false);
    if (fail) throw new Error('capture interrupted');
  });
  try {
    controller.update(frame);
    const textures = Object.values(mirror.material.uniforms).filter(uniform => uniform.value?.isTexture);
    assert.equal(textures.length, 1, 'the rear image fills the display without a label texture');
    assert.equal(textures[0].value, mirror.getRenderTarget().texture);
    assert(readSecondaryVehicleViews().some(view => view.camera === rearCamera && view.width === 512 && view.height === 160));
    mirror.onBeforeRender(renderer, scene, camera);
    assert.equal(captures, 1); assert.equal(headRestores, 1); assert.equal(headVisible, false);
    assertRendererRestored(renderer); assert.equal(mirror.visible, true);
    controller.update({ ...frame, elapsedSeconds: 1 + 1 / 60 });
    mirror.onBeforeRender(renderer, scene, camera);
    assert.equal(captures, 1); assert.equal(mirror.visible, true, 'throttling keeps the last real image visible');
    frame = { ...frame, elapsedSeconds: 1.1, compact: true }; controller.update(frame);
    assert.equal(mirror.getRenderTarget().width, 512, 'resize retains the last completed texture until the next allowed capture');
    assert(readSecondaryVehicleViews().some(view => view.camera === rearCamera && view.width === 384 && view.height === 120));
    fail = true;
    assert.throws(() => mirror.onBeforeRender(renderer, scene, camera), /capture interrupted/);
    assertRendererRestored(renderer); assert.equal(headVisible, false); assert.equal(headRestores, 2);
    assert.equal(mirror.getRenderTarget().width, 384); assert.equal(mirror.getRenderTarget().height, 120);
    assert.equal(mirror.visible, true, 'an interrupted capture cannot hide the physical mirror');
    fail = false; mirror.onBeforeRender(renderer, scene, camera);
    assert.equal(captures, 3, 'an unsuccessful capture releases the recursion/frame guard for a retry');
    controller.update({ ...frame, active: false }); mirror.onBeforeRender(renderer, scene, camera);
    assert.equal(captures, 3); assert.equal(mirror.visible, false); assert.equal(source.visible, true);
    assert(!readSecondaryVehicleViews().some(view => view.camera === rearCamera));
    assert.deepEqual(geometry.getAttribute('position').data.array, originalPositions, 'shared source vertex buffers remain immutable');
  } finally {
    let ownedGeometryDisposals = 0, sourceDisposals = 0;
    mirror.geometry.addEventListener('dispose', () => ownedGeometryDisposals++);
    geometry.addEventListener('dispose', () => sourceDisposals++);
    controller.dispose(); controller.dispose();
    assert.equal(ownedGeometryDisposals, 1); assert.equal(sourceDisposals, 0);
    assert.equal(source.visible, true); assert.equal(mirror.parent, null);
    assert(!readSecondaryVehicleViews().some(view => view.camera === rearCamera));
    geometry.dispose(); source.material.dispose();
  }
});

test('a compact center capture preserves rear traffic detail and the live capture cadence', async () => {
  const { source, geometry, scene, controller, camera, rearCamera } = surfaceFixture();
  const { readSecondaryVehicleViews } = await vite.ssrLoadModule('/src/vehicles/drivers/secondaryVehicleViews.ts');
  const { mirror } = controller, sizes = [];
  const renderer = fakeRenderer(() => {
    const { width, height } = mirror.getRenderTarget();
    sizes.push([width, height]);
  });
  try {
    const frame = { active: true, compact: true, eye: measured.eye, elapsedSeconds: 1 };
    controller.update(frame, true);
    mirror.onBeforeRender(renderer, scene, camera);
    controller.update({ ...frame, elapsedSeconds: 1.01 }, true);
    mirror.onBeforeRender(renderer, scene, camera);
    assert.deepEqual(sizes, [[256, 80]]);
    assert(readSecondaryVehicleViews().some(view => view.camera === rearCamera && view.width === 384 && view.height === 120));
    controller.update({ ...frame, elapsedSeconds: 1.02 }, false);
    assert.equal(mirror.getRenderTarget().width, 256, 'keep the last image until the larger capture');
    mirror.onBeforeRender(renderer, scene, camera);
    assert.deepEqual(sizes, [[256, 80], [384, 120]]);
  } finally {
    controller.dispose(); geometry.dispose(); source.material.dispose();
  }
});

test('the exterior pass trims registered scenery and preserves shadow and override draws', async () => {
  const { registerRearBoxes } = await vite.ssrLoadModule('/src/world/rearSceneView.ts');
  const { scene, root, controller, camera, geometry, source } = surfaceFixture();
  const scenery = new InstancedMesh(new BoxGeometry(), new MeshStandardMaterial(), 2);
  scenery.setMatrixAt(0, new Matrix4().makeTranslation(0, 1, -8));
  scenery.setMatrixAt(1, new Matrix4().makeTranslation(0, 1, 8));
  const rails = new InstancedMesh(new BoxGeometry(), new MeshStandardMaterial(), 3000);
  const behind = new Matrix4().makeTranslation(0, 1, 8);
  for (let i = 0; i < rails.count; i++) rails.setMatrixAt(i, behind);
  rails.setMatrixAt(2049, new Matrix4().makeTranslation(0, 1, -8));
  rails.setColorAt(2049, new Color("red"));
  rails.computeBoundingSphere();
  root.add(scenery, rails);
  scene.updateMatrixWorld(true);
  const release = registerRearBoxes(scene, scenery);
  const releaseRails = registerRearBoxes(scene, rails);
  let time = 0;
  const capture = (expected, shadow = false, interrupt = false) => {
    controller.update({ active: true, elapsedSeconds: ++time, compact: false, eye: measured.eye });
    let drawn = false;
    const renderer = fakeRenderer(() => {
      drawn = true;
      assert.equal(scenery.count, expected);
      assert.equal(rails.layers.test(controller.mirror.camera.layers), expected === 2);
      assert.equal(rails.children.length, expected === 1 ? 1 : 0);
      if (expected === 1) assert.equal(rails.children[0].count, 1);
      if (interrupt) throw Error('interrupted scenery');
    });
    Object.assign(renderer.shadowMap, { enabled: shadow, needsUpdate: true });
    try { controller.mirror.onBeforeRender(renderer, scene, camera); }
    finally {
      assert.ok(drawn);
      assert.equal(scenery.count, 2);
      assert.equal(rails.children.length, 0);
      assert.equal(rails.count, 3000);
      assert.equal(rails.layers.mask, 1);
      assertRendererRestored(renderer);
    }
  };
  try {
    capture(1);
    assert.throws(() => capture(1, false, true), /interrupted scenery/);
    capture(2, true);
    scene.overrideMaterial = source.material;
    capture(2);
    scene.overrideMaterial = null;
    capture(1);
  } finally {
    releaseRails(); rails.dispose(); rails.geometry.dispose(); rails.material.dispose();
    release(); controller.dispose(); scenery.dispose(); scenery.geometry.dispose();
    scenery.material.dispose(); geometry.dispose(); source.material.dispose();
  }
});

test('only proven offscreen owner batches are hidden during rear capture, including after late attachment', () => {
  const { source, geometry, scene, root, controller, camera, rearCamera } = surfaceFixture(true);
  // The low edge protrudes past the lens, but lies below the image. The upper
  // vertex is behind the lens. Their combined bounding box intersects the view.
  const positions = new Float32BufferAttribute([-.15, -.6, -.25, .15, -.6, -.25, 0, .1, .5], 3);
  const body = new Mesh(new BufferGeometry().setAttribute('position', positions), source.material);
  body.geometry.computeBoundingBox(); body.geometry.computeBoundingSphere();
  body.userData.staticVehicleParts = [{ name: 'trim' }, { name: 'paint' }];
  body.position.copy(rearCamera.position);
  const hidden = body.clone(), traffic = body.clone(), assembly = body.clone(), unbatched = body.clone();
  hidden.visible = false; assembly.add(new Group()); delete unbatched.userData.staticVehicleParts;
  let captures = 0;
  function capture(check, shadowEnabled = false) {
    controller.update({ active: true, elapsedSeconds: captures + 1, compact: false, eye: measured.eye,
      withDriverVisible(render, sensor) {
        assert.equal(sensor?.camera, shadowEnabled || scene.overrideMaterial ? undefined : rearCamera);
        render();
      } });
    scene.updateMatrixWorld(true);
    const renderer = fakeRenderer(() => { captures++; check(); });
    Object.assign(renderer.shadowMap, { enabled: shadowEnabled, needsUpdate: true });
    const before = captures;
    try { controller.mirror.onBeforeRender(renderer, scene, camera); }
    finally {
      assert.equal(captures, before + 1);
      assert.equal(body.visible, true); assert.equal(hidden.visible, false);
      assertRendererRestored(renderer);
    }
  }
  try {
    capture(() => {});
    const carrier = new Group(); root.add(carrier);
    carrier.add(body, hidden, assembly, unbatched);
    traffic.applyMatrix4(root.matrixWorld); scene.add(traffic);
    assert.throws(() => capture(() => {
      assert.equal(body.visible, false); assert.equal(hidden.visible, false);
      assert.equal(traffic.visible, true, 'a different car sharing the same geometry is untouched');
      assert.equal(assembly.visible, true, 'a hidden parent could mask its visible children');
      assert.equal(unbatched.visible, true);
      throw Error('interrupted batch capture');
    }), /interrupted batch capture/);
    capture(() => assert.equal(body.visible, false));
    capture(() => assert.equal(body.visible, true, 'an explicit shadow refresh retains casters'), true);
    scene.overrideMaterial = source.material;
    capture(() => assert.equal(body.visible, true, 'a scene override retains the ordinary geometry'));
    scene.overrideMaterial = null;
    carrier.position.z = -2;
    capture(() => assert.equal(body.visible, true, 'parent movement brings the batch into view'));
    carrier.position.z = 0; rearCamera.rotation.y = Math.PI;
    capture(() => assert.equal(body.visible, true, 'sensor rotation exposes the upper vertex'));
    rearCamera.rotation.y = 0;
    capture(() => assert.equal(body.visible, false));
    body.geometry.morphAttributes.position = [positions.clone().setZ(2, -.5)];
    capture(() => assert.equal(body.visible, true, 'the base positions cannot prove morph targets are offscreen'));
    delete body.geometry.morphAttributes.position;
    positions.setZ(2, -.5); positions.needsUpdate = true;
    capture(() => assert.equal(body.visible, true, 'one changed vertex invalidates the previous exclusion'));
  } finally {
    controller.dispose(); body.geometry.dispose(); geometry.dispose(); source.material.dispose();
  }
});

test('fixed rear-target pixels stay correct at fractional and high DPR and restore canvas or parent target state', () => {
  for (const pixelRatio of [.75, 1.5, 2]) for (const offscreen of [false, true]) {
    const { source, geometry, scene, controller, camera } = surfaceFixture();
    let captures = 0, fail = false;
    const renderer = fakeRenderer(renderer => {
      const target = controller.mirror.getRenderTarget();
      assert.deepEqual(renderer.getCurrentViewport(new Vector4()).toArray(), [0, 0, target.width, target.height],
        `render-target dimensions must not be rescaled by canvas DPR=${pixelRatio}`);
      assert.equal(renderer.getCurrentScissorTest(), false);
      captures++;
      renderer.setViewport(new Vector4(1, 2, 3, 4)); renderer.setScissor(new Vector4(5, 6, 7, 8));
      renderer.setScissorTest(false);
      if (fail) throw Error('DPR interrupted capture');
    }, { pixelRatio, offscreen });
    try {
      controller.update({ active: true, elapsedSeconds: 1, compact: false, eye: measured.preparedEye });
      controller.mirror.onBeforeRender(renderer, scene, camera);
      assert.equal(captures, 1); assertRendererRestored(renderer);
      controller.update({ active: true, elapsedSeconds: 1.01, compact: true, eye: measured.preparedEye });
      fail = true;
      assert.throws(() => controller.mirror.onBeforeRender(renderer, scene, camera), /DPR interrupted/);
      assert.equal(captures, 2, 'resize refresh is permitted inside the ordinary throttle interval');
      assertRendererRestored(renderer);
      assert.equal(controller.mirror.getRenderTarget().width, 384);
      assert.equal(controller.mirror.getRenderTarget().height, 120);
    } finally { controller.dispose(); geometry.dispose(); source.material.dispose(); }
  }
});

test('an unmeasured or changed cabin keeps its authored mirror rather than rotating unrelated cabin geometry', () => {
  const root = new Group(), source = new Mesh(new PlaneGeometry(.23, .06), new MeshStandardMaterial());
  source.name = api.BRZ_REAR_VIEW_FACE; root.add(source);
  assert.equal(api.prepareBrzRearViewMirror(root), undefined);
  const geometry = new BufferGeometry(); geometry.setAttribute('position', new Float32BufferAttribute([0, 0, 0], 3));
  geometry.setIndex(Array(6402).fill(0));
  const body = new Mesh(geometry, new MeshStandardMaterial()); body.name = 'Mesh125_black1_0'; body.material.name = 'black1'; root.add(body);
  assert.equal(api.prepareBrzRearViewMirror(root), undefined, 'index count alone cannot authenticate a revised source');
  assert.equal(body.geometry, geometry); assert.equal(source.parent, root); assert.equal(root.children.length, 2);
  geometry.dispose(); body.material.dispose(); source.geometry.dispose(); source.material.dispose();
});

const actualModel = process.env.AVENSKY_BRZ_GLB;
test('installed BRZ: rear sensor sees the actual following car, frame fits landscape, and source ownership restores',
  { skip: !actualModel && 'Set AVENSKY_BRZ_GLB to the installed full BRZ for the actual-geometry check.' }, async () => {
    const { loadVehicleGeometry } = await import('../scripts/load-vehicle-geometry.mjs');
    const { scene } = await loadVehicleGeometry(new Uint8Array(await fs.readFile(actualModel)));
    const root = scene.getObjectByName('VEHICLE_ROOT'); assert(root);
    root.position.set(23, 4, -18); root.rotation.set(.1, .7, -.03); root.scale.setScalar(1.15);
    const rearCar = root.clone(true);
    rearCar.position.add(new Vector3(0, 0, -9).multiply(root.scale).applyQuaternion(root.quaternion));
    root.parent.add(rearCar);
    const source = root.getObjectByName(api.BRZ_REAR_VIEW_FACE), body = root.getObjectByName('Mesh125_black1_0');
    const saved = { parent: source.parent, matrix: source.matrix.clone(), geometry: body.geometry,
      glassGeometry: source.geometry, children: root.children.slice(), visible: source.visible, dynamic: source.userData.dynamic };
    const controller = api.prepareBrzRearViewMirror(root); assert(controller);
    const raycaster = new Raycaster(), own = new Raycaster();
    const visible = object => { for (let current = object; current; current = current.parent) if (!current.visible) return false; return true; };
    try {
      controller.update({ active: true, elapsedSeconds: 1, compact: false, eye: measured.preparedEye });
      scene.updateMatrixWorld(true);
      const cameraEye = controller.camera.getWorldPosition(new Vector3());
      const sourceEye = root.worldToLocal(cameraEye.clone());
      assert(Math.abs(sourceEye.x - .00266964) < .0001);
      assert(Math.abs(sourceEye.y - .76717728) < .0001);
      assert(Math.abs(sourceEye.z + 2.06686330) < .0001, 'lens is behind the actual trunk surface');
      const direction = controller.camera.getWorldDirection(new Vector3()).transformDirection(root.matrixWorld.clone().invert());
      assert(direction.distanceTo(new Vector3(0, 0, -1)) < 1e-8);
      assert.equal(controller.cameraMount.parent.name, 'TRUNK', 'sensor follows its physical mounting part');
      let samples = 0, lowerBody = 0, upperBody = 0;
      for (const x of [-.9, -.6, -.3, 0, .3, .6, .9]) for (const y of [.35, .55, .75, .95, 1.15, 1.25]) {
        const target = root.localToWorld(new Vector3(x, y, -9));
        raycaster.set(cameraEye, target.sub(cameraEye).normalize());
        const hit = raycaster.intersectObject(rearCar, true).find(entry => visible(entry.object));
        if (!hit) continue;
        const projected = hit.point.clone().project(controller.camera);
        assert(Math.abs(projected.x) < 1 && Math.abs(projected.y) < 1 && projected.z > -1 && projected.z < 1,
          'following-car surfaces fit the sensor view, including its lower body and upper cabin');
        own.set(cameraEye, hit.point.clone().sub(cameraEye).normalize()); own.far = hit.distance - .001;
        const blockers = own.intersectObject(root, true).filter(entry => visible(entry.object));
        assert.deepEqual(blockers.map(entry => entry.object.name), [], 'no cage, wing, bumper or own camera housing is hidden to create the rear view');
        samples++; if (y <= .55) lowerBody++; if (y >= 1.15) upperBody++;
      }
      assert(samples >= 25 && lowerBody >= 7 && upperBody >= 3, `a useful whole-car sample is visible: ${samples}/${lowerBody}/${upperBody}`);
      const driverLeft = root.localToWorld(new Vector3(.7, .8, -9)).project(controller.camera);
      assert(driverLeft.x > 0);
      const displayU = 1 - (driverLeft.x + 1) / 2;
      assert(displayU < .5, 'sensor feed is horizontally reversed so driver-left traffic appears on the mirror left');
      assert.match(controller.mirror.material.fragmentShader, /1\.0 - vUv\.x/);
      assert.equal(controller.frameCorners.length, 4);
      // Mount/occlusion above exercise a translated, pitched and rolled car.
      // Default framing is measured on level road, as in the browser audit.
      root.rotation.set(0, .7, 0); root.updateWorldMatrix(true, true);
      for (const eyeValues of [measured.eye, measured.preparedEye, [.36, 1.050718452, -.084905965]]) {
        controller.update({ active: true, elapsedSeconds: 1, compact: false, eye: eyeValues });
        root.updateWorldMatrix(true, true);
        for (const [width, height] of [[1280, 720], [844, 390], [568, 320]]) {
          const main = new PerspectiveCamera(75, width / height, .05, 100);
          main.position.copy(root.localToWorld(v(eyeValues)));
          const preset = starterDriverCameraPreset('FIRST_PERSON', 'brz');
          const forward = v(preset.targetOffset).sub(v(preset.offset));
          applyCameraFraming(main, brzDriverFrameX(main.aspect, main.fov));
          main.lookAt(root.localToWorld(v(eyeValues).add(forward))); main.updateMatrixWorld();
          // The UI keepout intentionally includes empty corners around the
          // curved case/lever. Test the actual installed surface and frame.
          controller.housing.traverse(object => {
            if (!(object instanceof Mesh)) return;
            const positions = object.geometry.getAttribute('position'), projected = new Vector3();
            for (let i = 0; i < positions.count; i++) {
              projected.fromBufferAttribute(positions, i).applyMatrix4(object.matrixWorld).project(main);
              assert(Math.abs(projected.x) < 1 && Math.abs(projected.y) < 1,
                `the complete physical screen fits ${width}x${height} without moving the eye: ${projected.toArray()}`);
            }
          });
          const wheel = root.localToWorld(applyBrzWheelCenter(new Vector3(), brzWheelLift(eyeValues[1]))).project(main);
          assert(wheel.x < 0 && wheel.x > -.8 && wheel.y > -1, 'physical wheel remains reachable on the left');
        }
      }
      const size = { width: 844, height: 390 }, eye = measured.preparedEye;
      const main = new PerspectiveCamera(75, size.width / size.height, .1, 2000);
      main.position.copy(root.localToWorld(v(eye)));
      main.lookAt(root.localToWorld(v(eye).add(new Vector3(0, -.258819, .965926))));
      applyCameraFraming(main, brzDriverFrameX(main.aspect, main.fov));
      main.updateMatrixWorld(true);
      const renderer = fakeRenderer(() => {});
      let time = 2;
      const measure = (pixelRatio, compact = true) => {
        const rect = controller.update({ active: true, elapsedSeconds: ++time, compact, eye }, { camera: main, size, pixelRatio });
        controller.mirror.onBeforeRender(renderer, scene, main);
        return { rect, width: controller.mirror.getRenderTarget().width };
      };
      const initial = measure(.5);
      assert(initial.rect.visible && initial.rect.x > 0 && initial.rect.y > 0);
      assert.equal(initial.width, 256);
      const limit = Math.min(256 / initial.rect.width, 80 / initial.rect.height);
      assert.equal(measure(limit / 1.35).width, 256);
      assert.equal(measure(limit / 1.29).width, 384, 'enlarging the mirror increases the source resolution');
      assert.equal(measure(limit / 1.35).width, 384, 'a small movement avoids reallocating again');
      assert.equal(measure(limit / 1.41).width, 256);
      assert.equal(measure(0).width, 384, 'stereo or unavailable pixel measurements use the full compact target');
      assert.equal(measure(.5, false).width, 512);
      const { fullWidth, fullHeight, offsetX, offsetY } = main.view;
      main.setViewOffset(size.width, size.height, size.width * offsetX / fullWidth + initial.rect.x + initial.rect.width / 2,
        size.height * offsetY / fullHeight, size.width, size.height);
      const clipped = measure(.5);
      assert(clipped.rect.visible && clipped.rect.x < 1e-6, JSON.stringify(clipped.rect));
      assert.equal(clipped.width, 384);
      controller.update({ active: false, elapsedSeconds: 2, compact: false, eye: measured.eye });
      assert(controller.arm.quaternion.equals(new Quaternion())); assert(controller.housing.quaternion.equals(new Quaternion()));
      assert.equal(source.visible, saved.visible, 'remote/inactive views retain authored glass');
    } finally {
      controller.dispose(); controller.dispose(); root.updateWorldMatrix(true, true);
      assert.equal(body.geometry, saved.geometry); assert.equal(source.geometry, saved.glassGeometry);
      assert.equal(source.parent, saved.parent); assert.equal(source.visible, saved.visible); assert.equal(source.userData.dynamic, saved.dynamic);
      assert.deepEqual(source.matrix.elements, saved.matrix.elements); assert.deepEqual(root.children, saved.children);
      assert.equal(root.getObjectByName('driver-rear-camera-sensor'), undefined);
      const owned = new Set(); scene.traverse(object => { if (object instanceof Mesh) {
        owned.add(object.geometry); for (const material of Array.isArray(object.material) ? object.material : [object.material]) owned.add(material);
      } });
      for (const resource of owned) resource.dispose();
    }
  });

test('installed BRZ: reject the offscreen body even where the standard sphere test accepts it',
  { skip: !actualModel && 'Set AVENSKY_BRZ_GLB to inspect the installed static batches.' }, async () => {
    const { loadVehicleGeometry } = await import('../scripts/load-vehicle-geometry.mjs');
    const { prepareVehicleVisual } = await import('../src/vehicles/tools/vehicleMaterials.ts');
    const { batchStaticVehicleMeshes } = await import('../src/vehicles/tools/staticVehicleBatches.ts');
    const { GARAGE_STATIONS } = await import('../src/game/preview/garageStations.ts');
    const { prepareBrzHardware } = await vite.ssrLoadModule('/src/game/preview/brzHardware.ts');
    const { scene, animations } = await loadVehicleGeometry(new Uint8Array(await fs.readFile(actualModel)));
    const visual = prepareVehicleVisual(scene, 'brz'), root = visual.root.getObjectByName('VEHICLE_ROOT');
    const hardware = prepareBrzHardware(root), controller = api.prepareBrzRearViewMirror(root);
    const batches = batchStaticVehicleMeshes(visual.root, { protectedNames: GARAGE_STATIONS.brz.steeringParts, animations });
    try {
      const world = new Scene(); world.add(visual.root);
      controller.update({ active: true, elapsedSeconds: 1, compact: true, eye: measured.preparedEye });
      world.updateMatrixWorld(true);
      const camera = controller.camera, point = new Vector3(), toCamera = new Matrix4();
      const frustum = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      const submitted = [];
      root.traverseVisible(mesh => {
        if (mesh.userData.staticVehicleParts && frustum.intersectsObject(mesh)) submitted.push(mesh);
      });
      let saved = 0;
      const renderer = fakeRenderer(() => {
        for (const mesh of submitted) {
          if (mesh.visible) continue;
          toCamera.multiplyMatrices(camera.matrixWorldInverse, mesh.matrixWorld);
          const position = mesh.geometry.attributes.position;
          // Independent 45-degree separator in sensor space, wider than the actual lens.
          for (let i = 0; i < position.count; i++) {
            point.fromBufferAttribute(position, i).applyMatrix4(toCamera);
            assert.ok(point.z > point.y, 'every omitted triangle must lie behind or below the sensor');
          }
          saved += (mesh.geometry.index?.count ?? position.count) / 3;
        }
      });
      controller.mirror.onBeforeRender(renderer, world, new PerspectiveCamera());
      assert.ok(saved >= 77_966, `expected at least the two large rigid body batches, saved ${saved} triangles`);
      assert.ok(submitted.every(mesh => mesh.visible), 'the forward view retains its original meshes');
    } finally {
      batches.dispose(); controller.dispose(); hardware.dispose(); visual.dispose();
    }
  });
