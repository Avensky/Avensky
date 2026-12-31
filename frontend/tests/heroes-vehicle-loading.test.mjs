import test from 'node:test';
import assert from 'node:assert/strict';
import { createRoot, extend } from '@react-three/fiber';
import { act, createElement as h } from 'react';
import { JSDOM } from 'jsdom';
import * as THREE from 'three';
import { createServer } from 'vite';

const surfaces = 'virtual:heroes-vehicle-loading';

function controlledAssets() {
  const entries = new Map(), requests = [];
  function read(url) {
    let entry = entries.get(url);
    if (!entry) {
      const { promise, resolve } = Promise.withResolvers();
      entry = { promise, resolve };
      entries.set(url, entry);
      requests.push(url);
    }
    if (entry.error) throw entry.error;
    if (!entry.result) throw entry.promise;
    return entry.result;
  }
  read.clear = url => entries.delete(url);
  return {
    read,
    requests: () => [...requests],
    scene: url => entries.get(url).result.scene,
    settle(url, error) {
      const entry = entries.get(url);
      assert(entry, 'requested ' + url);
      if (error) entry.error = error;
      else {
        const scene = new THREE.Group();
        scene.name = url;
        scene.add(new THREE.Mesh(new THREE.BoxGeometry(2, 1, 4), new THREE.MeshStandardMaterial({ map: new THREE.Texture() })));
        entry.result = { scene };
      }
      entry.resolve();
    },
  };
}

// Render the production routing, Suspense boundaries, and car in R3F. Other
// garage art would make these request-order tests depend on installed GLBs.
function stageFixture() {
  const unrelated = ['GarageDriver', 'GarageEnvironment', 'PreviewTurntable', 'FittingMirrorDisplay', 'PreviewLoadingSeal'];
  return {
    name: 'heroes-vehicle-loading-fixture', enforce: 'pre',
    transform(source, id) {
      if (id.endsWith('/VehiclePreview.tsx') || id.endsWith('/GarageDeviceActor.tsx')) {
        return source.replace(/from "([^"]+)"/g, (original, path) =>
          path === '@react-three/drei' || unrelated.includes(path.split('/').at(-1)) ? 'from "' + surfaces + '"' : original);
      }
      if (id.endsWith('/StagedVehiclePreviewModel.tsx') || id.endsWith('/VehiclePreviewModel.tsx'))
        return source.replace(/from ["'](?:@react-three\/drei|\.\.\/\.\.\/assets\/useAssetGLTF|\.\/FleetVehiclePreview)["']/g, 'from "' + surfaces + '"')
          .replace('import("./FleetVehiclePreview")', 'import("' + surfaces + '")');
    },
    resolveId(id) { if (id === surfaces) return '\0' + surfaces; },
    load(id) {
      if (id === '\0' + surfaces) return `
        import { createElement, useLayoutEffect } from 'react';
        let load;
        export const setLoader = value => { load = value; };
        export const useGLTF = path => load(path), useAssetGLTF = useGLTF;
        useAssetGLTF.clear = path => load.clear(path);
        export const Html = () => createElement('group', { name: 'missing-car' });
        export const GarageDriver = () => null,
          PerspectiveCamera = ({ ref, name, children }) => createElement('perspectiveCamera', { ref, name }, children);
        export const FittingMirrorDisplay = () => null, PreviewLoadingStatus = () => null;
        export const FleetVehiclePreview = ({ model, active = true, onSettled }) => {
          useLayoutEffect(() => onSettled?.(model), [model, onSettled]);
          return createElement('group', { name: 'fleet:' + model, visible: active });
        };
        export const PreviewTurntable = ({ children, onReady }) => createElement('group', { ref: onReady }, children);
        export const VehiclePlatform = () => null;
        export const GarageEnvironment = ({ onSettled }) => {
          useLayoutEffect(() => onSettled(), [onSettled]);
          return null;
        };
      `;
    },
  };
}

test('Heroes browses exteriors first and keeps vehicle interactions on the detailed model', async t => {
  const dom = new JSDOM('<canvas></canvas>', { url: 'http://localhost', pretendToBeVisual: true });
  const previous = new Map();
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document,
    localStorage: dom.window.localStorage, IS_REACT_ACT_ENVIRONMENT: true,
    requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
    cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window),
  })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  let renderer, vite, store;
  try {
    vite = await createServer({ appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] },
      server: { middlewareMode: true, hmr: false, ws: false }, plugins: [stageFixture()],
    });
    const load = path => vite.ssrLoadModule('/src/' + path);
    const { VehiclePreview } = await load('game/preview/VehiclePreview.tsx');
    const { useVehicleStudioStore: studio } = await load('game/heroes/vehicleStudioStore.ts');
    const { useAlphaStore: alpha } = await load('store/alpha/alphaStore.ts');
    const { vehicleModelUrl } = await load('vehicles/assetCatalog.ts');
    const { setLoader } = await vite.ssrLoadModule(surfaces);
    const full = vehicleModelUrl('brz'), camaro = vehicleModelUrl('camaro');
    extend(THREE);
    renderer = createRoot(document.querySelector('canvas'));
    await renderer.configure({ frameloop: 'never', size: { width: 960, height: 540, top: 0, left: 0 },
      gl: { render() {}, setSize() {}, setPixelRatio() {}, getPixelRatio: () => 1 } });

    let assets, session = 0;
    const render = (props = {}) => act(async () => {
      store = renderer.render(h(VehiclePreview, { key: session, previewScreen: 'heroes', awaitingHero: true, ...props }));
    });
    const fresh = async () => {
      await act(async () => renderer.render(null));
      assets = controlledAssets();
      setLoader(assets.read);
      session++;
      alpha.getState().preview('brz');
      studio.getState().setActiveTab(null);
    };
    const settle = async (url, error) => {
      await act(async () => assets.settle(url, error));
      // A loaded GLTF is not yet a painted preview. Let the production readiness
      // hook complete its two frames before testing hide/reveal lifetimes.
      await act(async () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    };
    const visibleCar = () => {
      let visible;
      store.getState().scene.traverseVisible(object => {
        if (object.name.startsWith('fleet:') || assets.requests().includes(object.name)) visible = object;
      });
      return visible;
    };
    const garage = () => act(async () => studio.getState().setActiveTab('body'));

    await t.test('the fleet device keeps the room actor through browsing, detail loading and camera changes', async () => {
      const { roomWalker, bindWalker, setWalkInput } = await load('game/preview/garageWalkInput.ts');
      const { useVehicleBrowsePreview: browse } = await load('game/preview/vehicleBrowsePreviewStore.ts');
      const { useGarageDrive: drive } = await load('game/preview/garageDriveStore.ts');
      const walker = roomWalker('local');
      Object.assign(walker, { x: 6.8, z: -.35, yaw: Math.PI / 2 });
      const release = bindWalker(() => {}, walker);
      release();
      walker.leaveRoom(false);
      const roomActor = () => store.getState().scene.getObjectByName('garage-device-actor');
      await fresh(); await render();
      const actor = roomActor();
      assert.ok(actor?.visible);
      assert.equal(actor.parent, store.getState().scene, 'actor is not on the rotating platform');
      assert.deepEqual(actor.position.toArray(), [6.8, 0, -.35]);
      assert.equal(actor.rotation.y, walker.yaw);
      assert.equal(setWalkInput('stick', 1, 0), false, 'device does not reactivate walking');
      await act(async () => browse.setState({ inspecting: true, customizing: true }));
      assert.equal(roomActor(), actor);
      await garage();
      assert.equal(roomActor(), actor, 'actor is independent of detail loading');
      await settle(full);
      assert.equal(roomActor(), actor);
      await act(async () => drive.setState({ camera: 'Cockpit' }));
      assert.equal(roomActor(), actor, 'camera alone does not seat the character');
      await act(async () => alpha.getState().preview('camaro'));
      assert.equal(roomActor(), actor);
      await settle(camaro);
      assert.equal(roomActor(), actor);
      await act(async () => {
        studio.getState().setActiveTab(null);
        browse.setState({ inspecting: false, customizing: false });
      });
      assert.equal(roomActor(), actor);
      assert.deepEqual(actor.position.toArray(), [walker.x, 0, walker.z]);
      await render({ wardrobeOpen: true, characterOnly: true });
      assert.equal(roomActor(), undefined, 'wardrobe owns the only character');
      await render();
      assert.deepEqual(roomActor().position.toArray(), [walker.x, 0, walker.z]);
    });

    await t.test('Appearance reuses the roster car and Emotes promotes it without a blank or a later downgrade', async () => {
      await fresh(); await render();
      assert.deepEqual(assets.requests(), []);
      const car = visibleCar();
      assert.equal(car?.name, 'fleet:brz');
      await render({ wardrobeOpen: true, characterOnly: true, fittingRoom: true });
      assert.deepEqual(assets.requests(), []);
      assert.equal(visibleCar(), undefined, 'Appearance detaches the car');
      await render({ wardrobeOpen: true });
      assert.deepEqual(assets.requests(), [full]);
      assert.equal(visibleCar(), car, 'the same exterior stays visible while detailed Emotes loads');
      await settle(full);
      const detailed = visibleCar();
      assert.equal(detailed?.name, full);
      await render();
      assert.equal(visibleCar(), detailed);
      await garage();
      assert.equal(visibleCar(), detailed);
      assert.deepEqual(assets.requests(), [full]);
    });

    await t.test('a late Garage upgrade cannot replace a different selected hero', async () => {
      await fresh(); await render();
      await garage();
      assert.equal(visibleCar()?.name, 'fleet:brz');
      assert.deepEqual(assets.requests(), [full]);
      await act(async () => alpha.getState().preview('camaro'));
      await settle(camaro);
      const chosen = visibleCar();
      assert.equal(chosen?.name, camaro);
      await settle(full);
      assert.equal(visibleCar(), chosen);
    });

    await t.test('detailed inspection keeps the last painted vehicle until the latest selection loads', async () => {
      await fresh(); await garage(); await render(); await settle(full);
      const first = visibleCar();
      await act(async () => alpha.getState().preview('camaro'));
      assert.equal(visibleCar(), first, 'the previous vehicle stays visible during the next download');
      const ae86 = vehicleModelUrl('ae86');
      await act(async () => alpha.getState().preview('ae86'));
      assert.equal(visibleCar(), first, 'changing selection again does not blank the stage');
      await settle(camaro);
      assert.equal(visibleCar(), first, 'an obsolete response does not replace the displayed vehicle');
      await settle(ae86);
      assert.equal(visibleCar()?.name, ae86);
    });

    await t.test('boats without exteriors wait for explicit customization before loading full models', async () => {
      await fresh();
      await act(async () => alpha.getState().preview('louisiana'));
      await render();
      assert.deepEqual(assets.requests(), []);
      assert.equal(visibleCar(), undefined);
      const boat = vehicleModelUrl('louisiana');
      await garage();
      assert.deepEqual(assets.requests(), [boat]);
      await settle(boat);
      const detailed = visibleCar();
      assert.equal(detailed?.name, boat);
      await act(async () => studio.getState().setActiveTab(null));
      assert.equal(visibleCar(), detailed, 'Back retains the already loaded full boat');
    });

    await t.test('opening Garage or Emotes directly uses the full car on the first request', async () => {
      for (const entry of ['garage', 'emotes']) {
        await fresh();
        if (entry === 'garage') await garage();
        await render({ wardrobeOpen: entry === 'emotes' });
        assert.deepEqual(assets.requests(), [full]);
        await settle(full);
        assert.equal(visibleCar()?.name, full);
      }
    });

    await t.test('a failed detailed request leaves the roster car usable when going back', async () => {
      await fresh(); await render();
      const car = visibleCar();
      await garage();
      await settle(full, Error('Fixture detailed car is unavailable'));
      assert.equal(visibleCar(), car);
      assert.equal(studio.getState().availableVehicle, null);
      await act(async () => studio.getState().setActiveTab(null));
      assert.equal(visibleCar(), car);
      assert.equal(store.getState().scene.getObjectByName('missing-car'), undefined);
      await garage();
      assert.deepEqual(assets.requests(), [full, full], 'reopening retries the cleared detail request');
      assert.equal(visibleCar(), car, 'keep the exterior available during the retry');
      await settle(full);
      assert.equal(visibleCar()?.name, full);
    });

    await t.test('Play and Sandbox request the detailed car directly', async () => {
      for (const previewScreen of ['hero_select', 'sandbox_setup']) {
        await fresh(); await render({ previewScreen });
        assert.deepEqual(assets.requests(), [full], previewScreen);
        await settle(full);
        assert.equal(visibleCar()?.name, full);
      }
    });

    await t.test('the live preview keeps furniture clear from catalog to editor and restores the cockpit near plane', async () => {
      const { useVehicleBrowsePreview: browse } = await load('game/preview/vehicleBrowsePreviewStore.ts');
      const { usePreviewZoom: zoom, PREVIEW_ZOOM_LEVELS: levels } = await load('game/preview/previewZoomStore.ts');
      const { useCharacterPreviewStore: actor } = await load('game/characters/characterPreviewStore.ts');
      const { useGarageDrive: drive } = await load('game/preview/garageDriveStore.ts');
      await fresh();
      await render();
      const camera = store.getState().scene.getObjectByName('garage-preview-camera');
      let time = 0;
      const settleCamera = () => {
        for (let i = 0; i < 100; i++) store.getState().advance(time += .05);
        assert.ok(camera.near > 3, 'even before an orbit, the rack is in front of the near plane');
      };
      settleCamera();
      assert.ok(camera.view.offsetX > 100);
      const catalogScale = camera.zoom;
      await act(async () => browse.setState({ inspecting: true }));
      settleCamera();
      assert.equal(camera.view.offsetX, 0);
      assert.ok(camera.zoom > catalogScale, 'closing the catalog makes room for a larger view');
      const fittedScale = camera.zoom;
      await act(async () => zoom.setState({ level: levels.length - 1 }));
      settleCamera();
      assert.ok(Math.abs(camera.zoom / fittedScale - 3) < .0001);
      await act(async () => {
        zoom.setState({ level: 0 });
        browse.setState({ customizing: true });
      });
      settleCamera();
      assert.ok(camera.view.offsetX > 100);
      await act(async () => browse.setState({ customizing: false, inspecting: false }));
      await garage();
      await settle(full);
      await act(async () => actor.setState({ viewport: { left: 10, top: 40, width: 550, height: 440 } }));
      settleCamera();
      assert.equal(camera.view.offsetX, 217);
      assert.equal(camera.view.offsetY, 35);
      await act(async () => drive.setState({ panelsHidden: true }));
      settleCamera();
      assert.equal(camera.view.offsetX, 0);
      assert.equal(camera.view.offsetY, 0);
      await act(async () => drive.setState({ camera: 'Cockpit' }));
      store.getState().advance(time + .05);
      assert.equal(camera.near, .04);
    });
  } finally {
    if (renderer) await act(async () => renderer.unmount());
    await vite?.close();
    dom.window.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});
