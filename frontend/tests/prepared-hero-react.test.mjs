import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { Group } from 'three';
import { act, createElement, StrictMode, useCallback, useLayoutEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { createServer } from 'vite';

test('garage/world leases retain one hero across handoffs and reprepare changed carry rest poses', async () => {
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
      for (const prop of ['none', 'shop-bag']) {
        const selected = { ...choice, prop };
        const serverChoice = hubCharacterChoice({ authoritative: structuredClone(selected), local: selected });
        const look = characterLook(selected);
        assert.equal(look.bag, prop === 'shop-bag');
        assert.equal(preparedHeroKey(look), preparedHeroKey(hubCharacterLook(serverChoice)),
          'real garage and authoritative hub look normalizers agree on carry preparation');
      }
      assert.equal(preparedHeroKey(characterLook(choice)), preparedHeroKey(characterLook({ ...choice, prop: 'none' })),
        'legacy missing props normalize to the same empty-hand preparation');
      assert.notEqual(preparedHeroKey(characterLook(choice)), preparedHeroKey(characterLook({ ...choice, prop: 'shop-bag' })),
        'an equipped bag has its own prepared rest identity');
    }
    const source = new Group();
    const previews = ['none', 'shop-bag'].map(prop => ({ scene: source,
      look: characterLook({ id: 'jules-okafor', outfit: 'race-crew', prop }), garments: [] }));
    const garage = new Group(), world = new Group();
    const receivedRest = {};
    const assertRest = (place, expected, message) => assert.ok(Math.abs(receivedRest[place] - expected) < 1e-12, message);
    let creates = 0, disposed = 0, garageModel, worldModel;
    function Presenter({ place, active, bag }) {
      const preview = previews[bag ? 1 : 0];
      const retained = usePreparedHeroPreview(preview.look, place === 'world');
      const make = useCallback(() => {
        creates++;
        const root = new Group(), hand = new Group(); root.add(hand);
        // prepareVillager captures a different relaxed arm pose while carrying.
        hand.rotation.z = preview.look.bag ? .35 : 0;
        return { root, hand, dispose() { disposed++; } };
      }, [preview.look.bag]);
      const model = usePreparedHero(make, retained ?? preview, true, active);
      useCommittedResource(useCallback(() => ({ dispose() { if (model && place === 'garage') model.root.position.x = 99; } }), [model, place]));
      useLayoutEffect(() => {
        if (!model) return;
        receivedRest[place] = model.hand.rotation.z;
        (place === 'garage' ? garage : world).add(model.root);
        model.root.position.x = place === 'garage' ? 2 : 8;
        model.hand.rotation.z = place === 'garage' ? 1 : -1;
        return () => model.root.removeFromParent();
      }, [model, place]);
      if (place === 'garage') garageModel = model; else worldModel = model;
      return createElement('span', { 'data-place': place }, model ? 'ready' : 'waiting');
    }
    const render = (garageActive, worldActive, bag = false) => act(async () => root.render(createElement(StrictMode, null,
      createElement(Presenter, { key: 'garage', place: 'garage', active: garageActive, bag }),
      createElement(Presenter, { key: 'world', place: 'world', active: worldActive, bag }))));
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
    await render(true, false, true);
    const carrying = garageModel;
    assert.notEqual(carrying, original, 'equipping a bag reruns neutral-pose preparation on the cached actor');
    assert.equal(creates, 2);
    assertRest('garage', .35, 'the new garage owner receives the carrying arm rest pose');
    await render(false, true, true);
    assert.equal(worldModel, carrying, 'garage to hub keeps the same prepared carrying actor');
    assert.equal(creates, 2); assert.equal(disposed, 1);
    assertRest('world', .35, 'hub receives carrying rest after the garage animation stops');
    await render(true, false, true);
    assert.equal(garageModel, carrying); assertRest('garage', .35);
    await render(true, false);
    const empty = garageModel;
    assert.notEqual(empty, carrying, 'discarding the equipped bag restores fresh empty-hand preparation');
    assert.equal(creates, 3); assertRest('garage', 0);
    await render(false, true);
    assert.equal(worldModel, empty); assert.equal(creates, 3); assert.equal(disposed, 2); assertRest('world', 0);
    await act(async () => root.unmount()); clear();
    assert.equal(disposed, 3, 'each prepared variant releases exactly once after its final owner');
  } finally {
    await act(async () => root.unmount()); clear?.(); await vite.close(); dom.window.close();
    for (const [key, descriptor] of previous) if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key];
  }
});
