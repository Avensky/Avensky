import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Bone, BufferGeometry, Color, Float32BufferAttribute, Group, MeshStandardMaterial, Skeleton, SkinnedMesh, Texture, Uint16BufferAttribute, Vector3 } from 'three';
import { createServer } from 'vite';

let vite, originals, native, catalog, garments, pieces, prepareVillager, applyVillagerLook, publicHubCharacter;
const rows = JSON.parse(await readFile(new URL('../../packages/wardrobe-catalog/rook-original-outfits.json', import.meta.url), 'utf8'));
const layerRows = JSON.parse(await readFile(new URL('../../packages/wardrobe-catalog/rook-layer-pieces.json', import.meta.url), 'utf8'));
const hoodHair = JSON.parse(await readFile(new URL('../../packages/wardrobe-catalog/rook-layer-support.json', import.meta.url), 'utf8'));
test.before(async () => {
  vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true }, appType: 'custom', logLevel: 'error',
    define: { __ROOK_DORIAN_ENABLED__: 'true', __STAGING_ASSET_RELEASE__: 'null',
      __ROOK_LAYER_ASSET_PATHS__: JSON.stringify([...layerRows.filter(row => row.source === "medieval").map(row => row.url), hoodHair.url]),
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

function donor(id = 'dorian-original-01') {
  const item = garments.getWardrobeGarment(id);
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

test('new Rooks start in their authored shirt and tie for every personality and keep older outfits selectable', async () => {
  const { CHARACTER_STYLES, creatorChoice } = await vite.ssrLoadModule('/src/game/characters/characterStyles.ts');
  const { VEHICLE_DRIVERS } = await vite.ssrLoadModule('/src/game/characters/driverRoster.ts');
  const starterId = 'dorian-original-06';
  assert.equal(catalog.CHARACTERS.find(character => character.id === catalog.ROOK_ID).outfits[0].id, starterId);
  assert.equal(catalog.starterDriverChoice(VEHICLE_DRIVERS.find(driver => driver.id === 'ae86-male')).outfit, starterId);
  for (const style of CHARACTER_STYLES) {
    const choice = creatorChoice(style.id, 'male');
    assert.equal(choice.outfit, starterId, style.id);
    assert.equal(catalog.isEquippableOutfit(choice), true);
    const publicChoice = JSON.parse(JSON.stringify(choice));
    delete publicChoice.identity;
    delete publicChoice.appearance.personality;
    assert.equal(publicHubCharacter(publicChoice), true);
    assert.equal(catalog.characterLook(choice).garments.dress, starterId);
    if (style.male.color === 'original') assert.equal(choice.appearance.item_colors, undefined);
    else {
      assert.equal(choice.appearance.item_colors[starterId + ':shirt'].color, style.male.color);
      assert.equal(choice.appearance.item_colors[starterId + ':collar'].color, style.male.accent);
    }
  }
  const scene = actor(), source = donor(starterId);
  const model = prepareVillager(scene, { female: false, garments: [source] });
  try {
    assert.deepEqual([...source.item.pieces].sort(), ['collar', 'harness', 'pants', 'shirt', 'shoes']);
    for (const piece of source.item.pieces) assert.equal(model.root.getObjectByName('original-' + piece).visible, true);
    assert.equal(model.root.getObjectByName('original-body').visible, true);
    for (const piece of native.ROOK_STARTER_PIECES) assert.equal(model.root.getObjectByName('starter-' + piece).visible, false);
  } finally { model.dispose(); disposeSources(scene, source.scene); }
  for (const outfit of ['night-run', 'race-crew']) {
    const legacy = { id: catalog.ROOK_ID, outfit };
    assert.equal(catalog.isEquippableOutfit(legacy), true);
    assert.equal(catalog.characterLook(legacy).outfit.id, outfit);
  }
});

test('creator styles fall back on the old actor or when the native starter donor is absent', async () => {
  for (const [nativeActor, donors] of [[false, ['dorian-original-06']], [true, []]]) {
    const local = await createServer({ server: { middlewareMode: true, hmr: false, ws: false },
      optimizeDeps: { noDiscovery: true }, appType: 'custom', logLevel: 'error',
      define: { __ROOK_DORIAN_ENABLED__: JSON.stringify(nativeActor), __STAGING_ASSET_RELEASE__: 'null',
        __DRESSING_ROOM_IMPORTED_IDS__: JSON.stringify(donors), __DRESSING_ROOM_MOBILE_IDS__: '[]' } });
    try {
      const { CHARACTER_STYLES, creatorChoice } = await local.ssrLoadModule('/src/game/characters/characterStyles.ts');
      const { ROOK_ID, isEquippableOutfit } = await local.ssrLoadModule('/src/game/characters/characterCatalog.ts');
      assert.equal(isEquippableOutfit({ id: ROOK_ID, outfit: 'dorian-original-06' }), false);
      for (const style of CHARACTER_STYLES) {
        const choice = creatorChoice(style.id, 'male');
        assert.equal(choice.outfit, style.male.previousOutfit, style.id);
        assert.equal(isEquippableOutfit(choice), true);
        assert.equal(choice.appearance.item_colors, undefined);
      }
    } finally { await local.close(); }
  }
});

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

test('Rook layer rendering restores the complete body on removal and rejects partial try-ons atomically', async () => {
  const { prepareRookLayers } = await vite.ssrLoadModule('/src/game/characters/rookWardrobeLayers.ts');
  const root = actor(), current = native.prepareRookDorian(root);
  assert(current);
  const body = root.getObjectByName('body-shirt');
  assert.equal(body.visible, false);
  const pending = prepareRookLayers(root, { slots: { top: 'rook-medieval:outfit-06' } }, []);
  assert.equal(pending, undefined);
  assert.equal(root.getObjectByName('starter-shirt').visible, true);
  assert.equal(body.visible, false);
  const model = prepareVillager(root, { female: false, rookWardrobe: { slots: { pants: 'rook-base:pants' } } });
  assert(model.layers);
  assert.equal(model.root.getObjectByName('body-shirt').visible, true);
  assert.equal(model.root.getObjectByName('body-pants').visible, false);
  assert.equal(model.root.getObjectByName('body-shoes').visible, true);
  assert.equal(model.root.getObjectByName('starter-shirt').visible, false);
  assert.equal(model.root.getObjectByName('starter-pants').visible, true);
  model.dispose();
  assert.equal(root.getObjectByName('starter-shirt').visible, true, 'source actor stays immutable');
  disposeSources(root);
});

test('native separately dyed shirt and coat follow actor-owned bones and preserve the sold outfit geometry', async () => {
  const { prepareRookLayers, rookLayerAssetRequests } = await vite.ssrLoadModule('/src/game/characters/rookWardrobeLayers.ts');
  const root = actor(), original = donor();
  const top = 'dorian-original-01:shirt', outer = 'dorian-original-01:coat';
  const state = { slots: { top, outer }, dyes: { [top]: { color: '#aa1122' }, [outer]: { color: '#118899' } } };
  const requested = rookLayerAssetRequests(state,'garage');
  assert.equal(requested[0].url, requested[1].url);
  assert.match(rookLayerAssetRequests({ slots: { top } },'garage')[0].url, /dorian-original-07/);
  const model = prepareVillager(root, { female: false, rookWardrobe: state,
    rookLayers: requested.map(({ id }) => ({ id, scene: original.scene })) });
  assert(model.layers);
  model.layers.applyDyes(state);
  const shirt = model.root.getObjectByProperty('name','original-shirt'), coat = model.root.getObjectByProperty('name','original-coat');
  assert.equal(shirt.material.color.getHexString(),'aa1122');
  assert.equal(coat.material.color.getHexString(),'118899');
  assert.equal(model.root.getObjectByName('starter-shirt').visible,false);
  assert.strictEqual(shirt.skeleton.bones[0], model.root.getObjectByName(shirt.skeleton.bones[0].name));
  assert.strictEqual(shirt.geometry,original.scene.getObjectByName('original-shirt').geometry);
  assert.notStrictEqual(shirt.material,original.scene.getObjectByName('original-shirt').material);
  model.layers.applyDyes({ slots: { top, outer } });
  assert(shirt.material.color.equals(original.scene.getObjectByName('original-shirt').material.color));
  assert.equal(prepareRookLayers(actor(), { slots: { top } }, [{ id:top, scene:original.scene }]),undefined);
  model.dispose();
  disposeSources(root, original.scene);
});

test('original skin cuts use metre-space distances underneath the native centimetre armature', async () => {
  const { coverRookSkin } = await vite.ssrLoadModule('/src/game/characters/rookWardrobeCoverage.ts');
  const root = actor(), original = donor();
  root.children[0].scale.setScalar(.01);
  original.scene.children[0].scale.setScalar(.01);
  const testMesh = root.getObjectByName('body-shirt');
  const cut = original.scene.getObjectByName('original-body');
  const reference = cut.geometry.getAttribute('position');
  // The second triangle is 2 cm away in the source; its scaled object coordinates are 0.2 mm apart.
  const positions = [...reference.array, ...Array.from(reference.array, (value, i) => i % 3 === 2 ? value + .02 : value)];
  testMesh.geometry.setAttribute('position',new Float32BufferAttribute(positions,3)).setIndex([0,1,2,3,4,5]);
  const immutable = testMesh.geometry;
  const id = 'dorian-original-01:shirt';
  const dispose = coverRookSkin(root, { slots: { top:id } }, new Map([[id,original.scene]]));
  assert.deepEqual(Array.from(testMesh.geometry.index.array),[0,1,2]);
  assert.equal(immutable.index.count,6);
  dispose(); disposeSources(root,original.scene); immutable.dispose();
});


test('every layer can be tried from the starter, with fitted supports and independent saved dyes', async () => {
  const { previewRookPiece, withRookLayer, withRookDye, rookLayersFor } = await vite.ssrLoadModule('/src/game/characters/rookWardrobe.ts');
  const { validRookWardrobe } = await vite.ssrLoadModule('/src/game/characters/rookWardrobeValidation.ts');
  const starter = choice('dorian-original-06');
  assert.equal(layerRows.length, 93);
  for (const item of layerRows) {
    const trial = previewRookPiece(starter, item);
    assert.ok(trial, item.id);
    assert.equal(rookLayersFor(trial).slots[item.slot], item.id);
    const edited = withRookDye(trial, item.id, item.channels[0], '#53786a');
    assert.equal(validRookWardrobe(edited.rookWardrobe), true, item.id);
    const removed = withRookLayer(edited, item.slot);
    assert.equal(rookLayersFor(removed).slots[item.slot], undefined);
    assert.equal(validRookWardrobe(removed.rookWardrobe), true, item.id);
    const restored = previewRookPiece(JSON.parse(JSON.stringify(removed)), item);
    assert.equal(restored.rookWardrobe.dyes[item.id][item.channels[0]], '#53786a');
    assert.equal(starter.rookWardrobe, undefined, 'the equipped starter remains independent of the trial');
  }
  const legacy = { ...choice('race-crew'), appearance: { ...catalog.characterAppearance(null), color: 'navy', accent: '#990011' } };
  const unchanged = rookLayersFor(withRookLayer(legacy, 'shoes'));
  assert.equal(unchanged.dyes['rook-base:shirt'].color, '#4b79a4');
  assert.equal(unchanged.dyes['rook-base:belt'].color, '#990011');
});

test('Rook shows one tile per style while retaining every saved donor and dye', async () => {
  const { rookStyleChoices, rookStyleSource } = await vite.ssrLoadModule('/src/game/characters/rookWardrobeStyles.ts');
  const { rookLayerAssetRequests } = await vite.ssrLoadModule('/src/game/characters/rookWardrobeLayers.ts');
  const all = () => true;
  const choices = rookStyleChoices({ slots: {} }, all);
  assert.equal(choices.length, 70);
  assert.equal(choices.filter(row => row.source === 'medieval').length, 55);
  assert.equal(choices.filter(row => row.slot === 'pants').length, 2);
  assert.equal(choices.filter(row => row.slot === 'shoes').length, 2);
  assert.equal(choices.filter(row => row.slot === 'tie').length, 1);
  assert.equal(choices.filter(row => row.slot === 'harness').length, 2);
  for (const item of layerRows) {
    const state = { slots: { [item.slot]: item.id }, dyes: { [item.id]: { [item.channels[0]]: '#123456' } } };
    const before = structuredClone(state);
    const visible = rookStyleChoices(state, all);
    assert.equal(visible.filter(row => row.id === item.id).length, 1, item.id);
    assert.equal(visible.length, 70);
    assert.deepEqual(state, before);
  }
  const pants = 'dorian-original-02:pants';
  assert(rookStyleChoices({ slots: {} }, row => row.id === pants).some(row => row.id === pants));
  assert(rookStyleChoices({ slots: {}, dyes: { [pants]: { color: '#112233' } } }, all).some(row => row.id === pants));
  for (const [shirt, coat, donor] of [[6, 1, 3], [7, 3, 1], [2, 1, 5], [6, 4, 4], [4, 5, 3], [3, null, 6], [1, 4, 7]]) {
    const top = `dorian-original-0${shirt}:shirt`;
    const slots = coat ? { top, outer: `dorian-original-0${coat}:coat` } : { top };
    const request = rookLayerAssetRequests({ slots }, 'garage').find(r => r.id === top);
    assert(request.url.includes(`dorian-original-0${donor}.`), request.url);
  }
  const top = 'dorian-original-06:shirt';
  assert.equal(rookStyleSource(top, { slots: { top, outer: 'dorian-original-01:coat' } }, () => false).id, top);
});

test('every ordered pair of Rook styles produces a valid preview, removal and reload', async () => {
  const { rookStyleChoices } = await vite.ssrLoadModule('/src/game/characters/rookWardrobeStyles.ts');
  const { previewRookPiece, withRookLayer, rookLayerAvailable } = await vite.ssrLoadModule('/src/game/characters/rookWardrobe.ts');
  const { validRookWardrobe } = await vite.ssrLoadModule('/src/game/characters/rookWardrobeValidation.ts');
  const initial = { id: 'jules-okafor', rookWardrobe: { slots: {} } };
  let checked = 0;
  for (const first of rookStyleChoices(initial.rookWardrobe, rookLayerAvailable)) {
    const worn = previewRookPiece(initial, first);
    const before = structuredClone(worn);
    for (const next of rookStyleChoices(worn.rookWardrobe, rookLayerAvailable)) {
      const draft = previewRookPiece(worn, next);
      const state = JSON.parse(JSON.stringify(draft.rookWardrobe));
      assert(validRookWardrobe(state), first.id + ' then ' + next.id);
      assert.equal(state.slots[next.slot], next.id);
      const removed = withRookLayer(draft, next.slot);
      assert.equal(removed.rookWardrobe.slots[next.slot], undefined);
      assert(validRookWardrobe(removed.rookWardrobe));
      checked++;
    }
    assert.deepEqual(worn, before);
  }
  assert.equal(checked, 4900);
});

test('Dorian coat panels separate for a high step without moving the wearer or a shared donor', async () => {
  const { prepareRookCoatDrape } = await vite.ssrLoadModule('/src/game/characters/rookCoatDrape.ts');
  for (const id of ['dorian-original-01', 'dorian-original-04']) {
    const root = new Group(), bones = [];
    const joint = (name, x, y, z) => {
      const bone = new Bone(); bone.name = name; bone.position.set(x, y, z);
      root.add(bone); bones.push(bone);
      return bone;
    };
    joint('pelvis', 0, .95, .04);
    for (const side of ['l', 'r']) {
      const sign = side === 'l' ? 1 : -1;
      joint('thigh_' + side, .10 * sign, .93, .045);
      joint('calf_' + side, .12 * sign, .53, .025);
      joint('foot_' + side, .14 * sign, .10, -.002);
      for (const panel of ['FR', 'MID', 'Back']) for (const strip of [1, 2]) for (let i = 1; i <= 7; i++)
        joint(`coat_0${strip}_${panel}_${side.toUpperCase()}_0${i}`, .10 * sign, 1.18 - i * .12, .18);
    }
    root.updateMatrixWorld(true);
    const donor = new Skeleton(bones), texture = new Texture();
    const coat = addPart(root, donor, 'coat', 'coat', texture, { clothingPiece: 'coat', originalOutfitId: id });
    const jeans = addPart(root, donor, 'jeans', 'pants', texture, { clothingPiece: 'pants', originalOutfitId: id });
    const index = bones.findIndex(b => b.name === 'coat_01_FR_L_07');
    const geometry = coat.geometry;
    geometry.attributes.skinIndex.setX(0, index);
    const vertex = () => {
      root.updateMatrixWorld(true);
      return root.worldToLocal(coat.getVertexPosition(0, new Vector3()).applyMatrix4(coat.matrixWorld));
    };
    const bind = vertex(), dispose = prepareRookCoatDrape(root);
    assert(dispose);
    const fitted = coat.skeleton;
    assert.notEqual(fitted, donor);
    assert.equal(jeans.skeleton, donor);
    assert.equal(coat.geometry, geometry);
    assert.equal(coat.material.map, texture);
    assert(vertex().distanceTo(bind) < 1e-6);
    const knee = root.getObjectByName('calf_l'), foot = root.getObjectByName('foot_l');
    knee.position.set(.13, .86, .44);
    foot.position.set(.15, .45, .35);
    const raised = vertex();
    assert(raised.x > bind.x + .15, 'the left front edge clears the raised thigh');
    assert.equal(bones[index].position.x, .1);
    assert.equal(fitted.bones[0], donor.bones[0]);
    assert.notEqual(fitted.bones[index], donor.bones[index]);
    root.position.set(3, .27, -7); root.rotation.y = 1.32; root.scale.setScalar(.88);
    assert(vertex().distanceTo(raised) < 1e-6, 'world placement does not change the fit');
    knee.position.set(.12, .53, .025); foot.position.set(.14, .10, -.002);
    assert(vertex().distanceTo(bind) < 1e-6, 'a released pose returns to the original hem');
    dispose(); dispose();
    assert.equal(coat.skeleton, donor);
    assert.equal(root.getObjectByName('Rook coat drape'), undefined);
    coat.userData.originalOutfitId = 'rook-leather-jacket';
    assert.equal(prepareRookCoatDrape(root), undefined);
    coat.userData.originalOutfitId = id;
    donor.bones[index].name = 'absent';
    assert.equal(prepareRookCoatDrape(root), undefined, 'an incomplete chain leaves the native palette alone');
    disposeSources(root);
  }
});
