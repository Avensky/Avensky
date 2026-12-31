import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Group, Matrix4, Vector3 } from 'three';
import { createServer } from 'vite';

const { AVENSKY_BRZ_GLB: carPath, AVENSKY_HERO_GLB: heroPath } = process.env;

test('installed BRZ and seated driver: the rear sensor skips only the offscreen rig and restores the first-person view',
  { skip: (!carPath || !heroPath) && 'Set AVENSKY_BRZ_GLB and AVENSKY_HERO_GLB to the BRZ and female portrait models.' }, async () => {
    const { loadVehicleGeometry } = await import('../scripts/load-vehicle-geometry.mjs');
    const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false, watch: null },
      optimizeDeps: { noDiscovery: true, include: [] }, appType: 'custom', logLevel: 'error' });
    let hero, seat, sensor;
    try {
      const { prepareVillager, applyVillagerLook } = await vite.ssrLoadModule('/src/game/characters/villagerModel.ts');
      const { prepareLocalHeroSeat } = await vite.ssrLoadModule('/src/vehicles/drivers/localHeroSeat.ts');
      const { readDriverHeadView, withDriverHeadVisible } = await vite.ssrLoadModule('/src/vehicles/drivers/driverEye.ts');
      const { prepareBrzRearCamera } = await vite.ssrLoadModule('/src/vehicles/cockpit/rearViewMirror.ts');
      const load = async path => (await loadVehicleGeometry(new Uint8Array(await readFile(path)))).scene;
      const car = (await load(carPath)).getObjectByName('VEHICLE_ROOT');
      hero = prepareVillager(await load(heroPath), { female: true, animateFace: true });
      const { characterLook } = await vite.ssrLoadModule('/src/game/characters/characterCatalog.ts');
      applyVillagerLook(hero, characterLook({ id: 'mara-vega', outfit: 'shop-crew' }));
      const actorId = 'rear-camera-driver', world = new Group(), seatFrame = new Group();
      world.add(car, seatFrame); seatFrame.add(hero.root);
      world.position.set(23, 4, -18); world.rotation.set(.1, .7, -.03);
      world.updateMatrixWorld(true);
      sensor = prepareBrzRearCamera(car);
      seat = prepareLocalHeroSeat(hero.root, 'brz', undefined, actorId);
      assert.ok(sensor && seat);
      const { camera } = sensor, head = readDriverHeadView(actorId).meshes();
      assert.ok(head.length);
      const visible = mesh => {
        for (let part = mesh; part; part = part.parent) if (!part.visible) return false;
        return true;
      };
      const mainView = () => assert.ok(hero.root.visible && !head.some(visible));
      const fullDriver = () => head.every(visible);
      const point = new Vector3(), toCamera = new Matrix4();
      const rear = { camera, resources: {} };
      seat.update(true, 0); world.updateMatrixWorld(true);
      assert.ok(withDriverHeadVisible(actorId, fullDriver, rear), 'first capture uploads the authored head');
      mainView();
      for (const steer of [-1, -.5, -.4, 0, .4, .5, 1]) {
        seat.update(true, steer);
        world.updateMatrixWorld(true);
        // Independently evaluate the posed vertices, including masked hair and face.
        let nearest = Infinity;
        hero.root.traverse(mesh => {
          if (!mesh.isMesh) return;
          toCamera.multiplyMatrices(camera.matrixWorldInverse, mesh.matrixWorld);
          for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
            mesh.getVertexPosition(i, point).applyMatrix4(toCamera);
            nearest = Math.min(nearest, point.z);
          }
        });
        assert.ok(Number.isFinite(nearest) && nearest > 0, `driver behind the lens at steer ${steer}: ${nearest}`);
        assert.equal(withDriverHeadVisible(actorId, () => hero.root.visible, rear), false);
        mainView();
      }
      assert.throws(() => withDriverHeadVisible(actorId, () => {
        assert.equal(hero.root.visible, false);
        throw Error('rear capture interrupted');
      }, rear), /rear capture interrupted/);
      mainView();
      assert.ok(withDriverHeadVisible(actorId, fullDriver));
      mainView();
      const { prepareBrzSideMirrors } = await vite.ssrLoadModule('/src/vehicles/cockpit/sideMirrors.ts');
      const { Frustum } = await import('three');
      const sides = prepareBrzSideMirrors(car);
      for (let i = 0; i < 256; i++) seat.update(true, 0);
      try {
        for (const side of [sides.left, sides.right]) {
          const lens = side.camera, view = { side: true, camera: lens, resources: {} };
          world.updateMatrixWorld(true);
          const surfaces = withDriverHeadVisible(actorId, () => {
            const list = [];
            hero.root.traverseVisible(m => { if (m.isSkinnedMesh) list.push(m); });
            return list;
          }, view);
          assert.ok(surfaces.length >= 12, 'upload the original visible driver once per context');
          for (const steer of [-1, 0, 1]) {
            seat.update(true, steer);
            world.updateMatrixWorld(true);
            const frustum = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(
              lens.projectionMatrix, lens.matrixWorldInverse));
            const omitted = withDriverHeadVisible(actorId, () => surfaces.filter(m => !visible(m)), view);
            assert.ok(omitted.length >= 8, 'keep the driver outside the side view when bounds permit');
            // Compute actual skinned vertices independently of the per-bone boxes.
            for (const mesh of omitted) {
              let separated = 3;
              for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
                mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld);
                if (frustum.planes[0].distanceToPoint(point) >= 0) separated &= ~1;
                if (frustum.planes[1].distanceToPoint(point) >= 0) separated &= ~2;
              }
              assert.ok(separated, 'no visible part lost from ' + mesh.name);
            }
            mainView();
          }
          assert.throws(() => withDriverHeadVisible(actorId, () => { throw Error('interrupt side'); }, view), /interrupt side/);
          assert.ok(withDriverHeadVisible(actorId, () => surfaces.every(visible)));
          mainView();
          lens.lookAt(seatFrame.localToWorld(new Vector3().fromArray(seat.eye)));
          world.updateMatrixWorld(true);
          assert.ok(withDriverHeadVisible(actorId, () => surfaces.filter(visible).length >= 4, view),
            'a door rotated back toward the seat reveals the driver');
        }
      } finally { sides.dispose(); }
      camera.rotateY(Math.PI); world.updateMatrixWorld(true);
      point.fromArray(seat.eye).applyMatrix4(seatFrame.matrixWorld).project(camera);
      assert.ok(Math.max(Math.abs(point.x), Math.abs(point.y), Math.abs(point.z)) < 1, 'the seated eye is in the reversed view');
      assert.ok(withDriverHeadVisible(actorId, fullDriver, rear));
      mainView();
      seat.stop();
      assert.equal(readDriverHeadView(actorId), undefined);
      assert.ok(fullDriver());
    } finally {
      seat?.stop(); sensor?.dispose(); hero?.dispose();
      await vite.close();
    }
  });

test('seated bounds follow skinning and rigid parts and leave uncertain views intact', async () => {
  const { Bone, BoxGeometry, DetachedBindMode, Mesh, MeshStandardMaterial, PerspectiveCamera,
    Skeleton, SkinnedMesh } = await import('three');
  const { createRearDriverMask, registerBundledDriverSurfaces } = await import('../src/game/characters/seatedDriverBounds.ts');
  const world = new Group(), source = new Group(), driver = new Group(), bone = new Bone();
  const material = new MeshStandardMaterial(), geometry = new BoxGeometry(.2, .2, .2);
  const body = new SkinnedMesh(geometry, material), hat = new Mesh(geometry, material);
  const camera = new PerspectiveCamera(), rig = new Skeleton([bone]);
  world.add(source, camera); source.add(driver); driver.add(body, hat, bone);
  body.bind(rig); camera.position.z = -2;
  const mask = createRearDriverMask(driver);
  const rear = { camera, resources: {} };
  const rendered = () => {
    world.updateMatrixWorld(true);
    const before = driver.visible;
    const result = mask(rear, () => driver.visible);
    assert.equal(driver.visible, before);
    return result;
  };
  try {
    assert.equal(rendered(), true, 'an unmeasured outfit stays visible');
    registerBundledDriverSurfaces(driver);
    assert.throws(() => mask(rear, () => { throw Error('cold failure'); }), /cold failure/);
    assert.equal(rendered(), true, 'a failed capture does not warm the driver');
    assert.equal(rendered(), false);
    rear.resources = {};
    assert.equal(rendered(), true, 'a restored graphics context needs fresh uploads');
    assert.equal(rendered(), false);
    bone.position.z = -1.55;
    assert.equal(rendered(), true, 'reserve space for the sleeve shader');
    bone.position.z = 0;
    hat.position.z = -3;
    assert.equal(rendered(), true, 'rigid accessories can cross the lens independently');
    hat.visible = false;
    assert.equal(rendered(), false);
    const extra = new Mesh(geometry, material);
    driver.add(extra);
    assert.equal(rendered(), true, 'new gear has no measured shader bound');
    extra.removeFromParent();
    body.morphTargetInfluences = [.01];
    assert.equal(rendered(), true);
    body.morphTargetInfluences[0] = 0;
    const compile = material.onBeforeCompile;
    material.onBeforeCompile = () => {};
    assert.equal(rendered(), true);
    material.onBeforeCompile = compile;
    const mode = body.bindMode;
    body.bindMode = DetachedBindMode;
    assert.equal(rendered(), true);
    body.bindMode = mode;
    assert.equal(rendered(), false);
    geometry.attributes.position.setZ(0, -3); geometry.attributes.position.needsUpdate = true;
    assert.equal(rendered(), true, 'a changed buffer cannot use the old bound');
    driver.visible = false;
    assert.equal(rendered(), false);
  } finally { geometry.dispose(); material.dispose(); rig.dispose(); }
});

test('side driver bounds track current bones, reject unknown shaders and retire changed weights', async () => {
  const { Bone, Float32BufferAttribute, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry,
    Skeleton, SkinnedMesh, Uint16BufferAttribute } = await import('three');
  const { createRearDriverMask, registerBundledDriverSurfaces } = await import('../src/game/characters/seatedDriverBounds.ts');
  const world = new Group(), frame = new Group(), root = new Group(), lens = new PerspectiveCamera(40, 1, .05, 20);
  const bone = new Bone(), rig = new Skeleton([bone]), geometry = new PlaneGeometry(.1, .1);
  const material = new MeshStandardMaterial(), mesh = new SkinnedMesh(geometry, material);
  const weights = new Float32BufferAttribute(Array.from({ length: 4 }, () => [1, 0, 0, 0]).flat(), 4);
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(new Uint16Array(16), 4));
  geometry.setAttribute('skinWeight', weights);
  world.add(frame, lens); frame.add(root); root.add(bone, mesh);
  mesh.bind(rig);
  frame.position.set(2, 0, -1);
  registerBundledDriverSurfaces(root);
  const mask = createRearDriverMask(root), side = { camera: lens, resources: {}, side: true };
  const rendered = () => { world.updateMatrixWorld(true); return mask(side, () => mesh.visible); };
  try {
    assert.equal(rendered(), true, 'retain first head upload');
    assert.equal(rendered(), true, 'draw original surfaces until their bounds are ready');
    while (!mask.warmSide()) { /* advance virtual frames */ }
    assert.equal(rendered(), false);
    bone.position.x = -2;
    assert.equal(rendered(), true, 'an animated joint crossed the lens');
    bone.position.x = 0;
    assert.equal(rendered(), false);
    mesh.morphTargetInfluences = [.05];
    assert.equal(rendered(), true);
    mesh.morphTargetInfluences[0] = 0;
    const original = material.onBeforeCompile;
    material.onBeforeCompile = () => {};
    assert.equal(rendered(), true);
    material.onBeforeCompile = original;
    assert.equal(rendered(), false);
    weights.setX(0, 0); weights.needsUpdate = true;
    assert.equal(rendered(), true);
    assert.equal(mesh.visible, true);
  } finally {
    geometry.dispose(); material.dispose(); rig.dispose();
  }
});
