import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { act, createElement, useCallback } from 'react';
import { createRoot, extend } from '@react-three/fiber';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createServer } from 'vite';

test('actual local driver and on-foot presenters hand off the cached selected model and honor empty occupancy', async () => {
  const dom = new JSDOM('', { url: 'http://localhost/', pretendToBeVisual: true }), previous = new Map();
  dom.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document,
    localStorage: dom.window.localStorage, IS_REACT_ACT_ENVIRONMENT: true })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false },
    define: {
      __VILLAGER_MODEL_URL__: JSON.stringify('/fixture/vesper.glb'),
      __VILLAGER_PORTRAIT_URL__: JSON.stringify('/fixture/vesper.glb'),
      __ROOK_MODEL_URL__: 'null', __ROOK_PORTRAIT_URL__: 'null',
    },
    plugins: [{ name: 'road-hero-fixture', enforce: 'pre',
      resolveId(id, importer) {
        if (id === 'virtual:road-hero-fixture' || (id === '../../assets/useAssetGLTF' && importer?.endsWith('/HubCharacter.tsx')))
          return '\0road-hero-fixture';
      },
      load(id) {
        if (id === '\0road-hero-fixture') return `
          let scene;
          export function setSource(source) { scene = source; }
          export const useAssetGLTF = url => {
            if (url !== '/fixture/vesper.glb') throw new Error('Unexpected asset ' + url);
            return { scene };
          };
          useAssetGLTF.clear = () => {};
        `;
      },
    }],
    optimizeDeps: { noDiscovery: true, include: [] }, appType: 'custom', logLevel: 'error' });
  const renderer = createRoot(new EventTarget()); let clear;
  try {
    extend(THREE);
    await renderer.configure({ frameloop: 'never', size: { width: 640, height: 360, top: 0, left: 0 },
      gl: { render() {}, setSize() {}, setPixelRatio() {}, getPixelRatio: () => 1 } });
    const { usePreparedHero, clearPreparedLocalHero } = await vite.ssrLoadModule('/src/game/characters/usePreparedHero.ts'); clear = clearPreparedLocalHero;
    const { prepareVillager } = await vite.ssrLoadModule('/src/game/characters/villagerModel.ts');
    const { characterLook } = await vite.ssrLoadModule('/src/game/characters/characterCatalog.ts');
    const { GameplayDrivers } = await vite.ssrLoadModule('/src/vehicles/GameplayDrivers.tsx');
    const { HubAvatars } = await vite.ssrLoadModule('/src/game/hub/HubAvatars.tsx');
    const { useNetworkStore } = await vite.ssrLoadModule('/src/store/session/networkStore.ts');
    const { useDispatchStore } = await vite.ssrLoadModule('/src/store/missions/dispatchStore.ts');
    const { useHubStore } = await vite.ssrLoadModule('/src/game/hub/hubStore.ts');
    const { useHubTransitionStore } = await vite.ssrLoadModule('/src/game/hub/hubTransitionStore.ts');
    const { useDebugViewStore } = await vite.ssrLoadModule('/src/store/presentation/debugViewStore.ts');
    const { useVisualAlignmentStore } = await vite.ssrLoadModule('/src/store/presentation/visualAlignmentStore.ts');
    const choice = { id: 'mara-vega', outfit: 'dockwear' }, look = characterLook(choice);
    const { scene: source } = await new GLTFLoader().parseAsync(await readFile('tests/fixtures/villager-female-rig.json', 'utf8'), '');
    const assets = await vite.ssrLoadModule('virtual:road-hero-fixture');
    assets.setSource(source);
    const preview = { scene: source, look, garments: [] };
    let prepares = 0, original;
    const appearance = { body: 'female', skin: '#d49673', hair: '#4a251b', hairStyle: 'long', headwear: 'hat', headwearColor: '#eed29a', top: '#6f203f', bottom: '#172b4a' };
    const car = { id: 'owner', vehicle_id: 'brz', team: 'blue' };
    const remote = { id: 'peer', vehicle_id: 'brz', team: 'blue' };
    let tick = 0, rotation = [0, 0, 0, 1];
    const snapshot = occupied => ({ tick: ++tick, entities: [{ ...car, kind: 'car', room_id: 7,
      position: [20, 2, 10], rotation, speed: 0, rpm: 0, gear: 0,
      vehicle_mask: 0, player_mask: 0, ...(occupied ? { driver: appearance } : {}) },
      { ...remote, kind: 'car', room_id: 7, position: [0, 0, 0], rotation: [0, 0, 0, 1], speed: 0,
        rpm: 0, gear: 0, vehicle_mask: 0, player_mask: 0, driver: appearance }] });
    useNetworkStore.setState({ connected: true, playerId: car.id, room_id: 7, snapshot: snapshot(true) });
    useHubStore.setState({ world: 7, characters: { owner: choice, peer: choice }, actors: {} });
    useDebugViewStore.setState({ interpolationEnabled: false });
    useVisualAlignmentStore.setState({ reports: { owner: { model: 'brz', offset: [0, .2, 0] } } });
    function Garage({ active }) {
      const create = useCallback(() => { prepares++; return prepareVillager(source, { female: true, animateFace: true }); }, []);
      const model = usePreparedHero(create, preview, true, active); original ??= model;
      return createElement('group', { name: 'fixture-garage' }, model ? createElement('primitive', { object: model.root, dispose: null }) : null);
    }
    let store, time = 0;
    const render = (garage, world) => act(async () => {
      store = renderer.render(createElement('group', null, createElement(Garage, { active: garage }),
        world && createElement(GameplayDrivers, { cars: [car, remote] }), world && createElement(HubAvatars)));
    });
    const frame = () => act(async () => store.getState().advance(time += .05, false));
    await render(true, false); assert.equal(prepares, 1);
    await render(true, true); await frame();
    assert.equal(original.root.parent.name, 'fixture-garage', 'live incoming world waits for the garage lease');
    await render(false, true); await frame();
    assert.equal(prepares, 1); assert.equal(original.root.parent.name, 'hub-avatar-owner');
    assert(original.root.visible); assert.deepEqual(original.root.parent.position.toArray(), [20, 2.2, 10]);
    const roots = () => { let total = 0; store.getState().scene.traverse(object => { if (object === original.root) total++; }); return total; };
    assert.equal(roots(), 1, 'exactly one detailed local model is mounted');
    const drivers = store.getState().scene.getObjectByName('occupied-gameplay-drivers');
    assert.equal(drivers.getObjectsByProperty('isInstancedMesh', true).length, 0);
    const peer = drivers.getObjectByName('hub-avatar-peer');
    assert(peer?.getObjectByName('head'), 'a nearby driver uses the full remote hero rig');
    assert.notEqual(peer.getObjectByName('head'), original.root.getObjectByName('head'), 'peers own independent skeletons');
    await act(async () => useDispatchStore.setState({ board: {
      rideshare_cars: [{ player: 'owner', seats: ['rear_left', 'rear_right'] }],
    } })); await frame();
    const unloaded = drivers.getObjectByName('road-passenger-rideshare-owner-rear_left');
    assert.equal(unloaded.children.length, 0, 'a missing Dorian asset leaves the seat empty');
    const guest = drivers.getObjectByName('road-passenger-rideshare-owner-rear_right');
    assert(guest.getObjectByName('head'), 'the next assigned variant keeps its own Vesper rig');
    assert.notEqual(guest.getObjectByName('head'), peer.getObjectByName('head'));
    await act(async () => useDispatchStore.setState({ board: null })); await frame();
    assert.equal(drivers.getObjectByName('road-party-owner'), undefined, 'dispatch release removes the party');
    const preparing = { actorId: 'owner', vehicle: 'brz', kind: 'exit' };
    rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(.25, .6, -.18)).toArray();
    await act(async () => { useNetworkStore.setState({ snapshot: snapshot(true) }); useHubTransitionStore.setState({ preparing }); });
    for (let index = 0; index < 20; index++) await frame();
    assert.equal(prepares, 1); assert.equal(roots(), 1); assert(original.root.visible && original.root.parent.visible,
      'slow exit preparation keeps the same seated hero visible while the vehicle rig loads');
    await act(async () => useHubTransitionStore.setState({ preparing: null, awaiting: preparing })); await frame();
    assert.equal(roots(), 1); assert(original.root.visible && original.root.parent.visible,
      'the seated hero also remains visible while awaiting the first authoritative actor frame');
    const preparingParent = original.root.parent;
    assert(Math.abs(preparingParent.rotation.x) > .1 && Math.abs(preparingParent.rotation.z) > .1, 'pending hero follows the sloped car');
    await act(async () => {
      useNetworkStore.setState({ snapshot: snapshot(false) });
      useHubStore.setState({ actors: { owner: { id: 'owner', feet: [5, 0, 6], yaw: .2, speed: 0, grounded: true } } });
    }); await frame();
    assert.equal(original.root.parent, preparingParent, 'authority arrival keeps the same pending presenter');
    assert.equal(Math.abs(preparingParent.rotation.x), 0); assert.equal(Math.abs(preparingParent.rotation.z), 0);
    assert(Math.abs(preparingParent.rotation.y - .2) < 1e-8, 'vehicle pitch/roll cannot leak into the upright walking actor');
    await act(async () => {
      useHubTransitionStore.setState({ awaiting: null }); useHubStore.setState({ actors: {} });
      useNetworkStore.setState({ snapshot: snapshot(true) });
    }); await frame();
    await act(async () => useHubTransitionStore.setState({ preparing })); await frame();
    await act(async () => useHubTransitionStore.setState({ preparing: null })); await frame();
    assert.equal(prepares, 1); assert.equal(roots(), 1); assert(original.root.visible,
      'canceling preparation returns the same hero to ordinary driving');
    await act(async () => {
      useNetworkStore.setState({ snapshot: snapshot(false) });
      useHubStore.setState({ actors: { owner: { id: 'owner', feet: [5, 0, 6], yaw: .2, speed: 0, grounded: true } } });
    });
    await frame();
    assert.equal(prepares, 1); assert.equal(roots(), 1); assert(original.root.visible);
    assert.deepEqual(original.root.parent.position.toArray(), [5, 0, 6], 'the same hero now follows the on-foot actor');
    await act(async () => useHubStore.setState({ actors: { owner: {
      id: 'owner', feet: [5, 0, 6], yaw: .2, speed: 0, grounded: true,
      taxi: { stage: 'riding', driver: 'peer', seat: 'rear_right' },
    } } })); await frame();
    assert.equal(roots(), 1); assert.equal(prepares, 1); assert(original.root.visible);
    assert.equal(original.root.parent.name, 'road-passenger-owner');
    assert.equal(store.getState().scene.getObjectByName('hub-avatar-owner'), undefined);
    const riding = snapshot(false);
    riding.entities[1].position = [89, 3, -32];
    riding.entities[1].rotation = rotation;
    await act(async () => useNetworkStore.setState({ snapshot: riding })); await frame();
    const party = original.root.parent.parent;
    assert.equal(party.name, 'road-party-peer');
    assert(Math.abs(party.position.x - 89) < 1, 'local rider follows the booked vehicle outside remote culling range');
    assert.deepEqual(party.quaternion.toArray(), rotation, 'rider follows pitch, roll and yaw');
    await act(async () => useHubStore.setState({ actors: {} })); await frame();
    assert.equal(roots(), 0, 'an empty car without an on-foot actor does not gain a ghost occupant');
    await act(async () => useNetworkStore.setState({ snapshot: snapshot(true) })); await frame();
    assert.equal(roots(), 1); assert.equal(prepares, 1); assert(original.root.visible);
  } finally {
    await act(async () => renderer.unmount()); clear?.(); await vite.close(); dom.window.close();
    for (const [key, descriptor] of previous) if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key];
  }
});
