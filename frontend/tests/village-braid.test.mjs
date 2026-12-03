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

test('Classic Braid keeps the stock Top 03 nape fit, live rig, and independent source geometry', async () => {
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
    const locks = fitted.fittedHair.children[0], peerLocks = peer.fittedHair.children[0];
    const source = f.locks.geometry, originalPositions = source.attributes.position.array.slice();
    assert.equal(locks.geometry, source, 'preparing the actor does not yet allocate the collar geometry');
    applyVillagerLook(natural, naturalLook);
    applyVillagerLook(fitted, fittedLook);
    applyVillagerLook(peer, characterLook({ ...choice, garments: {}, appearance: fittedLook.appearance }));
    assert.equal(natural.hat.visible, true);
    assert.equal(natural.longHair.visible, true);
    assert.equal(fitted.hat.visible, false, 'the separate fitted braid does not expose the bundled bonnet');
    assert.equal(fitted.longHair.visible, false);
    assert.equal(fitted.fittedHair.visible, true);
    assert.equal(fitted.longHair.geometry, f.stock.geometry, 'the hidden stock braid stays authored');
    assert.notEqual(locks.geometry, source, 'the bound fitted group receives Top 03 clearance');
    assert.deepEqual(locks.geometry.attributes.position.array, natural.longHair.geometry.attributes.position.array,
      'the original nape receives exactly the same bend with or without its bonnet');
    assert.deepEqual(source.attributes.position.array, originalPositions);
    assert.equal(peerLocks.geometry, source, 'another actor without Top 03 keeps the source geometry');
    assert.deepEqual(locks.geometry.attributes.position.array.slice(9), originalPositions.slice(9), 'the crown repair does not move');
    assert(locks.geometry.attributes.position.getZ(0) < source.attributes.position.getZ(0) - .02);
    for (const attribute of ['normal', 'uv', 'skinIndex', 'skinWeight']) {
      assert.deepEqual(locks.geometry.attributes[attribute].array, source.attributes[attribute].array, attribute);
    }
    assert.deepEqual(locks.geometry.index.array, source.index.array);
    const head = fitted.root.getObjectByName('head');
    assert.equal(locks.skeleton.bones[0], head, 'a differently ordered donor binds to the live actor head');
    assert.notEqual(head, f.locks.skeleton.bones[0]);
    fitted.root.updateMatrixWorld(true); locks.skeleton.update();
    const before = locks.getVertexPosition(3, new Vector3());
    head.rotation.y = .4;
    fitted.root.updateMatrixWorld(true); locks.skeleton.update();
    assert(locks.getVertexPosition(3, new Vector3()).distanceTo(before) > .001, 'the repaired crown follows a head turn');
    assert.equal(f.locks.skeleton.bones[0].rotation.y, 0, 'the source rig is immutable');
    const bent = locks.geometry;
    let disposed = 0;
    bent.addEventListener('dispose', () => { disposed++; });
    applyVillagerLook(fitted, fittedLook);
    assert.equal(locks.geometry, bent, 'reapplying a look reuses the prepared bend');
    fitted.dispose(); models.splice(models.indexOf(fitted), 1);
    assert.equal(locks.geometry, source, 'disposing the outfit restores the fitted export');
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
      ['hooded Classic Braid', f.hair, 'Village_Braid_01', true],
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
