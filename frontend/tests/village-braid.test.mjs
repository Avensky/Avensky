import assert from 'node:assert/strict';
import test from 'node:test';
import { Bone, BoxGeometry, BufferGeometry, Float32BufferAttribute, Group, MeshStandardMaterial,
  Skeleton, SkinnedMesh, Uint16BufferAttribute, Vector3 } from 'three';
import { createServer } from 'vite';

function braidFixture() {
  const resources = new Set();
  const own = resource => { resources.add(resource); return resource; };
  function rig(reversed = false) {
    const root = new Bone(), head = new Bone();
    root.name = 'root'; head.name = 'head'; head.position.y = 1.5;
    root.add(head); root.updateMatrixWorld(true);
    return { root, skeleton: own(new Skeleton(reversed ? [head, root] : [root, head])) };
  }
  function skin(geometry, headJoint = 1, rootJoint = 0) {
    own(geometry);
    const count = geometry.attributes.position.count;
    geometry.setAttribute('skinIndex', new Uint16BufferAttribute(Array.from({ length: count }, () => [headJoint, rootJoint, 0, 0]).flat(), 4));
    geometry.setAttribute('skinWeight', new Float32BufferAttribute(Array.from({ length: count }, () => [.8, .2, 0, 0]).flat(), 4));
    return geometry;
  }
  function mesh(name, geometry, skeleton, material) {
    const part = new SkinnedMesh(geometry, material);
    part.name = name; part.bind(skeleton); return part;
  }
  const hairMaterial = own(new MeshStandardMaterial({ color: '#5b3826' }));
  hairMaterial.name = 'MAT_Hair';
  const clothMaterial = own(new MeshStandardMaterial());
  clothMaterial.name = 'MAT_ClothUpper';
  const bodyMaterial = own(new MeshStandardMaterial());
  bodyMaterial.name = 'MAT_SkinBody';
  const actorRig = rig(), actor = new Group();
  actor.add(actorRig.root);
  const body = mesh('BODY_WARDROBE', skin(new BoxGeometry(.25, .5, .12).translate(0, 1.2, 0)), actorRig.skeleton, bodyMaterial);
  const braidGeometry = own(new BufferGeometry());
  actor.add(body);
  return { actor, actorRig, hairMaterial, clothMaterial, mesh, skin, rig, own, braidGeometry,
    dispose() { for (const resource of resources) resource.dispose(); } };
}

function fixture() {
  // Two triangles sample the original nape and the repaired crown. These are
  // deliberately synthetic so this runtime regression test needs no private GLB.
  const f = braidFixture();
  const braid = f.braidGeometry;
  braid.setAttribute('position', new Float32BufferAttribute([
    0, 1.44, -.05, -.02, 1.40, -.04, .02, 1.48, -.03,
    0, 1.62, .02, -.03, 1.58, -.03, .03, 1.58, -.03,
  ], 3));
  braid.setAttribute('normal', new Float32BufferAttribute(Array.from({ length: 6 }, () => [0, 0, -1]).flat(), 3));
  braid.setAttribute('uv', new Float32BufferAttribute([0, 0, .5, 0, 1, 0, 0, 1, .5, 1, 1, 1], 2));
  braid.setIndex([0, 1, 2, 3, 4, 5]);
  f.skin(braid);
  const stock = f.mesh('HAIR_HAIR20', braid, f.actorRig.skeleton, f.hairMaterial);
  const hat = f.mesh('ACC_HAT', f.skin(new BoxGeometry(.17, .1, .18).translate(0, 1.6, 0)), f.actorRig.skeleton, f.clothMaterial);
  f.actor.add(stock, hat);
  const donorRig = f.rig(true), hair = new Group();
  hair.name = 'Village_Braid_01';
  const fittedGeometry = f.skin(braid.clone(), 0, 1);
  const locks = f.mesh('Classic braid', fittedGeometry, donorRig.skeleton, f.hairMaterial);
  hair.add(locks);
  const topScene = new Group();
  topScene.add(f.mesh('CLOTH_TOP_03', f.skin(new BoxGeometry(.28, .3, .15).translate(0, 1.25, 0)), f.actorRig.skeleton, f.clothMaterial));
  return { ...f, stock, hair, locks, topScene };
}

test('Classic Braid uses the original bonnet-compatible hair, Top 03 fit and live rig', async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
  const f = fixture();
  const models = [];
  try {
    const { prepareVillager, applyVillagerLook } = await vite.ssrLoadModule('/src/game/characters/villagerModel.ts');
    const { characterLook, DEFAULT_CHARACTER } = await vite.ssrLoadModule('/src/game/characters/characterCatalog.ts');
    const { getWardrobeGarment } = await vite.ssrLoadModule('/src/game/characters/wardrobeGarments.ts');
    const item = getWardrobeGarment('top-03');
    const choice = { ...DEFAULT_CHARACTER, garments: { top: item.id } };
    const naturalLook = characterLook(choice);
    const fittedLook = characterLook({ ...choice, appearance: { ...naturalLook.appearance, hair: 'Village_Braid_01' } });
    const options = { garments: [{ item, scene: f.topScene }] };
    const natural = prepareVillager(f.actor, options);
    const fitted = prepareVillager(f.actor, { ...options, hairSource: f.hair });
    const peer = prepareVillager(f.actor, { hairSource: f.hair });
    models.push(natural, fitted, peer);
    const locks = fitted.longHair, peerLocks = peer.longHair;
    const source = f.stock.geometry, originalPositions = source.attributes.position.array.slice();
    assert.equal(locks.geometry, source, 'preparing the actor does not yet allocate the collar geometry');
    applyVillagerLook(natural, naturalLook);
    applyVillagerLook(fitted, fittedLook);
    applyVillagerLook(peer, characterLook({ ...choice, garments: {}, appearance: fittedLook.appearance }));
    assert.equal(natural.hat.visible, true);
    assert.equal(natural.longHair.visible, true);
    assert.equal(fitted.hat.visible, true, 'Classic Braid always includes the original bonnet');
    assert.equal(fitted.longHair.visible, true);
    assert.equal(fitted.fittedHair, undefined, 'the crown repair cannot penetrate the bonnet, even from a cached GLB');
    assert.notEqual(locks.geometry, source, 'the original braid receives Top 03 clearance');
    assert.deepEqual(locks.geometry.attributes.position.array, natural.longHair.geometry.attributes.position.array,
      'the Classic and Natural selections receive exactly the same nape bend');
    assert.deepEqual(source.attributes.position.array, originalPositions);
    assert.equal(peerLocks.geometry, source, 'another actor without Top 03 keeps the source geometry');
    assert.deepEqual(locks.geometry.attributes.position.array.slice(9), originalPositions.slice(9), 'the upper hair stays authored');
    assert(locks.geometry.attributes.position.getZ(0) < source.attributes.position.getZ(0) - .02);
    for (const attribute of ['normal', 'uv', 'skinIndex', 'skinWeight']) {
      assert.deepEqual(locks.geometry.attributes[attribute].array, source.attributes[attribute].array, attribute);
    }
    assert.deepEqual(locks.geometry.index.array, source.index.array);
    const head = fitted.root.getObjectByName('head');
    assert.equal(locks.skeleton.bones[1], head, 'the original hair binds to this actor’s live head');
    assert.notEqual(head, f.stock.skeleton.bones[1]);
    fitted.root.updateMatrixWorld(true); locks.skeleton.update();
    const before = locks.getVertexPosition(3, new Vector3());
    head.rotation.y = .4;
    fitted.root.updateMatrixWorld(true); locks.skeleton.update();
    assert(locks.getVertexPosition(3, new Vector3()).distanceTo(before) > .001, 'the original hair follows a head turn');
    assert.equal(f.stock.skeleton.bones[1].rotation.y, 0, 'the source rig is immutable');
    const bent = locks.geometry;
    let disposed = 0;
    bent.addEventListener('dispose', () => { disposed++; });
    applyVillagerLook(fitted, fittedLook);
    assert.equal(locks.geometry, bent, 'reapplying a look reuses the prepared bend');
    fitted.dispose(); models.splice(models.indexOf(fitted), 1);
    assert.equal(locks.geometry, source, 'disposing the outfit restores its original source geometry');
    assert.equal(disposed, 1);
    assert.equal(peerLocks.geometry, source);
    assert.equal(natural.hat.visible, true, 'the independent original look keeps its bonnet');
  } finally {
    for (const model of models) model.dispose();
    f.dispose();
    await vite.close();
  }
});

test('Top 03 leaves hidden braids and unrelated fitted hairstyles unmodified', async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
  const f = fixture();
  try {
    const { prepareVillager, applyVillagerLook } = await vite.ssrLoadModule('/src/game/characters/villagerModel.ts');
    const { characterLook, DEFAULT_CHARACTER } = await vite.ssrLoadModule('/src/game/characters/characterCatalog.ts');
    const { getWardrobeGarment } = await vite.ssrLoadModule('/src/game/characters/wardrobeGarments.ts');
    const top = getWardrobeGarment('top-03'), hood = getWardrobeGarment('hood-01');
    const otherHair = f.hair.clone();
    otherHair.name = 'Other_Cut';
    const base = characterLook(DEFAULT_CHARACTER).appearance;
    for (const [label, hairSource, hair, tucked] of [
      ['cropped natural', undefined, 'cropped', false],
      ['cropped fitted', f.hair, 'cropped', false],
      ['hooded natural', undefined, 'natural', true],
      ['unrelated fit', otherHair, 'Other_Cut', false],
    ]) {
      const garments = [{ item: top, scene: f.topScene }];
      if (tucked) garments.push({ item: hood, scene: f.topScene });
      const model = prepareVillager(f.actor, { hairSource, garments });
      try {
        applyVillagerLook(model, characterLook({ ...DEFAULT_CHARACTER,
          appearance: { ...base, hair }, garments: { top: top.id, ...(tucked ? { hat: hood.id } : {}) },
        }));
        assert.equal(model.longHair.visible, false, label);
        assert.equal(model.longHair.geometry, f.stock.geometry, `${label}: hidden stock geometry is not fitted`);
        if (model.fittedHair) {
          assert.equal(model.fittedHair.children[0].geometry, f.locks.geometry, `${label}: fitted source stays unchanged`);
          assert.equal(model.fittedHair.visible, label === 'unrelated fit', label);
        }
      } finally { model.dispose(); }
    }
  } finally {
    f.dispose();
    await vite.close();
  }
});

test('Classic Braid restores its bonnet over saved removals and follows the live head', async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
  const f = fixture();
  try {
    const { prepareVillager, applyVillagerLook } = await vite.ssrLoadModule('/src/game/characters/villagerModel.ts');
    const { characterLook, DEFAULT_CHARACTER } = await vite.ssrLoadModule('/src/game/characters/characterCatalog.ts');
    const base = characterLook(DEFAULT_CHARACTER).appearance;
    const look = characterLook({ ...DEFAULT_CHARACTER, removedClothing: ['hat', 'bonnet-bow'],
      appearance: { ...base, hair: 'Village_Braid_01' }, garments: { hat: 'hood-01' } });
    assert.equal(look.garments?.hat, undefined, 'a saved hood cannot replace the included bonnet');
    assert.deepEqual(look.removedClothing, ['bonnet-bow'], 'the chin bow remains independently removable');
    for (const hairSource of [f.hair, undefined]) {
      const model = prepareVillager(f.actor, { hairSource, removedClothing: look.removedClothing });
      try {
        applyVillagerLook(model, look);
        assert.equal(model.hat.visible, true, 'the bonnet also covers the stock fallback while fitted hair is unavailable');
        assert.equal(model.longHair.visible, true);
        assert.equal(model.fittedHair, undefined);
        const head = model.root.getObjectByName('head');
        const hat = model.hat;
        assert(hat.skeleton.bones.includes(head), 'the included bonnet uses this actor’s live head');
        model.root.updateMatrixWorld(true); hat.skeleton.update();
        const before = hat.getVertexPosition(0, new Vector3());
        head.rotation.y = .5;
        model.root.updateMatrixWorld(true); hat.skeleton.update();
        assert(hat.getVertexPosition(0, new Vector3()).distanceTo(before) > .001);
        applyVillagerLook(model, look);
        assert.equal(model.hat.visible, true, 'reapplying the saved look keeps its bonnet');
      } finally { model.dispose(); }
    }
  } finally {
    f.dispose();
    await vite.close();
  }
});
