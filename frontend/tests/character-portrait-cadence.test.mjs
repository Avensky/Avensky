import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';
import { act, createElement as h } from 'react';
import { createRoot } from 'react-dom/client';
import { BoxGeometry, DefaultLoadingManager, Group, Mesh, Vector3 } from 'three';

const serverOptions = {
  configFile: false,
  define: {
    __STAGING_ASSET_RELEASE__: "null",
    __VILLAGER_MODEL_URL__: JSON.stringify("/character-portrait-test/vega-full.glb"),
    __VILLAGER_PORTRAIT_URL__: JSON.stringify('/character-portrait-test/vega.glb'),
    __CHARACTER_MODEL_FALLBACKS__: JSON.stringify({ 'http://localhost/packed.gltf': 'http://localhost/cut-driver.gltf' }),
    __DRESSING_ROOM_IMPORTED_IDS__: JSON.stringify(['linen-nightgown', 'top-05']),
    __DRESSING_ROOM_MOBILE_IDS__: JSON.stringify(['linen-nightgown']),
    __DRESSING_ROOM_REVISION_IDS__: '[]',
    __FITTED_HAIR_IDS__: JSON.stringify(['Space_Buns', 'Jasmine_01', 'Elara_01', 'Mia_01', 'Sophie_01']),
    __WARDROBE_SET_IDS__: JSON.stringify(['gothic-03']),
    __BUNDLED_WARDROBE_LODS__: JSON.stringify({ 'gothic-03': { mobile: true } }),
    __STANDALONE_CORSET_LODS__: '{}',
  },
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  appType: 'custom',
  logLevel: 'error',
};

function installGlobals(values) {
  const originals = Object.entries(values).map(([key, value]) => {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, writable: true, configurable: true });
    return [key, original];
  });
  return () => {
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  };
}

test('portraits create one background job for each quiet, visible main-menu request', { timeout: 20000 }, async t => {
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/', pretendToBeVisual: true });
  const workers = [], mainRequests = [];
  const observedTiles = new Set();
  let visibleTiles;
  class TileObserver {
    constructor(callback) { visibleTiles = () => callback([...observedTiles].map(target => ({ target, isIntersecting: true }))); }
    observe(tile) { observedTiles.add(tile); }
    unobserve(tile) { observedTiles.delete(tile); }
    disconnect() { observedTiles.clear(); }
  }
  class FakeWorker {
    constructor(url, options) {
      this.url = url;
      this.options = options;
      workers.push(this);
    }
    postMessage(input) { this.input = structuredClone(input); }
    terminate() { this.terminated = true; }
    finish() { this.onmessage({ data: { image: new Blob(['test portrait'], { type: 'image/webp' }) } }); }
  }
  const restore = installGlobals({
    window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement, localStorage: dom.window.localStorage,
    Worker: FakeWorker, OffscreenCanvas: class {}, IntersectionObserver: TileObserver, IS_REACT_ACT_ENVIRONMENT: true,
    fetch: async url => { mainRequests.push(url); throw Error('Unexpected main-thread portrait fetch'); },
  });

  let time = 0, serial = 0;
  const previousNow = Object.getOwnPropertyDescriptor(performance, 'now');
  Object.defineProperty(performance, 'now', { value: () => time, configurable: true });
  const timers = new Map(), idle = new Map(), idleOptions = [];
  window.setTimeout = (callback, delay = 0, ...args) => {
    timers.set(++serial, { due: time + delay, callback: () => callback(...args) });
    return serial;
  };
  window.clearTimeout = id => timers.delete(id);
  window.requestIdleCallback = (callback, options) => {
    idleOptions.push(options);
    const id = ++serial;
    const deadline = options?.timeout === undefined ? undefined : window.setTimeout(() => {
      if (idle.delete(id)) callback({ didTimeout: true, timeRemaining: () => 0 });
    }, options.timeout);
    idle.set(id, { callback, deadline });
    return id;
  };
  window.cancelIdleCallback = id => {
    window.clearTimeout(idle.get(id)?.deadline);
    idle.delete(id);
  };
  const advance = ms => {
    const end = time + ms;
    while (true) {
      const next = [...timers].filter(([, job]) => job.due <= end).sort((a, b) => a[1].due - b[1].due)[0];
      if (!next) break;
      const [id, job] = next;
      timers.delete(id);
      time = job.due;
      job.callback();
    }
    time = end;
  };
  const runIdle = () => {
    for (const [id, { callback }] of [...idle]) {
      window.cancelIdleCallback(id);
      callback({ didTimeout: false, timeRemaining: () => 50 });
    }
  };

  let vite, root;
  try {
    vite = await createServer({
      ...serverOptions,
      cacheDir: 'node_modules/.vite-character-portrait-cadence',
    });
    const { CharacterPortrait, ProfilePortrait } = await vite.ssrLoadModule('/src/game/characters/CharacterPortrait.tsx');
    const { DEFAULT_CHARACTER, characterAppearance } = await vite.ssrLoadModule('/src/game/characters/characterCatalog.ts');
    const { useUIStore: ui } = await vite.ssrLoadModule('/src/store/menus/uiStore.ts');
    const choice = { ...DEFAULT_CHARACTER, appearance: characterAppearance(DEFAULT_CHARACTER) };
    const equivalent = { ...choice, appearance: { ...choice.appearance } };
    root = createRoot(document.getElementById('root'));
    const render = (...values) => act(async () => root.render(values.map((value, key) =>
      h(CharacterPortrait, { choice: value, key }))));
    const screen = (screen, overlay = null, isModeLoading = false) => act(async () => ui.setState({ screen, overlay, isModeLoading }));
    const step = ms => act(async () => { advance(ms); runIdle(); });
    const image = () => document.querySelector('img.character-portrait')?.getAttribute('src');
    const finish = worker => act(async () => worker.finish());
    const setVisibility = value => act(async () => {
      Object.defineProperty(document, 'visibilityState', { value, configurable: true });
      document.dispatchEvent(new window.Event('visibilitychange'));
    });

    await t.test('24 pending portraits share one set of 9 browser listeners until the last card leaves', async () => {
      const { schedulePortraitWork } = await vite.ssrLoadModule('/src/game/characters/portraitScheduling.ts');
      await screen('main');
      const counts = new Map();
      const events = window.EventTarget.prototype;
      const add = events.addEventListener, remove = events.removeEventListener;
      events.addEventListener = function(type, ...args) {
        counts.set(type, (counts.get(type) ?? 0) + 1);
        return add.call(this, type, ...args);
      };
      events.removeEventListener = function(type, ...args) {
        counts.set(type, (counts.get(type) ?? 0) - 1);
        return remove.call(this, type, ...args);
      };
      const pending = [], initialTimers = timers.size;
      try {
        for (let i = 0; i < 24; ++i) pending.push(schedulePortraitWork(() => assert.fail('premature portrait')));
        assert.equal(timers.size, initialTimers + 1, 'one quiet timer for the whole grid');
        advance(900);
        assert.equal(idle.size, 1, 'one idle callback for the whole grid');
        assert.equal(counts.size, 9);
        assert.ok([...counts.values()].every(n => n === 1));
        for (const stop of pending.splice(0, 23)) stop();
        assert.ok([...counts.values()].every(n => n === 1));
        pending.pop()();
        assert.ok([...counts.values()].every(n => n === 0));
        assert.equal(timers.size, initialTimers);
      } finally {
        for (const stop of pending) stop();
        events.addEventListener = add;
        events.removeEventListener = remove;
      }
    });

    await t.test('an overlay pauses and resumes mounted wardrobe tiles without another intersection event', async () => {
      const { schedulePortraitWork } = await vite.ssrLoadModule('/src/game/characters/portraitScheduling.ts');
      await screen('heroes');
      let starts = 0, stops = 0;
      const release = schedulePortraitWork(() => { starts++; return () => stops++; }, 'catalog');
      try {
        await screen('heroes', 'settings');
        await step(1100);
        assert.equal(starts, 0);
        await screen('heroes');
        await step(900);
        assert.equal(starts, 1);
        await screen('heroes', 'settings');
        assert.equal(stops, 1);
        await screen('heroes');
        await step(899);
        assert.equal(starts, 1);
        await step(1);
        assert.equal(starts, 2);
      } finally { release(); }
      assert.equal(stops, 2);
    });
    const mainIdleStart = idleOptions.length;
    await screen('world_builder');
    await render(choice);
    await step(900);
    await screen('main', null, true);
    await step(900);
    assert.equal(workers.length, 0, 'other screens and mode transitions start no workers');

    await screen('main');
    await step(850);
    assert.equal(workers.length, 0, 'entering Main starts a quiet period');
    await act(async () => document.body.dispatchEvent(new window.MouseEvent('click', { bubbles: true, button: 0 })));
    await step(899);
    assert.equal(workers.length, 0, 'recent pointer input resets the quiet period');
    await act(async () => window.dispatchEvent(new window.CustomEvent('avenlab:main-menu-action', { detail: 'down' })));
    await step(899);
    assert.equal(idle.size, 0, 'controller navigation also resets the quiet period');
    await act(async () => advance(1));
    assert.ok(idle.size > 0, 'work is scheduled only after a quiet period');
    assert.equal(workers.length, 0, 'a settled request still waits for the browser idle callback');
    assert.ok(idleOptions.slice(mainIdleStart).every(options => options?.timeout === undefined), 'main-menu portrait work always waits for idle time');
    await screen('mode_select');
    await step(900);
    assert.equal(workers.length, 0, 'navigation cancels already queued idle work');

    await render(choice, equivalent);
    await screen('main');
    await step(850);
    await render(equivalent, choice);
    await step(50);
    assert.equal(workers.length, 1, 'two visible consumers of the same portrait share one worker');
    assert.equal(workers[0].options.type, 'module');
    assert.match(workers[0].url.pathname, /characterPortrait\.worker/);
    assert.equal(workers[0].input.modelUrl, '/character-portrait-test/vega.glb');
    await render(choice);
    assert.equal(workers[0].terminated, undefined, 'unmounting one consumer leaves the shared job running');
    await finish(workers[0]);
    assert.equal(workers[0].terminated, true, 'a completed worker is released');
    const cached = image();
    assert.ok(cached?.startsWith('blob:'));
    await render({ ...choice, appearance: { ...choice.appearance, personality: 'tsundere', animation_fit: 'original' } });
    await step(900);
    assert.equal(workers.length, 1, 'nonvisual settings reuse the existing portrait');
    assert.equal(image(), cached);

    await screen('sandbox');
    await render();
    await render(choice);
    assert.equal(image(), cached, 'a remounted header shows the cached image immediately');
    const dyed = { ...choice, appearance: { ...choice.appearance, hair_color: 'espresso' } };
    await render(dyed);
    await step(900);
    assert.equal(workers.length, 1, 'new visual edits wait while gameplay is active');

    await screen('main');
    await step(900);
    assert.equal(workers.length, 2);
    await screen('mode_select');
    assert.equal(workers[1].terminated, true, 'leaving Main cancels a running worker');
    await finish(workers[1]);
    assert.equal(image(), undefined, 'a canceled worker cannot cache a late result');
    await screen('main');
    await step(900);
    assert.equal(workers.length, 3, 'returning to Main retries the canceled portrait');

    await setVisibility('hidden');
    assert.equal(workers[2].terminated, true, 'hiding the tab cancels a running worker');
    await finish(workers[2]);
    await step(900);
    assert.equal(workers.length, 3);
    assert.equal(image(), undefined);
    await setVisibility('visible');
    await step(899);
    assert.equal(workers.length, 3, 'returning to a visible tab requires a new quiet period');
    await step(1);
    assert.equal(workers.length, 4);
    assert.equal(workers[3].input.look.appearance.hair_color, 'espresso');
    await finish(workers[3]);
    assert.ok(image());
    assert.notEqual(image(), cached);

    await render({ ...choice, outfit: 'linen-nightgown' });
    await step(900);
    assert.equal(workers.length, 5);
    assert.equal(workers[4].input.dress.item.id, 'linen-nightgown');
    assert.match(workers[4].input.dress.url, /linen-nightgown\.mobile\.glb$/);
    await finish(workers[4]);
    const outfitPortrait = image();
    assert.ok(outfitPortrait);
    await screen('heroes');
    assert.equal(image(), outfitPortrait, 'Heroes reuses the visible outfit portrait');

    const { savedCharacterAppearance } = await vite.ssrLoadModule('/src/store/social/socialStore.ts');
    const profile = { id: 'legacy', progression: { character: choice } };
    const slots = [
      { id: 'legacy' }, { id: 'unknown' },
      { id: 'red', appearance: { ...choice, appearance: { ...choice.appearance, color: '#cc2323' } } },
      { id: 'blue', appearance: { ...choice, appearance: { ...choice.appearance, color: '#4f5fdf' } } },
    ];
    const renderRoster = () => act(async () => root.render(slots.map(slot => h(ProfilePortrait, {
      key: slot.id, choice: savedCharacterAppearance(profile, slot), label: slot.id, welcomePreview: 'roster',
    }))));
    await screen('welcome');
    await renderRoster();
    assert.equal(document.querySelector('img[alt=legacy]').src, cached, 'older active careers reuse their saved progress and cached portrait');
    assert.equal(document.querySelector('img[alt=unknown]'), null, 'an incomplete inactive career never borrows the active appearance');
    await step(900);
    assert.equal(workers.length, 5, 'a mounted tile outside the visible roster requests no model');
    await act(async () => visibleTiles());
    await act(async () => advance(900));
    const deadline = idleOptions.at(-1)?.timeout;
    assert.ok(deadline > 0 && deadline <= 2000, 'visible tiles have a bounded idle wait');
    await act(async () => advance(deadline - 1));
    assert.equal(workers.length, 5, 'while possible the tile waits for a genuine idle frame');
    await act(async () => window.dispatchEvent(new window.CustomEvent('avenlab:panel-action', { detail: 'right' })));
    await act(async () => advance(900 + deadline - 1));
    assert.equal(workers.length, 5, 'renewed input postpones even a starved callback');
    await act(async () => advance(1));
    assert.equal(workers.length, 6, 'zero idle frames still allow one serial worker for the visible tiles');
    await act(async () => window.dispatchEvent(new window.CustomEvent('avenlab:panel-action', { detail: 'right' })));
    assert.ok(workers[5].terminated, 'browsing releases active portrait work and cancels its queue');
    await step(899);
    assert.equal(workers.length, 6);
    await step(1);
    assert.equal(workers.length, 7);
    await finish(workers[6]);
    assert.equal(workers.length, 8, 'the other saved look bakes only after the first worker is released');
    assert.ok(workers[6].terminated);
    assert.equal(workers[7].input.look.appearance.color, '#4f5fdf');
    await finish(workers[7]);
    assert.equal(document.querySelectorAll('img.character-portrait').length, 3);
    assert.equal(document.querySelectorAll('canvas').length, 0, 'roster tiles only display images');
    await render();
    assert.equal(observedTiles.size, 0, 'closing the list releases its visibility observer');
    await renderRoster();
    await step(900);
    assert.equal(workers.length, 8, 'revisiting the roster reuses all three pictures');
    await screen('heroes');
    const renderCut = (color) => act(async () => root.render(h(ProfilePortrait, {
      choice: { ...choice, appearance: { ...choice.appearance, hair: 'Space_Buns', hair_color: color } },
      welcomePreview: 'catalog', hairstylePreview: true,
    })));
    await renderCut('original');
    const jobsBeforeStyles = workers.length;
    await step(900);
    assert.equal(workers.length, jobsBeforeStyles, 'offscreen Wardrobe styles do no work');
    await act(async () => visibleTiles());
    await step(900);
    assert.equal(workers.length, jobsBeforeStyles + 1, 'a visible Wardrobe style gets one job');
    await finish(workers.at(-1));
    const hairImage = image();
    assert.ok(hairImage);
    await screen('welcome');
    await act(async () => root.render(h(ProfilePortrait, {
      choice: { ...choice, appearance: { ...choice.appearance, hair: 'Space_Buns', hair_color: 'copper' } },
      welcomePreview: 'roster', hairstylePreview: true,
    })));
    await step(900);
    assert.equal(image(), hairImage, 'both editors reuse the cut thumbnail across dye changes');
    assert.equal(workers.length, jobsBeforeStyles + 1);

    const { CreatorHairstyles } = await vite.ssrLoadModule('/src/game/welcome/CreatorHairstyles.tsx');
    const adjusted = ['Village_Braid_01', 'Mia_01', 'Jasmine_01', 'Elara_01', 'Sophie_01'];
    const jobsBeforeAdjusted = workers.length;
    const renderPicker = (scope, color) => act(async () => root.render(h(CreatorHairstyles, {
      key: scope, choice: { ...choice, appearance: { ...choice.appearance, hair_color: color } },
      scope, onChoice: () => assert.fail('thumbnail work cannot choose or equip a hairstyle'), busy: false,
    })));
    await screen('heroes');
    await renderPicker('catalog', 'original');
    const tileImage = hair => document.querySelector(`[data-creator-option="${hair}"] img.character-portrait`)?.getAttribute('src');
    for (const hair of adjusted) assert.equal(tileImage(hair), undefined, 'old static cards are not shown for ' + hair);
    await step(900);
    assert.equal(workers.length, jobsBeforeAdjusted, 'offscreen fitted cards do no work');
    await act(async () => visibleTiles());
    await step(900);
    for (const [index, hair] of adjusted.entries()) {
      assert.equal(workers.length, jobsBeforeAdjusted + index + 1, 'only one current thumbnail worker exists');
      const worker = workers.at(-1);
      assert.equal(worker.input.look.appearance.hair, hair);
      assert.equal(worker.input.hairstylePreview, true, 'use the shared Warm Chestnut and porcelain renderer');
      assert.equal(worker.input.modelUrl, '/character-portrait-test/vega.glb');
      await finish(worker);
      assert.ok(worker.terminated);
      assert.match(tileImage(hair), /^blob:/);
    }
    const adjustedImages = adjusted.map(tileImage);
    await screen('welcome');
    await renderPicker('roster', 'copper');
    await act(async () => visibleTiles());
    await step(900);
    assert.deepEqual(adjusted.map(tileImage), adjustedImages, 'creator and Wardrobe share each updated portrait across dye changes');
    assert.equal(workers.length, jobsBeforeAdjusted + adjusted.length, 'returning to the same cards starts no additional worker');
    assert.equal(document.querySelectorAll('canvas').length, 0, 'fitted hairstyle cards display static images after their background render');
    assert.deepEqual(mainRequests, [], 'GLTF requests never run on the main thread');
  } finally {
    if (root) await act(async () => root.unmount());
    await vite?.close();
    dom.window.close();
    if (previousNow) Object.defineProperty(performance, 'now', previousNow);
    else delete performance.now;
    restore();
  }
});

test('portrait worker renders authored GLTF assets and skips missing character models', { timeout: 20000 }, async () => {
  const dom = new JSDOM();
  const NativeRequest = globalThis.Request;
  const nativeFetch = globalThis.fetch;
  const rig = JSON.parse(await readFile(new URL('./fixtures/villager-female-rig.json', import.meta.url), 'utf8'));
  function skinnedModel(name) {
    const attributes = [
      { data: new Float32Array([-.2, 1, 0, .2, 1, 0, 0, 1.4, 0]), componentType: 5126, type: 'VEC3',
        min: [-.2, 1, 0], max: [.2, 1.4, 0] },
      { data: new Uint8Array(12), componentType: 5121, type: 'VEC4' },
      { data: new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]), componentType: 5126, type: 'VEC4' },
      { data: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]), componentType: 5126, type: 'VEC3' },
      { data: new Uint16Array([0, 1, 2]), componentType: 5123, type: 'SCALAR' },
    ];
    const bytes = Buffer.concat(attributes.map(({ data }) => Buffer.from(data.buffer)));
    let byteOffset = 0;
    const bufferViews = attributes.map(({ data }) => {
      const view = { buffer: 0, byteOffset, byteLength: data.byteLength };
      byteOffset += data.byteLength;
      return view;
    });
    return JSON.stringify({
      ...rig,
      scenes: [{ nodes: [...rig.scenes[0].nodes, rig.nodes.length] }],
      nodes: [...rig.nodes, { name, mesh: 0, skin: 0 }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0, JOINTS_0: 1, WEIGHTS_0: 2, NORMAL: 3 }, indices: 4 }] }],
      buffers: [{ uri: 'data:application/octet-stream;base64,' + bytes.toString('base64'), byteLength: bytes.length }],
      bufferViews,
      accessors: attributes.map(({ data, ...accessor }, bufferView) => ({ ...accessor, bufferView, count: 3 })),
    });
  }
  const fullBody = skinnedModel('BODY_WARDROBE');
  const cutBody = skinnedModel('BODY_OUTFIT_CUT');
  const dressModel = skinnedModel('CLOTH_DRESS');
  const invalidBody = JSON.stringify({
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: 'BODY_WARDROBE' }],
  });
  const dedicated = '/models/characters/female/wardrobe/vesper-body.glb';
  const legacy = '/models/characters/wardrobe/gothic-02.mobile.glb';
  const portraitTop = '/models/characters/female/wardrobe/tops/pack7-top-05.glb';
  const files = new Map([
    [portraitTop, skinnedModel('CLOTH_TOP_PACK7_05')],
    ['/full-driver.gltf', fullBody],
    ['/cut-driver.gltf', cutBody],
    ['/dress.gltf', dressModel],
  ]);
  const requests = [];
  let handler, response, deferredDonor, modeLoadStarts = 0;
  const restore = installGlobals({
    ProgressEvent: dom.window.ProgressEvent,
    Request: class extends NativeRequest {
      constructor(url, options) {
        super(typeof url === 'string' && url.startsWith('/') ? 'http://localhost' + url : url, options);
      }
    },
    fetch: async request => {
      if (request.url.startsWith('data:')) return nativeFetch(request);
      const { pathname } = new URL(request.url);
      requests.push(pathname);
      if (pathname === dedicated && deferredDonor) return deferredDonor.promise;
      const file = files.get(pathname);
      return file ? new Response(file) : new Response(null, { status: 404 });
    },
    self: {
      addEventListener(type, callback, options) {
        assert.equal(type, 'message');
        assert.equal(options.once, true);
        handler = callback;
      },
      postMessage(value) { response = value; },
    },
    OffscreenCanvas: class {
      constructor(width, height) { assert.equal(width, height); assert.ok([192, 256, 320].includes(width)); }
      async convertToBlob(options) {
        assert.deepEqual(options, { type: 'image/webp', quality: .90 });
        return new Blob(['test portrait'], { type: options.type });
      }
    },
  });
  const previousStart = DefaultLoadingManager.onStart;
  DefaultLoadingManager.onStart = () => modeLoadStarts++;

  const rendererMock = 'virtual:character-portrait-worker-renderer';
  let vite;
  try {
    vite = await createServer({
      ...serverOptions,
      plugins: [{
        name: 'character-portrait-worker-probe', enforce: 'pre',
        transform(source, id) {
          if (id.endsWith('/portraitRendering.ts')) return source.replace('"three"', JSON.stringify(rendererMock));
        },
        resolveId(id) { if (id === rendererMock) return '\0' + id; },
        load(id) {
          if (id === '\0' + rendererMock) return `
            export * from 'three';
            export const renderedModels = [], renderedDresses = [], renderedMeshes = [], dressDyes = [];
            export class WebGLRenderer {
              constructor({ canvas }) { if (!(canvas instanceof OffscreenCanvas)) throw Error('Missing offscreen canvas'); }
              setSize(width, height, updateStyle) { if (updateStyle) throw Error('An offscreen canvas has no style'); }
              setClearColor() {}
              render(scene, camera) {
                const model = scene.children[0];
                const meshes = [];
                model.traverseVisible(object => {
                  if (object.isMesh && object.layers.test(camera.layers)) meshes.push(object.name);
                });
                renderedMeshes.push(meshes);
                const dress = model.getObjectByName('wardrobe-linen-nightgown')?.getObjectByProperty('isMesh', true);
                dressDyes.push(dress?.material.color.getHexString());
                renderedModels.push(model.name);
                renderedDresses.push(model.getObjectByName('wardrobe-linen-nightgown')?.visible === true);
              }
              dispose() {}
              forceContextLoss() {}
            }
          `;
        },
      }],
    });
    const { characterLook } = await vite.ssrLoadModule('/src/game/characters/characterCatalog.ts');
    const { getWardrobeGarment } = await vite.ssrLoadModule('/src/game/characters/wardrobeGarments.ts');
    await vite.ssrLoadModule('/src/game/characters/characterPortrait.worker.ts');
    const { renderedModels, renderedDresses, renderedMeshes, dressDyes } = await vite.ssrLoadModule(rendererMock);
    const rook = characterLook({ id: 'jules-okafor', outfit: 'night-run' });
    const vega = characterLook({ id: 'mara-vega', outfit: 'linen-nightgown' });

    await handler({ data: { look: rook, modelUrl: 'http://localhost/missing.gltf' } });
    assert.match(response.error, /character model is unavailable/);

    await handler({ data: { look: vega, modelUrl: 'http://localhost/missing.gltf' } });
    assert.match(response.error, /character model is unavailable/);
    assert.deepEqual(renderedModels, [], 'missing GLTFs produce no character render');

    for (const [packedFile, expected] of [
      [cutBody, ['/packed.gltf']],
      [undefined, ['/packed.gltf', '/cut-driver.gltf']],
      ['invalid glTF', ['/packed.gltf', '/cut-driver.gltf']],
    ]) {
      files.set('/packed.gltf', packedFile);
      requests.length = 0;
      await handler({ data: { look: vega, modelUrl: 'http://localhost/packed.gltf' } });
      assert.equal(response.image?.type, 'image/webp', response.error);
      assert.deepEqual(requests, expected);
    }

    const fittedLook = { ...vega, appearance: { ...vega.appearance, hair: 'Space_Buns' } };
    const styleJob = { look: fittedLook, modelUrl: 'http://localhost/full-driver.gltf' };
    const hairUrl = '/models/characters/female/wardrobe/alpha/space-buns.glb';
    const beforeHair = renderedModels.length;
    await handler({ data: { ...styleJob, hairstylePreview: true } });
    assert.match(response.error, /hairstyle preview is unavailable/);
    assert.equal(renderedModels.length, beforeHair, 'a missing hairstyle never gets a duplicate stock preview');
    await handler({ data: styleJob });
    assert.equal(response.image?.type, 'image/webp', 'a roster portrait retains the stock fallback');
    files.set(hairUrl, skinnedModel('Space_Buns'));
    requests.length = 0;
    await handler({ data: { ...styleJob, hairstylePreview: true } });
    assert.equal(response.image?.type, 'image/webp', response.error);
    assert.deepEqual(requests.sort(), ['/full-driver.gltf', hairUrl].sort(), 'a bust needs only the cut and portrait rig');

    assert.ok(renderedMeshes.at(-1).includes('Space_Buns'), 'the fitted hairstyle is visible');
    assert.ok(renderedMeshes.at(-1).includes('Porcelain bust'));
    assert.ok(!renderedMeshes.at(-1).includes('fitting-room-body'));

    const dress = { url: 'http://localhost/dress.gltf', item: getWardrobeGarment('linen-nightgown') };
    for (const { label, actor, primary, fallback, donorRequests, fitted } of [
      { label: 'full actor uses its own skin', actor: 'full-driver.gltf', donorRequests: [], fitted: true },
      { label: 'dedicated donor is usable', primary: fullBody, fallback: fullBody, donorRequests: [dedicated], fitted: true },
      { label: 'missing dedicated donor falls back', fallback: fullBody, donorRequests: [dedicated, legacy], fitted: true },
      { label: 'malformed dedicated donor falls back', primary: invalidBody, fallback: fullBody,
        donorRequests: [dedicated, legacy], fitted: true },
      { label: 'exhausted donors retain the stock look', primary: invalidBody, donorRequests: [dedicated, legacy], fitted: false },
    ]) {
      requests.length = 0;
      files.set(dedicated, primary);
      files.set(legacy, fallback);
      await handler({ data: { look: vega, modelUrl: 'http://localhost/' + (actor ?? 'cut-driver.gltf'), dress } });
      assert.equal(response.image?.type, 'image/webp', response.error ?? label);
      assert.deepEqual(requests.filter(url => url === dedicated || url === legacy), donorRequests, label);
      assert.equal(renderedDresses.at(-1), fitted, label);
    }

    requests.length = 0;
    deferredDonor = Promise.withResolvers();
    let deadline;
    try {
      await Promise.race([
        handler({ data: {
          look: vega, modelUrl: 'http://localhost/cut-driver.gltf',
          dress: { ...dress, url: 'http://localhost/missing-dress.gltf' },
        } }),
        new Promise((_, reject) => {
          deadline = setTimeout(() => reject(Error('A missing dress waited for a pending donor')), 2000);
        }),
      ]);
      assert.equal(response.image?.type, 'image/webp', response.error);
      assert.equal(renderedModels.at(-1), 'garage-villager-female', 'a missing dress uses the stock character');
      assert.equal(renderedDresses.at(-1), false);
      assert.deepEqual(requests.filter(url => url === dedicated || url === legacy), [dedicated],
        'a missing dress does not request the legacy donor');
    } finally {
      clearTimeout(deadline);
      deferredDonor.resolve(new Response(null, { status: 404 }));
    }
    const village = JSON.parse(dressModel);
    village.scenes[0].nodes.push(village.nodes.length);
    village.nodes.push({ ...village.nodes.at(-1), name: 'BODY_WARDROBE' });
    files.set('/catalog.gltf', JSON.stringify(village));
    const garment = { kind: 'garment', modelUrl: 'http://localhost/catalog.gltf', nodes: ['CLOTH_DRESS'] };
    await handler({ data: garment });
    assert.equal(response.image?.type, 'image/webp', response.error);
    assert.deepEqual(renderedMeshes.at(-1), ['CLOTH_DRESS'], 'a standalone item excludes the donor body');
    await handler({ data: { ...garment, nodes: ['CLOTH_MISSING'] } });
    assert.match(response.error, /Garment geometry unavailable/);
    files.set(getWardrobeGarment('linen-nightgown').mobileUrl, dressModel);
    const dyedDress = { ...vega, appearance: { ...vega.appearance, item_colors: { 'linen-nightgown:dress': {color: '#93b247'} } } };
    await handler({ data: { kind: 'outfit', look: dyedDress, modelUrl: 'http://localhost/full-driver.gltf', bag: false } });
    assert.equal(response.image?.type, 'image/webp', response.error);
    assert.ok(renderedDresses.at(-1), 'outfit thumbnails include the selected dress');
    assert.equal(dressDyes.at(-1), '93b247', 'saved per-piece dye reaches the thumbnail');

    const bundle = JSON.parse(fullBody);
    for (const name of ['HEAD_FACE4', 'CLOTH_BOTTOM_SKIRT', 'CLOTH_CORSET_OVER', 'CLOTH_CORSET_TUCKED', 'CLOTH_FEET_SHOES']) {
      bundle.scenes[0].nodes.push(bundle.nodes.length);
      bundle.nodes.push({ ...bundle.nodes.at(-1), name });
    }
    const bundleUrl = '/models/characters/wardrobe/gothic-03.mobile.glb';
    files.set(bundleUrl, JSON.stringify(bundle));
    const savedSet = characterLook({ id: 'mara-vega', outfit: 'dockwear', removedClothing: ['shoes'],
      wardrobe: { set: 'gothic-03', shirt: 'none', waist: 'over' } });
    requests.length = 0;
    await handler({ data: { kind: 'outfit', look: savedSet, modelUrl: bundleUrl, bag: false } });
    assert.equal(response.image?.type, 'image/webp', response.error);
    assert.deepEqual(requests, [bundleUrl], 'a cold bundle supplies its own dressed actor');
    assert.ok(renderedMeshes.at(-1).includes('CLOTH_CORSET_OVER'));
    assert.ok(!renderedMeshes.at(-1).includes('CLOTH_FEET_SHOES'), 'the saved shoe removal reaches the preview');
    const glasses = { ...savedSet, appearance: { ...savedSet.appearance, glasses: 'aviator' } };
    await handler({ data: { kind: 'outfit', piece: 'glasses', look: glasses, modelUrl: bundleUrl, bag: false } });
    assert.equal(response.image?.type, 'image/webp', response.error);
    assert.equal(renderedMeshes.at(-1).length, 2, 'the generated glasses show only their rims and lenses');
    assert.ok(!renderedMeshes.at(-1).includes('HEAD_FACE4'));
    const bra = characterLook({ id: 'mara-vega', outfit: 'dockwear', bra: true, removedClothing: ['top', 'corset'] });
    await handler({ data: { kind: 'outfit', piece: 'bra', look: bra, modelUrl: bundleUrl, bag: false } });
    assert.equal(response.image?.type, 'image/webp', response.error);
    assert.ok(renderedMeshes.at(-1).every(name => name.startsWith('wardrobe-underwear-bra')));
    assert.equal(modeLoadStarts, 0, 'portrait assets never set the shared mode loading state');
  } finally {
    await vite?.close();
    DefaultLoadingManager.onStart = previousStart;
    dom.window.close();
    restore();
  }
});

test('hairstyle framing includes the crown, side strands and longest ends of a multipart cut', async () => {
  const vite = await createServer(serverOptions);
  try {
    const { frameHairThumbnail } = await vite.ssrLoadModule('/src/game/characters/hairThumbnail.ts');
    for (const view of ['front', 'side', 'profile', 'back']) {
      const actor = new Group(), cut = new Group(), strands = new Group();
      actor.position.set(3, 2, -4);
      actor.rotation.y = .45;
      actor.add(cut);
      cut.add(strands);
      const crown = new Mesh(new BoxGeometry(.22, .08, .21));
      const braid = new Mesh(new BoxGeometry(.03, .28, .025));
      const ponytail = new Mesh(new BoxGeometry(.11, .38, .09));
      crown.position.y = 1.7;
      braid.position.set(.11, 1.54, .125);
      ponytail.position.set(-.06, 1.44, -.22);
      cut.add(crown);
      strands.add(braid, ponytail);
      const coat = new Mesh(new BoxGeometry(.8, 1.2, .4));
      actor.add(coat);
      const camera = frameHairThumbnail(actor, [cut], view);
      if (view === 'front') {
        const aim = camera.getWorldDirection(new Vector3());
        assert.ok(Math.abs(aim.x) > .35 && aim.z < -.65, 'the face and front braids are photographed at an angle');
      }
      assert.equal(coat.layers.test(camera.layers), true, 'the surrounding wearer stays visible without enlarging the crop');
      const point = new Vector3();
      let bottom = Infinity, top = -Infinity;
      for (const mesh of [crown, braid, ponytail]) {
        assert.ok(mesh.layers.test(camera.layers));
        for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
          mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld).project(camera);
          assert.ok(Math.abs(point.x) < .93 && Math.abs(point.y) < .93 && Math.abs(point.z) <= 1);
          bottom = Math.min(bottom, point.y);
          top = Math.max(top, point.y);
        }
      }
      assert.ok(top - bottom > 1.7, 'the complete cut fills at least 85% of the square');
    }
  } finally {
    await vite.close();
  }
});

test('portrait completion wakes matching cards only and leaves no stale subscriptions', async () => {
  const { createPortraitSubscriptions } = await import('../src/game/preview/portraitSubscriptions.ts');
  const characters = createPortraitSubscriptions(), vehicles = createPortraitSubscriptions();
  const calls = [];
  const detach = Array.from({length: 24}, (_, i) => characters.subscribe(String(i), () => calls.push(i)));
  const second = characters.subscribe('7', () => calls.push('header'));
  const vehicle = vehicles.subscribe('7', () => calls.push('vehicle'));
  characters.notify('7');
  assert.deepEqual(calls, [7, 'header']);
  second();
  for (const stop of detach) stop();
  const fresh = characters.subscribe('7', () => calls.push('new'));
  second();
  characters.notify('7');
  vehicles.notify('7');
  fresh();
  vehicle();
  characters.notify('7');
  vehicles.notify('7');
  assert.deepEqual(calls, [7, 'header', 'new', 'vehicle']);
});
