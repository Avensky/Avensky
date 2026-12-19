import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { act, createElement as h, Profiler } from 'react';
import { createRoot } from 'react-dom/client';
import { createServer } from 'vite';

test('the local draft meter follows live packets and clean passes announce exactly once', async () => {
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost', pretendToBeVisual: true });
  const previous = new Map();
  const { window } = dom;
  for (const [key, value] of Object.entries({
    window, document: window.document, localStorage: window.localStorage,
    HTMLElement: window.HTMLElement, IS_REACT_ACT_ENVIRONMENT: true,
  })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, writable: true, configurable: true });
  }
  const root = createRoot(document.getElementById('root'));
  let vite;
  try {
    vite = await createServer({
      server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom',
      optimizeDeps: { noDiscovery: true, include: [] }, logLevel: 'error',
      cacheDir: 'node_modules/.vite-drafting-hud-test',
    });
    const load = path => vite.ssrLoadModule('/src/' + path);
    const { DraftingHUD } = await load('ui/DraftingHUD.tsx');
    const { CombatNotices } = await load('combat/CombatNotices.tsx');
    const { useNetworkStore: network } = await load('store/session/networkStore.ts');
    const { useUIStore: ui } = await load('store/menus/uiStore.ts');
    const { HUD_STALE_MS } = await load('store/telemetry/vehicleTelemetryStore.ts');
    ui.setState({ screen: 'sandbox', overlay: null, isModeLoading: false });
    const connect = () => network.setState({ connected: true, playerId: 'me', room_id: 2 });
    connect();
    const me = { id: 'me', vehicle_id: 'brz', room_id: 2, vehicle_mask: 0, position: [0, 1, 0] };
    const wake = { strength: .85, progress: .5, ready: false, points: 0 };
    const earned = { strength: 0, progress: 0, ready: false, points: 100 };
    const other = { ...me, id: 'leader', drafting: wake };
    let tick = 0, renders = 0;
    const send = (drafting, patch = {}, age = 0) => network.getState().setSnapshot({
      tick: ++tick, entities: [other, { ...me, drafting, ...patch }],
    }, performance.now() - age);
    const meter = () => document.querySelector('[role=progressbar]');
    const label = () => document.querySelector('.drafting-readout');
    const streaks = () => document.querySelector('.drafting-air');
    const awards = () => [...document.querySelectorAll('[data-channel=objectives]')].map(el => el.textContent);
    send(undefined);
    await act(() => root.render(h('div', { className: 'driving-hud' },
      h(Profiler, { id: 'draft', onRender: () => renders++ }, h(DraftingHUD)), h(CombatNotices))));
    assert.equal(label(), null, "the lead driver's wake is private");
    await act(() => send(wake));
    assert.equal(label().textContent, 'Drafting');
    assert.equal(meter().getAttribute('aria-valuenow'), '50');
    assert.equal(meter().firstChild.style.transform, 'scaleX(0.5)');
    assert.equal(streaks().style.opacity, '0.85');
    const steady = renders;
    await act(() => send({ ...wake }, { position: [15, 1, 0] }));
    assert.equal(renders, steady);
    await act(() => send({ ...wake, progress: 1, ready: true }));
    assert.equal(meter().getAttribute('aria-valuenow'), '100');
    await act(() => send({ ...wake, strength: 0, progress: 0, ready: true }));
    assert.equal(meter(), null);
    assert.equal(streaks(), null);
    assert.equal(label().textContent, 'Pass ready');
    assert.deepEqual(awards(), []);
    await act(() => send(earned));
    assert.equal(label(), null, 'idle points do not leave a banner');
    assert.deepEqual(awards(), ['CLEAN PASS +100']);
    const receipt = document.querySelector('[data-channel=objectives]');
    await act(() => send({ ...earned }));
    assert.equal(document.querySelector('[data-channel=objectives]'), receipt);
    await act(() => network.getState().setConnected(false));
    assert.deepEqual(awards(), []);
    await act(() => { connect(); send(earned); });
    assert.deepEqual(awards(), [], 'a retained balance is never a new pass');
    await act(() => send({ ...wake, points: 100 }));
    assert.equal(label().querySelector('.drafting-score').textContent, '100 pts');
    await act(() => send(wake, {}, HUD_STALE_MS + 50));
    assert.equal(label(), null);
    assert.equal(streaks(), null);
    await act(() => send(wake, { room_id: 7 }));
    assert.equal(label(), null);
    await act(() => send(wake));
    await act(() => ui.setState({ overlay: 'phone' }));
    assert.equal(label(), null);
    await act(() => ui.setState({ overlay: null }));
    await act(() => send({ ...wake, progress: 0, strength: 0, ready: true }));
    await act(() => send(undefined));
    assert.equal(label(), null);
    assert.deepEqual(awards(), [], 'cancelling a charged pass pays nothing');
  } finally {
    await act(() => root.unmount());
    await vite?.close();
    dom.window.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});
