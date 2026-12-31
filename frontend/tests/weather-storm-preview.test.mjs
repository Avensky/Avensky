import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const html = readFileSync(new URL('../../docs/prototypes/storm-survival.html', import.meta.url), 'utf8');

// Exercise the standalone page through its controls. Record canvas labels for
// the pointer targets. This checks gameplay and wiring, not rendered pixels.
test('both storms support pause, beacon, towing, mail delivery and restart', () => {
  const dom = new JSDOM(html, { runScripts: 'outside-only', pretendToBeVisual: true });
  const { window } = dom;
  const { document } = window;
  const button = action => document.querySelector('[data-act="' + action + '"]');
  const read = id => document.querySelector('[data-id="' + id + '"]').textContent;
  const canvas = document.querySelector('canvas');
  const targets = ['BEACON', 'HOOK UP', 'TOW YARD', 'PICK UP', 'MAIL DROP'];
  const noop = () => {};
  const gradient = () => ({ addColorStop: noop });
  let frame, next, now = 100;
  const context = new Proxy({
    createLinearGradient: gradient, createRadialGradient: gradient,
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    fillText(label, x, y) { if (targets.includes(label)) next = { label, x, y }; },
  }, { get: (obj, key) => obj[key] ?? noop });
  window.HTMLCanvasElement.prototype.getContext = () => context;
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 512, height: 288 });
  canvas.setPointerCapture = noop;
  window.matchMedia = () => ({ matches: true });
  window.requestAnimationFrame = fn => { frame = fn; };
  try {
    window.eval(document.querySelector('script').textContent);
    for (const mode of ['tornado', 'hurricane']) {
      const visited = [];
      button(mode).click();
      button('go').click();
      frame(now += 100);
      button('go').click();
      const paused = read('time');
      for (let i = 0; i < 14; i++) frame(now += 100);
      assert.equal(read('time'), paused);
      assert.equal(button('go').textContent, 'Resume');
      button('go').click();
      for (let i = 0; i < 700 && read('time') !== '2/2'; i++) {
        next = undefined;
        frame(now += 100);
        if (!next || visited.at(-1) === next.label) continue;
        visited.push(next.label);
        canvas.dispatchEvent(new window.MouseEvent('pointerdown', {
          clientX: next.x / 2, clientY: next.y / 2,
        }));
      }
      assert.deepEqual(visited, targets);
      assert.equal(read('time'), '2/2');
      assert.equal(read('title'), 'Road crew assisted');
      button('reset').click();
      assert.equal(button('go').textContent, 'Drive');
      assert.equal(read('condition'), 'Truck 100%');
    }
  } finally {
    window.close();
  }
});
