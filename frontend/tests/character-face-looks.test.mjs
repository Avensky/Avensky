import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { act, createElement } from 'react';
import { Bone, BufferGeometry, Color, Float32BufferAttribute, Group, MeshStandardMaterial, Skeleton, SkinnedMesh } from 'three';
import { createServer } from 'vite';
import { emptyBuild } from '../../packages/dialogue-catalog/progression.mjs';

let vite, addRookFaceShapes, face, catalog, publicHubCharacter, skins, applyVillagerLook;
test.before(async () => {
  vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true }, appType: 'custom', logLevel: 'error' });
  ({ addRookFaceShapes } = await vite.ssrLoadModule('/src/game/characters/rookFaceShapes.ts'));
  face = await vite.ssrLoadModule('/src/game/characters/villagerFace.ts');
  catalog = await vite.ssrLoadModule('/src/game/characters/characterCatalog.ts');
  ({ publicHubCharacter } = await vite.ssrLoadModule('/src/game/hub/hubCharacters.ts'));
  skins = await vite.ssrLoadModule('/src/game/characters/skinPigments.ts');
  ({ applyVillagerLook } = await vite.ssrLoadModule('/src/game/characters/villagerModel.ts'));
});
test.after(async () => { await vite?.close(); });

function nativeSource() {
  // Cheek, jaw, chin, nose followed by protected eye, mouth, scalp and neck.
  const geometry = new BufferGeometry().setAttribute('position', new Float32BufferAttribute([
    .046, 1.636, .12, .043, 1.590, .10, 0, 1.575, .129, .008, 1.634, .155,
    .027, 1.663, .13, .015, 1.608, .14, .05, 1.72, .11, .02, 1.53, .04,
  ], 3)).setIndex([0, 1, 2, 0, 2, 3]);
  geometry.computeVertexNormals();
  geometry.setAttribute('skinIndex', new Float32BufferAttribute(new Float32Array(32), 4));
  geometry.setAttribute('skinWeight', new Float32BufferAttribute(Array.from({ length: 32 }, (_, i) => i % 4 === 0 ? 1 : 0), 4));
  geometry.morphTargetsRelative = true;
  // glTF's targetNames populate the mesh dictionary, not the attribute names.
  geometry.morphAttributes.position = Array.from({ length: 2 }, () => new Float32BufferAttribute(new Float32Array(24), 3));
  geometry.morphAttributes.position[0].setY(4, -.005);
  geometry.morphAttributes.normal = geometry.morphAttributes.position.map(() => new Float32BufferAttribute(new Float32Array(24), 3));
  return geometry;
}

function nativeActor(source) {
  const root = new Group(), bone = new Bone();
  root.userData.avenskyRig = 'rook-dorian-v1';
  root.add(bone);
  const mesh = new SkinnedMesh(source, new MeshStandardMaterial({ name: 'Rook_SkinFace' }));
  mesh.morphTargetDictionary = { eyeBlinkLeft: 0, mouthSmileLeft: 1 };
  mesh.bind(new Skeleton([bone]));
  mesh.morphTargetInfluences[0] = .42;
  root.add(mesh);
  const release = addRookFaceShapes(root);
  return { root, mesh, release };
}

test('native Rook identities preserve authored expressions and seated eyes, lips, scalp and neck', () => {
  const source = nativeSource(), before = [...source.attributes.position.array];
  const actors = [nativeActor(source), nativeActor(source)];
  const [a, b] = actors;
  try {
    assert.equal(a.mesh.geometry, b.mesh.geometry, 'only one derived immutable geometry for both actors');
    assert.notEqual(a.mesh.geometry, source);
    assert.notEqual(a.mesh.morphTargetInfluences, b.mesh.morphTargetInfluences);
    assert.equal(a.mesh.morphTargetDictionary.eyeBlinkLeft, 0);
    assert.equal(a.mesh.morphTargetDictionary.mouthSmileLeft, 1);
    assert.equal(a.mesh.morphTargetInfluences[0], .42, 'pre-existing blink survives preparation');
    assert.deepEqual([...a.mesh.geometry.morphAttributes.position[0].array], [...source.morphAttributes.position[0].array]);
    assert.equal(a.mesh.geometry.morphAttributes.normal.length, a.mesh.geometry.morphAttributes.position.length);
    const model = {
      rookDorian: true, materials: new Map(), pieceMaterials: new Map(), hairDyes: new Map(),
      applyFaceColors() {}, applyBrowStyle() {}, applyFaceLook: face.prepareVillagerFaceLook(a.root),
      faceAccessories: { setGlasses() {}, setColors() {} },
    };
    const setLook = id => applyVillagerLook(model, catalog.characterLook({
      id: 'jules-okafor', outfit: 'night-run', appearance: { ...catalog.characterAppearance(null), face_shape: id },
    }));
    for (const id of ['rook-soft-contour', 'rook-defined-contour']) {
      const index = a.mesh.morphTargetDictionary[id], offsets = a.mesh.geometry.morphAttributes.position[index].array;
      assert.ok(offsets.some(value => Math.abs(value) >= .002), id + ' changes actual vertex positions');
      assert.ok(offsets.every(value => Number.isFinite(value) && Math.abs(value) < .007), 'bounded face-only deformation');
      assert.ok([...offsets.slice(12)].every(value => value === 0), 'protected attachments retain their fit');
      setLook(id);
      assert.equal(a.mesh.morphTargetInfluences[index], 1);
      assert.equal(a.mesh.morphTargetInfluences[0], .42);
      assert.ok(b.mesh.morphTargetInfluences.slice(2).every(value => value === 0));
      assert.equal(a.mesh.morphTargetInfluences.slice(2).reduce((sum, value) => sum + value, 0), 1, 'switching looks does not stack contours');
    }
    setLook('original');
    assert.ok(a.mesh.morphTargetInfluences.slice(2).every(value => value === 0));
    assert.equal(a.mesh.morphTargetInfluences[0], .42);
    assert.deepEqual([...source.attributes.position.array], before);
    assert.equal(source.morphAttributes.position.length, 2, 'source GLB remains untouched');
    assert.equal(face.driverFaceTargets(a.root, 'vesper-defined-contour').length, 0);
  } finally { actors.forEach(actor => actor.release()); }
});

test('native face derived geometry is released by its last owner, never by a preview sibling', () => {
  const source = nativeSource(), a = nativeActor(source), b = nativeActor(source);
  let derivedDisposed = 0, sourceDisposed = 0;
  a.mesh.geometry.addEventListener('dispose', () => derivedDisposed++);
  source.addEventListener('dispose', () => sourceDisposed++);
  a.release(); a.release();
  assert.equal(derivedDisposed, 0);
  b.release(); b.release();
  assert.equal(derivedDisposed, 1);
  assert.equal(sourceDisposed, 0);
});

test('Vesper third look changes the head without moving eye sockets, lips, scalp or a sibling actor', () => {
  const source = new BufferGeometry().setAttribute('position', new Float32BufferAttribute([
    .049, 1.526, .09, .047, 1.487, .07, 0, 1.478, .09, .008, 1.533, .11,
    .0275, 1.5583, .0895, .015, 1.501, .10, .04, 1.63, .09, .02, 1.42, .03,
  ], 3));
  const actors = [true, false].map(animate => {
    const root = new Group(), head = new SkinnedMesh(source, new MeshStandardMaterial({ name: 'MAT_SkinFace' }));
    head.name = 'HEAD_FACE4'; root.add(head);
    return { root, head, release: face.addVillagerFaceShapes(root, true, animate) };
  });
  try {
    const [{ root, head }, sibling] = actors;
    const setLook = face.prepareVillagerFaceLook(root), dict = head.morphTargetDictionary;
    head.morphTargetInfluences[dict.blink] = .7;
    setLook('vesper-defined-contour');
    const offsets = head.geometry.morphAttributes.position[dict['vesper-defined-contour']].array;
    assert.ok(offsets.some(value => Math.abs(value) >= .002));
    assert.ok([...offsets.slice(12)].every(value => value === 0));
    assert.equal(head.morphTargetInfluences[dict.blink], .7);
    assert.equal(head.morphTargetInfluences[dict['vesper-defined-contour']], 1);
    assert.equal(head.morphTargetInfluences[dict['vesper-soft-contour']], 0);
    assert.ok(sibling.head.morphTargetInfluences.every(value => value === 0));
    const previewOffsets = sibling.head.geometry.morphAttributes.position[sibling.head.morphTargetDictionary['vesper-defined-contour']].array;
    assert.deepEqual([...previewOffsets], [...offsets], 'portrait and animated runtime use the same identity');
    setLook('original');
    assert.equal(head.morphTargetInfluences[dict['vesper-defined-contour']], 0);
    assert.equal(head.morphTargetInfluences[dict.blink], .7);
    assert.deepEqual(source.morphAttributes, {});
  } finally { actors.forEach(actor => actor.release()); }
});

test('both genders expose three supported looks that survive public hub validation and reject cross-rig IDs', () => {
  const bodies = [['mara-vega', 'dockwear'], ['jules-okafor', 'night-run']];
  for (const [id, outfit] of bodies) {
    const options = catalog.characterFaceOptions(id);
    assert.equal(options.length, 3);
    assert.equal(options[0].id, 'original');
    for (const option of options) {
      const choice = { id, outfit, appearance: { ...catalog.characterAppearance(null), face_shape: option.id } };
      assert.equal(publicHubCharacter(JSON.parse(JSON.stringify(choice))), true, `${id}: ${option.id}`);
      assert.equal(catalog.characterLook(choice).appearance.face_shape, option.id);
    }
    const wrong = catalog.characterFaceOptions(bodies.find(body => body[0] !== id)[0])[1].id;
    assert.equal(publicHubCharacter({ id, outfit, appearance: { ...catalog.characterAppearance(null), face_shape: wrong } }), false);
  }
});

test('both starter faces can combine lip, lid and cheek colors and remove just the blush', () => {
  const { makeup, eyeshadow, blush } = catalog.CHARACTER_APPEARANCE_OPTIONS;
  for (const [id, outfit] of [['mara-vega', 'dockwear'], ['jules-okafor', 'night-run']]) {
    const face = overrides => catalog.characterLook({ id, outfit, appearance: {
      ...catalog.characterAppearance(null), makeup: 'mocha', eyeshadow: 'champagne', eyeliner: 'azure', ...overrides,
    } });
    const previous = face({});
    assert.equal(previous.blush, undefined);
    assert.equal(previous.lipstick, makeup.find(option => option.id === 'mocha').color);
    assert.equal(previous.eyeshadow, eyeshadow.find(option => option.id === 'champagne').color);
    assert(catalog.characterMakeupOptions(id).some(option => option.id === 'mocha'));
    for (const option of blush) {
      const look = face({ blush: option.id });
      if (option.id === 'none') assert.equal(look.blush, undefined);
      else assert.match(look.blush, /^#[0-9a-f]{6}$/i);
      assert.equal(look.blush, option.color);
      assert.equal(look.lipstick, previous.lipstick);
      assert.equal(look.eyeshadow, previous.eyeshadow);
      assert.equal(look.appearance.eyeliner, 'azure');
    }
    assert.equal(face({ blush: 'unknown' }).blush, undefined);
  }
});

test('fallback male previews disable unsupported Looks without resetting the saved face and react to the accepted body', async () => {
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/', pretendToBeVisual: true });
  const previous = new Map();
  for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'HTMLInputElement', 'Event', 'CustomEvent', 'localStorage', 'sessionStorage']) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, value: key === 'window' ? dom.window : dom.window[key] });
  }
  previous.set('IS_REACT_ACT_ENVIRONMENT', Object.getOwnPropertyDescriptor(globalThis, 'IS_REACT_ACT_ENVIRONMENT'));
  Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', { configurable: true, value: true });
  const visual = await vite.ssrLoadModule('/src/game/characters/rookVisualState.ts');
  const wasNative = visual.rookDorianEnabled('jules-okafor');
  let root;
  try {
    const { createRoot } = await import('react-dom/client');
    const { CharacterCreator } = await vite.ssrLoadModule('/src/game/welcome/CharacterCreator.tsx');
    const choice = { id: 'jules-okafor', outfit: 'night-run', appearance: {
      ...catalog.characterAppearance(null), face_shape: 'rook-defined-contour', skin: 'pearl', eye_color: 'blue',
    } };
    const saved = JSON.stringify(choice), changes = [];
    const noop = () => {};
    const props = {
      step: 'looks', choice, facePreview: choice, onChoice: next => changes.push(next), onStep: noop, onBody: noop,
      style: 'neutral', onStyle: noop, onPreviewStyle: noop, name: 'Rook', onName: noop,
      busy: false, canSubmit: true, submitLabel: 'Create', onBack: noop, onSubmit: noop,
      voiceBody: 'male', voice: 'grounded', suggestedVoice: 'grounded', onVoice: noop, voicePace: 'natural', onVoicePace: noop,
      build: emptyBuild(), onBuild: noop,
    };
    const option = id => document.querySelector(`[data-creator-option="${id}"]`);
    root = createRoot(document.getElementById('root'));
    await act(async () => { visual.commitRookVisual(false); root.render(createElement(CharacterCreator, props)); });
    assert.equal(option('original').getAttribute('aria-disabled'), 'false');
    for (const id of ['rook-soft-contour', 'rook-defined-contour']) {
      assert.equal(option(id).getAttribute('aria-disabled'), 'true');
      await act(async () => { option(id).focus(); option(id).click(); });
    }
    assert.equal(option('rook-defined-contour').getAttribute('aria-pressed'), 'true');
    assert.match(document.querySelector('[role="status"]').textContent, /currently loaded body.*saved Look is kept/s);
    assert.deepEqual(changes, [], 'opening and focusing unavailable choices never silently selects Original');
    assert.equal(JSON.stringify(choice), saved);
    assert.equal(publicHubCharacter(JSON.parse(saved)), true, 'unavailable presentation does not invalidate a saved ID');
    assert.equal(document.querySelector('canvas'), null, 'the controls do not create another live canvas');

    await act(async () => visual.commitRookVisual(true));
    assert.equal(document.querySelector('[role="status"]'), null);
    assert.equal(option('rook-soft-contour').getAttribute('aria-disabled'), 'false');
    assert.equal(option('rook-defined-contour').getAttribute('aria-disabled'), 'false');
    assert.deepEqual(changes, [], 'accepting the native body restores capabilities without rewriting appearance');
    await act(async () => option('rook-soft-contour').click());
    assert.equal(changes.length, 1);
    assert.equal(changes[0].appearance.face_shape, 'rook-soft-contour');
    assert.equal(changes[0].appearance.skin, 'pearl');
    assert.equal(changes[0].appearance.eye_color, 'blue');

    const female = { ...choice, id: 'mara-vega', outfit: 'dockwear', appearance: { ...choice.appearance, face_shape: 'vesper-defined-contour' } };
    await act(async () => { visual.commitRookVisual(false); root.render(createElement(CharacterCreator, { ...props, choice: female, facePreview: female })); });
    for (const id of ['original', 'vesper-soft-contour', 'vesper-defined-contour']) assert.equal(option(id).getAttribute('aria-disabled'), 'false');
    assert.equal(document.querySelector('[role="status"]'), null, 'male fallback never removes female capabilities');
  } finally {
    await act(async () => root?.unmount());
    visual.commitRookVisual(wasNative);
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
    dom.window.close();
  }
});

test('neutral medium and dark pigments remove compounded red while keeping local detail and light complexions', () => {
  const authored = new Color(.9, .8, .7);
  for (const rig of ['rook', 'villager']) {
    let previousLuminance = Infinity;
    for (const id of ['warm', 'umber', 'deep', 'mahogany', 'espresso', 'ebony']) {
      const color = new Color(), detail = authored.clone().multiplyScalar(.5), detailed = new Color();
      assert.equal(skins.applySkinTone(color, id, authored, rig), true);
      skins.applySkinTone(detailed, id, detail, rig);
      assert.deepEqual(detailed, color.clone().multiplyScalar(.5), 'albedo detail is retained rather than flattened');
      const swatch = new Color(catalog.CHARACTER_APPEARANCE_OPTIONS.skin.find(tone => tone.id === id).color);
      assert.ok(color.g / color.r > swatch.g * authored.g / (swatch.r * authored.r), 'green compensation prevents a second red cast');
      const luminance = .2126 * color.r + .7152 * color.g + .0722 * color.b;
      assert.ok(luminance < previousLuminance, 'deep shades must remain meaningfully distinct');
      previousLuminance = luminance;
    }
    for (const id of ['alabaster', 'pearl', 'ivory', 'light-rose', 'light-peach']) {
      const prior = new Color(), current = new Color();
      skins.applyLightSkinTone(prior, id, authored);
      skins.applySkinTone(current, id, authored, rig);
      assert.deepEqual(current, prior, 'approved light choices are unchanged');
    }
    const original = new Color('#123456'), before = original.clone();
    assert.equal(skins.applySkinTone(original, 'original', authored, rig), false);
    assert.deepEqual(original, before);
  }
  assert.deepEqual(authored, new Color(.9, .8, .7));
});

test('Rook opens the resting lids and matching lashes while preserving unilateral and full closure', () => {
  const root = new Group();
  root.userData.avenskyRig = 'rook-dorian-v1';
  const channels = ['eyeWideRight', 'eyeBlinkLeft', 'eyeSquintRight', 'eyeBlinkRight', 'eyeWideLeft', 'eyeSquintLeft', 'eyeLookUpLeft'];
  const parts = ['Rook_SkinFace', 'Rook_Lashes', 'Rook_Iris', 'Rook_Cornea'].map(name => {
    const source = nativeSource();
    source.morphAttributes.position = channels.map((label, channel) => {
      const delta = new Float32BufferAttribute(new Float32Array(24), 3);
      delta.setY(label.endsWith('Left') ? 0 : 1, [.0015, -.005, -.003, -.006, .001, -.002, .0006][channel]);
      return delta;
    });
    source.morphAttributes.normal = source.morphAttributes.position.map(attribute => attribute.clone());
    const mesh = new SkinnedMesh(source, new MeshStandardMaterial({ name }));
    mesh.morphTargetDictionary = Object.fromEntries(channels.map((label, i) => [label, i]));
    root.add(mesh);
    return { mesh, source };
  });
  const release = addRookFaceShapes(root);
  try {
    for (const { mesh, source } of parts) {
      if (['Rook_Iris', 'Rook_Cornea'].includes(mesh.material.name)) {
        assert.strictEqual(mesh.geometry, source, 'eye texture and refraction stay seated on the authored globe');
        continue;
      }
      const dictionary = mesh.morphTargetDictionary;
      const rest = dictionary['rook-neutral-eyelids'];
      assert.equal(mesh.morphTargetInfluences[rest], 1);
      for (const kind of ['position', 'normal']) {
        const previous = source.morphAttributes[kind], next = mesh.geometry.morphAttributes[kind];
        const open = next[rest];
        assert.ok(Math.abs(open.getY(0) - .0008) < 1e-8 && Math.abs(open.getY(1) - .0012) < 1e-8);
        for (const [i, label] of channels.entries()) {
          assert.equal(dictionary[label], i);
          if (label === 'eyeLookUpLeft') {
            assert.deepEqual(next[i].array, previous[i].array, 'gaze keeps its authored displacement');
            continue;
          }
          const side = label.endsWith('Left') ? 0 : 1;
          assert.ok(Math.abs(open.getY(side) + next[i].getY(side) - previous[i].getY(side)) < 1e-8, label);
          assert.equal(next[i].getY(1 - side), 0, 'the other eye keeps its neutral opening during a wink');
        }
      }
      assert.equal(source.morphAttributes.position.length, channels.length, 'the downloaded source is immutable');
    }
  } finally {
    release();
    for (const { mesh, source } of parts) { mesh.material.dispose(); source.dispose(); }
  }
});
