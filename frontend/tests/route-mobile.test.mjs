import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { act, createElement as h } from 'react';
import { createServer } from 'vite';

test('compact route authoring keeps preview, input and undo in the active layer', async t => {
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/', pretendToBeVisual: true });
  const globals = {
    window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement, HTMLInputElement: dom.window.HTMLInputElement,
    HTMLTextAreaElement: dom.window.HTMLTextAreaElement, Element: dom.window.Element,
    Event: dom.window.Event, CustomEvent: dom.window.CustomEvent, localStorage: dom.window.localStorage,
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = new Map(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  dom.window.HTMLElement.prototype.scrollIntoView = () => {};
  dom.window.HTMLElement.prototype.getClientRects = () => [new dom.window.DOMRect(0, 0, 100, 44)];
  let vite, root;
  try {
    const { createRoot } = await import('react-dom/client');
    vite = await createServer({ appType: 'custom', logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false } });
    const load = file => vite.ssrLoadModule('/src/' + file);
    const { ExcavationTools } = await load('worldBuilder/panels/ExcavationTools.tsx');
    const { useLayoutStore: layout } = await load('worldBuilder/state/layoutStore.ts');
    const { useExcavationPreview: previews } = await load('worldBuilder/state/excavationPreview.ts');
    const { useWorldEditorNavigation: navigation } = await load('worldBuilder/state/worldEditorNavigation.ts');
    const { emptyLayout, addPiece } = await load('worldBuilder/document/layoutDocument.ts');
    const { moveWorldFocus } = await load('worldBuilder/state/worldMenuActions.ts');
    root = createRoot(document.getElementById('root'));
    const button = label => document.querySelector(`[role="button"][aria-label="${label}"]`) ??
      [...document.querySelectorAll('[role="button"]')].find(control => control.textContent === label);
    const click = async label => {
      const control = button(label); assert.ok(control, `control exists: ${label}`);
      assert.notEqual(control.getAttribute('aria-disabled'), 'true', `control enabled: ${label}`);
      await act(async () => control.click());
    };
    const selectedStep = () => document.querySelector('.ww-route-steps [aria-pressed="true"]')?.getAttribute('aria-label');
    const field = label => document.querySelector(`[aria-label="${label}"]`);
    const change = async (label, value) => {
      const input = field(label); assert.ok(input, `field exists: ${label}`);
      await act(async () => {
        const prototype = input.tagName === 'TEXTAREA' ? dom.window.HTMLTextAreaElement.prototype : dom.window.HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(prototype, 'value').set.call(input, String(value));
        input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
      });
    };
    const back = async () => {
      const event = new dom.window.Event('avenlab:cancel-authoring', { cancelable: true });
      await act(async () => window.dispatchEvent(event));
      return event.defaultPrevented;
    };
    const reset = async (kind = 'tunnel', flags = {}) => {
      await act(async () => root.render(null));
      let doc = addPiece({ ...emptyLayout('route-test'), title: 'My harbor', base: 'replace', ground: false, repeat: false, ...flags }, 'wall', [90, 0, 90]);
      doc = { ...doc, groups: [{ id: 'district', name: 'Existing district', kind: 'district', parentId: null, objectIds: [doc.objects[0].id] }] };
      await act(async () => {
        layout.setState({ doc, saved: doc, past: [], future: [], placing: null, selected: null, cursor: [0, 0, 0] });
        previews.setState({ preview: null });
        navigation.getState().reset();
        root.render(h(ExcavationTools, { compact: true, initialKind: kind }));
      });
      return doc;
    };

    await t.test('preview is reversible, Apply commits once, and Undo restores metadata and scenery', async () => {
      const before = await reset();
      assert.equal(selectedStep(), 'Route step: route');
      assert.equal(button('Route step: review').getAttribute('aria-disabled'), 'true');
      await click('Choose tunnel');
      assert.equal(selectedStep(), 'Route step: shape');
      assert.equal(document.activeElement, button('Route step: shape'), 'focus follows the new inner step');
      assert.equal(field('Entry X (m)'), null, 'advanced origin is initially hidden');
      await click('Preview collision cut');
      assert.equal(selectedStep(), 'Route step: review');
      assert.equal(layout.getState().doc, before, 'preview cannot change the draft');
      assert.ok(previews.getState().preview.doc.objects.some(object => object.piece === 'excavated-tunnel-roof'));
      await click('Cancel preview');
      assert.equal(previews.getState().preview, null);
      assert.equal(layout.getState().doc, before);
      await click('Preview collision cut');
      const expected = previews.getState().preview.doc;
      const apply = button('Apply excavation');
      await act(async () => { apply.click(); apply.click(); });
      assert.deepEqual(layout.getState().doc, expected);
      assert.equal(layout.getState().past.length, 1, 'repeated activation cannot add a second undo entry');
      assert.equal(document.querySelector('[role="alert"]'), null, 'the second activation is harmless after success');
      assert.deepEqual(layout.getState().doc.groups, before.groups);
      assert.equal(layout.getState().doc.title, 'My harbor');
      assert.equal(previews.getState().preview, null);
      await act(async () => layout.getState().undo());
      assert.deepEqual(layout.getState().doc, before);
    });

    await t.test('compact controls edit via taps and controller; advanced fields have one-level Back', async () => {
      await reset(); await click('Choose road cut');
      await click('Increase Path length (m)');
      assert.equal(field('Path length (m)').value, '30');
      await act(async () => {
        field('Path length (m)').focus();
        moveWorldFocus(document.querySelector('.ww-route'), 'right');
      });
      assert.equal(field('Path length (m)').value, '36');
      await act(async () => layout.setState({ cursor: [10, 2, -5] }));
      await click('Use construction cursor');
      await click('More route options');
      assert.equal(button('More route options').getAttribute('aria-expanded'), 'true');
      assert.equal(field('Entry X (m)').value, '10');
      assert.equal(field('Entry Y (m)').value, '2');
      assert.equal(field('Entry Z (m)').value, '-5');
      assert.equal(await back(), true);
      assert.equal(field('Entry X (m)'), null);
      assert.equal(selectedStep(), 'Route step: shape');
      assert.equal(await back(), true);
      assert.equal(selectedStep(), 'Route step: route');
      assert.equal(await back(), false, 'the outer editor may leave only after the route layer is closed');
    });

    await t.test('new route geometry belongs to the active area in the same undo step', async () => {
      const before = await reset();
      navigation.setState({ scopeId: 'district' });
      await click('Choose road cut'); await click('Preview collision cut');
      const preview = previews.getState().preview;
      const originalIds = new Set(before.objects.map(object => object.id));
      const routeIds = preview.doc.objects.filter(object => !originalIds.has(object.id)).map(object => object.id);
      assert.ok(routeIds.length > 0);
      assert.deepEqual(preview.doc.groups[0].objectIds, [...before.groups[0].objectIds, ...routeIds]);
      assert.deepEqual(layout.getState().doc.groups, before.groups, 'preview cannot mutate saved membership');
      await click('Apply excavation');
      assert.equal(layout.getState().past.length, 1);
      assert.deepEqual(layout.getState().doc.groups, preview.doc.groups);
      await act(async () => layout.getState().undo());
      assert.deepEqual(layout.getState().doc, before, 'one Undo restores both geometry and membership');
    });

    await t.test('invalid geometry and custom paths remain recoverable with a visible error', async () => {
      const before = await reset(); await click('Choose tunnel');
      await change('Clear width (m)', 2);
      await click('Preview collision cut');
      assert.match(document.querySelector('[role="alert"]').textContent, /width from 4 to 48/);
      assert.equal(previews.getState().preview, null);
      assert.equal(layout.getState().doc, before);
      assert.equal(selectedStep(), 'Route step: shape');
      await change('Clear width (m)', 12);
      assert.equal(document.querySelector('[role="alert"]'), null);
      await click('More route options');
      await change('Excavation custom path', 'invalid point');
      await click('Preview collision cut');
      assert.match(document.querySelector('[role="alert"]').textContent, /Each custom path row/);
      await change('Excavation custom path', '0, 0\n0, 24');
      await click('Preview collision cut');
      assert.equal(selectedStep(), 'Route step: review');
      assert.equal(await back(), true);
      assert.equal(previews.getState().preview, null);
      assert.equal(selectedStep(), 'Route step: shape');
    });

    await t.test('stale previews cannot replace a later edit and leaving clears the scene preview', async () => {
      await reset(); await click('Choose tunnel'); await click('Preview collision cut');
      const oldApply = button('Apply excavation');
      await act(async () => {
        layout.getState().commit({ ...layout.getState().doc, title: 'Later edit' });
        oldApply.click();
      });
      assert.equal(layout.getState().doc.title, 'Later edit');
      assert.equal(layout.getState().past.length, 1);
      assert.equal(previews.getState().preview, null);
      assert.equal(button('Apply excavation'), undefined);
      await click('Edit shape'); await click('Preview collision cut');
      assert.ok(previews.getState().preview);
      await act(async () => root.render(null));
      assert.equal(previews.getState().preview, null);
    });

    await t.test('a painted sweep continues into a mirrored hillside tunnel at its exact exit', async () => {
      const before = await reset();
      await click('Choose road cut'); await click('Sweep');
      assert.equal(field('Path length (m)').value, '120');
      assert.ok(document.querySelector('.ww-road-plan svg polyline'));
      await click('Preview collision cut');
      const road = previews.getState().preview;
      assert.equal(layout.getState().doc, before);
      assert.ok(road.doc.objects.some(o => o.piece === 'excavated-road' && o.parts.length === 5));
      await click('Apply excavation');
      assert.deepEqual(layout.getState().doc, road.doc);
      assert.equal(field('Entry heading (degrees)').value, '60');
      await click('Route type'); await click('Choose tunnel'); await click('Hillside S'); await click('Mirror turn');
      assert.equal(field('First turn (degrees)').value, '-60');
      await click('Preview collision cut');
      const tunnel = previews.getState().preview;
      assert.deepEqual(tunnel.points[0], road.points.at(-1));
      const [x,,z] = tunnel.points[0], [u,,v] = tunnel.points[1];
      assert.ok(Math.abs(Math.atan2(u-x, v-z)*180/Math.PI - 60) < 1e-7);
      assert.ok(tunnel.doc.objects.some(o => o.piece === 'excavated-tunnel-roof'));
      await click('Apply excavation');
      assert.deepEqual(layout.getState().doc, tunnel.doc);
      assert.equal(field('Entry heading (degrees)').value, '60');
      await act(async () => layout.getState().undo());
      assert.deepEqual(layout.getState().doc, road.doc);
      await click('Route type'); await click('Choose canal');
      assert.equal(button('Sweep'), undefined);
      assert.equal(field('Path length (m)').value, '24');
    });

    await t.test('scenic descents warn before passing through support ground', async () => {
      await reset('road', { ground: true });
      await click('Choose road cut'); await click('Hairpin');
      await change('Average grade (%)', -4); await click('Preview collision cut');
      assert.match(previews.getState().preview.obstructions[0], /Support ground/);
      await click('Cancel preview'); await change('Average grade (%)', 4); await click('Preview collision cut');
      assert.ok(!previews.getState().preview.obstructions.some(o => o.includes('Support ground')));
    });

    await t.test('canal and trolley choices generate their existing physical pieces and water rules still apply', async () => {
      for (const [kind, expected] of [['canal', 'excavated-water'], ['trolley', 'trolley-rail']]) {
        await reset(kind); await click('Choose ' + kind);
        await click('Preview collision cut');
        assert.ok(previews.getState().preview.doc.objects.some(object => object.piece === expected));
      }
      const before = await reset('canal', { ground: true });
      await click('Choose canal'); await click('Preview collision cut');
      assert.match(document.querySelector('[role="alert"]').textContent, /Support ground off/);
      assert.equal(previews.getState().preview, null);
      assert.equal(layout.getState().doc, before);
    });
  } finally {
    if (root) await act(async () => root.unmount());
    if (vite) await vite.close();
    dom.window.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key];
    }
  }
});
