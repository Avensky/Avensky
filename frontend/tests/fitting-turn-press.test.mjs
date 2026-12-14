import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';

test('Wardrobe turn buttons step on tap, integrate held time, and release their frame on cancellation', async t => {
  const dom = new JSDOM('<div id="group"><button data-rotation="garage" data-direction="left">Left</button><button data-rotation="character" data-direction="right">Right</button></div>', { pretendToBeVisual: true });
  const { window } = dom;
  const { document } = window;
  let now = 0, nextId = 0;
  t.mock.method(window.performance, 'now', () => now);
  globalThis.window = window;
  globalThis.document = document;
  t.after(() => { delete globalThis.window; delete globalThis.document; });
  const frames = new Map();
  window.requestAnimationFrame = callback => { frames.set(++nextId, callback); return nextId; };
  window.cancelAnimationFrame = id => frames.delete(id);
  function frameAt(time) {
    now = time;
    const pending = [...frames.values()];
    frames.clear();
    pending.forEach(callback => callback(now));
  }
  const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
  try {
    const { bindFittingTurnPress } = await vite.ssrLoadModule('/src/game/characters/fittingTurnPress.ts');
    const { FITTING_TURN_STEP: step, useFittingTurnStore: turns } = await vite.ssrLoadModule('/src/game/characters/fittingControlsStore.ts');
    const group = document.querySelector('#group'), [left, right] = group.querySelectorAll('button');
    const dispose = bindFittingTurnPress(group);
    const captures = new Set();
    left.setPointerCapture = id => captures.add(id);
    left.hasPointerCapture = id => captures.has(id);
    left.releasePointerCapture = id => captures.delete(id);
    const pointer = (type, id = 7) => {
      left.dispatchEvent(new window.PointerEvent(type, { bubbles: true, cancelable: true, button: 0, pointerId: id, isPrimary: true }));
    };
    const key = (type, code, repeat = false) => right.dispatchEvent(new window.KeyboardEvent(type, { bubbles: true, cancelable: true, code, repeat }));

    pointer('pointerdown');
    assert(captures.has(7));
    frameAt(80);
    assert.equal(turns.getState().garageYaw, 0);
    pointer('pointerup');
    left.dispatchEvent(new window.MouseEvent('click', { bubbles: true, detail: 1 }));
    assert.equal(turns.getState().garageYaw, -step, 'one tap plus its browser click is one step');
    assert.equal(captures.size, 0);
    assert.equal(frames.size, 0);

    const hold = tickTimes => {
      turns.setState({ garageYaw: 0 });
      now = 1000;
      pointer('pointerdown');
      tickTimes.forEach(time => frameAt(1000 + time));
      now = 2000;
      pointer('pointerup');
      return turns.getState().garageYaw;
    };
    const slow = hold([250, 520, 850]);
    const fast = hold(Array.from({ length: 100 }, (_, i) => (i + 1) * 10));
    assert.ok(Math.abs(slow + Math.PI / 2) < 1e-12);
    assert.ok(Math.abs(slow - fast) < 1e-12, 'turn distance depends on elapsed time at either frame rate');

    for (const code of ['Enter', 'Space']) {
      const before = turns.getState().characterYaw;
      key('keydown', code);
      frameAt(now + 300);
      key('keydown', code, true);
      frameAt(now + 700);
      key('keyup', code);
      assert.ok(Math.abs(turns.getState().characterYaw - before - Math.PI / 2) < 1e-12);
      assert.equal(frames.size, 0);
    }
    const accessible = turns.getState().characterYaw;
    right.click();
    assert.equal(turns.getState().characterYaw, accessible + step, 'a click from assistive technology still turns one step');
    const before = turns.getState().garageYaw;
    for (const stop of [() => pointer('pointercancel'), () => pointer('lostpointercapture'), () => right.focus(),
      () => window.dispatchEvent(new window.Event('blur')),
      () => { group.setAttribute('inert', ''); frameAt(now + 200); group.removeAttribute('inert'); },
      () => { left.disabled = true; frameAt(now + 200); left.disabled = false; },
      dispose]) {
      pointer('pointerdown');
      assert.equal(frames.size, 1);
      pointer('pointerup', 99);
      assert.equal(frames.size, 1, 'another pointer cannot end the press');
      stop();
      pointer('pointerup');
      assert.equal(frames.size, 0);
      assert.equal(turns.getState().garageYaw, before, 'cancelling never commits a tap');
    }
    right.click();
    assert.equal(turns.getState().characterYaw, accessible + step, 'after disposal the group is inert');
  } finally {
    await vite.close();
    window.close();
  }
});
