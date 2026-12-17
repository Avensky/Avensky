import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { act, createElement as h, Fragment, useState } from 'react';
import { createServer } from 'vite';

test('accessory browsing preserves the inspection angle while camera presets and Reset still return to the front', async () => {
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/', pretendToBeVisual: true });
  const originals = new Map();
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document,
    navigator: dom.window.navigator, HTMLElement: dom.window.HTMLElement, localStorage: dom.window.localStorage,
    IS_REACT_ACT_ENVIRONMENT: true })) {
    originals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
  let vite, root;
  try {
    const { createRoot } = await import('react-dom/client');
    vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } });
    const { DressingRoom } = await vite.ssrLoadModule('/src/game/characters/DressingRoom.tsx');
    const { FittingZoomRail } = await vite.ssrLoadModule('/src/game/characters/FittingCameraToolbar.tsx');
    const { DEFAULT_CHARACTER } = await vite.ssrLoadModule('/src/game/characters/characterCatalog.ts');
    const { useCharacterPreviewStore: preview, refreshClothingFraming } = await vite.ssrLoadModule('/src/game/characters/characterPreviewStore.ts');
    const { useFittingTurnStore: turns } = await vite.ssrLoadModule('/src/game/characters/fittingControlsStore.ts');
    const { resetInspectionOrbit } = await vite.ssrLoadModule('/src/game/characters/clothingFraming.ts');
    const { useMenuPressOwner } = await vite.ssrLoadModule('/src/components/menus/useMenuPressOwner.ts');
    const navigation = { current: null };
    let shown, equipped = 0;
    function Harness() {
      const [choice, setChoice] = useState(DEFAULT_CHARACTER);
      shown = choice;
      const owner = useMenuPressOwner('.dressing-wardrobe, .dressing-details');
      return h('div', owner, h(Fragment, null,
        h(DressingRoom, { accessories: true, navigation, choice, equippedChoice: DEFAULT_CHARACTER,
          onChange: setChoice, onTryOn: setChoice, onPreviewProp: setChoice,
          itemActions: { onEquip: () => equipped++, onDiscard: () => setChoice(DEFAULT_CHARACTER) } }),
        h(FittingZoomRail, { insideCar: false })));
    }
    const tap = (selector, pointerType = 'mouse') => act(async () => {
      const control = document.querySelector(selector);
      assert(control && !control.closest('[hidden]'), selector);
      for (const type of ['pointerdown', 'pointerup', 'click']) control.dispatchEvent(new window.PointerEvent(type, {
        bubbles: true, cancelable: true, button: 0, pointerId: 1, pointerType, isPrimary: true, detail: type === 'click' ? 1 : 0,
      }));
    });
    root = createRoot(document.querySelector('#root'));
    await act(async () => root.render(h(Harness)));
    turns.setState({ characterYaw: .63, garageYaw: -.4 });
    const orbit = { yaw: 1.1, pitch: -.24 };
    let lastRevision = preview.getState().focusRevision;
    const expectRetained = label => {
      const next = preview.getState();
      assert(next.focusRevision > lastRevision, 'a new item still refreshes its measured framing');
      assert.equal(resetInspectionOrbit(orbit, lastRevision, next), false, label);
      assert.deepEqual(orbit, { yaw: 1.1, pitch: -.24 }, label);
      assert.equal(turns.getState().characterYaw, .63, 'browsing does not turn the actor');
      lastRevision = next.focusRevision;
    };

    await tap('[data-category="props"]');
    assert.equal(preview.getState().camera, 'Hands');
    expectRetained('opening an accessory category keeps the chosen side');
    await tap('[data-wardrobe-item="shop-bag"]', 'touch');
    assert.equal(shown.prop, 'shop-bag');
    assert.equal(preview.getState().selectedPiece, 'bag');
    expectRetained('a touch preview frames the bag without swinging back to the front');
    await act(async () => preview.setState({ zoom: 1.15 }));
    const zoomRevision = preview.getState().focusRevision;
    await act(async () => refreshClothingFraming());
    assert(preview.getState().focusRevision > zoomRevision, 'loaded geometry is remeasured');
    assert.equal(preview.getState().zoom, 1.15, 'a late model refresh keeps the chosen zoom');
    expectRetained('a later model refresh preserves the angle requested by accessory selection');
    await tap('[data-camera-choice="piece:bag"]');
    await act(async () => refreshClothingFraming());
    assert.equal(resetInspectionOrbit(orbit, lastRevision, preview.getState()), true);
    assert.deepEqual(orbit, { yaw: 0, pitch: 0 }, 'an explicit item camera remains authoritative if its model refreshes before the next frame');
    assert.equal(preview.getState().preserveOrbitRevision, null);
    lastRevision = preview.getState().focusRevision;
    orbit.yaw = 1.1; orbit.pitch = -.24;
    assert.equal(equipped, 0, 'preview remains separate from Equip');
    await tap('[data-discard-item-preview]');
    assert.equal(shown.prop, DEFAULT_CHARACTER.prop);
    expectRetained('discarding the prop returns to the list at the same inspection angle');
    await tap('[data-wardrobe-item="shop-bag"]');
    expectRetained('previewing another accessory keeps the same inspection angle');
    await tap('[data-equip-item]');
    assert.equal(equipped, 1);
    expectRetained('equipping the prop retains the inspection angle');
    await tap('[data-wardrobe-item="empty-hands"]');
    assert.equal(preview.getState().camera, 'Hands');
    expectRetained('a regional close-up also keeps the orbit');
    await act(async () => assert.equal(navigation.current.back(), true));
    expectRetained('returning to the accessory list keeps the same inspection angle');

    await tap('[data-camera-choice="Full body"]');
    assert.equal(resetInspectionOrbit(orbit, lastRevision, preview.getState()), true);
    assert.deepEqual(orbit, { yaw: 0, pitch: 0 }, 'an explicit camera preset still resets the inspection orbit');
    lastRevision = preview.getState().focusRevision;
    await act(async () => refreshClothingFraming());
    assert.equal(preview.getState().camera, 'Full body', 'a late accessory cannot take over an explicit camera preset');
    assert.equal(preview.getState().focusRevision, lastRevision, 'a non-item view needs no accessory bounds refresh');
    orbit.yaw = 1.1; orbit.pitch = -.24;
    await act(async () => assert.equal(navigation.current.back(), true));
    await tap('[data-category="props"]');
    expectRetained('a later accessory visit retains the newly chosen angle');
    await tap('[data-wardrobe-item="shop-bag"]');
    expectRetained('a new item inspection owns its own preservation request');
    await tap('[aria-label="Reset view"]');
    await act(async () => refreshClothingFraming());
    assert.equal(resetInspectionOrbit(orbit, lastRevision, preview.getState()), true);
    assert.deepEqual(orbit, { yaw: 0, pitch: 0 }, 'Reset remains authoritative after an accessory selection and late model refresh');
    assert.equal(preview.getState().preserveOrbitRevision, null, 'a model refresh cannot revive the superseded accessory request');

    orbit.yaw = .7;
    const requested = { focusRevision: 20, preserveOrbitRevision: 20 };
    assert.equal(resetInspectionOrbit(orbit, null, requested), true, 'a new scene cannot inherit a pending inspection request');
    orbit.yaw = .7;
    assert.equal(resetInspectionOrbit(orbit, 20, requested), true, 'a camera change cannot reuse an already-consumed request');
    orbit.yaw = .7;
    assert.equal(resetInspectionOrbit(orbit, 19, null), true, 'vehicle and cockpit contexts keep their normal reset behavior');
  } finally {
    if (root) await act(async () => root.unmount());
    await vite?.close();
    dom.window.close();
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});
