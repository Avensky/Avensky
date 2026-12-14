import test from 'node:test';
import { colorChannel, openApparelCategory, selectColorChannel } from './fixtures/apparel-navigation.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';
import { act, createElement as h, useState } from 'react';
import { MeshStandardMaterial, Spherical, Vector3 } from 'three';

test('corset palettes save independent colors and the Laced Bodice finish', async () => {
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/', pretendToBeVisual: true });
  const original = new Map();
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document,
    navigator: dom.window.navigator, IS_REACT_ACT_ENVIRONMENT: true })) {
    original.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  let vite, root;
  try {
    const { createRoot } = await import('react-dom/client');
    vite = await createServer({ define: {
      __STANDALONE_CORSET_LODS__: JSON.stringify({
        'gothic-laced-bodice': { garage: true, mobile: true }, 'gothic-high-collar': { garage: true, mobile: true },
        'gothic-underbust-vest': { garage: true, mobile: true },
      }),
      __BUNDLED_WARDROBE_LODS__: JSON.stringify({ 'gothic-03': { garage: true, mobile: true } }),
    }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
    const { ClothingColorToolbar } = await vite.ssrLoadModule('/src/game/characters/ClothingColorToolbar.tsx');
    const { DEFAULT_CHARACTER, characterLook } = await vite.ssrLoadModule('/src/game/characters/characterCatalog.ts');
    const { WARDROBE_CORSETS } = await vite.ssrLoadModule('/src/game/characters/wardrobe.ts');
    const { getCorsetDyeProfile, applyCorsetDye } = await vite.ssrLoadModule('/src/game/characters/corsetDye.ts');
    const { readLocalOutfits, writeLocalOutfit } = await vite.ssrLoadModule('/src/game/characters/localOutfits.ts');
    for (const set of WARDROBE_CORSETS) {
      const look = characterLook({ ...DEFAULT_CHARACTER, wardrobeTrial: { set: set.id, waist: 'over', shirt: 'none' } });
      const profile = getCorsetDyeProfile(look);
      const fields = (profile?.themeGroups ?? []).map(group => group.key).filter(key => key !== 'color' && key !== 'accent');
      if (profile?.finishes) fields.push('finish');
      assert.deepEqual(new Set(fields), new Set(set.extraDyeFields), `${set.name} controls match the profile save fields`);
    }
    function Palette({ set, waist, saved = false, name = 'Laced Bodice' }) {
      const selection = { set, waist, shirt: 'none' };
      const [choice, change] = useState(saved
        ? { ...DEFAULT_CHARACTER, wardrobe: selection }
        : { ...DEFAULT_CHARACTER, wardrobeTrial: selection });
      return h(ClothingColorToolbar, { choice, piece: 'corset', onChange: next => {
        change(next);
        writeLocalOutfit(name, next);
      } });
    }
    const pick = async selector => act(async () => {
      const button = document.querySelector(selector);
      assert(button, selector);
      button.click();
    });
    root = createRoot(document.querySelector('#root'));
    await act(async () => root.render(h(Palette, { key: 'over', set: 'gothic-01', waist: 'over' })));
    const chooseSwatch = async (group, color) => {
      await selectColorChannel(group);
      await pick(`[aria-label="${group} color: ${color}"]`);
    };
    await selectColorChannel('Finish');
    const finish = () => [...document.querySelectorAll('[aria-label="Fabric finish"] button')];
    assert.deepEqual(finish().map(button => button.textContent), ['Original', 'Matte', 'Satin', 'Glossy']);
    await act(async () => finish().at(-1).click());
    for (const group of ['Fabric', 'Trim', 'Laces', 'Eyelets', 'Zipper']) {
      await chooseSwatch(group, 'White');
    }
    assert.deepEqual(readLocalOutfits()['Laced Bodice'].appearance.item_colors['gothic-01:corset'], {
      finish: 'glossy', color: '#ffffff', panel: '#ffffff', laces: '#ffffff', hardware: '#ffffff', closure: '#ffffff',
    });
    await selectColorChannel('Finish');
    assert.equal(finish().at(-1).getAttribute('aria-pressed'), 'true');
    await pick('[aria-label="Reset piece appearance"]');
    assert.equal(finish()[0].getAttribute('aria-pressed'), 'true');
    assert.equal(readLocalOutfits()['Laced Bodice'].appearance.item_colors, undefined);

    await act(async () => root.render(h(Palette, { key: 'tucked', set: 'gothic-01', waist: 'tucked' })));
    await selectColorChannel('Finish');
    assert.equal(finish().length, 4);
    assert(!colorChannel('Zipper'), 'Tucked hides its covered zipper');
    await act(async () => root.render(h(Palette, { key: 'sweetheart-over', name: 'Sweetheart', set: 'gothic-02', waist: 'over' })));
    assert.equal(colorChannel('Finish'), undefined, 'the Sweetheart has no Laced Bodice finish controls');
    const swatches = [
      ['Fabric', 'Crimson', 'fabric', '#ad444d'], ['Front laces', 'Forest', 'laces', '#5f8962'],
      ['Hip laces', 'Navy', 'accent', '#4b79a4'], ['Eyelets', 'Ink', 'hardware', '#262630'],
      ['Front fasteners', 'White', 'closure', '#ffffff'],
    ];
    for (const [group, color] of swatches) await chooseSwatch(group, color);
    const dye = readLocalOutfits().Sweetheart.appearance.item_colors['gothic-02:corset'];
    assert.deepEqual(dye, { color: '#ad444d', laces: '#5f8962', panel: '#4b79a4', hardware: '#262630', closure: '#ffffff' });
    for (const [, , slot, hex] of swatches) {
      const source = new MeshStandardMaterial({ color: '#706c73' });
      source.userData = { authoredSweetheartDye: true, color_slot: slot };
      const material = source.clone();
      assert.equal(applyCorsetDye(source, material, { ...dye, accent: '#ccbbaa' }, undefined, undefined), true);
      assert.equal(material.color.getHexString(), hex.slice(1));
      if (slot !== 'fabric') {
        applyCorsetDye(source, material, { accent: '#ccbbaa' }, undefined, undefined);
        assert.equal(material.color.getHexString(), 'ccbbaa', 'saved accents retain their previous tint');
      }
      source.dispose();
      material.dispose();
    }
    await act(async () => root.render(h(Palette, { key: 'sweetheart-tucked', name: 'Sweetheart', set: 'gothic-02', waist: 'tucked', saved: true })));
    assert(!colorChannel('Hip laces'), 'the tucked fit hides the hip laces');
    await chooseSwatch('Front fasteners', 'Forest');
    assert.deepEqual(readLocalOutfits().Sweetheart.appearance.item_colors['gothic-02:corset'], { closure: '#5f8962' });

    for (const { name, set, waist, groups, values } of [
      { name: 'Ruffled', set: 'gothic-03', waist: 'over',
        groups: [['Fabric', 'Crimson'], ['Ruffles', 'Forest'], ['Ribbon', 'Navy']],
        values: { color: '#ad444d', panel: '#5f8962', laces: '#4b79a4' } },
      { name: 'High Collar', set: 'gothic-05', waist: 'tucked',
        groups: [['Main', 'Crimson'], ['Inset', 'Forest'], ['Laces', 'Navy'], ['Trim', 'Ink'], ['Metal', 'White']],
        values: { color: '#ad444d', panel: '#5f8962', laces: '#4b79a4', lining: '#262630', hardware: '#ffffff' } },
    ]) {
      await act(async () => root.render(h(Palette, { key: set, name, set, waist, saved: true })));
      for (const [group, color] of groups) await chooseSwatch(group, color);
      assert.deepEqual(readLocalOutfits()[name].appearance.item_colors[`${set}:corset`], values);
      for (const [group, color] of groups) {
        await selectColorChannel(group);
        assert.equal(document.querySelector(`[aria-label="${group} color: ${color}"]`).getAttribute('aria-pressed'), 'true');
      }
      await pick('[aria-label="Reset piece colors"]');
      assert.equal(readLocalOutfits()[name].appearance.item_colors, undefined);
    }
  } finally {
    if (root) await act(async () => root.unmount());
    await vite?.close();
    dom.window.close();
    for (const [key, descriptor] of original) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});

test('the fitting camera orbits a close-up without changing its target or crossing the floor', async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error',
    optimizeDeps: { noDiscovery: true, include: [] } });
  try {
    const { orbitFittingCamera } = await vite.ssrLoadModule('/src/game/characters/clothingFraming.ts');
    const sphere = new Spherical(), target = new Vector3(.2, .92, -.15);
    const position = target.clone().add(new Vector3(0, 0, 3.6));
    const distance = position.distanceTo(target);
    orbitFittingCamera(position, target, Math.PI, 0, sphere);
    assert(position.z < target.z, 'a horizontal drag can reach the back view');
    assert(Math.abs(position.distanceTo(target) - distance) < 1e-8);
    const rear = position.clone();
    position.set(.2, .92, 3.45);
    orbitFittingCamera(position, target, -5 * Math.PI, 0, sphere);
    assert(position.distanceTo(rear) < 1e-8, 'the inspection angle repeats after multiple turns');
    position.set(.2, .92, 3.45);
    orbitFittingCamera(position, target, 0, -4, sphere);
    assert(position.y > target.y + .99 * distance, 'a high angle can look down on the subject');
    position.set(.2, .92, 3.45);
    const applied = orbitFittingCamera(position, target, .7, 10, sphere);
    assert(position.y >= .30 - 1e-8, 'a large vertical drag stops above the floor');
    assert(Math.abs(position.distanceTo(target) - distance) < 1e-8);
    position.set(.2, .92, 3.45);
    orbitFittingCamera(position, target, .7, applied - .1, sphere);
    assert(position.y > .30, 'a small reverse drag leaves the tilt limit immediately');
    assert.deepEqual(target.toArray(), [.2, .92, -.15]);
  } finally { await vite.close(); }
});

test('dressing room lists whole outfits and keeps corsets in their own category', async () => {
  const inventory = JSON.parse(await readFile(new URL('../../packages/wardrobe-catalog/character-garments.json', import.meta.url), 'utf8'));
  const imports = inventory.filter(item => !item.retired && !item.outfit);
  const missingImport = 'bowtie-13';
  const missingOutfit = 'medieval-03';
  const fitted = JSON.parse(await readFile(new URL('../../packages/wardrobe-catalog/fitted-garments.json', import.meta.url), 'utf8'));
  const swimwear = JSON.parse(await readFile(new URL('../../packages/wardrobe-catalog/swimwear-exports.json', import.meta.url), 'utf8'));
  const mixedLayers = swimwear.filter(item => ['vesper-swim-11-top', 'vesper-swim-15-bottom'].includes(item.id));
  const installed = [...inventory, ...fitted, ...mixedLayers].filter(item => item.id !== missingImport && item.id !== missingOutfit);
  const revisedImport = 'gothic-skirt-02';
  const dom = new JSDOM('<div id="root" data-controller-rows></div>', { url: 'http://localhost/', pretendToBeVisual: true });
  const original = new Map();
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement, Event: dom.window.Event, localStorage: dom.window.localStorage, IS_REACT_ACT_ENVIRONMENT: true })) {
    original.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  let vite, root;
  try {
    const { createRoot } = await import('react-dom/client');
    vite = await createServer({ define: {
      __ROOK_DORIAN_ENABLED__: "false",
      __VILLAGER_MODEL_URL__: JSON.stringify("/models/characters/villagers/villager-female/villager-female.garage.glb"),
      __FITTED_HAIR_IDS__: JSON.stringify(['Village_Braid_01', 'Space_Buns']),
      __DRESSING_ROOM_IMPORTED_IDS__: JSON.stringify(installed.map(item => item.id)),
      __DRESSING_ROOM_MOBILE_IDS__: JSON.stringify(installed.filter(item => item.mobileUrl).map(item => item.id)),
      __DRESSING_ROOM_REVISION_IDS__: JSON.stringify([revisedImport]),
      __STANDALONE_CORSET_LODS__: JSON.stringify({ 'gothic-04': { garage: true, mobile: true }, 'gothic-05': { garage: true, mobile: true } }),
      __WARDROBE_SET_IDS__: JSON.stringify(['gothic-01', 'gothic-03', 'gothic-04', 'gothic-05']),
    }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error',
      optimizeDeps: { noDiscovery: true, include: [] } });
    const { DressingRoom } = await vite.ssrLoadModule('/src/game/characters/DressingRoom.tsx');
    const { CHARACTERS, DEFAULT_CHARACTER, ROOK_ID, characterLook } = await vite.ssrLoadModule('/src/game/characters/characterCatalog.ts');
    const { useCharacterPreviewStore: preview } = await vite.ssrLoadModule('/src/game/characters/characterPreviewStore.ts');
    const { navigateFormRows } = await vite.ssrLoadModule('/src/game/social/formRows.ts');
    const { wornClothing } = await vite.ssrLoadModule('/src/game/characters/clothingPieces.ts');
    const changes = [], trials = [];
    const navigation = { current: null };
    let selectSection;
    function Harness({ initial }) {
      const [choice, setChoice] = useState(initial);
      const [section, setSection] = useState('apparel');
      selectSection = setSection;
      return h(DressingRoom, {
        key: section, accessories: section === 'accessories', navigation, choice, equippedChoice: initial, onDiscardPreview: choice !== initial ? () => setChoice(initial) : undefined,
        onChange: next => { changes.push(next); setChoice(next); },
        onTryOn: next => { trials.push(next); setChoice(next); },
      });
    }
    const find = selector => document.querySelector(selector);
    const back = () => act(async () => assert.equal(navigation.current.back(), true));
    const click = async selector => {
      if (find(selector)?.closest('.dressing-wardrobe[hidden]')) await back();
      await act(async () => {
        const button = find(selector);
        assert(button && !button.closest('[hidden]'), selector);
        button.click();
      });
    };
    const open = (category, layer, collection) => openApparelCategory(category, { back, click, showSection: section => act(async () => selectSection(section)) }, layer, collection);
    root = createRoot(find('#root'));
    preview.setState({ camera: 'Hands', zoom: 1.2 });
    await act(async () => root.render(h(Harness, { initial: DEFAULT_CHARACTER })));
    assert.deepEqual([...document.querySelectorAll('[data-apparel-entry]')].map(tile => tile.dataset.apparelEntry),
      ['outfits', 'underwear', 'inner', 'middle', 'outer', 'overwear']);
    assert.equal(find('[data-wardrobe-group], input[type=search], [data-wardrobe-back]'), null);
    const cameraRail = find('.dressing-camera-shortcuts');
    const views = [...cameraRail.querySelectorAll('[data-camera-choice]')];
    const expectedViews = ['Full body', 'Face', 'Hands', ...wornClothing(DEFAULT_CHARACTER).map(piece => 'piece:' + piece)];
    const viewIds = views.map(button => button.dataset.cameraChoice);
    assert.deepEqual([...viewIds].sort(), [...expectedViews].sort(), 'each worn piece and character shot has exactly one shortcut');
    assert.deepEqual(viewIds.slice(0, 3), ['Full body', 'Face', 'Hands']);
    assert(views.every(button => !button.closest('[hidden]')), 'camera and worn-item views are directly available');
    assert(find('[data-wearable-quick-select="corset"]'));
    assert(!find('[data-wearable-quick-select="bra"]'));
    assert.equal(find('[data-category=colors]'), null, 'presets live in the color toolbar');
    assert.equal(find('.dressing-room-title'), null, 'the camera rail has no permanent nameplate');
    assert.equal(find('.dressing-catalog').hidden, true);
    assert.equal(find('.dressing-catalog [data-wardrobe-item]'), null, 'entering the fitting room mounts only visible wardrobe controls');
    assert.equal(find('.dressing-details').hidden, true);
    assert.equal(find('.dressing-catalog').parentElement, find('.dressing-categories').parentElement, 'catalog and categories share one inspector');
    assert.equal(preview.getState().camera, 'Hands', 'entering the wardrobe and browsing groups preserves the current character shot');
    const assertPiece = piece => {
      assert.equal(preview.getState().camera, 'Selected item');
      assert.equal(preview.getState().selectedPiece, piece);
    };
    await click('[data-camera-choice="Full body"]');
    assert.equal(find('[data-inspected]').dataset.wardrobeItem, 'dockwear', 'reselecting the active camera reveals the worn outfit');
    await click('[data-camera-choice="Face"]');
    assert.equal(preview.getState().camera, 'Face');
    assert.equal(find('.dressing-details').hidden, true, 'Apparel can frame the face without opening an accessory');
    await act(async () => selectSection('accessories'));
    await click('[data-camera-choice="Face"]');
    assert.equal(find('[data-inspected]').dataset.wardrobeItem, 'village-bonnet');
    await click('[data-camera-choice="Hands"]');
    assert.equal(preview.getState().camera, 'Hands');
    assert.equal(find('.dressing-details').hidden, true, 'an empty camera region never inspects an unrelated garment');
    assert.equal(trials.length + changes.length, 0);
    await open('outfits', undefined, 'Gowns');
    assert.equal(preview.getState().camera, 'Full body');
    assert.equal(find('.dressing-categories').hidden, true);
    assert.equal(find('.dressing-catalog .apparel-page-title').textContent, 'Gowns');
    assert.equal(find('[data-remove-outfit]').textContent, 'Remove outfit');
    assert.equal(find('[data-wardrobe-item=shop-crew]'), null);
    assert.equal(find('[aria-label="Gothic collection"]'), null);
    assert.equal(find('[data-wardrobe-item^=gothic-]'), null);
    for (const item of imports.filter(item => item.category !== 'outfits')) {
      assert(!find(`[data-wardrobe-item="${item.id}"]`), `${item.id} stays in its own category`);
    }
    assert.equal(find(`[data-wardrobe-item=${missingOutfit}]`).getAttribute("aria-description"), "Pack not installed");
    await click(`[data-wardrobe-item=${missingOutfit}]`);
    assert.equal(find('.dressing-details').hidden, false, 'unavailable cards can still be inspected');
    assert.equal(find('[data-apparel-open-color]'), null, 'an unavailable garment cannot dye the previously worn item');
    const itemInfo = find('.dressing-details details');
    assert.equal(itemInfo.open, false);
    await click('.dressing-details details summary');
    assert.equal(itemInfo.open, true);
    assert.equal(itemInfo.querySelector('dd').textContent, 'Not listed');
    assert.equal(find('.fit-review-toggle'), null);
    assert.equal(changes.length, 0, 'inspecting a missing pack never equips it');
    await back();
    assert.equal(document.activeElement.dataset.wardrobeItem, missingOutfit);
    await back();
    assert.equal(find('.dressing-catalog [data-wardrobe-item]'), null, 'returning to categories releases the previous item list');
    assert.equal(find('.dressing-details').hidden, true);
    assert.equal(document.activeElement.dataset.collection, 'Gowns');
    assert.deepEqual([...document.querySelectorAll('[data-collection]')].map(tile => tile.dataset.collection).sort(), ['Dresses', 'Gowns', 'Sleepwear', 'Sport', 'Travelwear']);
    await open('outfits', undefined, 'Sport');
    await click('[data-wardrobe-item=court-doubles]');
    const tennis = changes.pop();
    assert.deepEqual(tennis.garments, { dress: 'local-tennis-dress', shoes: 'local-wave-wedges' });
    assert.equal(tennis.outfit, 'dockwear');
    assert.equal(find('.dressing-details h2').textContent, 'Court Doubles');
    assert(find('[data-apparel-open-color]'));
    await click('[data-camera-choice="Full body"]');
    assert.equal(find('.dressing-details h2').textContent, 'Court Doubles');
    await back();
    await back();
    assert.equal(document.activeElement.dataset.collection, 'Sport');
    await open('outfits', undefined, 'Dresses');
    await click('[data-wardrobe-item=dockwear]');
    assert.equal(find('.dressing-details h2').textContent, 'Midnight Harbor Dress');
    assert.equal(characterLook(changes.pop()).fabric, '#223451');
    await back();
    const revision = preview.getState().focusRevision;
    await open('outfits', undefined, 'Dresses');
    assert(preview.getState().focusRevision > revision, 'reopening a category restores its close-up');

    assert(find('[aria-label="Clear Dresses"]').disabled, 'the default outfit has nothing to reset');
    await open('trousers', 'outer');
    const trousers = fitted.filter(item => item.slot === 'pants');
    assert.equal(trousers.length, 5);
    for (const item of trousers) {
      await click(`[data-wardrobe-item="${item.id}"]`);
      assert.equal(trials.pop().garments.pants, item.id);
      assertPiece('pants');
      await back();
    }
    const found = new Set();
    const paths = new Map();
    for (const item of imports) {
      const layer = item.piece === 'armor' ? 'outer' : {
        dress: 'outer', top: 'middle', skirt: 'outer', hat: 'overwear', socks: 'inner',
        bow: 'overwear', bracer: 'overwear', harness: 'overwear',
      }[item.slot];
      const key = layer + '/' + item.category;
      if (!paths.has(key)) paths.set(key, []);
      paths.get(key).push(item);
    }
    for (const [path, garments] of paths) {
      const [layer, category] = path.split('/');
      await open(category, layer);
      for (const item of garments) {
        if (category === 'headwear') await open(category, layer, item.section);
        if (category === 'bottoms') await open(category, layer, item.section === 'Gothic skirts' ? item.section : 'Classic skirts');
        const card = find(`[data-wardrobe-item="${item.id}"]`);
        assert(card, `${item.id} is listed in ${category}`);
        assert.equal(card.querySelector('.dressing-item-name').textContent, item.label);
        assert.equal(card.hasAttribute('data-unavailable'), item.id === missingImport);
        assert.equal(card.dataset.alphaStatus, undefined);
        assert.equal(card.querySelector('.dressing-item-copy').textContent.trim(), item.label);
        assert.equal(card.getAttribute('aria-disabled'), 'false', 'unavailable items remain inspectable');
        found.add(item.id);
      }
    }
    assert.equal(found.size, imports.length, 'all separate garments remain discoverable');
    await open('footwear', 'inner');
    assert.equal(find('.dressing-filter'), null);
    await open('bottoms', 'inner');
    assert(find('[data-wardrobe-item=village-petticoat]'));
    await open('corsets');
    assert(find('[data-wardrobe-item=gothic-05]'));
    for (const [category, piece] of [['footwear', 'shoes'], ['headwear', 'hat']]) {
      await open(category);
      assertPiece(piece);
    }
    await open('footwear', 'inner');
    assert(find('[data-wardrobe-item=socks-01]'));
    assert.equal(find('[data-wardrobe-item=remove-shoes]'), null);
    await open('tops');
    assert(find('[data-wardrobe-item=top-01]'));
    assert.equal(find('[data-wardrobe-item=socks-01]'), null);
    await open('bottoms', 'outer', 'Gothic skirts');
    assert.equal(find('[data-wardrobe-item=gothic-skirt-02] .dressing-item-copy').textContent.trim(), 'Thorn Rose');
    assert.equal(find('[data-wardrobe-item=skirt-01]'), null);
    for (const [category, expected] of [
      ['harnesses', imports.filter(item => item.slot === 'harness').map(item => item.id)],
      ['bracers', ['bracer-01']], ['belts', ['village-belt']],
    ]) {
      await open(category);
      assert.deepEqual([...document.querySelectorAll('.dressing-item')].map(button => button.dataset.wardrobeItem), expected);
    }
    await open('headwear');
    const styles = [...document.querySelectorAll('[data-collection]')];
    assert.deepEqual(styles.map(tile => tile.dataset.collection).sort(), ['Beanies', 'Bonnets', 'Medieval hoods', 'Visors']);
    assert(styles.every(tile => tile.querySelector('.wardrobe-thumbnail')), 'each headwear style has a garment preview');
    await click('[data-collection="Beanies"]');
    assert.deepEqual([...document.querySelectorAll('.dressing-item')].map(button => button.dataset.wardrobeItem), ['hat-02']);
    await back();
    assert.equal(document.activeElement.dataset.collection, 'Beanies');
    await back();
    assert.equal(document.activeElement.dataset.category, 'headwear');
    await open('underwear');
    assert.deepEqual([...document.querySelectorAll('[data-wardrobe-item]')].map(button => button.dataset.wardrobeItem),
      ['underwear-bra', 'underwear-briefs', ...mixedLayers.map(item => item.id)]);
    assert.equal(find('[data-wardrobe-item=vesper-swim-12-top]'), null, 'a missing fit has no tile');
    await click('[data-wardrobe-item=vesper-swim-11-top]');
    assert.equal(trials.at(-1).garments.bra, 'vesper-swim-11-top');
    await click('[data-wardrobe-item=vesper-swim-15-bottom]');
    assert.deepEqual(trials.at(-1).garments, { pants: 'pants-05', bra: 'vesper-swim-11-top', briefs: 'vesper-swim-15-bottom' });
    await click('[data-apparel-open-color]');
    await selectColorChannel('Fabric');
    await click('[aria-label="Fabric color: White"]');
    assert.deepEqual(changes.at(-1).appearance.item_colors, { 'vesper-swim-15-bottom:briefs': { color: '#ffffff' } });
    await back();
    await click('.dressing-details [data-discard-outfit-preview]');
    assert.equal(find('[data-wardrobe-item=vesper-swim-15-bottom]').getAttribute('aria-pressed'), 'false');
    trials.length = changes.length = 0;
    assert.equal(changes.length + trials.length, 0, 'category and camera changes preserve the outfit');
    assert(find('[aria-label="Clear Underwear"]').disabled);
    assert(find('[data-wardrobe-item=underwear-bra] .wardrobe-thumbnail'));
    assert(find('[data-wardrobe-item=underwear-briefs] .wardrobe-thumbnail'));
    await click('[data-wardrobe-item=underwear-bra]');
    assertPiece('bra');
    assert.equal(trials.length, 0, 'inspecting a covered base layer preserves the outfit');
    assert.equal(find('[data-apparel-open-color]').title, 'Bra colors');
    await click('[data-wardrobe-remove=top]');
    assert.deepEqual(trials.at(-1).removedClothing, ['top', 'corset']);
    assert(find('[data-wardrobe-remove=top]').disabled);
    assert.equal(find('[data-wardrobe-item=underwear-briefs]').getAttribute('aria-pressed'), 'false');
    await click('[data-wardrobe-remove=bottom]');
    assertPiece('briefs');
    assert.deepEqual(trials.at(-1).removedClothing, ['top', 'corset', 'skirt']);
    assert.equal(find('[data-apparel-open-color]').title, 'Briefs colors');
    const briefsStyles = '[aria-label="Briefs style"] button';
    assert.equal(find(`${briefsStyles}:first-child`).getAttribute('aria-pressed'), 'true');
    await click(`${briefsStyles}:last-child`);
    assert.equal(trials.at(-1).appearance.briefs_style, 'boxer-briefs');
    assert.equal(find(`${briefsStyles}:last-child`).getAttribute('aria-pressed'), 'true');
    await click('[data-apparel-open-color]');
    await selectColorChannel('Main');
    await click('[aria-label="Main color: White"]');
    assert.deepEqual(changes.at(-1).appearance.item_colors, { 'underwear:briefs': { color: '#ffffff' } });
    assert.equal(changes.at(-1).appearance.briefs_style, 'boxer-briefs', 'boxer briefs share the base layer dye controls');
    await back();
    assert.equal(document.activeElement, find('[data-apparel-open-color]'));
    await click(`${briefsStyles}:first-child`);
    assert.equal(trials.at(-1).appearance.briefs_style, undefined, 'switching back restores the legacy default');
    await click('[aria-label="Clear Underwear"]');
    assert.equal(trials.at(-1).removedClothing, undefined);
    assert.equal(trials.at(-1).outfit, DEFAULT_CHARACTER.outfit);
    assert.deepEqual(trials.at(-1).appearance.item_colors, changes.at(-1).appearance.item_colors);
    trials.length = changes.length = 0;

    await open('footwear', 'inner');
    assert.deepEqual(new Set([...document.querySelectorAll('[data-wardrobe-item]')].map(button => button.dataset.wardrobeItem)),
      new Set(['remove-socks', ...imports.filter(item => item.piece === 'socks').map(item => item.id)]));
    await open('bows');
    assert.equal(find('input[type=search]'), null);
    assert(find('[data-wardrobe-item=bowtie-14]'));
    for (const [category, id, piece] of [['tops', 'top-01', 'shirt'], ['bottoms', 'gothic-skirt-04', 'skirt'],
      ['footwear', 'socks-01', 'socks'], ['bows', 'bowtie-14', 'bow']]) {
      await open(category, piece === 'socks' ? 'inner' : undefined, category === 'bottoms' ? 'Gothic skirts' : undefined);
      if (category === 'bottoms') assert.match(find('[aria-label="Gothic skirts"] [data-wardrobe-item=gothic-skirt-04]').textContent, /Nightshade/);
      await click(`[data-wardrobe-item=${id}]`);
      assertPiece(piece);
      assert.equal(find(`[data-wardrobe-item=${id}]`).getAttribute('aria-pressed'), 'true');
      assert.equal(find('.dressing-details dd').textContent, '0 credits');
    }
    assert.deepEqual(trials.at(-1).garments, { top: 'top-01', skirt: 'gothic-skirt-04', socks: 'socks-01', bow: 'bowtie-14' });
    const trialCount = trials.length;
    await act(async () => selectSection('apparel'));
    await click('[data-wearable-quick-select=shirt]');
    assert(find('[data-wardrobe-item=top-01]'), 'camera shortcuts reveal a worn development item in its catalog');
    assert.equal(find('[data-inspected]').dataset.wardrobeItem, 'top-01', 'the shortcut opens the exact fitted top');
    await act(async () => selectSection('accessories'));
    await click('[data-wearable-quick-select=bow]');
    assert.equal(find('[data-inspected]').dataset.wardrobeItem, 'bowtie-14');
    assert.equal(trials.length, trialCount, 'inspecting a worn item does not re-equip it');
    await click('[aria-label="Clear Bow ties"]');
    assert.deepEqual(trials.at(-1).garments, { top: 'top-01', skirt: 'gothic-skirt-04', socks: 'socks-01' }, 'removing a bow leaves the other trial pieces in place');
    assert.equal(changes.length, 0, 'trial pieces use the session preview callback');
    await open('bottoms', 'outer', 'Gothic skirts');
    assert.equal(find('[data-clear-section]'), null);
    await click('[data-wardrobe-item=remove-skirt]');
    assert.deepEqual(trials.at(-1).garments, { top: 'top-01', skirt: 'gothic-skirt-04', socks: 'socks-01' });
    assert.deepEqual(trials.at(-1).removedClothing, ['skirt']);
    assert.equal(find('[data-wearable-quick-select=skirt]'), null);
    await click('[data-restore-equipped]');
    assert.equal(find('[data-restore-equipped]').disabled, true);
    assert(find('[data-wearable-quick-select=skirt]'));
    assert.equal(find('[data-wearable-quick-select=socks]'), null, 'discard restores the whole equipped look');

    await open('outfits', undefined, 'Dresses');
    assert.equal(document.activeElement.dataset.wardrobeItem, 'dockwear', 'keyboard activation moves into the catalog');
    const first = find('[aria-label="Dresses"] [data-wardrobe-item]');
    first.focus();
    const memory = new WeakMap();
    const outfitTiles = first.parentElement.querySelectorAll('[data-wardrobe-item]');
    assert.equal(first.parentElement.dataset.controllerColumns, '2');
    navigateFormRows(find('#root'), first, 'right', memory);
    assert.equal(document.activeElement, outfitTiles[1] ?? first, 'right moves within the two-column outfit grid');
    await open('outfits', undefined, 'Gowns');
    await click('[data-wardrobe-item=medieval-05]');
    assert.equal(changes.at(-1).outfit, 'medieval-05');
    assert.equal(changes.at(-1).garments, undefined, 'a whole outfit clears try-on pieces');
    assert.equal(preview.getState().camera, 'Full body');
    const outfitColors = '[data-detail-page=color]';
    const existingDyes = changes.at(-1).appearance.item_colors;
    await click('[data-apparel-open-color]');
    for (const label of ['Gown fabric', 'Inset panels', 'Hood and cuffs', 'Bodice laces']) {
      await selectColorChannel(label);
      await click(`${outfitColors} [aria-label="${label} color: White"]`);
    }
    assert.deepEqual(changes.at(-1).appearance.item_colors, {
      ...existingDyes,
      'medieval-05:dress': { color: '#ffffff', accent: '#ffffff' },
      'medieval-05:skirt': { color: '#ffffff' },
      'medieval-05:hat': { color: '#ffffff' },
    }, 'the full-body color control targets the gown and keeps all four dyes');
    await click(`${outfitColors} [aria-label="Reset piece colors"]`);
    assert.deepEqual(changes.at(-1).appearance.item_colors, existingDyes);
    await back();
    await click('[data-apparel-open-color]');
    await selectColorChannel('Bodice laces');
    await click('[aria-label="Bodice laces color: Crimson"]');
    await selectColorChannel('Themes');
    await click('[aria-label="Gothic Pink"]');
    const dye = () => changes.at(-1).appearance.item_colors;
    assert.deepEqual(dye()['medieval-05:dress'], { accent: '#ad444d', color: '#101015' });
    assert.equal(dye()['medieval-05:skirt'].color, '#ff2d95');
    await click('[aria-label="Gothic Pink"]');
    assert.deepEqual(dye()['medieval-05:dress'], { accent: '#ad444d', color: '#ff2d95' });
    assert.equal(dye()['medieval-05:hat'].color, '#101015');
    await click('[aria-label="Gothic Pink"]');
    assert.equal(dye()['medieval-05:hat'].color, '#ff2d95');
    await click('[aria-label="Reset piece colors"]');
    await back();
    const beltDefaults = [
      ['medieval-06', '#8b735a'],
      ['medieval-04', '#84707b'],
      ['medieval-07', '#846b62'],
      ['medieval-08', '#887364'],
    ];
    const selectedDyes = { ...existingDyes };
    for (const [outfit, original] of beltDefaults) {
      await open("outfits", undefined, outfit === "medieval-04" ? "Dresses" : "Travelwear");
      await click(`[data-wardrobe-item=${outfit}]`);
      await click('[data-apparel-open-color]');
      await selectColorChannel('Utility belt');
      assert.equal(find('[aria-label="Custom utility belt color"]').value, original);
      await click(`${outfitColors} [aria-label="Utility belt color: White"]`);
      selectedDyes[`${outfit}:belt`] = { color: '#ffffff' };
      assert.deepEqual(changes.at(-1).appearance.item_colors ?? {}, selectedDyes);
      await back();
    }
    for (const [outfit, original] of beltDefaults) {
      await open("outfits", undefined, outfit === "medieval-04" ? "Dresses" : "Travelwear");
      await click(`[data-wardrobe-item=${outfit}]`);
      await click('[data-apparel-open-color]');
      await selectColorChannel('Utility belt');
      assert.equal(find('[aria-label="Custom utility belt color"]').value, '#ffffff');
      await click(`${outfitColors} [aria-label="Reset utility belt color"]`);
      delete selectedDyes[`${outfit}:belt`];
      assert.deepEqual(changes.at(-1).appearance.item_colors ?? {}, selectedDyes);
      assert.equal(find('[aria-label="Custom utility belt color"]').value, original);
      await back();
    }
    await click('[aria-label="Clear Travelwear"]');
    assert.equal(changes.at(-1).outfit, DEFAULT_CHARACTER.outfit);
    await open("outfits", undefined, "Gowns");
    await click(`[data-wardrobe-item=${missingOutfit}]`);
    assert.equal(changes.at(-1).outfit, DEFAULT_CHARACTER.outfit, 'missing outfits leave the current selection in place.');
    await open('outfits', undefined, 'Sleepwear');
    const nightgown = '[aria-label="Sleepwear"] [data-wardrobe-item=linen-nightgown]';
    assert(find(nightgown).querySelector('.wardrobe-thumbnail'), 'the outfit has a static character preview');
    assert.equal(find(nightgown).querySelector('canvas'), null, 'outfit tiles never mount a live 3D renderer');
    await click(nightgown);
    const sleepwear = changes.at(-1);
    assert.equal(sleepwear.outfit, 'linen-nightgown');
    assert.equal(sleepwear.garments, undefined, 'sleepwear uses the persisted complete-outfit selection');
    assert.equal(sleepwear.removedClothing, undefined, 'bare feet are part of the outfit itself');
    assert.deepEqual(characterLook(sleepwear).garments, { dress: 'linen-nightgown' });
    assert.deepEqual(characterLook(sleepwear).removedClothing, ['hat', 'shoes']);
    assert.equal(preview.getState().camera, 'Full body');
    assert(find('[data-dressing-piece=dress]'));
    assert.equal(find('[data-dressing-piece=shoes]'), null);
    await open('underwear');
    await click('[data-wardrobe-remove=top]');
    assert.deepEqual(trials.at(-1).removedClothing, ['dress', 'top', 'corset']);
    assert.equal(characterLook(trials.at(-1)).garments, undefined);
    assert.deepEqual(characterLook(trials.at(-1)).outfitRemovals, ['hat', 'shoes'], 'previewing the bra retains the barefoot outfit settings');
    await click('[aria-label="Bra style"] button:last-child');
    assert.equal(trials.at(-1).appearance.bra_style, 'push-up');
    assert.equal(trials.at(-1).bra, true);
    assert.equal(find('[aria-label="Bra style"] button:last-child').getAttribute('aria-pressed'), 'true');
    await click('[aria-label="Clear Underwear"]');
    assert.equal(trials.at(-1).outfit, sleepwear.outfit);
    assert.equal(trials.at(-1).removedClothing, undefined);
    assert.deepEqual(characterLook(trials.at(-1)).garments, { dress: 'linen-nightgown' });
    await open('outfits', 'outer');
    await click('[aria-label="Medieval kaftans"] [data-wardrobe-item=medieval-kaftan-01]');
    const sleeveToggle = '[data-wardrobe-remove=sleeves]';
    const detailSleeveToggle = `.dressing-details ${sleeveToggle}`;
    assert.equal(find(detailSleeveToggle).textContent.trim(), 'Remove sleeves');
    await click(detailSleeveToggle);
    assert.deepEqual(trials.at(-1).removedClothing, ['sleeves']);
    assert.deepEqual(characterLook(trials.at(-1)).garments, { dress: 'medieval-kaftan-01' });
    assert.equal(find(detailSleeveToggle).textContent.trim(), 'Restore sleeves');
    await open('underwear');
    assert.equal(find(sleeveToggle).textContent.trim(), 'Restore sleeves');
    await click(sleeveToggle);
    assert.equal(trials.at(-1).removedClothing, undefined);
    await open('corsets');
    await click('.dressing-catalog [data-wardrobe-remove=sleeves]');
    assert.deepEqual(trials.at(-1).removedClothing, ['sleeves']);
    assert.equal(trials.at(-1).garments.dress, 'medieval-kaftan-01', 'corset-section sleeve controls preserve the equipped dress');
    await open('tops');
    assert.equal(find('.dressing-catalog [data-wardrobe-remove=sleeves]').textContent.trim(), 'Restore sleeves');
    await click('.dressing-catalog [data-wardrobe-remove=sleeves]');
    assert.equal(trials.at(-1).removedClothing, undefined);
    await open('outfits', undefined, 'Travelwear');
    await click('[aria-label="Travelwear"] [data-wardrobe-item=medieval-07]');
    assert.equal(changes.at(-1).outfit, 'medieval-07');
    assert.deepEqual(characterLook(changes.at(-1)).removedClothing, ['hat']);

    await open('bottoms', 'outer', 'Gothic skirts');
    await click('[data-wardrobe-item=gothic-skirt-04]');
    await open('corsets');
    await click('[data-wardrobe-item=gothic-05]');
    assert.equal(trials.at(-1).wardrobeTrial.set, 'gothic-05');
    await open('tops', 'outer');
    await click('[aria-label="Armor"] [data-wardrobe-item=armor-01]');
    assert.equal(trials.at(-1).wardrobeTrial, undefined);
    assert.deepEqual(trials.at(-1).garments, { skirt: 'gothic-skirt-04', top: 'armor-01' });
    assertPiece('armor');
    await open('headwear', undefined, 'Medieval hoods');
    await click('[aria-label="Medieval hoods"] [data-wardrobe-item=hood-02]');
    await open('bracers');
    await click('[aria-label="Bracers"] [data-wardrobe-item=bracer-01]');
    assert.deepEqual(trials.at(-1).garments, { skirt: 'gothic-skirt-04', top: 'armor-01', hat: 'hood-02', bracer: 'bracer-01' });
    const bracerToggle = '[aria-label="Bracers"] [data-wardrobe-item=remove-bracer]';
    assert.match(find(bracerToggle).textContent, /Remove bracer/);
    await click(bracerToggle);
    assert.deepEqual(trials.at(-1).removedClothing, ['bracer']);
    assert.equal(trials.at(-1).garments.bracer, 'bracer-01');
    assert.equal(characterLook(trials.at(-1)).garments.bracer, undefined);
    assert.equal(characterLook(trials.at(-1)).garments.top, 'armor-01');
    assert.match(find(bracerToggle).textContent, /Restore bracer/);
    await click(bracerToggle);
    assert.equal(characterLook(trials.at(-1)).garments.bracer, 'bracer-01');
    await open('corsets');
    await click('[data-wardrobe-item=gothic-05]');
    assert.equal(trials.at(-1).garments.top, undefined);
    assert.equal(trials.at(-1).garments.bracer, 'bracer-01');

    assertPiece('corset');
    const lastZoom = preview.getState().zoom;
    await act(async () => root.unmount()); root = null;
    assertPiece('corset');
    assert.equal(preview.getState().zoom, lastZoom, 'leaving keeps the current shot for the next transition');

    root = createRoot(find('#root'));
    await act(async () => root.render(h(Harness, { initial: DEFAULT_CHARACTER })));
    await open('corsets');
    await click('.dressing-catalog [data-wardrobe-remove=sleeves]');
    assert(!find('[data-wearable-quick-select=sleeves]'));
    assert(find('[data-wearable-quick-select=corset]'), 'removing stock sleeves keeps the bodice');
    await open('tops');
    await click('.dressing-catalog [data-wardrobe-remove=sleeves]');
    assert(find('[data-wearable-quick-select=sleeves]'), 'Tops can restore the same sleeves');
    await open('bottoms', 'inner');
    await click('[data-wardrobe-item=village-petticoat]');
    await open('bottoms', 'outer', 'Classic skirts');
    await click('[data-wardrobe-item=village-skirt]');
    await click('[data-remove-try-on]');
    assert(!find('[data-wearable-quick-select=skirt]'));
    assert(!find('[data-wearable-quick-select=underskirt]'));
    assert(find('[data-wearable-quick-select=briefs]'));
    await click('[data-restore-equipped]');
    assert(find('[data-wearable-quick-select=skirt]') && find('[data-wearable-quick-select=underskirt]'));
    await click('[data-wardrobe-item=skirt-01]');
    await click('[data-remove-try-on]');
    assert(find('[data-wearable-quick-select=briefs]') && !find('[data-wearable-quick-select=underskirt]'));
    assert.equal(trials.at(-1).garments.skirt, 'skirt-01', 'Restore skirt remembers the imported skirt');
    await open('bottoms', 'inner');
    await click('[data-wardrobe-item=village-petticoat]');
    assert(!find('[data-wearable-quick-select=skirt]') && !find('[data-wearable-quick-select=belt]'));
    assert(find('[data-wearable-quick-select=underskirt]'), 'the petticoat can be worn on its own');
    await open('bottoms', 'outer', 'Gothic skirts');
    await click('[data-restore-equipped]');
    assert(find('[data-wearable-quick-select=skirt]'), 'restoring brings back the equipped skirt');
    const legacy = characterLook({ ...DEFAULT_CHARACTER, garments: { skirt: 'skirt-03' }, removedClothing: ['village-skirt'] });
    assert.equal(legacy.garments.skirt, 'skirt-03', 'a saved Village-only removal leaves the imported skirt on');
    await open('tops');
    await click('[data-wardrobe-item=top-02]');
    assert.equal(find('.dressing-catalog [data-wardrobe-remove=sleeves]'), null, 'a top without removable sleeves has no ineffective sleeve action');
    await click('[data-remove-try-on]');
    assert(find('[data-wearable-quick-select=bra]') && !find('[data-wearable-quick-select=corset]'));
    await click('[data-wardrobe-item=remove-top]');
    assert(find('[data-wearable-quick-select=shirt]') && !find('[data-wearable-quick-select=bra]'));
    await open('corsets');
    await click('[data-wardrobe-item=gothic-04]');
    await click('[data-remove-try-on]');
    assert(find('[data-wearable-quick-select=bra]') && !find('[data-wearable-quick-select=corset]'));
    await open('outfits', undefined, 'Dresses');
    await click('[data-wardrobe-item=dockwear]');
    await open('tops');
    await click('[data-wardrobe-item=village-sleeves]');
    assert.equal(find('.dressing-details [data-wardrobe-remove=sleeves]').textContent.trim(), 'Remove sleeves');
    await click('[data-remove-try-on]');
    assert.deepEqual(trials.at(-1).removedClothing, ['sleeves']);
    assert(!find('[data-wearable-quick-select=sleeves]'));
    assert(find('[data-wearable-quick-select=corset]'));
    await click('[data-wardrobe-item=village-sleeves]');
    assert.equal(trials.at(-1).garments.sleeves, 'village-sleeves');
    await open('outfits', undefined, 'Dresses');
    await click('[data-remove-outfit]');
    assert.deepEqual([...document.querySelectorAll('[data-wearable-quick-select]')].map(node => node.dataset.wearableQuickSelect).sort(), ['bra', 'briefs']);
    await click('[data-wardrobe-item=dockwear]');
    await open('outfits', undefined, 'Sleepwear');
    await click('[data-wardrobe-item=linen-nightgown]');
    await click('[data-remove-try-on]');
    assert(!find('[data-wearable-quick-select=dress]'));
    assert(!find('[data-wearable-quick-select=sleeves]'));
    await open('outfits', undefined, 'Dresses');
    await click('[data-wardrobe-item=dockwear]');
    await open('underwear');
    await click('[data-wardrobe-remove=top]');
    assertPiece('bra');
    assert(find('[data-wearable-quick-select="bra"]'));
    await click('[data-wardrobe-remove=bottom]');
    assertPiece('briefs');
    assert(find('[data-wearable-quick-select="briefs"]'));
    await click('[data-wearable-quick-select="bra"]');
    assertPiece('bra');
    assert.equal(find('.dressing-details h2').textContent, 'Bra');
    await open('outfits', undefined, 'Dresses');
    await click('[data-wardrobe-item=dockwear]');
    const braToggle = '[data-wardrobe-toggle=bra]';
    const braCard = '[data-wardrobe-item=underwear-bra]';
    const wearingBra = () => find(braCard).getAttribute('aria-pressed') === 'true';
    await open('underwear');
    await click(braCard);
    assert(find(braToggle).disabled, 'the bundled bodice blocks the bra');
    await click('[data-wardrobe-remove=top]');
    assert(wearingBra());
    await click(braToggle);
    assert(!wearingBra(), 'removing the bra does not restore the removed tops');
    assert.deepEqual(trials.at(-1).removedClothing, ['top', 'corset']);
    await click(braToggle);
    await open('corsets');
    await click('[data-wardrobe-item=gothic-04]');
    assert.equal(trials.at(-1).bra, undefined, 'choosing the vest removes the bra');
    await open('underwear');
    await click(braCard);
    assert(!wearingBra() && !find(braToggle).disabled, 'the Underbust Vest allows an optional bra');
    await click(braToggle);
    assert(wearingBra());
    assert.equal(characterLook(trials.at(-1)).corset.set, 'gothic-04', 'the bra does not remove the vest');
    await open('corsets');
    await click('[data-wardrobe-item=gothic-04]');
    assert.equal(trials.at(-1).bra, true, 'inspecting the same vest retains the bra layering choice');
    await open('tops');
    await click('[data-wardrobe-item=top-02]');
    assert.equal(trials.at(-1).bra, undefined, 'choosing a top removes the bra');
    await open('underwear');
    await click(braCard);
    assert(!wearingBra() && find(braToggle).disabled, 'the selected top blocks the bra');
    await act(async () => root.unmount()); root = null;

    const bonnetChoice = { ...DEFAULT_CHARACTER, garments: { hat: 'hat-02' }, removedClothing: ['hat', 'bonnet-bow'],
      appearance: { ...DEFAULT_CHARACTER.appearance, hair: 'Village_Braid_01', item_colors: { 'hat-02:hat': { color: '#123456' } } } };
    const bonnetSaved = structuredClone(bonnetChoice);
    root = createRoot(find('#root'));
    await act(async () => root.render(h(Harness, { initial: bonnetChoice })));
    const beforeBonnet = changes.length + trials.length;
    await open('headwear', undefined, 'Bonnets');
    assert.equal(find('[data-wardrobe-item="village-bonnet"]').getAttribute('aria-pressed'), 'true');
    assert.equal(find('[data-wardrobe-item="remove-hat"]'), null, 'Classic has no bonnet-removal card');
    assert(find('[data-wardrobe-item="remove-bonnet-bow"]'), 'the bonnet bow remains an independent choice');
    await click('[data-wardrobe-item="village-bonnet"]');
    assert.match(find('.dressing-details').textContent, /Included with Classic Braid/);
    assert.equal(find('[data-remove-try-on]'), null, 'the included bonnet has no detail-page removal action');
    assert(find('[data-apparel-open-color]'), 'the included bonnet can still be dyed');
    assert.equal(changes.length + trials.length, beforeBonnet, 'inspecting the included bonnet preserves the raw saved choice');
    await click('[data-apparel-open-color]');
    await selectColorChannel('Main');
    await click('[aria-label="Main color: White"]');
    assert.equal(changes.at(-1).appearance.item_colors['village-bonnet:hat'].color, '#ffffff');
    assert.deepEqual(changes.at(-1).appearance.item_colors['hat-02:hat'], bonnetChoice.appearance.item_colors['hat-02:hat']);
    assert.deepEqual(changes.at(-1).garments, bonnetChoice.garments);
    assert.deepEqual(changes.at(-1).removedClothing, bonnetChoice.removedClothing);
    for (const [collection, id] of [['Beanies', 'hat-02'], ['Visors', 'hat-01'], ['Medieval hoods', 'hood-02']]) {
      await open('headwear', undefined, collection);
      const count = changes.length + trials.length;
      const card = `[data-wardrobe-item="${id}"]`;
      assert.equal(find(card).getAttribute('aria-description'), 'Classic Braid includes its bonnet');
      assert.equal(find(card).getAttribute('aria-pressed'), 'false');
      await click(card);
      assert.equal(changes.length + trials.length, count, 'inspecting incompatible headwear cannot replace the bonnet');
      assert.equal(find('[data-apparel-open-color]'), null, 'an incompatible hat cannot change the included bonnet dye');
      assert.equal(find('[data-remove-try-on]'), null);
      assert.equal(find('[data-wardrobe-item="remove-hat"]'), null);
    }
    assert.deepEqual(bonnetChoice, bonnetSaved);
    const bonnetNightgown = characterLook({ ...bonnetChoice, outfit: 'linen-nightgown' });
    assert.equal(bonnetNightgown.garments.dress, 'linen-nightgown');
    assert.deepEqual(bonnetNightgown.outfitRemovals, ['shoes'], 'barefoot sleepwear keeps its shoe removal while Classic keeps the bonnet');
    const normalNightgown = characterLook({ ...bonnetChoice, outfit: 'linen-nightgown', appearance: { hair: 'natural' } });
    assert.deepEqual(normalNightgown.outfitRemovals, ['hat', 'shoes']);
    await act(async () => root.render(h(Harness, { key: 'natural-headwear', initial: {
      ...bonnetChoice, appearance: { ...bonnetChoice.appearance, hair: 'natural' },
    } })));
    await open('headwear', undefined, 'Beanies');
    assert.equal(find('[data-wardrobe-item="hat-02"]').getAttribute('aria-description'), null, 'switching away restores normal headwear controls');
    assert(find('[data-wardrobe-item="remove-hat"]'), 'the saved headwear removal remains restorable with another hairstyle');
    const normalTrials = trials.length;
    await click('[data-wardrobe-item="hat-02"]');
    assert.equal(trials.length, normalTrials + 1);
    assert.equal(characterLook(trials.at(-1)).garments.hat, 'hat-02');
    await act(async () => root.unmount()); root = null;

    const rook = CHARACTERS.find(character => character.id === ROOK_ID);
    // This fixture exercises the legacy glove-bearing actor with the native pack absent.
    const legacyOutfit = 'night-run';
    root = createRoot(find('#root'));
    await act(async () => root.render(h(Harness, { initial: { id: rook.id, outfit: legacyOutfit } })));
    await open('outfits');
    assert.equal(preview.getState().camera, 'Full body');
    await click(`[data-wardrobe-item="${legacyOutfit}"]`);
    await click('[data-camera-choice=Hands]');
    assert.equal(preview.getState().camera, 'Hands');
    assert.equal(find('[data-inspected]').dataset.wardrobeItem, legacyOutfit, 'outfit gloves resolve to Rook’s equipped outfit');
    await click('[data-dressing-piece=pants]');
    assertPiece('pants');
  } finally {
    if (root) await act(async () => root.unmount());
    await vite?.close(); dom.window.close();
    for (const [key, descriptor] of original) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key];
    }
  }
});
