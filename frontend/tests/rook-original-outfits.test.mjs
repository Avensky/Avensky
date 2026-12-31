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
  vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false, watch: null },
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
    for (const piece of source.item.pieces.filter(id => id !== 'harness')) {
      assert.equal(model.root.getObjectByName('original-' + piece).visible, true);
    }
    assert.equal(model.root.getObjectByName('original-harness'), undefined);
    assert.equal(source.scene.getObjectByName('original-harness').visible, true, 'donor is unchanged');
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
    const local = await createServer({ server: { middlewareMode: true, hmr: false, ws: false, watch: null },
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
    assert.deepEqual(pieces.wornClothing(male), item.pieces.filter(piece => piece !== 'harness'));
    assert.doesNotMatch(item.label, /harness/i);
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

test('the standalone Split coat starts black and remembers both custom dyes and Original', async () => {
  const { getRookLayer, previewRookPiece, withRookDye, withRookLayer, rookMedievalOutfit } = await vite.ssrLoadModule('/src/game/characters/rookWardrobe.ts');
  const { validRookWardrobe, rookDriverDye } = await vite.ssrLoadModule('/src/game/characters/rookWardrobeValidation.ts');
  const id = 'rook-medieval:gambeson-02', coat = getRookLayer(id);
  const start = { ...choice(), rookWardrobe: { slots: {} } };
  const trial = previewRookPiece(start, coat);
  assert.deepEqual(start.rookWardrobe, { slots: {} });
  assert.deepEqual(trial.rookWardrobe.dyes, { [id]: { cloth: '#101015' } });
  assert.equal(rookDriverDye(trial.rookWardrobe, 'top'), '#101015');
  assert.equal(previewRookPiece(start, getRookLayer(id + '-vol-2')).rookWardrobe.dyes, undefined);
  assert.equal(rookMedievalOutfit(start, 7).rookWardrobe.dyes, undefined, 'the Split-front set keeps its own colors');
  const saved = { ...choice(), rookWardrobe: { slots: { top: id } } };
  assert.equal(previewRookPiece(saved, coat), saved, 'inspecting an existing undyed save leaves it unchanged');
  const retry = look => {
    const removed = JSON.parse(JSON.stringify(withRookLayer(look, 'top')));
    assert.equal(validRookWardrobe(removed.rookWardrobe), true);
    return previewRookPiece(removed, coat).rookWardrobe;
  };
  const edited = withRookDye(withRookDye(trial, id, 'cloth', '#456789'), id, 'trim', '#bca987');
  assert.deepEqual(retry(edited).dyes[id], { cloth: '#456789', trim: '#bca987' });
  assert.equal(retry(withRookDye(trial, id, 'cloth')).dyes?.[id]?.cloth, undefined);
});

test('all Dorian shirts and long coats pair in either order and restore their solo meshes on removal', async () => {
  const { getRookLayer, previewRookPiece, rookLongCoatPair, withRookLayer } = await vite.ssrLoadModule('/src/game/characters/rookWardrobe.ts');
  const { rookLayerAssetRequests } = await vite.ssrLoadModule('/src/game/characters/rookWardrobeLayers.ts');
  const empty = { ...choice(), rookWardrobe: { slots: {} } };
  const cuts = [['01', '07', '01'], ['07', '07', '01'], ['03', '06', '03'], ['04', '06', '03'],
    ['06', '06', '03'], ['02', '02', '05'], ['05', '02', '05']];
  for (const [shirt, full, cut] of cuts) for (const coat of ['01', '03', '05']) {
    const top = 'dorian-original-' + shirt + ':shirt', outer = 'dorian-original-' + coat + ':coat';
    assert.equal(rookLongCoatPair(top, outer), 'dorian-original-' + cut);
    for (const [first, second] of [[top, outer], [outer, top]]) {
      const trial = previewRookPiece(previewRookPiece(empty, getRookLayer(first)), getRookLayer(second));
      const saved = JSON.parse(JSON.stringify(trial));
      assert.deepEqual(saved.rookWardrobe.slots, { top, outer });
      assert.equal(catalog.isEquippableOutfit(saved), true);
      const shirtOnly = withRookLayer(saved, 'outer'), coatOnly = withRookLayer(saved, 'top');
      assert.deepEqual(shirtOnly.rookWardrobe.slots, { top });
      assert.deepEqual(coatOnly.rookWardrobe.slots, { outer });
      for (const kind of ['garage', 'portrait']) {
        const pair = rookLayerAssetRequests(saved.rookWardrobe, kind);
        assert.deepEqual(pair.map(row => row.id).sort(), [top, outer].sort());
        assert.equal(pair[0].url, pair[1].url);
        assert.match(pair[0].url, new RegExp('dorian-original-' + cut));
        assert.match(rookLayerAssetRequests(shirtOnly.rookWardrobe, kind)[0].url, new RegExp('dorian-original-' + full));
        assert.match(rookLayerAssetRequests(coatOnly.rookWardrobe, kind)[0].url, new RegExp('dorian-original-' + coat));
      }
    }
  }
});

test('leather keeps its own jacket and uses the collared cut and optional tie in either order', async () => {
  const { getRookLayer, previewRookPiece, rookLayersFor, withRookLayer } = await vite.ssrLoadModule('/src/game/characters/rookWardrobe.ts');
  const { rookLayerAssetRequests } = await vite.ssrLoadModule('/src/game/characters/rookWardrobeLayers.ts');
  const outer = 'rook-leather-jacket:coat', tie = 'dorian-original-06:collar';
  const pick = (state, id) => previewRookPiece(state, getRookLayer(id));
  for (const number of ['03', '04', '06']) {
    const top = 'dorian-original-' + number + ':shirt';
    const dyes = { [outer]: { color: '#141820' }, [top]: { color: '#edf0ff' }, [tie]: { color: '#921f3f' } };
    const start = { ...choice(), rookWardrobe: { slots: { pants: 'rook-base:pants' }, dyes } };
    for (const trial of [pick(pick(pick(start, top), tie), outer), pick(pick(pick(start, outer), top), tie)]) {
      const saved = JSON.parse(JSON.stringify(trial));
      assert.deepEqual(rookLayersFor(saved), { slots: { pants: 'rook-base:pants', top, outer, tie }, dyes });
      assert.equal(catalog.isEquippableOutfit(saved), true);
      const shirtOnly = withRookLayer(saved, 'outer'), jacketOnly = withRookLayer(saved, 'top');
      assert.deepEqual(shirtOnly.rookWardrobe.slots, { pants: 'rook-base:pants', top, tie });
      assert.deepEqual(jacketOnly.rookWardrobe.slots, { pants: 'rook-base:pants', outer });
      for (const kind of ['garage', 'portrait']) {
        const requests = rookLayerAssetRequests(saved.rookWardrobe, kind);
        assert.equal(requests.length, 3);
        assert.match(requests.find(row => row.id === outer).url, /rook-leather-jacket/);
        for (const id of [top, tie]) assert.match(requests.find(row => row.id === id).url, /dorian-original-03/);
        assert.match(rookLayerAssetRequests(shirtOnly.rookWardrobe, kind).find(row => row.id === top).url, /dorian-original-06/);
      }
    }
  }
  const full = choice('rook-leather-jacket'), top = 'dorian-original-06:shirt';
  assert.deepEqual(pick(full, top).rookWardrobe.slots, { ...rookLayersFor(full).slots, top });
  assert.deepEqual(pick(pick(full, top), 'dorian-original-06:harness').rookWardrobe.slots,
    { harness: 'dorian-original-06:harness', pants: 'rook-leather-jacket:pants', shoes: 'rook-leather-jacket:shoes' });
});

test('leather clears the back waistband and folds at the lap on both original and layered Rook', async () => {
  const { resolveRookLayerSources } = await vite.ssrLoadModule('/src/game/characters/rookWardrobeLayers.ts');
  const root = actor(), leather = donor('rook-leather-jacket'), shirt = donor('dorian-original-03');
  const coat = leather.scene.getObjectByName('original-coat').geometry;
  const pants = leather.scene.getObjectByName('original-pants').geometry;
  const bib = shirt.scene.getObjectByName('original-shirt').geometry;
  coat.attributes.position.array.set([0, 1.035, -.061, .10, 1.021, .15, .30, 1.15, .05]);
  pants.attributes.position.array.set([0, 1.035, -.073, .10, 1.02, .15, .13, .64, .04]);
  bib.attributes.position.array.set([0, 1.45, .145, .04, 1.48, .13, -.03, 1.48, .13]);
  bib.setIndex([0, 1, 2]);
  const state = { slots: { outer: 'rook-leather-jacket:coat', pants: 'rook-leather-jacket:pants',
    top: 'dorian-original-06:shirt', tie: 'dorian-original-06:collar' } };
  const resolved = resolveRookLayerSources(root, state, 'garage',
    url => url.includes('rook-leather-jacket') ? leather.scene : shirt.scene);
  assert.equal(resolved.unavailable, false);
  try {
    for (const options of [{ garments: [leather] }, { rookWardrobe: state, rookLayers: resolved.layers }]) {
      const model = prepareVillager(root, { female: false, ...options });
      const jacket = model.root.getObjectByName('original-coat'), jeans = model.root.getObjectByName('original-pants');
      const fitted = jacket.geometry;
      let released = 0;
      fitted.addEventListener('dispose', () => released++);
      try {
        assert.notEqual(fitted, coat);
        assert.notEqual(jeans.geometry, pants);
        assert.ok(fitted.attributes.position.getZ(0) < jeans.geometry.attributes.position.getZ(0) - .002);
        assert.equal(fitted.attributes.position.getX(2), coat.attributes.position.getX(2), 'sleeve unchanged');
        assert.equal(jeans.geometry.attributes.position.getZ(2), pants.attributes.position.getZ(2), 'leg unchanged');
        if (options.rookWardrobe) {
          const top = model.root.getObjectByName('original-shirt');
          assert.equal(top.userData.rookLayerId, state.slots.top);
          assert.notEqual(top.geometry, bib);
          assert.deepEqual([...top.geometry.index.array], [0, 1, 2]);
          assert.ok(top.geometry.attributes.position.getZ(0) < bib.attributes.position.getZ(0));
        }
        const thigh = model.root.getObjectByName('thigh_l');
        thigh.rotation.x = -2.1;
        model.root.updateMatrixWorld(true);
        jacket.onBeforeRender();
        jeans.onBeforeShadow();
        assert.ok(jacket.morphTargetInfluences[0] > .5);
        assert.equal(jeans.morphTargetInfluences[0], jacket.morphTargetInfluences[0]);
        assert.equal(fitted.morphAttributes.position[0].getY(0), fitted.attributes.position.getY(0), 'rear stays down');
        assert.ok(fitted.morphAttributes.position[0].getY(1) > fitted.attributes.position.getY(1));
        thigh.rotation.x = 0;
        model.root.updateMatrixWorld(true);
        jacket.onBeforeRender();
        assert.equal(jacket.morphTargetInfluences[0], 0);
      } finally { model.dispose(); }
      assert.equal(released, 1);
      assert.equal(jacket.geometry, coat);
      assert.equal(jeans.geometry, pants);
      assert.equal(coat.morphAttributes.position, undefined);
    }
  } finally { disposeSources(root, leather.scene, shirt.scene); }
});

test('the short coat keeps its own preset and long coats keep a tie only with a collared shirt', async () => {
  const { getRookLayer, previewRookPiece, rookLayersFor, rookLongCoatCompatible, withRookLayer } =
    await vite.ssrLoadModule('/src/game/characters/rookWardrobe.ts');
  const { rookLayerAssetRequests } = await vite.ssrLoadModule('/src/game/characters/rookWardrobeLayers.ts');
  const full = choice('dorian-original-04');
  const { top, outer, tie } = rookLayersFor(full).slots;
  assert.equal(top, 'dorian-original-04:shirt');
  assert.equal(outer, 'dorian-original-04:coat');
  assert.equal(tie, 'dorian-original-04:collar');
  assert.ok(rookLayerAssetRequests(rookLayersFor(full), 'garage').every(row => row.url.includes('dorian-original-04')));
  assert.equal(withRookLayer(full, 'top', top).rookWardrobe.slots.outer, undefined);
  const shortOnly = withRookLayer(full, 'outer', outer);
  assert.equal(shortOnly.rookWardrobe.slots.top, undefined);
  assert.equal(shortOnly.rookWardrobe.slots.tie, undefined);
  const coat = 'dorian-original-01:coat';
  const paired = previewRookPiece(full, getRookLayer(coat));
  assert.deepEqual(paired.rookWardrobe.slots, { ...rookLayersFor(full).slots, outer: coat });
  const solo = withRookLayer(paired, 'top');
  assert.equal(solo.rookWardrobe.slots.tie, undefined);
  assert.deepEqual(previewRookPiece(solo, getRookLayer(tie)), paired, 'a tie can restore a matching shirt under a long coat');
  for (const id of ['dorian-original-02:shirt', 'dorian-original-07:shirt']) {
    const next = previewRookPiece(paired, getRookLayer(id));
    assert.equal(next.rookWardrobe.slots.tie, undefined);
    assert.equal(next.rookWardrobe.slots.outer, coat);
  }
  for (const row of layerRows) {
    assert.equal(rookLongCoatCompatible(row), /^dorian-original-0([135]:coat|[1-7]:shirt)$/.test(row.id), row.id);
  }
});

test('matched layers bind the authored shirt, coat and optional tie using the picked IDs and independent dyes', async () => {
  const { resolveRookLayerSources } = await vite.ssrLoadModule('/src/game/characters/rookWardrobeLayers.ts');
  for (const [shirt, coat, cut] of [['07', '03', '01'], ['06', '05', '03'], ['02', '01', '05']]) {
    const top = 'dorian-original-' + shirt + ':shirt', outer = 'dorian-original-' + coat + ':coat';
    const tie = 'dorian-original-04:collar', slots = { top, outer, ...(cut === '03' && { tie }) };
    const dyes = { [top]: { color: '#223344' }, [outer]: { color: '#445566' }, [tie]: { color: '#667788' } };
    const state = { slots, dyes }, root = actor(), source = donor('dorian-original-' + cut), wrong = donor('dorian-original-' + shirt);
    let model;
    try {
      const pending = resolveRookLayerSources(root, state, 'garage', () => undefined);
      assert.equal(pending.pendingUrls.length, 1);
      assert.equal(resolveRookLayerSources(root, state, 'garage', () => wrong.scene).unavailable, true);
      const resolved = resolveRookLayerSources(root, state, 'garage', () => source.scene);
      assert.equal(resolved.unavailable, false);
      model = prepareVillager(root, { female: false, rookWardrobe: state, rookLayers: resolved.layers });
      model.layers.applyDyes(state);
      for (const id of Object.values(slots)) {
        const name = 'original-' + id.split(':')[1];
        const attached = model.root.getObjectByName(name), original = source.scene.getObjectByName(name);
        assert.equal(attached.userData.rookLayerId, id);
        assert.equal(attached.userData.originalOutfitId, source.item.id);
        assert.equal(attached.geometry, original.geometry);
        assert.equal(attached.material.map, original.material.map);
        assert.equal(attached.material.color.getHexString(), dyes[id].color.slice(1));
        assert.equal(original.material.color.getHexString(), 'a6a09a');
      }
      assert.equal(model.root.getObjectByName('starter-shirt').visible, false);
      assert.equal(model.root.getObjectByName('original-harness'), undefined);
    } finally { model?.dispose(); disposeSources(root, source.scene, wrong.scene); }
  }
});

test('an uninstalled matched cut blocks a saved pair and leaves each available piece wearable alone', async () => {
  const local = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true }, appType: 'custom', logLevel: 'error',
    define: { __ROOK_DORIAN_ENABLED__: 'true', __STAGING_ASSET_RELEASE__: 'null',
      __DRESSING_ROOM_MOBILE_IDS__: '[]', __DRESSING_ROOM_REVISION_IDS__: '[]',
      __DRESSING_ROOM_IMPORTED_IDS__: JSON.stringify(['dorian-original-01', 'dorian-original-06', 'rook-leather-jacket']) } });
  try {
    const { getRookLayer, previewRookPiece } = await local.ssrLoadModule('/src/game/characters/rookWardrobe.ts');
    const { isEquippableOutfit } = await local.ssrLoadModule('/src/game/characters/characterCatalog.ts');
    const top = 'dorian-original-06:shirt', outer = 'dorian-original-01:coat';
    assert.equal(isEquippableOutfit({ ...choice(), rookWardrobe: { slots: { top, outer } } }), false);
    const empty = { ...choice(), rookWardrobe: { slots: {} } };
    const coat = previewRookPiece(empty, getRookLayer(outer)), shirt = previewRookPiece(empty, getRookLayer(top));
    assert.deepEqual(previewRookPiece(shirt, getRookLayer(outer)), coat);
    assert.deepEqual(previewRookPiece(coat, getRookLayer(top)), shirt);
    assert.equal(isEquippableOutfit(coat) && isEquippableOutfit(shirt), true);
    const leather = 'rook-leather-jacket:coat', jacket = previewRookPiece(empty, getRookLayer(leather));
    assert.equal(isEquippableOutfit({ ...choice(), rookWardrobe: { slots: { top, outer: leather } } }), false);
    assert.deepEqual(previewRookPiece(shirt, getRookLayer(leather)), jacket);
    assert.deepEqual(previewRookPiece(jacket, getRookLayer(top)), shirt);
    assert.equal(previewRookPiece(empty, getRookLayer('dorian-original-01:shirt')), undefined, 'full sleeves also need 07');
  } finally { await local.close(); }
});

test('all 93 × 93 individual choices keep only fitted shirt and coat combinations', async () => {
  const { previewRookPiece, rookLayersFor } = await vite.ssrLoadModule('/src/game/characters/rookWardrobe.ts');
  const { validRookWardrobe } = await vite.ssrLoadModule('/src/game/characters/rookWardrobeValidation.ts');
  const start = choice('dorian-original-06');
  const starter = { ...start, rookWardrobe: rookLayersFor(start) };
  const torso = ['top', 'outer', 'harness'];
  for (const first of layerRows) {
    const previous = previewRookPiece(starter, first);
    const before = JSON.stringify(previous);
    for (const second of layerRows) {
      const label = first.id + ' then ' + second.id;
      const next = previewRookPiece(previous, second);
      const saved = JSON.parse(JSON.stringify(next.rookWardrobe));
      assert.equal(validRookWardrobe(saved), true, label);
      assert.equal(saved.slots[second.slot], second.id, label);
      if (torso.filter(slot => saved.slots[slot]).length > 1) {
        if (saved.slots.outer === 'rook-leather-jacket:coat') {
          assert.match(saved.slots.top, /^dorian-original-0[346]:shirt$/, label);
        } else {
          assert.match(saved.slots.top, /^dorian-original-0[1-7]:shirt$/, label);
          assert.match(saved.slots.outer, /^dorian-original-0[135]:coat$/, label);
        }
        assert.equal(saved.slots.harness, undefined, label);
      }
      if (saved.slots.tie) assert.match(saved.slots.top, /^(rook-base|dorian-original-0[346]):shirt$/, label);
    }
    assert.equal(JSON.stringify(previous), before, 'preview preserves equipped layers and colors');
  }
});

test('the two vest presets keep their exact tunic, and either piece works on its own', async () => {
  const { rookMedievalOutfit, withRookLayer } = await vite.ssrLoadModule('/src/game/characters/rookWardrobe.ts');
  const { validRookWardrobe } = await vite.ssrLoadModule('/src/game/characters/rookWardrobeValidation.ts');
  for (const number of [4, 5]) {
    const full = rookMedievalOutfit(choice(), number);
    const { top, outer } = full.rookWardrobe.slots;
    assert.equal(top, 'rook-medieval:outfit-0' + number);
    assert.equal(outer, 'rook-medieval:vest-outfit-0' + number);
    assert.equal(validRookWardrobe(full.rookWardrobe), true);
    assert.equal(validRookWardrobe({ slots: { top: 'rook-base:shirt', outer } }), false);
    const vest = withRookLayer(full, 'outer', outer);
    assert.equal(vest.rookWardrobe.slots.top, undefined);
    assert.equal(vest.rookWardrobe.slots.outer, outer);
    assert.equal(validRookWardrobe(vest.rookWardrobe), true);
    assert.equal(withRookLayer(full, 'top', top).rookWardrobe.slots.outer, undefined);
  }
});

test('legacy mixed layers hide the conflicting meshes and dependent pieces without editing the save', async () => {
  const { rookLayersFor, withRookLayer } = await vite.ssrLoadModule('/src/game/characters/rookWardrobe.ts');
  const { rookLayerAssetRequests, rookWardrobeHasHood } = await vite.ssrLoadModule('/src/game/characters/rookWardrobeLayers.ts');
  const saved = JSON.parse(await readFile(new URL('./fixtures/rook-layer-loadout.json', import.meta.url), 'utf8'));
  const before = JSON.stringify(saved);
  const mixed = { ...choice(), rookWardrobe: saved };
  const { outer, pants, shoes } = saved.slots;
  assert.deepEqual(rookLayersFor(mixed).slots, { outer, pants, shoes });
  assert.deepEqual(pieces.wornClothing(mixed).sort(), ['coat', 'pants', 'shoes']);
  for (const kind of ['portrait', 'garage']) {
    assert.deepEqual(rookLayerAssetRequests(saved, kind).map(row => row.id).sort(), [outer, pants].sort());
  }
  assert.equal(rookWardrobeHasHood({ slots: { ...saved.slots, mantle: 'rook-medieval:hood-01-vol-2' } }), false);
  const next = withRookLayer(mixed, 'outer', outer);
  assert.deepEqual(next.rookWardrobe.slots, { outer, pants, shoes });
  assert.deepEqual(next.rookWardrobe.dyes, saved.dyes);
  assert.equal(JSON.stringify(saved), before);
});

test('coat-only and harness-only rendering uses the complete torso without mounting a hidden shirt', async () => {
  for (const [slot, donorId, piece] of [['outer', 'dorian-original-01', 'coat'], ['harness', 'dorian-original-06', 'harness']]) {
    const base = actor(), original = donor(donorId);
    const id = donorId + ':' + piece;
    const slots = slot === 'outer' ? { outer: id, top: 'rook-base:shirt', harness: 'dorian-original-06:harness' } : { harness: id };
    const model = prepareVillager(base, { female: false, rookWardrobe: { slots }, rookLayers: [{ id, scene: original.scene }] });
    try {
      assert(model.layers);
      assert.equal(model.root.getObjectByName('body-shirt').visible, true);
      assert.equal(model.root.getObjectByName('starter-shirt').visible, false);
      assert.equal(model.root.getObjectByName('original-shirt'), undefined);
      assert.equal(model.root.getObjectByName('original-' + piece).visible, true);
      if (slot === 'outer') assert.equal(model.root.getObjectByName('original-harness'), undefined);
    } finally { model.dispose(); disposeSources(base, original.scene); }
  }
});

test('standalone coats cover both sleeves but keep the exposed chest and hands', async () => {
  const { coverRookSkin } = await vite.ssrLoadModule('/src/game/characters/rookWardrobeCoverage.ts');
  const root = actor(), shirt = root.getObjectByName('body-shirt');
  const left = shirt.skeleton.bones.findIndex(b => b.name === 'upperarm_l');
  const right = shirt.skeleton.bones.findIndex(b => b.name === 'lowerarm_r');
  const original = shirt.geometry;
  const triangles = original.attributes.position.array;
  const skin = [1, left, right].flatMap(i => Array(3).fill([1, i, 0, 0]).flat());
  original.setAttribute('position', new Float32BufferAttribute([...triangles, ...triangles, ...triangles], 3));
  original.setAttribute('skinIndex', new Uint16BufferAttribute(skin, 4));
  original.setAttribute('skinWeight', new Float32BufferAttribute(Array(9).fill([.2, .8, 0, 0]).flat(), 4));
  const dispose = coverRookSkin(root, { slots: { outer: 'dorian-original-03:coat' } }, new Map());
  assert.deepEqual(Array.from(shirt.geometry.index.array), [0, 1, 2]);
  assert.equal(root.getObjectByName('body-visible').visible, true);
  assert.equal(original.index, null);
  dispose(); disposeSources(root); original.dispose();
});

test('a native donor with the ground lift in its bind still preserves wrist skin', async () => {
  const { coverRookSkin } = await vite.ssrLoadModule('/src/game/characters/rookWardrobeCoverage.ts');
  const root = actor(), original = donor('dorian-original-06');
  const cut = original.scene.getObjectByName('original-body');
  const lift = .040159;
  cut.geometry.translate(0, -lift, 0);
  // Same rest pose as the actor, with the placement stored in the inverse bind.
  for (const inverse of cut.skeleton.boneInverses) inverse.multiply(inverse.clone().makeTranslation(0, lift, 0));
  const top = 'dorian-original-06:shirt';
  const release = coverRookSkin(root, { slots: { top } }, new Map([[top, original.scene]]));
  assert.equal(root.getObjectByName('body-visible').visible, true);
  release(); disposeSources(root, original.scene);
});
