import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';

test('saved outfits preserve a tuned look through a confirmed save, reconnect, and try-on', async () => {
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/' });
  const previous = new Map();
  const globals = { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true };
  for (const [key, value] of Object.entries(globals)) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }

  let root, vite, client, act;
  try {
    const { createElement, act: reactAct } = await import('react');
    const { createRoot } = await import('react-dom/client');
    act = reactAct;
    root = createRoot(document.querySelector('#root'));
    vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
    const { SavedOutfits } = await vite.ssrLoadModule('/src/game/characters/SavedOutfits.tsx');
    const { useSocialStore } = await vite.ssrLoadModule('/src/store/social/socialStore.ts');
    const { useUIStore: ui } = await vite.ssrLoadModule('/src/store/menus/uiStore.ts');
    const { LOCAL_OUTFITS_KEY } = await vite.ssrLoadModule('/src/game/characters/localOutfits.ts');
    client = await vite.ssrLoadModule('/src/net/socialClient.ts');
    const sent = [], previews = [];
    let ended = 0, worn = 0;
    const connect = () => client.setSocialConnection({ readyState: WebSocket.OPEN, send: value => sent.push(JSON.parse(value)) });
    const equipped = {
      id: 'mara-vega', outfit: 'dockwear', identity: 'female', driver_id: 'brz-female',
      appearance: { hair: 'natural', hair_color: 'original', skin: 'original', headwear: 'hat', color: 'original', personality: 'mechanic' },
    };
    const tuned = {
      ...equipped,
      wardrobeTrial: { set: 'gothic-04', waist: 'over', shirt: 'none' },
      wardrobeEase: 2,
      garments: { skirt: 'gothic-skirt-04', underskirt: 'village-petticoat', bow: 'bowtie-01', socks: 'socks-01' },
      removedClothing: ['bow', 'outer-skirt'],
      appearance: {
        ...equipped.appearance, hair: 'cropped',
        briefs_style: 'boxer-briefs',
        item_colors: { 'gothic-04:corset': { color: '#473652', accent: '#c77baa' } },
      },
    };
    const oldProgression = {
      character: equipped, character_presets: {},
      character_outfits: {
        Night: { id: 'jules-okafor', outfit: 'night-run' },
        'Layer check': { ...tuned, identity: 'nonbinary', driver_id: 'ae86-female', appearance: { ...tuned.appearance, personality: 'racer' },
          garments: { ...tuned.garments, top: 'top-01' }, removedClothing: ['skirt', 'bow'] },
      },
      cosmetics_revision: 2,
    };
    const receive = progression => useSocialStore.getState().receive({
      profile: { id: 'profile', name: 'Driver', progression },
      players: [], teammates: [], requests: [], groups: [], worlds: [], world_invites: [],
      maps: [], limits: { max_active_worlds: 4 }, current_world_id: null,
    });
    const name = 'Harbor practice';
    const confirmed = {
      ...oldProgression, character_outfits: { ...oldProgression.character_outfits, [name]: tuned }, cosmetics_revision: 3,
    };
    await act(async () => {
      ui.getState().setScreen('heroes');
      connect();
      receive(oldProgression);
      root.render(createElement(SavedOutfits, { choice: tuned, equippedChoice: equipped, equipPreview: { disabled: false, onEquip: () => worn++ }, onTryOn: choice => previews.push(choice), onEndPreview: () => ended++ }));
    });
    const button = label => [...document.querySelectorAll('button')].find(node => node.textContent.trim() === label);
    assert(button('Manage outfits'));
    await act(async () => button('Manage outfits').click());
    assert(button('Save outfit').disabled);
    assert.equal(document.querySelector('[aria-label="Try on Night"]'), null);
    const layerCheck = document.querySelector('[aria-label="Try on Layer check"]').getAttribute('aria-description');
    assert.match(layerCheck, /Top 01/);
    assert.match(layerCheck, /Socks 01/);
    assert.doesNotMatch(layerCheck, /Underbust|Gothic Skirt|Bow tie|Wide over/);
    const input = document.querySelector('input');
    const { set } = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value');
    await act(async () => {
      set.call(input, `  ${name}  `);
      input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    });
    assert(!button('Save outfit').disabled);
    const form = document.querySelector('form');
    const submit = () => form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
    await act(async () => {
      ui.getState().setScreen('mode_select');
      submit();
    });
    assert.equal(sent.length, 0, 'a stale form cannot save a profile outfit outside Heroes');
    await act(async () => ui.getState().setScreen('heroes'));
    await act(async () => button('Save outfit').click());
    assert.deepEqual(sent[0], {
      type: 'social_request', request_id: sent[0].request_id, action: 'character_outfit_save', name, character: tuned,
    });
    assert.equal(document.querySelector('[aria-label="Try on Harbor practice"]'), null);

    await act(async () => client.receiveSocialResult({ request_id: sent[0].request_id, ok: true, data: confirmed }));
    await act(async () => receive(oldProgression));
    const harborPractice = document.querySelector('[aria-label="Try on Harbor practice"]').getAttribute('aria-description');
    assert.match(harborPractice, /Underbust.*Village petticoat.*Wide over/);
    assert.doesNotMatch(harborPractice, /Gothic Skirt/, 'the saved outer skirt stays off');
    assert.doesNotMatch(harborPractice, /Bow tie/);
    assert.deepEqual(useSocialStore.getState().view.profile.progression.character, equipped);

    await act(async () => client.setSocialConnection(null));
    assert.match(document.body.textContent, /Connect your profile/);
    assert(document.querySelector('[aria-label="Try on Harbor practice"]'), 'profile cache stays available while disconnected');
    await act(async () => {
      connect();
      receive(confirmed);
    });
    await act(async () => document.querySelector('[aria-label="Try on Harbor practice"]').click());
    assert.deepEqual(previews, [tuned]);
    assert.equal(document.querySelector('[aria-label="Try on Harbor practice"]').getAttribute('aria-pressed'), 'true');
    await act(async () => button('Wear outfit').click());
    assert.equal(worn, 1, 'the explicit wear action commits the current preview');
    assert.equal(sent.length, 1, 'previewing a saved combination sends no equip command');
    assert(button('Update outfit'));
    await act(async () => {
      ui.getState().setOverlay('settings');
      document.querySelector('[aria-label="Delete Harbor practice"]').click();
      button('Copy profile outfit to this device').click();
    });
    assert.equal(sent.length, 1, 'a stale delete cannot change profile outfits while an overlay is open');
    assert.equal(window.localStorage.getItem(LOCAL_OUTFITS_KEY), null, 'a stale copy cannot change device outfits');
    await act(async () => ui.getState().closeOverlay());
    await act(async () => button('Return to equipped').click());
    assert.equal(ended, 1);
    assert.equal(sent.length, 1);
    assert(button('Save outfit').disabled);

    await act(async () => document.querySelector('[aria-label="Try on Harbor practice"]').click());
    await act(async () => document.querySelector('[aria-label="Delete Harbor practice"]').click());
    assert.equal(sent[1].action, 'character_outfit_delete');
    assert.equal(sent[1].name, name);
    assert(document.querySelector('[aria-label="Try on Harbor practice"]'));
    await act(async () => client.receiveSocialResult({
      request_id: sent[1].request_id, ok: true, data: { ...oldProgression, cosmetics_revision: 4 },
    }));
    assert.equal(document.querySelector('[aria-label="Try on Harbor practice"]'), null);
    assert.deepEqual(useSocialStore.getState().view.profile.progression.character, equipped);

    await act(async () => client.setSocialConnection(null));
    await act(async () => button('This device').click());
    await act(async () => {
      set.call(input, 'Offline fit');
      input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    });
    await act(async () => {
      ui.setState({ isModeLoading: true });
      submit();
    });
    assert.equal(window.localStorage.getItem(LOCAL_OUTFITS_KEY), null, 'a stale form cannot save a device outfit while loading');
    await act(async () => ui.setState({ isModeLoading: false }));
    window.localStorage.setItem(LOCAL_OUTFITS_KEY, '{broken');
    await act(async () => button('Save outfit').click());
    assert.match(document.body.textContent, /Saved Offline fit on this device/);
    assert.equal(sent.length, 2, 'local saves send no network request');
    assert.deepEqual(JSON.parse(window.localStorage.getItem(LOCAL_OUTFITS_KEY))['Offline fit'], tuned);
    await act(async () => root.render(null));
    await act(async () => root.render(createElement(SavedOutfits, { choice: equipped, onTryOn: choice => previews.push(choice) })));
    await act(async () => button('This device').click());
    await act(async () => document.querySelector('[aria-label="Try on Offline fit"]').click());
    assert.deepEqual(previews.at(-1), tuned);
    const newName = document.querySelector('input');
    await act(async () => {
      set.call(newName, 'Race night');
      newName.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    });
    assert(!button('Save outfit').disabled);
    // Another tab saved this name before its storage event reached the form.
    const otherCharacter = { id: 'jules-okafor', outfit: 'race-crew' };
    const stored = { 'Offline fit': tuned, 'Race night': otherCharacter };
    window.localStorage.setItem(LOCAL_OUTFITS_KEY, JSON.stringify(stored));
    await act(async () => button('Save outfit').click());
    assert.match(document.querySelector('[role=status]').textContent, /another character's outfit/);
    assert(button('Save outfit').disabled);
    assert.deepEqual(JSON.parse(window.localStorage.getItem(LOCAL_OUTFITS_KEY)), stored);

    await act(async () => button('Profile').click());
    await act(async () => document.querySelector('[aria-label="Try on Layer check"]').click());
    const borrowed = previews.at(-1);
    assert.equal(borrowed.identity, tuned.identity);
    assert.equal(borrowed.driver_id, tuned.driver_id);
    assert.equal(borrowed.appearance.personality, 'mechanic');
    assert.equal(borrowed.garments.top, 'top-01');

    const legacy = { id: equipped.id, outfit: 'shop-crew' };
    await act(async () => {
      window.localStorage.setItem(LOCAL_OUTFITS_KEY, JSON.stringify({ Classic: legacy }));
      window.dispatchEvent(new dom.window.StorageEvent('storage', { key: LOCAL_OUTFITS_KEY }));
      button('This device').click();
    });
    await act(async () => document.querySelector('[aria-label="Try on Classic"]').click());
    assert.equal(previews.at(-1).outfit, legacy.outfit);
    assert.deepEqual(previews.at(-1).appearance, equipped.appearance);
    assert.equal(previews.at(-1).identity, tuned.identity);
    assert.equal(previews.at(-1).driver_id, tuned.driver_id);
  } finally {
    if (root) await act(async () => root.unmount());
    client?.setSocialConnection(null);
    await vite?.close();
    dom.window.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});
