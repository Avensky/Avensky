import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRoot, extend } from '@react-three/fiber';
import { act, createElement as h } from 'react';
import { JSDOM } from 'jsdom';
import * as THREE from 'three';
import { createServer } from 'vite';

export const frontend = fileURLToPath(new URL('../..', import.meta.url));
export const repository = resolve(frontend, '..');
const surfaces = 'virtual:vehicle-browser-fixture';

/** Controlled loader boundary, not a network or GPU benchmark. */
function controlledAssets(trace, kind) {
  const entries = new Map();
  const entryFor = url => {
    let entry = entries.get(url);
    if (!entry) {
      entry = { ...Promise.withResolvers(), settled: false };
      entries.set(url, entry);
      trace.push({ kind, url });
    }
    return entry;
  };
  return {
    entries,
    read(url) {
      const entry = entryFor(url);
      if (entry.error) throw entry.error;
      if (!entry.result) throw entry.promise;
      return entry.result;
    },
    load(url) { return entryFor(url).promise; },
    settle(url, error) {
      const entry = entries.get(url);
      assert(entry, 'requested ' + url);
      assert(!entry.settled, 'settled once ' + url);
      entry.settled = true;
      if (error) {
        entry.error = error;
        // Suspense reads throw the stored error after their promise resolves.
        // GLTFLoader consumers instead observe the rejected load promise.
        if (kind === 'full') entry.resolve();
        else entry.reject(error);
      } else {
        const scene = new THREE.Group();
        scene.name = url;
        const material = new THREE.MeshStandardMaterial({ map: new THREE.Texture(), color: 0x777777 });
        material.name = 'paint';
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 1, 4), material);
        mesh.name = 'paint';
        scene.add(mesh);
        entry.result = { scene, material };
        entry.resolve(entry.result);
      }
    },
  };
}

/**
 * Real VehiclePreview routing, StagedVehiclePreviewModel, fleet cache/policy,
 * selection/capability stores, and detailed model preparation. Only unrelated
 * garage/driver art and the two GLTF loader entry points are substituted.
 */
export async function vehicleBrowserFixture({ baseline, release = null, width = 960, height = 540, holdFleetModule = false } = {}) {
  const trace = [], full = controlledAssets(trace, 'full'), lod = controlledAssets(trace, 'lod');
  const fleetGate = holdFleetModule ? Promise.withResolvers() : null;
  const fleetFinished = holdFleetModule ? Promise.withResolvers() : null;
  let fleetModuleRequests = 0;
  let archive, vite, renderer, canvasStore, sourceRoot = repository;
  const previous = new Map();
  const dom = new JSDOM('<canvas></canvas>', { url: 'http://localhost/', pretendToBeVisual: true });
  const frames = new Map();
  let serial = 0;
  const frame = callback => { const id = ++serial; frames.set(id, callback); return id; };
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document,
    localStorage: dom.window.localStorage, IS_REACT_ACT_ENVIRONMENT: true,
    requestAnimationFrame: frame, cancelAnimationFrame: id => frames.delete(id),
  })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  window.requestAnimationFrame = frame;
  window.cancelAnimationFrame = id => frames.delete(id);
  async function paint() {
    // Individual frames allow production usePreviewPaint to commit its actual
    // ready callback; the renderer is never used to infer physical paint time.
    for (let i = 0; i < 3; i++) await act(async () => {
      const pending = [...frames]; frames.clear();
      for (const [, callback] of pending) callback(performance.now());
      await Promise.resolve();
    });
  }
  async function close() {
    if (renderer) await act(async () => renderer.unmount());
    fleetGate?.resolve();
    if (fleetModuleRequests) await fleetFinished?.promise;
    await vite?.close();
    if (archive) await rm(archive, { recursive: true, force: true });
    dom.window.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
  try {
    if (baseline) {
      archive = await mkdtemp(resolve(tmpdir(), 'avensky-browser-baseline-'));
      const tar = execFileSync('git', ['archive', baseline, 'frontend/src'], { cwd: repository, maxBuffer: 64 * 1024 * 1024 });
      execFileSync('tar', ['-xf', '-', '-C', archive], { input: tar });
      sourceRoot = archive;
    }
    const unrelated = ['GarageDriver', 'GarageEnvironment', 'PreviewTurntable', 'FittingMirrorDisplay', 'PreviewLoadingSeal'];
    vite = await createServer({ root: frontend, appType: 'custom', logLevel: 'error',
      optimizeDeps: { noDiscovery: true, include: [] },
      server: { middlewareMode: true, hmr: false, ws: false, watch: null },
      define: { __HEROES_VEHICLE_PREVIEWS__: '{}', __STAGING_ASSET_RELEASE__: JSON.stringify(release) },
      plugins: [{ name: 'vehicle-browser-controlled-assets', enforce: 'pre',
        async transform(input, id) {
          let source = input;
          if (baseline && id.startsWith(resolve(frontend, 'src') + '/') && /\.(?:[cm]?[jt]sx?|json|css)$/.test(id)) {
            try { source = await readFile(resolve(sourceRoot, id.slice(repository.length + 1)), 'utf8'); }
            catch (error) { if (error.code !== 'ENOENT') throw error; }
          }
          if (id.endsWith('/VehiclePreview.tsx') || id.endsWith('/GarageDeviceActor.tsx')) {
            source = source.replace(/from ["']([^"']+)["']/g, (original, path) =>
              path === '@react-three/drei' || unrelated.includes(path.split('/').at(-1)) ? 'from "' + surfaces + '"' : original);
          }
          if (['StagedVehiclePreviewModel', 'VehiclePreviewModel', 'GarageFleetPreview', 'GarageParkedVehicle'].some(name => id.endsWith('/' + name + '.tsx')))
            source = source.replace(/from ["'](?:@react-three\/drei|\.\.\/\.\.\/assets\/useAssetGLTF)["']/g, 'from "' + surfaces + '"');
          if (id.endsWith('/GarageFleetPreview.tsx'))
            source = source.replace('from "./loadTrialPreview"', 'from "' + surfaces + '"');
          if (holdFleetModule && id.endsWith('/StagedVehiclePreviewModel.tsx'))
            source = source.replace('import("./FleetVehiclePreview")',
              'import("' + surfaces + '").then(async fixture => { try { await fixture.waitForFleetModule(); return await import("./FleetVehiclePreview"); } finally { fixture.finishFleetModule(); } })');
          if (id.endsWith('/fleetAssets.ts'))
            source = source.replace(/from ["']three\/examples\/jsm\/loaders\/(?:GLTFLoader|DRACOLoader)\.js["']/g, 'from "' + surfaces + '"');
          return source === input ? undefined : source;
        },
        resolveId(id) { if (id === surfaces) return '\0' + surfaces; },
        load(id) {
          if (id === '\0' + surfaces) return `
            import { createElement, useLayoutEffect } from 'react';
            let full, lod, fleetModule, finishModule;
            export const setLoaders = (read, load, wait, finish) => { full = read; lod = load; fleetModule = wait; finishModule = finish; };
            export const waitForFleetModule = () => fleetModule();
            export const finishFleetModule = () => finishModule();
            export const loadTrialPreview = async (path,signal) => {
              const model = await lod(path);
              signal.throwIfAborted();
              return model.scene;
            };
            export const useGLTF = path => full(path), useAssetGLTF = useGLTF;
            useAssetGLTF.clear = path => full.clear(path);
            export class DRACOLoader { setDecoderPath() { return this; } setWorkerLimit() { return this; } }
            export class GLTFLoader { setDRACOLoader() { return this; } loadAsync(path) { return lod(path); } }
            export const Html = () => createElement('group', { name: 'missing-car' });
            export const GarageDriver = () => null, PerspectiveCamera = () => null;
            export const FittingMirrorDisplay = () => null;
            export const PreviewLoadingStatus = ({ label }) => createElement('group', { name: 'loading:' + label });
            export const PreviewTurntable = ({ children, onReady, spin }) => createElement('group', {
              ref: onReady, name: 'browser-audit-turntable', userData: { spin },
            }, children);
            export const VehiclePlatform = () => null;
            export const GarageEnvironment = ({ onSettled }) => {
              useLayoutEffect(() => onSettled(), [onSettled]); return null;
            };
          `;
        },
      }],
    });
    const load = path => vite.ssrLoadModule('/src/' + path);
    const { VehiclePreview } = await load('game/preview/VehiclePreview.tsx');
    const { useVehicleStudioStore: studio } = await load('game/heroes/vehicleStudioStore.ts');
    const { useAlphaStore: alpha } = await load('store/alpha/alphaStore.ts');
    const { useHeroLoadouts: loadouts } = await load('vehicles/cosmetics/heroLoadouts.ts');
    const { usePreferencesStore: preferences } = await load('store/preferences/preferencesStore.ts');
    const browse = baseline ? null : (await load('game/preview/vehicleBrowsePreviewStore.ts')).useVehicleBrowsePreview;
    const { setLoaders } = await vite.ssrLoadModule(surfaces);
    full.read.clear = path => full.entries.delete(path);
    setLoaders(full.read, lod.load, () => { fleetModuleRequests++; return fleetGate?.promise; }, () => fleetFinished?.resolve());
    loadouts.getState().adopt('browser-audit-owner', 'brz');
    preferences.setState({ reducedMotion: true });
    alpha.getState().preview('brz');
    studio.getState().setActiveTab(null);
    extend(THREE);
    renderer = createRoot(document.querySelector('canvas'));
    await renderer.configure({ frameloop: 'never', size: { width, height, top: 0, left: 0 },
      gl: { render() {}, setSize() {}, setPixelRatio() {}, getPixelRatio: () => 1 } });
    let props = {};
    const render = async (next = {}) => {
      props = { ...props, ...next };
      await act(async () => {
        canvasStore = renderer.render(h(VehiclePreview, { previewScreen: 'heroes', awaitingHero: true, ...props }));
      });
      await paint();
    };
    const renderParked = async () => {
      const { GarageParkedVehicle } = await load('game/preview/GarageParkedVehicle.tsx');
      const { currentGarageVehicle } = await load('game/preview/garageProjection.ts');
      const { GARAGE_PARKING } = await load('game/preview/garageServiceLayout.ts');
      await act(async () => { canvasStore = renderer.render(h('group', {position: GARAGE_PARKING.position},
        h(GarageParkedVehicle, {model: currentGarageVehicle().model}))); });
      await paint();
    };
    const select = async id => {
      await act(async () => alpha.getState().preview(id));
      await paint();
    };
    const customize = async () => { await act(async () => studio.getState().setActiveTab('body')); await paint(); };
    const back = async () => { await act(async () => studio.getState().setActiveTab(null)); await paint(); };
    const settle = async (url, error) => {
      const owner = full.entries.has(url) ? full : lod;
      await act(async () => owner.settle(url, error)); await paint();
    };
    const ready = async predicate => {
      const deadline = performance.now() + 10000;
      while (!predicate()) {
        assert(performance.now() < deadline, 'fixture state became ready within 10 seconds');
        await act(async () => new Promise(resolve => setTimeout(resolve, 10)));
        await paint();
      }
    };
    const scene = () => canvasStore.getState().scene;
    const visible = () => {
      const values = [];
      scene().traverseVisible(object => { if (object.isMesh) values.push(object); });
      return values;
    };
    const renderedAsset = () => {
      let found;
      scene().traverseVisible(object => { if (trace.some(request => request.url === object.name)) found = object; });
      return found;
    };
    const fleetModule = {
      get requests() { return fleetModuleRequests; },
      async settle(error) {
        assert(fleetGate, 'the fixture holds the optional fleet module');
        await act(async () => {
          if (error) fleetGate.reject(error); else fleetGate.resolve();
          await fleetFinished.promise;
        });
        await paint();
      },
    };
    return { trace, full, lod, fleetModule, load, sourceRoot, render, renderParked, select, customize, back, settle, paint, ready,
      scene, visible, renderedAsset, alpha, studio, loadouts, browse, close };
  } catch (error) { await close(); throw error; }
}
