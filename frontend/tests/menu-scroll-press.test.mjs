import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { act, createElement as h } from 'react';
import { createRoot } from 'react-dom/client';
import { createServer } from 'vite';

test('scrollable wardrobe controls distinguish a deliberate tap from a drag', async (t) => {
  const dom = new JSDOM('<div id="root"></div>');
  t.after(() => dom.window.close());
  for (const [key, value] of Object.entries({
    window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true,
  })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => { if (previous) Object.defineProperty(globalThis, key, previous); else delete globalThis[key]; });
  }
  const vite = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error',
  });
  const { GameButton } = await vite.ssrLoadModule('/src/components/GameButton.tsx');
  const { useMenuPressOwner } = await vite.ssrLoadModule('/src/components/menus/useMenuPressOwner.ts');
  const { activeMenuDevice, listenForMenuInput, reportMenuDevice } = await vite.ssrLoadModule('/src/controls/activeMenuDevice.ts');
  const root = createRoot(document.querySelector('#root'));
  let opened = 0, equipped = 0;
  const releaseInput = listenForMenuInput();
  function Gallery() {
    return h('section', { ...useMenuPressOwner('.gallery'), 'data-preserve-touch-layout': true }, h('div', { className: 'gallery' },
      h(GameButton, { id: 'tile', onPress: () => opened++, pressFeedback: true }, h('span', null, 'Laced Bodice')),
      h('button', { onClick: () => equipped++ }, 'Equip'),
      h('details', null, h('summary', null, 'Item information'), 'Material'),
      h('input', { type: 'color' }),
      h('input', { type: 'range' })));
  }
  const pointer = (target, type, clientX = 0, clientY = 0, extra = {}) => target.dispatchEvent(
    new dom.window.PointerEvent(type, { bubbles: true, cancelable: true, pointerType: 'touch',
      pointerId: 1, isPrimary: true, clientX, clientY, ...extra }));
  try {
    await act(async () => root.render(h(Gallery)));
    const gallery = document.querySelector('.gallery'), tile = document.querySelector('#tile');
    const thumb = tile.querySelector('span'), equip = document.querySelector('button');
    const range = document.querySelector('input[type=range]');

    pointer(thumb, 'pointerdown');
    assert.ok(tile.hasAttribute('data-pressing'));
    assert.equal(pointer(thumb, 'pointermove', 0, 12), true, 'native scrolling stays available');
    assert.equal(tile.hasAttribute('data-pressing'), false);
    pointer(thumb, 'pointerup', 0, 12);
    pointer(thumb, 'click');
    pointer(equip, 'click', 0, 12, { detail: 1 });
    assert.equal(opened, 0, 'a short vertical drag never opens item details');
    assert.equal(equipped, 0, 'a delayed touch click cannot activate a different control');

    pointer(tile, 'pointerdown');
    pointer(tile, 'pointermove', 6, 6);
    pointer(tile, 'pointermove');
    pointer(tile, 'pointerup');
    pointer(tile, 'click', 0, 0, { detail: 1 });
    assert.equal(opened, 0, 'changing direction before release does not turn a drag into a tap');

    pointer(equip, 'pointerdown');
    pointer(equip, 'pointerup', 12, 0);
    pointer(equip, 'click', 12, 0, { detail: 1 });
    assert.equal(equipped, 0, 'release coordinates catch missed move events on native buttons');

    pointer(equip, 'pointerdown');
    gallery.dispatchEvent(new dom.window.Event('scroll'));
    pointer(equip, 'pointerup');
    pointer(equip, 'click');
    assert.equal(equipped, 0, 'a moving scroll container cancels an otherwise stationary touch');

    pointer(tile, 'pointerdown');
    pointer(tile, 'pointercancel');
    pointer(tile, 'pointerup');
    pointer(tile, 'click');
    assert.equal(opened, 0, 'a cancelled gesture cannot activate on a stray release or click');

    pointer(thumb, 'pointerdown');
    pointer(tile, 'pointerup', 3, 2);
    pointer(tile, 'click');
    assert.equal(opened, 1, 'a tap with slight fingertip jitter activates once');

    pointer(equip, 'pointerdown');
    pointer(equip, 'pointerup');
    pointer(equip, 'click', 0, 0, { detail: 1 });
    assert.equal(equipped, 1, 'native buttons still activate on a tap');
    for (const selector of ['input[type=color]', 'summary']) {
      const control = document.querySelector(selector);
      pointer(control, 'pointerdown');
      pointer(control, 'pointerup', 0, 12);
      assert.equal(pointer(control, 'click'), false, 'a short drag cannot open a native color picker or disclosure');
      pointer(control, 'pointerdown');
      pointer(control, 'pointerup');
      assert.equal(pointer(control, 'click'), true, 'a tap allows the native default action');
    }
    assert.equal(pointer(range, 'pointerdown'), true);
    assert.equal(pointer(range, 'pointermove', 24), true);
    assert.equal(pointer(range, 'pointerup', 24), true, 'the range input owns its full drag');

    pointer(tile, 'pointerdown', 0, 0, { pointerType: 'mouse' });
    pointer(tile, 'pointerup', 20, 0, { pointerType: 'mouse' });
    pointer(tile, 'click', 20, 0, { pointerType: 'mouse', detail: 1 });
    tile.click();
    tile.dispatchEvent(new dom.window.KeyboardEvent('keydown', { bubbles: true, code: 'Enter', key: 'Enter' }));
    assert.equal(opened, 4, 'mouse, controller click and keyboard still activate');

    t.mock.timers.enable({ apis: ['setTimeout'] });
    reportMenuDevice('keyboard');
    pointer(equip, 'pointerdown');
    assert.equal(activeMenuDevice.getState(), 'keyboard', 'the first touch keeps the existing inspector geometry');
    pointer(equip, 'pointerup');
    t.mock.timers.tick(125);
    assert.equal(activeMenuDevice.getState(), 'keyboard', 'a delayed native click still targets the same button');
    pointer(equip, 'click');
    assert.equal(equipped, 2, 'the first touch after using the keyboard activates Equip');
    t.mock.timers.tick(1);
    assert.equal(activeMenuDevice.getState(), 'touch', 'hints can collapse as soon as the native click has finished');

    reportMenuDevice('controller');
    pointer(equip, 'pointerdown');
    pointer(equip, 'pointercancel');
    assert.equal(activeMenuDevice.getState(), 'touch', 'a cancelled native pan also updates the active device');
    reportMenuDevice('keyboard');
    pointer(range, 'pointerdown');
    pointer(range, 'pointerup');
    t.mock.timers.tick(500);
    assert.equal(activeMenuDevice.getState(), 'touch', 'a gesture without a click eventually releases the hint space');
  } finally {
    releaseInput();
    await act(async () => root.unmount());
    await vite.close();
  }
});
