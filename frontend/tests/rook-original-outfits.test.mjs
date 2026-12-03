import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Bone, BufferGeometry, Color, Float32BufferAttribute, Group, MeshStandardMaterial, Skeleton, SkinnedMesh, Texture, Uint16BufferAttribute, Vector3 } from 'three';
import { createServer } from 'vite';

let vite, originals, native, catalog, garments, pieces, prepareVillager, applyVillagerLook, publicHubCharacter;
const rows = JSON.parse(await readFile(new URL('../../packages/wardrobe-catalog/rook-original-outfits.json', import.meta.url), 'utf8'));
test.before(async () => {
  vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true }, appType: 'custom', logLevel: 'error',
    define: { __ROOK_DORIAN_ENABLED__: 'true', __STAGING_ASSET_RELEASE__: 'null',
      __DRESSING_ROOM_IMPORTED_IDS__: JSON.stringify(rows.map(item => item.id)) } });
  originals = await vite.ssrLoadModule('/src/game/characters/rookOriginalOutfits.ts');
  native = await vite.ssrLoadModule('/src/game/characters/rookDorian.ts');
  catalog = await vite.ssrLoadModule('/src/game/characters/characterCatalog.ts');
  garments = await vite.ssrLoadModule('/src/game/characters/wardrobeGarments.ts');
  pieces = await vite.ssrLoadModule('/src/game/characters/clothingPieces.ts');
  ({ prepareVillager, applyVillagerLook } = await vite.ssrLoadModule('/src/game/characters/villagerModel.ts'));
  ({ publicHubCharacter } = await vite.ssrLoadModule('/src/game/hub/hubCharacters.ts'));
});
test.after(async () => { await vite?.close(); });

// Source-safe fixtures exercise the production native binding path without
// including commercial meshes, textures or private storage credentials in CI.
function addRig(root) {
  const names = ['pelvis', 'spine_02', 'head', ...['l', 'r'].flatMap(side =>
    ['upperarm', 'lowerarm', 'hand', 'thigh', 'calf', 'foot', 'ball'].map(name => `${name}_${side}`))];
  const bones = names.map(name => {
    const bone = new Bone(); bone.name = name;
    if (name === 'spine_02') bone.position.y = 1;
    if (name === 'head') bone.position.y = 1.6;
    root.add(bone); return bone;
  });
  root.updateMatrixWorld(true);
  return new Skeleton(bones);
}

function addPart(root, skeleton, name, role, texture, extras = {}) {
  const geometry = new BufferGeometry()
    .setAttribute('position', new Float32BufferAttribute([.04, 1.1, .03, .14, 1.1, .03, .04, 1.2, .03], 3))
    .setAttribute('skinIndex', new Uint16BufferAttribute([1,0,0,0,1,0,0,0,1,0,0,0], 4))
    .setAttribute('skinWeight', new Float32BufferAttribute([1,0,0,0,1,0,0,0,1,0,0,0], 4));
  geometry.computeVertexNormals();
  const material = new MeshStandardMaterial({ name: `fixture_${role}`, color: '#a6a09a', roughness: .7, map: texture });
  material.userData.appearanceRole = role;
  const mesh = new SkinnedMesh(geometry, material);
  mesh.name = name; mesh.userData = extras; root.add(mesh); mesh.bind(skeleton);
  return mesh;
}

function actor() {
  const scene = new Group(), root = new Group(); scene.add(root);
  root.userData = { avenskyRig: 'rook-dorian-v1', characterId: 'jules-okafor', characterFamily: 'dorian',
    fullBody: true, wardrobeBundle: 'rook-starter-v1', faceFit: { x: .028, y: 1.63, z: .13, radius: .0066, lip: 1.57 } };
  const skeleton = addRig(root), texture = new Texture();
  for (const coverage of ['visible', 'shirt', 'pants', 'shoes']) addPart(root, skeleton, `body-${coverage}`, 'skin', texture, {
    bodyPart: true, ...(coverage === 'visible' ? {} : { coverageGroup: coverage }),
  });
  for (const piece of native.ROOK_STARTER_PIECES) addPart(root, skeleton, `starter-${piece}`, piece, texture, { clothingPiece: piece });
  for (const role of ['hair', 'iris', 'teeth']) addPart(root, skeleton, role, role, texture);
  const head = addPart(root, skeleton, 'face', 'skin', texture);
  head.morphTargetDictionary = { eyeBlinkLeft: 0, eyeBlinkRight: 1, mouthSmileLeft: 2, mouthSmileRight: 3,
    browInnerUp: 4, browOuterUpLeft: 5, browOuterUpRight: 6 };
  head.morphTargetInfluences = new Array(7).fill(0);
  return scene;
}

function donor() {
  const item = garments.getWardrobeGarment('dorian-original-01');
  const scene = new Group(), contract = new Group(); scene.add(contract);
  const skeleton = addRig(contract), texture = new Texture();
  contract.userData = { rookOriginalOutfit: item.id, nativeOutfitRig: 'rook-dorian-v1', completeOutfit: true,
    originalMeshCount: item.pieces.length + 1 };
  for (const piece of [...item.pieces, 'body']) addPart(contract, skeleton, `original-${piece}`,
    piece === 'body' ? 'skin' : 'original-clothing', texture, {
      rookOriginalOutfitPart: true, originalOutfitId: item.id,
      ...(piece === 'body' ? { rookOriginalBody: true, bodyPart: true } : { clothingPiece: piece }),
    });
  return { item, scene };
}

function disposeSources(...roots) {
  const geometry = new Set(), materials = new Set(), textures = new Set(), skeletons = new Set();
  roots.forEach(root => root.traverse(mesh => {
    if (!(mesh instanceof SkinnedMesh)) return;
    geometry.add(mesh.geometry); skeletons.add(mesh.skeleton);
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      materials.add(material); if (material.map) textures.add(material.map);
    }
  }));
  geometry.forEach(item => item.dispose()); materials.forEach(item => item.dispose());
  textures.forEach(item => item.dispose()); skeletons.forEach(item => item.dispose());
}

const choice = (outfit = 'dorian-original-01', item_colors) => ({ id: 'jules-okafor', outfit,
  appearance: { ...catalog.characterAppearance(null), ...(item_colors && { item_colors }) } });

test('mismatched or incomplete native donors leave the coherent starter outfit visible', () => {
  for (const damage of ['different bind pose', 'missing coat', 'missing skin', 'wrong rig']) {
    const scene = actor(), source = donor();
    let removed, model;
    if (damage === 'different bind pose') source.scene.getObjectByName('spine_02').position.y += .02;
    if (damage === 'missing coat' || damage === 'missing skin') {
      removed = source.scene.getObjectByName(damage === 'missing coat' ? 'original-coat' : 'original-body');
      removed.removeFromParent();
    }
    if (damage === 'wrong rig') source.item = { ...source.item, nativeRig: 'legacy' };
    try {
      assert.equal(native.isCompleteRookDorian(scene), true, 'the receiver itself is a complete native body');
      assert.equal(originals.hasBindableRookOriginalOutfit(scene, source), false, damage);
      model = prepareVillager(scene, { female: false, garments: [source] });
      assert.equal(model.root.userData.rookOriginalOutfit, undefined, damage);
      for (const piece of native.ROOK_STARTER_PIECES) assert.equal(model.root.getObjectByName(`starter-${piece}`).visible, true, damage);
      assert.equal(model.root.getObjectByName('body-visible').visible, true, damage);
      assert.equal(model.root.getObjectByName('original-coat'), undefined, 'a rejected donor never leaves partial additions');
    } finally {
      model?.dispose(); disposeSources(scene, source.scene, ...(removed ? [removed] : []));
    }
  }
});

test('two original outfit actors own their bones, palettes and dyes while sharing immutable source resources', () => {
  const scene = actor(), source = donor(), sourceMeshes = [];
  source.scene.traverse(mesh => { if (mesh instanceof SkinnedMesh) sourceMeshes.push(mesh); });
  const snapshots = sourceMeshes.map(mesh => ({ mesh, parent: mesh.parent, geometry: mesh.geometry, material: mesh.material,
    skeleton: mesh.skeleton, visible: mesh.visible, data: JSON.stringify(mesh.userData), color: mesh.material.color.clone(),
    positions: [...mesh.geometry.attributes.position.array], bind: [...mesh.bindMatrix.elements] }));
  let sourceDisposals = 0, a, b;
  const watched = new Set(sourceMeshes.flatMap(mesh => [mesh.geometry, mesh.material, mesh.material.map]));
  watched.forEach(resource => resource.addEventListener('dispose', () => sourceDisposals++));
  try {
    assert.equal(originals.hasBindableRookOriginalOutfit(scene, source), true);
    a = prepareVillager(scene, { female: false, garments: [source] });
    b = prepareVillager(scene, { female: false, garments: [source] });
    for (const model of [a, b]) {
      assert.equal(model.root.userData.rookOriginalOutfit, source.item.id);
      for (const piece of native.ROOK_STARTER_PIECES) assert.equal(model.root.getObjectByName(`starter-${piece}`).visible, false);
      assert.equal(model.root.getObjectByName('body-visible').visible, false);
      assert.equal(model.root.getObjectByName('original-body').material, model.root.getObjectByName('body-visible').material,
        'the outfit skin follows this actor’s own skin pigment');
    }
    for (const original of sourceMeshes) {
      const left = a.root.getObjectByName(original.name), right = b.root.getObjectByName(original.name);
      assert.equal(left.geometry, original.geometry); assert.equal(right.geometry, original.geometry);
      assert.notEqual(left.material, right.material); assert.notEqual(left.material, original.material);
      assert.notEqual(left.skeleton, right.skeleton); assert.notEqual(left.skeleton, original.skeleton);
      assert.ok(left.bindMatrix.equals(original.bindMatrix));
      original.skeleton.bones.forEach((bone, index) => {
        assert.equal(left.skeleton.bones[index], a.root.getObjectByName(bone.name));
        assert.equal(right.skeleton.bones[index], b.root.getObjectByName(bone.name));
        assert.notEqual(left.skeleton.bones[index], right.skeleton.bones[index]);
        assert.notEqual(left.skeleton.bones[index], bone);
      });
      if (!original.userData.rookOriginalBody) {
        assert.equal(left.material.map, original.material.map); assert.equal(right.material.map, original.material.map);
        assert.equal(left.material.roughness, original.material.roughness);
      }
    }
    const coatA = a.root.getObjectByName('original-coat'), coatB = b.root.getObjectByName('original-coat');
    const shirtA = a.root.getObjectByName('original-shirt');
    assert.equal(coatA.skeleton, shirtA.skeleton, 'compatible pieces share only the palette within their own actor');
    const sourceCoat = source.scene.getObjectByName('original-coat');
    applyVillagerLook(a, catalog.characterLook(choice(undefined, { 'dorian-original-01:coat': { color: '#a15b42' } })));
    applyVillagerLook(b, catalog.characterLook(choice(undefined, { 'dorian-original-01:coat': { color: '#436ba4' } })));
    assert.ok(coatA.material.color.equals(sourceCoat.material.color.clone().multiply(new Color('#a15b42'))));
    assert.ok(coatB.material.color.equals(sourceCoat.material.color.clone().multiply(new Color('#436ba4'))));
    assert.ok(shirtA.material.color.equals(source.scene.getObjectByName('original-shirt').material.color), 'coat color never recolors the shirt');
    const beforeA = coatA.getVertexPosition(0, new Vector3()), beforeB = coatB.getVertexPosition(0, new Vector3());
    a.root.getObjectByName('spine_02').rotation.z += .3;
    a.root.updateMatrixWorld(true); coatA.skeleton.update();
    assert.ok(coatA.getVertexPosition(0, new Vector3()).distanceTo(beforeA) > .01, 'the original garment follows this actor’s pose');
    assert.ok(coatB.getVertexPosition(0, new Vector3()).equals(beforeB), 'posing a sibling does not move this outfit');
    assert.equal(source.scene.getObjectByName('spine_02').rotation.z, 0);

    const paletteA = coatA.skeleton, paletteB = coatB.skeleton;
    paletteA.computeBoneTexture(); paletteB.computeBoneTexture(); sourceCoat.skeleton.computeBoneTexture();
    let disposedA = 0, disposedB = 0, sourcePaletteDisposed = 0, materialBDisposed = 0;
    paletteA.boneTexture.addEventListener('dispose', () => disposedA++);
    paletteB.boneTexture.addEventListener('dispose', () => disposedB++);
    sourceCoat.skeleton.boneTexture.addEventListener('dispose', () => sourcePaletteDisposed++);
    coatB.material.addEventListener('dispose', () => materialBDisposed++);
    a.dispose(); a = undefined;
    assert.equal(disposedA, 1);
    assert.equal(disposedB, 0); assert.equal(materialBDisposed, 0); assert.equal(sourcePaletteDisposed, 0);
    assert.equal(sourceDisposals, 0, 'disposing an actor never frees loader-owned geometry or textures');
    applyVillagerLook(b, catalog.characterLook(choice()));
    assert.ok(coatB.material.color.equals(sourceCoat.material.color), 'the surviving actor still resets to authored colors');
    for (const snap of snapshots) {
      const mesh = snap.mesh;
      assert.equal(mesh.parent, snap.parent); assert.equal(mesh.geometry, snap.geometry); assert.equal(mesh.material, snap.material);
      assert.equal(mesh.skeleton, snap.skeleton); assert.equal(mesh.visible, snap.visible); assert.equal(JSON.stringify(mesh.userData), snap.data);
      assert.ok(mesh.material.color.equals(snap.color));
      assert.deepEqual([...mesh.geometry.attributes.position.array], snap.positions); assert.deepEqual([...mesh.bindMatrix.elements], snap.bind);
    }
  } finally { a?.dispose(); b?.dispose(); disposeSources(scene, source.scene); }
});

test('independent actor and donor transforms preserve actor-local garment origins and posed vertices', () => {
  const scene = actor(), source = donor();
  let baseline, transformed;
  try {
    baseline = prepareVillager(scene, { female: false, garments: [source] });
    scene.position.set(3, .6, -2); scene.rotation.set(.1, .8, -.05);
    source.scene.position.set(-4, 1.2, 5); source.scene.rotation.set(-.2, -.65, .12);
    scene.updateMatrixWorld(true); source.scene.updateMatrixWorld(true);
    assert.equal(originals.hasBindableRookOriginalOutfit(scene, source), true,
      'world placement does not change a compatible local rest rig');
    transformed = prepareVillager(scene, { female: false, garments: [source] });
    const coat = transformed.root.getObjectByName('original-coat');
    const baseCoat = baseline.root.getObjectByName('original-coat');
    for (const angle of [0, .27]) {
      for (const model of [baseline, transformed]) {
        model.root.getObjectByName('spine_02').rotation.z = angle;
        model.root.updateMatrixWorld(true);
        model.root.getObjectByName('original-coat').skeleton.update();
      }
      assert.ok(coat.getWorldPosition(new Vector3()).distanceTo(transformed.root.getWorldPosition(new Vector3())) < 1e-7,
        'a root-aligned donor mesh is placed at its new actor, not the donor scene');
      const local = baseCoat.getVertexPosition(0, new Vector3()).applyMatrix4(baseCoat.matrixWorld)
        .applyMatrix4(baseline.root.matrixWorld.clone().invert());
      const expected = local.applyMatrix4(transformed.root.matrixWorld);
      const actual = coat.getVertexPosition(0, new Vector3()).applyMatrix4(coat.matrixWorld);
      assert.ok(actual.distanceTo(expected) < 1e-7, 'the garment follows the same rest/posed shape in its actor’s frame');
    }
  } finally { baseline?.dispose(); transformed?.dispose(); disposeSources(scene, source.scene); }
});

test('the native collection uses saved male outfit IDs and independent coat/shirt tint controls', () => {
  assert.ok(rows.length >= 7, 'the complete original seven-look collection is registered');
  for (const row of rows) {
    const item = garments.getWardrobeGarment(row.id), male = choice(row.id);
    assert.equal(originals.isRookOriginalOutfit(item), true, row.id);
    assert.equal(catalog.isEquippableOutfit(male), true, row.id);
    assert.equal(catalog.characterLook(male).garments.dress, row.id);
    assert.deepEqual(pieces.wornClothing(male), item.pieces);
    assert.equal(publicHubCharacter(JSON.parse(JSON.stringify(male))), true, row.id);
    const female = { ...male, id: 'mara-vega' };
    assert.equal(catalog.isEquippableOutfit(female), false, row.id);
    assert.equal(publicHubCharacter(female), false, row.id);
    assert.ok(!catalog.CHARACTERS.find(character => character.id === 'mara-vega').outfits.some(outfit => outfit.id === row.id));
  }
  const original = choice(undefined, { 'dorian-original-01:coat': { color: '#112233' },
    'dorian-original-01:shirt': { color: '#ccbb99' }, 'night-run:coat': { color: '#556677' } });
  const before = JSON.stringify(original);
  const changed = pieces.withClothingColors(original, 'coat', { color: '#445566' });
  assert.equal(changed.outfit, original.outfit); assert.equal(changed.id, original.id);
  assert.equal(pieces.clothingColors(catalog.characterLook(changed), 'shirt').color, '#ccbb99');
  assert.equal(pieces.clothingColors(catalog.characterLook(changed), 'coat').color, '#445566');
  const reset = pieces.withClothingColors(changed, 'shirt', undefined);
  assert.equal(pieces.clothingColors(catalog.characterLook(reset), 'shirt'), undefined);
  assert.equal(pieces.clothingColors(catalog.characterLook(reset), 'coat').color, '#445566');
  assert.equal(reset.appearance.item_colors['night-run:coat'].color, '#556677', 'edits preserve another saved outfit’s colors');
  assert.equal(JSON.stringify(original), before, 'editing a draft never mutates the saved choice');
});
