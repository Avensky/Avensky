import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { Group } from 'three';
import { act, createElement, StrictMode, useCallback, useLayoutEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { createServer } from 'vite';

test('committed garage/world presenters reuse one hero across overlap, cancellation and late controller cleanup', async () => {
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/' });
  const previous = new Map();
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document,
    localStorage: dom.window.localStorage, IS_REACT_ACT_ENVIRONMENT: true })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] }, appType: 'custom', logLevel: 'error' });
  const root = createRoot(document.getElementById('root'));
  let clear;
  try {
    const { usePreparedHero, usePreparedHeroPreview, clearPreparedLocalHero } = await vite.ssrLoadModule('/src/game/characters/usePreparedHero.ts');
    clear = clearPreparedLocalHero;
    const { useCommittedResource } = await vite.ssrLoadModule('/src/game/characters/useCommittedResource.ts');
    const { preparedHeroKey } = await vite.ssrLoadModule('/src/game/characters/preparedHeroLease.ts');
    const { characterLook } = await vite.ssrLoadModule('/src/game/characters/characterCatalog.ts');
    const { hubCharacterChoice, hubCharacterLook } = await vite.ssrLoadModule('/src/game/hub/hubCharacterLook.ts');
    const { useSocialStore } = await vite.ssrLoadModule('/src/store/social/socialStore.ts');
    const profile = { id: 'account', active_character_id: 'career' };
    useSocialStore.setState({ view: { profile }, profileOwner: profile.id, cachedCharacterSlot: profile.active_character_id });
    for (const choice of [{ id: 'mara-vega', outfit: 'dockwear' }, { id: 'jules-okafor', outfit: 'race-crew' }]) {
      const serverChoice = hubCharacterChoice({ authoritative: structuredClone(choice), local: choice });
      assert.equal(preparedHeroKey(characterLook(choice)), preparedHeroKey(hubCharacterLook(serverChoice)),
        'real garage and authoritative hub look normalizers agree on selected identity');
    }
    const look = characterLook({ id: 'mara-vega', outfit: 'dockwear' });
    const source = new Group(), preview = { scene: source, look, garments: [] };
    const garage = new Group(), world = new Group();
    let creates = 0, disposed = 0, garageModel, worldModel;
    function Presenter({ place, active }) {
      const retained = usePreparedHeroPreview(look, place === 'world');
      const make = useCallback(() => { creates++; return { root: new Group(), dispose() { disposed++; } }; }, []);
      const model = usePreparedHero(make, retained ?? preview, true, active);
      useCommittedResource(useCallback(() => ({ dispose() { if (model && place === 'garage') model.root.position.x = 99; } }), [model, place]));
      useLayoutEffect(() => {
        if (!model) return;
        (place === 'garage' ? garage : world).add(model.root);
        model.root.position.x = place === 'garage' ? 2 : 8;
        return () => model.root.removeFromParent();
      }, [model, place]);
      if (place === 'garage') garageModel = model; else worldModel = model;
      return createElement('span', { 'data-place': place }, model ? 'ready' : 'waiting');
    }
    const render = (garageActive, worldActive) => act(async () => root.render(createElement(StrictMode, null,
      createElement(Presenter, { key: 'garage', place: 'garage', active: garageActive }),
      createElement(Presenter, { key: 'world', place: 'world', active: worldActive }))));
    await render(true, false);
    assert.equal(creates, 1); const original = garageModel;
    await render(true, true);
    assert.equal(creates, 1); assert.equal(worldModel, null); assert.equal(original.root.parent, garage);
    await render(true, false);
    assert.equal(original.root.parent, garage, 'canceled admission leaves the displayed garage owner intact');
    await render(true, true);
    await render(false, true);
    assert.equal(creates, 1); assert.equal(worldModel, original); assert.equal(original.root.parent, world);
    assert.equal(original.root.position.x, 8, 'old deferred controller cleanup finishes before the incoming scene pose');
    await act(async () => useSocialStore.setState({ view: null }));
    await act(async () => useSocialStore.setState({ view: { profile } }));
    await render(true, false);
    assert.equal(garageModel, original, 'transport reconnect with the same cached owner/slot retains the hero');
    assert.equal(creates, 1); assert.equal(disposed, 0);
    await act(async () => root.unmount()); clear();
    assert.equal(disposed, 1, 'the cached rig releases exactly once after final owner and explicit account clear');
  } finally {
    await act(async () => root.unmount()); clear?.(); await vite.close(); dom.window.close();
    for (const [key, descriptor] of previous) if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key];
  }
});
