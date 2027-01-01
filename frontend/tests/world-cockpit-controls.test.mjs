import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { ClusterFlags } from '../src/store/telemetry/clusterMasks.ts';
import { ResourceFlags } from '../src/store/telemetry/resourceMasks.ts';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';
import { act, createElement as h } from 'react';
import { createRoot } from 'react-dom/client';

test('native cockpit controls keep stable ownership, deliberate activation and the assist bank', async (t) => {
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/', pretendToBeVisual: true });
  const old = new Map();
  let speaker;
  for (const [key, value] of Object.entries({
    Audio: class {
      constructor() { speaker = this; this.paused = true; }
      async play() { this.paused = false; this.onplay?.(); }
      pause() { this.paused = true; this.onpause?.(); }
    },
    window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement, Element: dom.window.Element,
    Event: dom.window.Event, CustomEvent: dom.window.CustomEvent, localStorage: dom.window.localStorage,
    requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
    cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window), IS_REACT_ACT_ENVIRONMENT: true,
  })) {
    old.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  dom.window.HTMLElement.prototype.attachEvent = () => {};
  dom.window.HTMLElement.prototype.detachEvent = () => {};
  dom.window.HTMLElement.prototype.setPointerCapture = function (id) { this.capturedPointer = id; };
  dom.window.HTMLElement.prototype.releasePointerCapture = function () { delete this.capturedPointer; };

  // Keep the real HUD composition, projected controls, TouchStick/HoldButton,
  // assist bank, routing and stores. Maps, combat art and other neighboring
  // displays are unrelated to these interaction boundaries.
  const neighbors = {
    BridgeLever: ['BridgeControls'], DrivingIgnition: ['DrivingIgnition'],
    TeammateHUD: ['TeammateHUD'], CombatNotices: ['CombatNotices'],
    VehicleHealthHUD: ['VehicleHealthHUD'], ActiveEffectsBar: ['ActiveEffectsBar'],
    EditorDriveBar: ['EditorDriveBar'], WeaponSelector: ['WeaponSelector'],
    ChatDock: ['ChatDock'], InspectionPanel: ['InspectionPanel'], HubHud: ['HubHud'],
    GameplayHeader: ['GameplayHeader'], TacticalWheel: ['CommsLauncher'],
    DrivingExitControl: ['DrivingExitControl'],
    DriveControls: ['DriveGearControl', 'ParkingBrakeControl'],
    VehicleAbilityActions: ['VehicleAbilityActions'], TurretJoystick: ['VehicleAimControls'],
    WheelArtwork: ['WheelArtwork'], ClimatePanel: ['ClimatePanel'],
    CabinPerformance: ['CabinPerformance'], HazardButton: ['HazardButton'],
  };
  const mocks = Object.fromEntries(Object.entries(neighbors).map(([name, exports]) => [name,
    exports.map(value => value === 'default' ? 'export default function Empty(){return null;}' : `export function ${value}(){return null;}`).join('\n'),
  ]));
  mocks.CenterCombatDock = 'export function CenterCombatDock({children}){return children;}';
  mocks.DrivingIgnition = 'import {createElement as h} from "react"; import {usePreferencesStore} from "/src/store/preferences/preferencesStore.ts"; export function DrivingIgnition(){return usePreferencesStore(s=>s.hudGroups.ignition) ? h("button",{"data-driving-ignition":true}) : null;}';
  mocks.FuturisticHUD = 'import {createElement as h} from "react"; export function FuturisticHUD({cockpit=false}){return cockpit ? null : h("div",{"data-futuristic-fallback":true});}';
  mocks.Minimap = 'import {createElement as h} from "react"; export function Minimap(){return h("div",{"data-floating-map":true});} export function ConsoleNavigationGlance(){return h("div",{"data-console-map":true});}';
  mocks.ConsoleDisplay = 'import {createElement as h} from "react"; export function ConsoleDisplay({showRadio,showMissions,compactMissions}){return h("div",{"data-floating-radio":showRadio,"data-mission-access":showMissions,"data-compact-missions":compactMissions});}';
  mocks.useMenuInputDevice = 'export const useMenuInputDevice=()=>"keyboard";';
  mocks.menuActions = 'export const createMenuActions=()=>({getActiveMenuId:()=>null});';
  mocks.garageParkingStore = 'import {create} from "zustand"; export const useGarageParking=create(()=>({departurePhase:null}));';
  mocks.garageEditorState = 'import {create} from "zustand"; export const useGarageEditor=create(()=>({page:null}));';
  mocks.matchHeroChange = 'export const canOpenVehicleSelection=()=>true;';
  mocks.hubStore = 'import {create} from "zustand"; export const useHubStore=create(()=>({world:null,actors:{},walkingVehicles:[]}));';
  const virtual = '\0world-cockpit-neighbor:';
  const server = await createServer({
    root: fileURLToPath(new URL('..', import.meta.url)),
    define: { __STAGING_ASSET_RELEASE__: 'null', __GARAGE_MODEL_URL__: '"/models/environment/garage.glb"' },
    server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error',
    optimizeDeps: { noDiscovery: true, include: [] },
    plugins: [{ name: 'world-cockpit-neighbors', enforce: 'pre',
      resolveId(id) {
        const name = id.split('/').at(-1).replace(/\.[cm]?[jt]sx?$/, '');
        if (Object.hasOwn(mocks, name)) return virtual + name;
      },
      load(id) { if (id.startsWith(virtual)) return mocks[id.slice(virtual.length)]; },
    }],
  });
  let root, owner;
  try {
    const load = path => server.ssrLoadModule('/src/' + path);
    const { DrivingHUD, DrivingOverlay } = await load('ui/DrivingHUD.tsx');
    const { bindDriverCockpit, bindCockpitBlocker, projectCockpitPanel, projectCockpitTarget, projectCockpitWheel, projectCockpitKeepout, useDriverCockpit } = await load('vehicles/cockpit/cockpitProjection.ts');
    const { bindCockpitKeepout } = await load('vehicles/cockpit/cockpitKeepouts.ts');
    const { useCockpitView: cockpitView } = await load('ui/Cockpit/cockpitView.ts');
    const { VehicleStatusPage } = await load('ui/Cockpit/panels/VehicleStatusPage.tsx');
    const { BrightnessPage } = await load('ui/Cockpit/panels/BrightnessPage.tsx');
    const { useVehicleEditorStore: vehicleEditor, DEFAULT_DRIVER } = await load('worldBuilder/vehicleEditor/vehicleEditorStore.ts');
    const { useSocialStore: social } = await load('store/social/socialStore.ts');
    const { useInputStore: input } = await load('store/input/inputStore.ts');
    const { useHudPanelsStore: panels } = await load('store/hud/hudPanelsStore.ts');
    const { useUIStore: ui } = await load('store/menus/uiStore.ts');
    const { useNetworkStore: network } = await load('store/session/networkStore.ts');
    const { useGameStore: game } = await load('store/presentation/gameStore.ts');
    const { watchRecoveryCamera, useRecoveryCameraStore: recoveryCamera } = await load('components/camera/recoveryCamera.ts');
    const { usePreferencesStore: prefs, DEFAULT_PREFERENCES, DEFAULT_HUD_GROUPS } = await load('store/preferences/index.ts');
    const { useVehicleConfigStore: config } = await load('store/session/vehicleConfigStore.ts');
    const { updateVehicleTelemetry, projectVehicleTelemetry, useVehicleTelemetryStore: telemetry } = await load('store/telemetry/vehicleTelemetryStore.ts');
    const { useWorldStore: world } = await load('store/world/worldStore.ts');
    const { PlayerFlags, VehicleFlags } = await load('store/input/protocol/inputMasks.ts');
    const entity = {
      id: 'driver', kind: 'car', vehicle_id: 'brz', room_id: 0, position: [0, 1, 0], rotation: [0, 0, 0, 1],
      speed: 0, rpm: 850, gear: 1, fuel: 30, temp: 93, engine_torque: 0,
      condition: .72, boost_fraction: .41, ultimate_fraction: .55,
      vehicle_mask: VehicleFlags.ENGINE_ON | VehicleFlags.ABS | VehicleFlags.TCS,
      player_mask: 0, cockpit_mask: 192, cabin_mask: 4 | 4096 | (2 << 10), resource_mask: 0, cluster_mask: 0,
    };
    let tick = 0, cameraEvents = 0;
    const fresh = () => {
      network.getState().setConnected(true); network.getState().setPlayerId('driver');
      config.getState().receive('driver', { max_speed: 70,
        hud: { cockpit_controls: true, cockpit_version: 7, telemetry_mask: 127, ambient_temp_c: 25 } });
      network.getState().setSnapshot({ tick: ++tick, entities: [{ ...entity }] }, performance.now());
      updateVehicleTelemetry();
    };
    const targets = () => Object.fromEntries(['wheel', 'lights', 'wipers', 'cruise', 'instruments'].map((key, index) => [key,
      { x: 100 + index * 220, y: 100, width: key === 'wheel' ? 200 : 44, height: key === 'wheel' ? 200 : 44, visible: true },
    ]));
    const by = label => {
      const element = document.querySelector(`[aria-label="${label}"]`);
      assert.ok(element, label); return element;
    };
    const hornHeld = () => Boolean(input.getState().input.playerMask & PlayerFlags.HONK);
    const pointer = async (element, type, id = 7, x = 247, y = 200, timeStamp) => act(async () => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.assign(event, { pointerId: id, pointerType: 'touch', button: 0, clientX: x, clientY: y });
      if (timeStamp !== undefined) Object.defineProperty(event, 'timeStamp', { value: timeStamp });
      element.dispatchEvent(event);
    });
    const click = async element => act(async () => element.click());
    const pointerClick = async (element, id = 7) => act(async () => {
      const event = new dom.window.MouseEvent('click', { bubbles:true, cancelable:true, detail:1 });
      Object.assign(event, { pointerId:id, pointerType:'touch' }); element.dispatchEvent(event);
    });
    const tap = async (element, id = 7) => {
      await pointer(element,'pointerdown',id); await pointer(element,'pointerup',id); await pointerClick(element,id);
    };
    const wheel = () => {
      const element = document.querySelector('.world-cockpit-wheel .steering-control');
      assert.ok(element, 'projected wheel');
      element.getBoundingClientRect = () => ({ x: 100, y: 100, left: 100, top: 100, right: 300, bottom: 300, width: 200, height: 200 });
      return element;
    };
    root = createRoot(document.getElementById('root'));
    const render = async () => act(async () => {
      fresh();
      root.render(h('main', {
        onPointerDown: () => cameraEvents++, onPointerMove: () => cameraEvents++,
        onPointerUp: () => cameraEvents++, onClick: () => cameraEvents++,
      }, h(DrivingHUD)));
    });
    t.beforeEach(async () => act(async () => {
      delete entity.health;
      root.render(null); owner?.dispose(); owner = bindDriverCockpit('driver', {wheel:true,instruments:true,stalks:true,console:true});
      input.getState().resetWorldControls();
      input.getState().setInput({ vehicleMask: entity.vehicle_mask });
      panels.setState({displayTab:"radio"});
      ui.setState({ screen: 'sandbox', overlay: null, isModeLoading: false });
      network.setState({room_id:0});
      cockpitView.setState({ integrated: true, gaugeDisplay: 'auto', consoleTab: 'nav', mapRange: 480, gaugePlacement: 'console' });
      game.setState({ editor: false, camera: 'FIRST_PERSON' });
      prefs.getState().update({ ...DEFAULT_PREFERENCES, steeringTravel: 1, researchHud: true,
        hudGroups: { ...Object.fromEntries(Object.keys(DEFAULT_HUD_GROUPS).map(key => [key, false])),
          wheel: true, stalks: true, gauges: true, assists: true, futuristic: true, pedals: true,
          minimap: true, display: true, climate: true, missions: true } });
      fresh(); owner.update(true, targets()); cameraEvents = 0;
    }));

    await t.test('Dashboard settings save the original needle HUD independently of the wheel, console and gauges visibility', async () => {
      await act(async () => root.render(h(BrightnessPage)));
      const modes = document.querySelector('[role="group"][aria-labelledby="gauge-display-label"]');
      const [auto, needles] = modes.querySelectorAll('button');
      const key = cockpitView.persist.getOptions().name;
      const rehydrate = async state => {
        localStorage.setItem(key, JSON.stringify({ state, version: 0 }));
        await act(async () => { await cockpitView.persist.rehydrate(); });
      };
      for (const saved of [{ consoleTab: 'radio' }, { gaugeDisplay: 'unknown', consoleTab: 'radio' }]) {
        await rehydrate(saved);
        assert.equal(auto.getAttribute('aria-pressed'), 'true');
        assert.equal(cockpitView.getState().consoleTab, 'radio');
      }
      assert.equal(needles.textContent, 'On-screen needle gauges');
      await click(needles);
      const saved = JSON.parse(localStorage.getItem(key)).state;
      assert.equal(saved.gaugeDisplay, 'on-screen');
      assert.equal(saved.integrated, true);
      assert.equal('centerConsole' in saved, false);
      assert.equal(saved.consoleTab, 'radio');
      await click(auto);
      await rehydrate(saved);
      assert.equal(needles.getAttribute('aria-pressed'), 'true');

      await render();
      const hud = () => document.querySelector('.instrument-hud .driving-dashboard');
      assert.equal(document.querySelectorAll('.driving-dashboard').length, 1);
      assert.equal(hud().querySelectorAll('.gauge-needle').length, 4);
      for (const label of ['Speed', 'Engine RPM', 'Fuel', 'Coolant temperature']) assert.ok(hud().querySelector(`[role="meter"][aria-label="${label}"]`));
      assert.ok(document.querySelector('.world-cockpit-wheel'));
      assert.ok(by('Open instrument and center console settings'));
      assert.equal(document.querySelector('.wheel-rotor, [data-floating-map], [data-floating-radio="true"]'), null);
      await act(async () => prefs.getState().setHudGroup('gauges', false));
      assert.equal(hud(), null);
      await act(async () => prefs.getState().setHudGroup('gauges', true));
      assert.ok(hud());
      await act(async () => root.render(h(DrivingHUD, { controlsOnly: true })));
      assert.equal(hud(), null);
      await render();
      await act(async () => owner.update(false, {}));
      const exterior = hud();
      assert.ok(exterior);
      await act(async () => cockpitView.setState({ gaugeDisplay: 'auto' }));
      assert.equal(hud(), exterior, 'an exterior view keeps its single existing gauge group in either mode');
      await act(async () => owner.update(true, targets()));
      assert.equal(hud(), null);
    });

    await t.test('on-screen needles keep one owner across the wreck and counted respawn, and defer a first mount when joining a wreck', async () => {
      await act(async () => cockpitView.setState({ gaugeDisplay: 'on-screen' }));
      await render();
      const dashboard = document.querySelector('.instrument-hud .driving-dashboard');
      assert.ok(dashboard);
      let stop;
      try {
        await act(async () => { stop = watchRecoveryCamera(); });
        entity.health = { hp: 0, max_hp: 100, defeated: true, respawn_remaining_s: 4, stats: { respawns: 3 } };
        await act(async () => { fresh(); owner.update(false, {}); });
        assert.equal(document.querySelector('.driving-hud').dataset.recovering, 'true');
        assert.equal(document.querySelector('.instrument-hud .driving-dashboard'), dashboard);
        const wreck = entity.health;
        entity.health = { ...wreck, hp: 100, defeated: false, stats: { respawns: 4 } };
        await act(async () => fresh());
        assert.equal(document.querySelector('.driving-hud').dataset.recovering, 'false');
        assert.equal(document.querySelector('.instrument-hud .driving-dashboard'), dashboard);
        await act(async () => owner.update(true, targets()));
        assert.equal(document.querySelector('.instrument-hud .driving-dashboard'), dashboard);
        assert.equal(document.querySelectorAll('.driving-dashboard').length, 1);
        assert.ok(document.querySelector('.world-cockpit-wheel'));
        assert.equal(cockpitView.getState().gaugeDisplay, 'on-screen');

        await act(async () => root.render(null));
        entity.health = wreck;
        await act(async () => { fresh(); owner.update(false, {}); });
        await render();
        assert.equal(document.querySelector('.driving-dashboard'), null);
        entity.health = { ...wreck, hp: 100, defeated: false, stats: { respawns: 4 } };
        await act(async () => fresh());
        assert.equal(document.querySelectorAll('.driving-dashboard').length, 1);
      } finally {
        await act(async () => { stop?.(); recoveryCamera.setState({ session: null }); });
      }
    });

    await t.test('temporary recovery keeps HUD owners and never mounts a fallback cockpit during exterior orbit', async () => {
      await render();
      const hud = document.querySelector('.driving-hud'), dock = document.querySelector('.drive-dock');
      assert.equal(document.querySelector('.driving-dashboard, .wheel-rotor'), null);
      entity.health = {hp:0,max_hp:100,defeated:true,respawn_remaining_s:12};
      await act(async () => { fresh(); owner.update(false, {}); });
      assert.equal(document.querySelector('.driving-hud'), hud, 'recovery retains the existing HUD owner');
      assert.equal(document.querySelector('.drive-dock'), dock, 'the physical input owner is retained while hidden');
      assert.equal(hud.dataset.recovering, 'true');
      assert.equal(document.querySelector('.driving-dashboard, .wheel-rotor, [data-futuristic-fallback]'), null,
        'leaving the native camera cannot mount the retired controls at impact');
      assert.equal(document.querySelector('[data-floating-map], [data-floating-radio="true"], .hud-climate'), null,
        'recovery does not build the floating map or load cabin widgets');
      assert.equal(document.querySelector('.world-cockpit-controls'), null, 'live projected hit targets release their ownership');
      entity.health.respawn_remaining_s = 0;
      await act(async () => fresh());
      assert.equal(hud.dataset.recovering, 'true', 'zero timer remains a temporary recovery state');
      entity.health = {...entity.health,hp:100,defeated:false};
      await act(async () => fresh());
      assert.equal(document.querySelector('.driving-dashboard, .wheel-rotor, [data-futuristic-fallback]'), null,
        'the recovered health packet cannot flash a legacy cockpit before its first projected frame');
      assert.equal(document.querySelector('[data-floating-map], [data-floating-radio="true"], .hud-climate'), null);
      await act(async () => owner.update(true, targets()));
      assert.equal(document.querySelector('.driving-hud'), hud);
      assert.equal(document.querySelector('.drive-dock'), dock);
      assert.equal(hud.dataset.recovering, 'false');
      assert.ok(document.querySelector('.world-cockpit-wheel'));
      await act(async () => owner.update(false, {}));
      assert.ok(document.querySelector('.driving-dashboard'), 'an ordinary live camera change can still use its normal dashboard');
    });

    await t.test('incomplete same-session recovery snapshots keep the native HUD family until confirmed alive', async () => {
      await render();
      const hud = document.querySelector('.driving-hud'), utilities = document.querySelector('.hud-utilities');
      const legacy = '.driving-dashboard, .wheel-rotor, [data-futuristic-fallback], [data-floating-map], [data-floating-radio="true"], .hud-climate';
      let stop;
      try {
        await act(async () => { stop = watchRecoveryCamera(); });
        entity.health = {hp:0,max_hp:100,defeated:true,respawn_remaining_s:9};
        await act(async () => { fresh(); owner.update(false, {}); });
        assert.equal(game.getState().camera, 'DEFAULT');
        const health = entity.health;
        delete entity.health;
        await act(async () => fresh());
        assert.equal(hud.dataset.recovering, 'true', 'missing health is not recovery');
        assert.equal(document.querySelector(legacy), null);
        await act(async () => {
          network.getState().setSnapshot({tick:++tick,entities:[]}, performance.now());
          owner.dispose();
        });
        assert.equal(hud.dataset.recovering, 'true', 'missing entity retains the valid recovery session');
        assert.equal(document.querySelector(legacy), null);
        entity.health = health;
        await act(async () => fresh());
        assert.equal(document.querySelector('.driving-hud'), hud);
        assert.equal(document.querySelector('.hud-utilities'), utilities);
        assert.equal(document.querySelector(legacy), null);
        await act(async () => { owner = bindDriverCockpit('driver', {wheel:true,instruments:true,stalks:true,console:true}); });
        entity.health = {...health,hp:100,defeated:false};
        await act(async () => fresh());
        assert.equal(hud.dataset.recovering, 'false');
        assert.equal(game.getState().camera, 'FIRST_PERSON');
        assert.equal(document.querySelector(legacy), null, 'native projection may arrive one frame after explicit recovery');
        await act(async () => owner.update(true, targets()));
        assert.ok(document.querySelector('.world-cockpit-wheel'));
      } finally {
        await act(async () => { stop?.(); recoveryCamera.setState({session:null}); });
      }
    });

    await t.test('joining an already disabled vehicle does not load a hidden legacy wheel', async () => {
      entity.health = {hp:0,max_hp:100,defeated:true,respawn_remaining_s:5};
      await act(async () => owner.update(false, {}));
      await render();
      assert.equal(document.querySelector('.driving-hud').dataset.recovering, 'true');
      assert.equal(document.querySelector('.driving-dashboard, .wheel-rotor, [data-futuristic-fallback]'), null);
      assert.equal(document.querySelector('[data-floating-map], [data-floating-radio="true"], .hud-climate'), null);
    });

    await t.test('selecting the projected wiper stalk opens its existing page without steering or camera events', async () => {
      await render();
      const stalk = by('Open wiper stalk controls, OFF');
      assert.equal(stalk.parentElement.hidden, false);
      await pointer(stalk, 'pointerdown'); await pointer(stalk, 'pointerup'); await click(stalk);
      assert.equal(ui.getState().overlay, 'cockpit');
      assert.equal(ui.getState().cockpitTab, 'wipers');
      assert.equal(input.getState().input.steer, 0);
      assert.equal(hornHeld(), false);
      assert.equal(cameraEvents, 0);
    });

    await t.test('horn hold never steers, ignores another pointer and releases on capture loss, menu opening and unmount', async () => {
      await render(); wheel();
      const horn = by('Horn');
      await pointer(horn, 'pointerdown');
      assert.equal(horn.capturedPointer, 7);
      assert.equal(hornHeld(), true);
      assert.equal(input.getState().input.steer, 0);
      await pointer(horn, 'pointerup', 99);
      assert.equal(hornHeld(), true, 'another pointer cannot release the horn owner');
      await pointer(horn, 'lostpointercapture');
      assert.equal(hornHeld(), false);
      await pointer(horn, 'pointerdown');
      await act(async () => ui.getState().openCockpit('lights'));
      assert.equal(hornHeld(), false, 'the menu blocks and releases the hold');
      await act(async () => ui.setState({ overlay: null }));
      await pointer(horn, 'pointerdown');
      assert.equal(hornHeld(), true);
      await act(async () => root.render(null));
      assert.equal(hornHeld(), false);
      assert.equal(input.getState().input.steer, 0);
      assert.equal(cameraEvents, 0);
    });

    await t.test('releasing the projected horn preserves a separate keyboard horn owner', async () => {
      await render();
      await act(async () => input.getState().setHeldPlayerFlag('keyboard', PlayerFlags.HONK, true));
      await pointer(by('Horn'), 'pointerdown');
      await pointer(by('Horn'), 'pointerup');
      assert.equal(hornHeld(), true);
      await act(async () => input.getState().setHeldPlayerFlag('keyboard', PlayerFlags.HONK, false));
      assert.equal(hornHeld(), false);
      assert.equal(input.getState().input.steer, 0);
    });

    await t.test('wheel drag owns steering without opening a menu or reaching outer camera handlers', async () => {
      await render();
      const control = wheel();
      await pointer(control, 'pointerdown');
      assert.ok(input.getState().input.steer > .4);
      await pointer(control, 'pointermove', 7, 155, 200);
      assert.ok(input.getState().input.steer < -.4);
      assert.equal(ui.getState().overlay, null);
      assert.equal(hornHeld(), false);
      await pointer(control, 'pointerup');
      assert.equal(input.getState().input.steer, 0);
      assert.equal(cameraEvents, 0);
      await pointer(control, 'pointerdown');
      await act(async () => ui.getState().openCockpit('wipers'));
      assert.equal(input.getState().input.steer, 0, 'opening a stalk page releases an active drag');
    });

    await t.test('mobile steering and pedals keep separate pointers and cancellation owners', async () => {
      await render();
      const control = wheel();
      await pointer(control, 'pointerdown', 11);
      const steer = input.getState().input.steer;
      assert.ok(steer > .4);
      await pointer(by('Accelerate'), 'pointerdown', 22);
      assert.equal(input.getState().input.throttle, 1);
      assert.equal(input.getState().input.steer, steer);
      await pointer(control, 'pointerup', 22);
      assert.equal(input.getState().input.steer, steer, 'pedal pointer cannot release steering');
      await pointer(control, 'pointercancel', 11);
      assert.equal(input.getState().input.steer, 0);
      assert.equal(input.getState().input.throttle, 1, 'wheel cancellation leaves the held pedal intact');
      await pointer(by('Accelerate'), 'lostpointercapture', 22);
      assert.equal(input.getState().input.throttle, 0);
      assert.equal(cameraEvents, 0);
    });

    await t.test('fitted glass zooms before opening a page and leaves steering live', async () => {
      const { bindBrzFocus, useBrzFocus } = await load('vehicles/cockpit/brzFocus.ts');
      const { Group, Vector3 } = await import('three');
      await render();
      const corners = [new Vector3(),new Vector3(),new Vector3(),new Vector3()];
      let focus;
      await act(async () => {
        focus = bindBrzFocus('driver', new Group(), {cluster:corners, console:corners, map:corners, pods:corners, switches:corners});
        cockpitView.setState({consoleTab:'radio'});
        owner.update(true, {...targets(),console:{x:500,y:350,width:85,height:37,visible:true}});
      });
      try {
        const face = by('Zoom in on dashboard instruments');
        await pointer(face,'pointerdown',31);
        await pointer(face,'pointermove',31,300,200);
        await pointer(face,'pointerup',31);
        await pointerClick(face,31);
        assert.equal(useBrzFocus.getState().target,null);
        await pointer(wheel(),'pointerdown',32,277,200);
        const steering = input.getState().input.steer;
        assert.notEqual(steering,0);
        await tap(face,33);
        assert.equal(useBrzFocus.getState().target,'cluster');
        assert.equal(input.getState().input.steer,steering);
        await tap(by('Return to driving view'),34);
        await pointer(wheel(),'pointerup',32);
        assert.equal(useBrzFocus.getState().target,null);
        await tap(by('Zoom in on center console'),35);
        assert.equal(useBrzFocus.getState().target,'console');
        assert.equal(ui.getState().overlay,null);
        await tap(by('Open center console radio'),36);
        assert.equal(ui.getState().cockpitTab,'radio');
        await act(async () => { ui.setState({overlay:null}); focus.reset(); });
        assert.equal(document.querySelector('.brz-focus-strip'),null);
        await act(async () => cockpitView.setState({ consoleTab:'nav' }));
        await tap(by('Expand dashboard map'),41);
        assert.equal(useBrzFocus.getState().target, 'map');
        assert.equal(ui.getState().overlay, null);
        assert.ok(by('Set destination on dashboard map'));
        await tap(by('Zoom in on roads'),42);
        assert.equal(cockpitView.getState().mapRange, 240);
        const visit = (name, id) => tap([...document.querySelectorAll('.brz-focus-strip button')]
          .find(button => button.textContent.trim() === name), id);
        await visit('Keys',43);
        assert.ok(document.querySelector('.brz-cabin-actions'));
        await visit('Pods',44);
        assert.equal(useBrzFocus.getState().target,'pods');
        await visit('Back',45);
        assert.equal(useBrzFocus.getState().target,null);
        assert.equal(document.querySelector('.brz-cabin-actions'),null);
        const cluster = by('Zoom in on dashboard instruments');
        await pointer(cluster,'pointerdown',37,200,200,100);
        await pointer(cluster,'pointerup',37,200,200,750);
        assert.equal(ui.getState().cockpitTab,'brightness');
        assert.equal(useBrzFocus.getState().target,null);
      } finally {
        await act(async () => { focus.dispose(); ui.setState({overlay:null}); });
      }
    });

    await t.test('small native screen opens the selected full page without bringing back floating widgets when it leaves view', async () => {
      await render();
      assert.equal(document.querySelector('[data-floating-map]'),null,'prepared native console owns the map before a target is reachable');
      const projected = { ...targets(), console:{x:500,y:350,width:85,height:37,visible:true} };
      await act(async () => owner.update(true,projected));
      assert.equal(document.querySelector('[data-floating-radio="true"]'),null);
      assert.equal(document.querySelector('[data-mission-access="true"]'), null);
      assert.equal(document.querySelector('.utility-climate'),null);
      assert.equal(document.querySelector('.center-console-display'),null,'no floating console artwork');
      assert.equal(document.querySelector('[data-console-map]'),null,'navigation is drawn by the vehicle material');
      assert.equal(document.querySelectorAll('.world-cockpit-console button').length,1,'small face is one exact screen target');
      for (const [page,selected,label] of [['navigation','nav','navigation'],['radio','radio','radio'],['vehicle','car','car controls']]) {
        await act(async () => ui.getState().openCockpit(page));
        assert.equal(cockpitView.getState().consoleTab,selected,'explicit full-page selection also selects the physical screen');
        await act(async () => ui.setState({overlay:null}));
        await pointer(wheel(),'pointerdown',11);
        await tap(by(`Open center console ${label}`),22);
        if (selected === 'nav') {
          assert.equal(ui.getState().overlay,'phone');
          assert.equal(ui.getState().phoneApp,'map');
        } else {
          assert.equal(ui.getState().overlay,'cockpit');
          assert.equal(ui.getState().cockpitTab,page);
        }
        assert.equal(input.getState().input.steer,0,'full controls release driving input');
        assert.equal(cameraEvents,0);
      }
      await act(async () => {ui.setState({overlay:null});projected.console.visible=false;owner.update(true,projected);});
      assert.equal(document.querySelector('.world-cockpit-console'),null);
      assert.equal(document.querySelector('[data-floating-map]'),null,'looking away cannot remount the old map');
      assert.equal(document.querySelector('[data-floating-radio="true"]'),null);
      const key = cockpitView.persist.getOptions().name;
      localStorage.setItem(key, JSON.stringify({ state: { integrated:true, centerConsole:false, consoleTab:'nav', mapRange:480 }, version:0 }));
      await act(async () => cockpitView.persist.rehydrate());
      assert.equal(document.querySelector('[data-floating-map], [data-floating-radio="true"]'),null,'legacy split display cannot duplicate the visible console');
      assert.equal(cockpitView.getState().mapRange,480);
      await act(async () => { cockpitView.setState({integrated:false}); owner.update(false,{}); });
      assert.ok(document.querySelector('[data-floating-map]'),'leaving integrated mode restores ordinary access');
      assert.ok(document.querySelector('[data-floating-radio="true"]'));
      assert.equal(prefs.getState().hudGroups.climate,true,'view changes never overwrite saved visibility');
    });

    await t.test('large physical face selects pages with the keyboard and opens full controls only on explicit confirmation', async () => {
      await render();
      const projected = {...targets(),console:{x:500,y:350,width:420,height:275,visible:true},racingGauges:{x:500,y:290,width:200,height:44,visible:true}};
      await act(async () => owner.update(true,projected));
      const nav = by('Open center console navigation');
      const key = key => act(async () => nav.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true})));
      assert.equal(nav.style.height, '100%');
      assert.equal(document.querySelector('.native-console-tabs'), null);
      await key('End');
      assert.equal(cockpitView.getState().consoleTab,'car');
      await key('ArrowLeft');
      assert.equal(cockpitView.getState().consoleTab,'radio');
      assert.equal(ui.getState().overlay,null);
      await tap(by('Open center console radio'));
      assert.equal(ui.getState().cockpitTab,'radio');
      await act(async () => ui.setState({overlay:null}));
      await act(async () => by('Open center console radio').dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true})));
      assert.equal(ui.getState().overlay,'cockpit');
      await act(async () => ui.setState({overlay:null}));
      await tap(by('Open vehicle health and racing gauge readings'));
      assert.equal(ui.getState().cockpitTab,'vehicle');
      assert.equal(input.getState().input.steer,0);
      assert.equal(cameraEvents,0);
    });

    await t.test('hover and focus on physical instruments, stalks and screen never open a HUD menu', async () => {
      await render();
      await act(async () => owner.update(true,{...targets(),console:{x:500,y:350,width:420,height:275,visible:true},racingGauges:{x:500,y:290,width:200,height:44,visible:true}}));
      const controls = [...document.querySelectorAll('.world-cockpit-target button')];
      assert.ok(controls.length >= 6);
      assert.equal(document.querySelectorAll(".world-cockpit-console button").length,1);
      for (const control of controls) {
        await act(async () => {
          control.dispatchEvent(new Event('pointerover',{bubbles:true}));
          control.dispatchEvent(new Event('pointerenter',{bubbles:true}));
          control.dispatchEvent(new dom.window.MouseEvent('mouseover',{bubbles:true}));
          control.focus();
        });
        assert.equal(ui.getState().overlay,null,control.getAttribute('aria-label'));
        assert.equal(cockpitView.getState().consoleTab,'nav');
        assert.equal(input.getState().input.steer,0);
        assert.equal(hornHeld(),false);
        assert.equal(control.hasAttribute('title'),false,'hover has no tooltip resembling a second instrument');
      }
      assert.equal(cameraEvents,0);
    });

    await t.test('the real knob separates turning from power and adjacent keys retain independent targets', async () => {
      const { bindBrzActions } = await load('vehicles/cockpit/brzActions.ts');
      const { prepareBrzRadioControls } = await load('vehicles/cockpit/brzRadioControls.ts');
      const { useRadioStore: radio } = await load('store/radio/radioStore.ts');
      const { Group, Vector3, PerspectiveCamera } = await import('three');
      const model = new Group(), camera = new PerspectiveCamera(60, 2, .05, 10);
      camera.updateMatrixWorld(true);
      const size = { width: 800, height: 400 };
      radio.setState({ powered: true, volume: .6, muted: false });
      const pulses = [];
      const knobs = prepareBrzRadioControls({setRadioKnob:(...args)=>pulses.push(args),pressRadioKey:()=>assert.fail("knob pressed a button")},
        {left:new Vector3(-.03,0,-1), right:new Vector3(.03,0,-1)});
      let binding;
      try {
        await render();
        await act(async () => { owner.update(true, targets()); binding = bindBrzActions(knobs.actions); });
        binding.update(model, camera, size, true);
        const button = by('Radio power and volume'), other = by('Radio play, pause and track selection');
        assert.equal(button.parentElement.hidden,false);
        assert.equal(other.parentElement.hidden,false);
        assert.match(button.parentElement.style.clipPath,/polygon/);
        assert.notEqual(button.parentElement.style.clipPath,other.parentElement.style.clipPath);
        button.getBoundingClientRect = () => ({ left: 80, top: 80, width: 40, height: 40 });
        await pointer(button,'pointerdown',7,100,100);
        await pointer(button,'pointermove',7,100,82);
        await pointer(button,'pointerup',7,100,82);
        await pointerClick(button);
        assert.equal(radio.getState().volume,.7);
        assert.equal(radio.getState().powered,true);
        assert.equal(pulses.filter(a=>a[2]).length,0,'a dial turn cannot depress the knob');
        await pointer(button,'pointerdown');
        await pointer(button,'pointercancel');
        await pointerClick(button);
        assert.equal(radio.getState().powered,true);
        await tap(button);
        assert.equal(radio.getState().powered,false);
        assert.equal(cockpitView.getState().consoleTab,'nav','turning and pressing the volume knob retain GPS');
        assert.equal(radio.getState().volume,.7);
        assert.equal(radio.getState().muted,false);
        assert.equal(pulses.filter(a=>a[2]).length,1);
        assert.equal(pulses.at(-1)[0],'left');
        await pointer(button,'pointerdown');
        binding.update(model,camera,size,false);
        await pointer(button,'pointerup');
        assert.equal(radio.getState().powered,false,'the dial lost its projection during the gesture');
        assert.equal(input.getState().input.steer,0);
        binding.update(model,camera,size,false);
        assert.equal(button.parentElement.hidden,true);
        binding.update(model,camera,size,true);
        camera.rotation.y=Math.PI; camera.updateMatrixWorld(true);
        binding.update(model,camera,size,true);
        assert.equal(button.parentElement.hidden,true,'controls behind the driver cannot intercept a tap');
      } finally {
        await act(async()=>{binding?.dispose();knobs.dispose();radio.setState({powered:true,volume:.6});});
      }
    });
    await t.test('both banks of radio keys work independently of knob power and driving input', async () => {
      const { bindBrzActions } = await load('vehicles/cockpit/brzActions.ts');
      const { prepareBrzRadioControls } = await load('vehicles/cockpit/brzRadioControls.ts');
      const { BRZ_RADIO_KNOBS } = await load('vehicles/cockpit/brzStackHardware.ts');
      const { useRadioStore: radio, radioStations, tuneRadioStation, stopRadio } = await load('store/radio/radioStore.ts');
      const { Group, PerspectiveCamera } = await import('three');
      const model = new Group(), camera = new PerspectiveCamera(60, 2, .05, 10);
      camera.position.set(0,.70,1); camera.updateMatrixWorld(true);
      const stations = radioStations.filter(station => station.tracks.length);
      assert.ok(stations.length >= 2);
      const presses = [], panel = prepareBrzRadioControls({
        setRadioKnob: () => {}, pressRadioKey: index => presses.push(index),
      }, BRZ_RADIO_KNOBS);
      let binding;
      const project = () => binding.update(model,camera,{width:800,height:400},true);
      try {
        await render();
        await act(async () => {
          radio.setState({powered:true,muted:false,playing:false,stationId:stations[0].id});
          binding = bindBrzActions(panel.actions);
        });
        project();
        const hold = async button => {
          await pointer(button,'pointerdown',7,247,200,100);
          await pointer(button,'pointerup',7,247,200,680);
          await pointerClick(button);
        };
        const power = by('Radio power'), up = by('Raise radio volume'), down = by('Lower radio volume');
        const next = by('Next song'), prev = by('Previous song'), nav = by('Show navigation or change map zoom');
        const track = by('Radio play, pause and track selection');
        assert.equal(panel.actions[0].point, BRZ_RADIO_KNOBS.left);
        assert.equal(panel.actions[1].point, BRZ_RADIO_KNOBS.right);
        await pointer(power,'pointerdown'); await pointer(power,'pointercancel'); await pointerClick(power);
        assert.deepEqual(presses,[]);
        await act(async () => tuneRadioStation(stations[0].id, stations[0].tracks[0].id));
        const media = speaker, source = media.src;
        assert.equal(radio.getState().playing,true);
        await tap(next);
        assert.equal(radio.getState().stationId,stations[0].id);
        assert.notEqual(media.src,source);
        assert.equal(radio.getState().trackIndex,1);
        media.currentTime = 10;
        await tap(prev);
        assert.equal(media.src,source,'previous skips songs even beyond the replay threshold');
        await tap(next); await tap(next); await tap(next);
        assert.equal(radio.getState().trackIndex,3);
        assert.equal(panel.stationNotice(),'TRACK 4');
        await tap(track); assert.equal(media.paused,true);
        await tap(track); assert.equal(media.paused,false);
        await tap(up); await tap(up); await tap(down);
        assert.equal(media.volume,.65);
        assert.equal(panel.stationNotice(),'VOL 65');
        await hold(power);
        assert.equal(radio.getState().powered,true);
        assert.equal(media.volume,0);
        await hold(power);
        assert.equal(media.volume,.65);
        await tap(power); project();
        assert.equal(power.getAttribute('aria-pressed'),'false');
        assert.equal(radio.getState().playing,false);
        assert.equal(media.paused,true);
        const index = radio.getState().trackIndex;
        await tap(next); await tap(up);
        assert.equal(radio.getState().trackIndex,index);
        assert.equal(radio.getState().volume,.65);
        assert.equal(panel.stationNotice(),'RADIO OFF');
        assert.equal(cockpitView.getState().consoleTab,'nav');
        await tap(nav);
        assert.equal(cockpitView.getState().mapRange,240);
        assert.equal(ui.getState().overlay,null);
        await hold(prev);
        assert.equal(radio.getState().stationId,stations.at(-1).id);
        assert.equal(panel.stationNotice(),stations.at(-1).name);
        await hold(next);
        assert.equal(radio.getState().stationId,stations[0].id);
        assert.equal(panel.stationNotice(),stations[0].name);
        assert.equal(radio.getState().powered,false);
        assert.equal(media.paused,true);
        await tap(power); project();
        assert.equal(power.getAttribute('aria-pressed'),'true');
        assert.equal(media.paused,false);
        assert.equal(media.volume,.65);
        assert.equal(speaker,media,'one transport serves all radio actions');
        assert.deepEqual(presses,[5,3,5,5,5,0,0,2,1,1,1,5,0,4,3,5,1]);
        await hold(nav);
        assert.equal(ui.getState().overlay,'cockpit');
        assert.equal(ui.getState().cockpitTab,'radio');
        assert.equal(presses.at(-1),4);
        assert.equal(cockpitView.getState().consoleTab,'radio');
        await act(async () => ui.setState({overlay:null}));
        await tap(nav);
        assert.equal(cockpitView.getState().consoleTab,'nav');
        assert.equal(cockpitView.getState().mapRange,240,'returning from radio preserves zoom');
        assert.equal(input.getState().input.steer,0);
        assert.equal(cameraEvents,0);
      } finally {
        await act(async () => { binding?.dispose(); panel.dispose(); stopRadio(); radio.setState({powered:true,muted:false,volume:.6}); });
      }
    });

    await t.test('dashboard tap and hold share one contact and recheck the projected switch on release', async () => {
      const { bindBrzActions } = await load('vehicles/cockpit/brzActions.ts');
      const { Group, PerspectiveCamera, Vector3 } = await import('three');
      const model = new Group(), camera = new PerspectiveCamera(60, 2, .05, 10);
      const calls = [];
      let enabled = true, binding;
      const project = active => binding.update(model, camera, { width: 800, height: 400 }, active);
      try {
        await render();
        await act(async () => {
          binding = bindBrzActions([
            { id: 'window', label: 'Window shortcut', point: new Vector3(0,0,-1), radius: .01, minimum: 44,
              enabled: () => enabled, activate: () => calls.push('driver'), activateHeld: () => calls.push('passenger') },
            { id: 'lock', label: 'Lock shortcut', point: new Vector3(.09,0,-1), radius: .01, activate: () => calls.push('lock') },
          ]);
        });
        project(true);
        const key = by('Window shortcut'), lock = by('Lock shortcut');
        assert.equal(key.parentElement.style.width, '44px');
        assert.equal(lock.parentElement.style.width, '36px');
        assert.match(key.parentElement.style.clipPath, /37\.5px/, 'clip the 44px pad at the midpoint to its neighbor');
        const menu = () => new dom.window.MouseEvent('contextmenu', { bubbles: true, cancelable: true });
        assert.equal(key.dispatchEvent(menu()), false);
        assert.equal(lock.dispatchEvent(menu()), true);
        const down = () => pointer(key, 'pointerdown', 7, 400, 200, 100);
        const up = (time = 600, id = 7) => pointer(key, 'pointerup', id, 400, 200, time);
        await down(); await up(599); await pointerClick(key);
        assert.deepEqual(calls, ['driver']);
        await down(); await up(650, 8); await pointerClick(key, 8);
        assert.deepEqual(calls, ['driver']);
        await up();
        assert.deepEqual(calls, ['driver', 'passenger'], 'a hold works even without a synthetic click');
        await pointerClick(key);
        await down(); await pointer(key, 'pointercancel'); await up(); await pointerClick(key);
        await down(); await pointer(key, 'pointermove', 7, 409, 200); await up(); await pointerClick(key);
        await down(); enabled = false; await up(); enabled = true; await pointerClick(key);
        await down(); project(false); await up(); project(true); await pointerClick(key);
        await down();
        await act(async () => ui.getState().openCockpit('lights'));
        await act(async () => ui.setState({ overlay: null }));
        await up(); await pointerClick(key);
        assert.deepEqual(calls, ['driver', 'passenger']);
        await click(key);
        for (const shiftKey of [false, true]) {
          await act(async () => key.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', shiftKey, bubbles: true })));
        }
        assert.deepEqual(calls, ['driver', 'passenger', 'driver', 'driver', 'passenger']);
        await down();
        await act(async () => {
          binding = bindBrzActions([{ id: 'window', label: 'Replacement window', point: new Vector3(0,0,-1),
            radius: .01, minimum: 44, activate: () => calls.push('tap'), activateHeld: () => calls.push('held') }]);
        });
        project(true);
        await up(); await pointerClick(key);
        assert.equal(calls.length, 5, 'a replacement car cannot inherit an in-flight touch');
        assert.equal(cameraEvents, 0);
      } finally {
        await act(async () => binding?.dispose());
      }
    });
    await t.test('dragged, cancelled or foreign pointer releases cannot activate physical screen controls', async () => {
      await render();
      const control = by('Open wiper stalk controls, OFF');
      await pointer(control,'pointerdown',7);
      await pointer(control,'pointermove',7,300,200);
      await pointer(control,'pointerup',7,300,200);
      await pointerClick(control,7);
      assert.equal(ui.getState().overlay,null,'a drag is not a tap');
      await pointer(control,'pointerdown',7);
      await pointer(control,'pointercancel',7);
      await pointer(control,'pointerup',7);
      await pointerClick(control,7);
      assert.equal(ui.getState().overlay,null,'a cancelled contact cannot open a page');
      await pointer(control,'pointerdown',7);
      await pointer(control,'pointerup',99);
      await pointerClick(control,99);
      assert.equal(ui.getState().overlay,null,'a foreign pointer cannot confirm this press');
      await pointer(control,'pointercancel',99);
      await pointer(control,'pointerup',7);
      await pointer(control,'lostpointercapture',7);
      await pointerClick(control,7);
      assert.equal(ui.getState().overlay,'cockpit','a normal release followed by implicit capture loss still confirms the owning tap');
      assert.equal(ui.getState().cockpitTab,'wipers');
      await act(async () => ui.setState({overlay:null}));
      await pointer(control,'pointerdown',7);
      await act(async () => ui.getState().openCockpit('lights'));
      await act(async () => ui.setState({overlay:null}));
      await pointer(control,'pointerup',7); await pointerClick(control,7);
      assert.equal(ui.getState().overlay,null,'opening another page cancels the old contact even after closing it');
      assert.equal(cameraEvents,0);
    });

    await t.test('tire limits use every mounted wheel, cool while parked and clear on service', async () => {
      const original = telemetry.getState().data;
      const front = [[60,75],[64,99]], rear = [[70,97],[74,96]];
      const rig = [...front,...rear,[90,70],[88,86],[84,68],[97,21],[100,54],[92,20]];
      const wheels = rig.map(() => ({}));
      const report = async (tire_condition, props = {}, now = 1010) => {
        const data = projectVehicleTelemetry({...entity,vehicle_mask:0,wheels,tire_condition,...props},true,1000,now);
        await act(async () => {
          telemetry.setState({data});
          root.render(h(VehicleStatusPage));
        });
        return [...document.querySelectorAll('dt')].filter(node => node.textContent.endsWith(' tires'))
          .map(node => [node.parentElement.textContent,node.parentElement.dataset.warning]);
      };
      try {
        const healthy = ['Front tires64°C maxMin. tread 75%', 'false'];
        const rearHealthy = ['Rear tires74°C maxMin. tread 96%', 'false'];
        assert.deepEqual(await report(rig),[healthy,['Rear tires100°C maxMin. tread 20%Ease off to cool.Get full service.', 'true']]);
        const cooled = rig.map(([,tread]) => [45,tread]);
        assert.deepEqual((await report(cooled))[1], ['Rear tires45°C maxMin. tread 20%Get full service.', 'true']);
        assert.deepEqual((await report(rig.map(() => [25,100])))[1], ['Rear tires25°C maxMin. tread 100%', 'false']);
        assert.deepEqual(await report([...front,...rear],{parked_semi:[0,0,0,0,0,0,1]}),[healthy,rearHealthy]);
        assert.deepEqual(await report([...front,...rear]),[]);
        assert.deepEqual(await report([[25,101],...rig.slice(1)]),[]);
        assert.deepEqual(await report(rig,{},1501),[]);
        assert.deepEqual(await report(undefined),[]);
      } finally {
        await act(async () => telemetry.setState({data:original}));
      }
    });

    await t.test('one suspension warning identifies the damaged end and clears on repair or stale readings', async () => {
      const original = telemetry.getState().data;
      const { FRONT_SUSPENSION: front, REAR_SUSPENSION: rear } = ClusterFlags;
      const report = async (clusterMask, signal = 'live', clusterFields = front | rear) => {
        await act(async () => {
          telemetry.setState({data:{...original, engineOn:false, signal, clusterMask, config:{...original.config, clusterFields}}});
          root.render(h(VehicleStatusPage));
        });
        return [...document.querySelectorAll('dt')].filter(node => node.textContent === 'Suspension damage')
          .map(node => node.nextElementSibling.textContent);
      };
      try {
        assert.deepEqual(await report(front), ['Front']);
        assert.deepEqual(await report(rear), ['Rear']);
        assert.deepEqual(await report(front | rear), ['Front & rear']);
        assert.match(document.body.textContent, /full service/i);
        assert.deepEqual(await report(0), []);
        assert.deepEqual(await report(front, 'stale'), []);
        assert.deepEqual(await report(front, 'live', rear), []);
        assert.deepEqual(await report(ClusterFlags.EPS_WARNING, 'live', 8191), []);
      } finally {
        await act(async () => telemetry.setState({data:original}));
      }
    });

    await t.test('expanded car readings preserve NOS HP ULT, gate combat buildup and separate mechanical condition from combat HP', async () => {
      const data = {...telemetry.getState().data,signal:'live',engineOn:true,conditionFraction:.72,tempC:93,boostFraction:.41,ultimateFraction:.55};
      await act(async () => {
        world.setState({map:{combat_allowed:false,combat_world_id:0}});
        telemetry.setState({data});root.render(h(VehicleStatusPage));
      });
      const reading = label => [...document.querySelectorAll('dt')].find(node => node.textContent === label)?.nextElementSibling?.textContent;
      assert.equal(reading('HP'),'72%');
      assert.equal(reading('Engine temperature'),'93°C');
      assert.equal(reading('NOS'),'41%');
      assert.equal(reading('ULT'),'—');
      assert.match(document.body.textContent,/Unavailable in this room/);
      assert.equal(reading('Service brakes'), undefined);
      const hotBrakes = {...data, vehicleId:"SIERRA", resourceMask:ResourceFlags.BRAKES_HOT, engineOn:false};
      await act(async () => telemetry.setState({data:hotBrakes}));
      assert.equal(reading('Service brakes'),'Hot','a parked driver can monitor cooling with the engine off');
      assert.match(document.body.textContent,/Pull over to cool/);
      assert.equal(reading('Trailer sway control'), undefined);
      assert.equal(ResourceFlags.TRAILER_SWAY_BRAKING, 1 << 11);
      const swayBraking = {...hotBrakes, engineOn:true, resourceMask:hotBrakes.resourceMask | ResourceFlags.TRAILER_SWAY_BRAKING};
      await act(async () => telemetry.setState({data:swayBraking}));
      assert.equal(reading('Trailer sway control'), 'Braking');
      await act(async () => telemetry.setState({data:{...swayBraking,signal:'stale'}}));
      assert.equal(reading('Trailer sway control'), undefined);
      assert.equal(reading('Service brakes'), undefined,'stale readings cannot warn about the current vehicle');
      await act(async () => telemetry.setState({data}));
      assert.equal(reading('Service brakes'), undefined);
      await act(async () => world.setState({map:{combat_allowed:true,combat_world_id:0}}));
      assert.equal(reading('ULT'),'55%');
      assert.equal(reading('HP'),'—','missing combat health never substitutes mechanical condition');
      assert.equal(reading('Car condition'),'72%');
      await act(async () => network.getState().setSnapshot({tick:++tick,entities:[{...entity,health:{hp:45,max_hp:100,defeated:false}}]},performance.now()));
      assert.equal(reading('HP'),'45%');
      await act(async () => telemetry.setState({data:{...data,signal:'stale'}}));
      for (const label of ['HP','NOS','ULT','Engine temperature','Car condition']) assert.equal(reading(label),'—');
      await act(async () => world.setState({map:null}));
    });

    await t.test('old pillar/dash preferences migrate to the physical center stack without discarding display choices', async () => {
      localStorage.setItem('avensky:driver-cockpit', JSON.stringify({ state: { integrated: false, gaugePlacement: 'pillar' }, version: 0 }));
      await cockpitView.persist.rehydrate();
      assert.equal(cockpitView.getState().integrated, false);
      assert.equal(cockpitView.getState().gaugePlacement, 'console');
      assert.equal('centerConsole' in cockpitView.getState(), false);
      assert.equal(cockpitView.getState().consoleTab, 'nav');
    });

    await t.test('physical-control obstacles are cached on resize and released when their owner leaves', async () => {
      await act(async () => root.render(null));
      const { Group, PerspectiveCamera, Vector3 } = await import('three');
      const model = new Group(), camera = new PerspectiveCamera(60, 844 / 390, .05, 100);
      model.updateWorldMatrix(true, true); camera.lookAt(0, 0, 1); camera.updateWorldMatrix(true, false);
      const viewport = { width: 844, height: 390 };
      const corners = [[.125,.045,.6],[-.12,.045,.6],[.125,-.045,.6],[-.12,-.045,.6]].map(p => new Vector3(...p));
      const clear = projectCockpitPanel(model,camera,corners,viewport);
      const mirrorCorners = [0,1,3,2].map(index=>corners[index]);
      const mirror = projectCockpitKeepout(model,camera,mirrorCorners,viewport);
      assert.equal(clear.visible,true);
      const dock = document.createElement('aside'); document.body.append(dock);
      let bounds = { left:clear.x-40,top:clear.y-40,width:clear.width+80,height:clear.height+80 }, reads = 0;
      dock.getBoundingClientRect = () => { reads++; return bounds; };
      const release = bindCockpitBlocker('test-drive-dock',dock);
      try {
        assert.equal(projectCockpitPanel(model,camera,corners,viewport).visible,false);
        assert.equal(projectCockpitTarget(model,camera,new Vector3(0,0,.6),.03,viewport).visible,false);
        assert.deepEqual(projectCockpitKeepout(model,camera,mirrorCorners,viewport),mirror,'UI blockers never feed back into a physical mirror reservation');
        const measured = reads;
        for (let i=0;i<10;i++) projectCockpitPanel(model,camera,corners,viewport);
        assert.equal(reads,measured,'projection never reads DOM layout per frame');
        bounds = { left:700,top:200,width:120,height:150 };
        await act(async () => { window.dispatchEvent(new Event('resize')); await new Promise(resolve => window.requestAnimationFrame(resolve)); });
        assert.equal(projectCockpitPanel(model,camera,corners,viewport).visible,true);
      } finally { release(); dock.remove(); }
      assert.equal(projectCockpitPanel(model,camera,corners,viewport).visible,true);
    });

    await t.test('partial wheel clipping avoids actual controls while preserving the physical center and independent touch steering', async () => {
      await act(async () => root.render(null));
      const { Group, PerspectiveCamera, Vector3 } = await import('three');
      const model = new Group(), camera = new PerspectiveCamera(90,1000/600,.05,100), viewport={width:1000,height:600};
      model.updateWorldMatrix(true,true);camera.lookAt(0,0,1);camera.updateWorldMatrix(true,false);
      const dock=document.createElement('aside');dock.innerHTML='<button></button><button></button>';document.body.append(dock);
      dock.getBoundingClientRect=()=>({left:0,top:0,width:1000,height:600});
      const bounds=[{left:470,top:510,width:140,height:100},{left:520,top:480,width:110,height:120}];
      [...dock.children].forEach((node,i)=>{node.getBoundingClientRect=()=>bounds[i];});
      const release=bindCockpitBlocker('separate-touch-controls',dock,'button');
      const point=new Vector3(0,-.75,1);
      const contains=(rect,x,y)=>[...rect.clipPath.matchAll(/M([^Z]+)Z/g)].some(match=>{
        const polygon=match[1].split('L').map(pair=>pair.split(' ').map(Number));
        x-=rect.x;y-=rect.y;
        let inside=false;
        for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
          const [ax,ay]=polygon[i],[bx,by]=polygon[j];
          if((ay>y)!==(by>y)&&x<(bx-ax)*(y-ay)/(by-ay)+ax)inside=!inside;
        }
        x+=rect.x;y+=rect.y;
        return inside;
      });
      try {
        const rect=projectCockpitWheel(model,camera,point,.4,viewport);
        assert.equal(rect.visible,true,'the dock ancestor and blocked lower rim do not disable the upper wheel');
        assert.ok(Math.abs(rect.x+rect.width/2-500)<1e-8);
        assert.ok(Math.abs(rect.y+rect.height/2-525)<1e-8);
        assert.equal(contains(rect,440,445),true);
        assert.equal(contains(rect,560,445),true);
        assert.equal(contains(rect,500,550),false,'first physical control owns its region');
        assert.equal(contains(rect,550,520),false,'overlapping blockers cannot create a hole back into steering');
        assert.equal(contains(rect,385,410),false,'no square target outside the rim');
        assert.equal(contains(rect,450,620),false,'viewport clips the offscreen rim');
        await act(async()=>owner.update(true,{...targets(),wheel:rect}));
        await render();
        const control=document.querySelector('.world-cockpit-wheel .steering-control');
        assert.ok(control);
        control.getBoundingClientRect=()=>({...rect,left:rect.x,top:rect.y,right:rect.x+rect.width,bottom:rect.y+rect.height});
        assert.equal(control.parentElement.style.clipPath,rect.clipPath);
        assert.equal(control.parentElement.style.height,`${rect.height}px`,'clipping never shrinks the gesture coordinate frame');
        await pointer(control,'pointerdown',11,440,445);
        assert.ok(Math.abs(input.getState().input.steer-(-60/(rect.width*.43)))<1e-8);
        await pointer(by('Accelerate'),'pointerdown',22);
        await pointer(control,'pointermove',11,560,445);
        assert.ok(Math.abs(input.getState().input.steer-(60/(rect.width*.43)))<1e-8);
        assert.equal(input.getState().input.throttle,1);
        assert.equal(document.querySelector('.wheel-hud'),null);
        assert.equal(ui.getState().overlay,null);
        await pointer(control,'pointercancel',11);
        assert.equal(input.getState().input.steer,0);
        assert.equal(input.getState().input.throttle,1);
        await pointer(by('Accelerate'),'pointerup',22);
        bounds[0]={left:0,top:0,width:1000,height:600};
        await act(async()=>{window.dispatchEvent(new Event('resize'));await new Promise(resolve=>window.requestAnimationFrame(resolve));});
        assert.equal(projectCockpitWheel(model,camera,point,.4,viewport).visible,false,'a genuinely covered wheel has no input region');
      } finally {release();dock.remove();}
      assert.equal(projectCockpitWheel(model,camera,point,.4,viewport).visible,true);
    });

    await t.test('Mission access follows measured cockpit keepouts without per-frame DOM reads or cockpit ownership changes', async () => {
      const getBounds=HTMLElement.prototype.getBoundingClientRect;
      let reads=0,left=800,right=1000,readinessChanges=0;
      HTMLElement.prototype.getBoundingClientRect=function(){
        reads++;
        if(this.matches('.hud-utilities')){
          const top=parseFloat(this.style.top)||8;
          return {x:left,y:top,left,right,top,bottom:top+150,width:right-left,height:150};
        }
        return {x:0,y:0,left:0,right:0,top:0,bottom:0,width:0,height:0};
      };
      const mirror=bindCockpitKeepout('layout-mirror-test');
      let stopReadiness=()=>{};
      try {
        mirror.update({x:850,y:20,width:150,height:90,visible:true});
        await act(async()=>panels.setState({displayTab:'missions'}));
        await render();
        const utility=document.querySelector('.hud-utilities');assert.ok(utility);
        Object.defineProperty(utility,'scrollHeight',{configurable:true,get(){reads++;return 150;}});
        await act(async()=>{await new Promise(resolve=>window.requestAnimationFrame(resolve));});
        assert.equal(utility.style.top,'118px','mission widget starts beneath actual mirror extent plus its existing layout gap');
        const mission=document.querySelector('[data-mission-access="true"]');assert.ok(mission);
        assert.equal(mission.dataset.compactMissions,'true','native cockpit uses the compact Mission Log entry');
        const measured=reads,groups=prefs.getState().hudGroups;
        stopReadiness=useDriverCockpit.subscribe(()=>readinessChanges++);
        for(let frame=1;frame<=30;frame++)mirror.update({x:850,y:20+frame,width:150,height:90,visible:true});
        assert.equal(utility.style.top,'148px');
        assert.equal(reads,measured,'moving mirror updates consume cached layout, including cached content height');
        assert.equal(readinessChanges,0);
        assert.equal(document.querySelector('[data-mission-access="true"]'),mission,'updates retain the existing mission component and expansion');
        assert.equal(prefs.getState().hudGroups,groups);
        assert.equal(document.querySelector('[data-floating-map]'),null);
        assert.equal(document.querySelector('[data-floating-radio="true"]'),null);
        const gauges=bindCockpitKeepout('layout-gauges-test'),consoleFace=bindCockpitKeepout('layout-console-test');
        try{
          gauges.update({x:850,y:350,width:150,height:90,visible:true});
          consoleFace.update({x:850,y:470,width:150,height:90,visible:true});
          assert.equal(utility.style.top,'148px');
          assert.equal(utility.style.maxHeight,'194px','native gauges cap the available gap before the widget can cover them');
          assert.equal(reads,measured,'independent physical part updates never trigger layout measurements');
          assert.equal(document.querySelector('[data-mission-access="true"]'),mission);
        }finally{gauges.dispose();consoleFace.dispose();}
        mirror.update({x:100,y:20,width:150,height:90,visible:true});
        assert.equal(utility.style.top,'8px','a mirror outside this column reserves no invented vertical offset');
        mirror.update({x:850,y:20,width:150,height:90,visible:true});
        left=400;right=600;
        await act(async()=>{window.dispatchEvent(new Event('resize'));await new Promise(resolve=>window.requestAnimationFrame(resolve));});
        assert.equal(utility.style.top,'8px','resize refreshes the measured utility column');
        mirror.dispose();
        assert.equal(ui.getState().overlay,null);
      } finally {stopReadiness();mirror.dispose();HTMLElement.prototype.getBoundingClientRect=getBounds;}
    });

    await t.test('a compact mission entry keeps its safe edge through camera motion until that edge is blocked', async () => {
      const getBounds=HTMLElement.prototype.getBoundingClientRect;
      let reads=0;
      HTMLElement.prototype.getBoundingClientRect=function(){
        reads++;
        if(this.matches('.hud-utilities')){
          const left=this.style.left.startsWith('max(')?10:parseFloat(this.style.left)||800;
          const top=parseFloat(this.style.top)||8;
          return{x:left,y:top,left,right:left+200,top,bottom:top+44,width:200,height:44};
        }
        return{x:0,y:0,left:0,right:0,top:0,bottom:0,width:0,height:0};
      };
      const mirror=bindCockpitKeepout('edge-mirror-test'),gauges=bindCockpitKeepout('edge-gauges-test'),leftPart=bindCockpitKeepout('edge-left-test');
      try{
        mirror.update({x:800,y:0,width:224,height:100,visible:true});
        gauges.update({x:780,y:140,width:244,height:600,visible:true});
        await act(async()=>panels.setState({displayTab:'missions'}));
        await render();
        const utility=document.querySelector('.hud-utilities');
        Object.defineProperty(utility,'scrollHeight',{configurable:true,get(){reads++;return 44;}});
        await act(async()=>{await new Promise(resolve=>window.requestAnimationFrame(resolve));});
        assert.equal(utility.style.left,'10px');assert.equal(utility.style.top,'8px');
        const measured=reads,mission=document.querySelector('[data-mission-access="true"]');
        for(let frame=1;frame<=20;frame++)gauges.update({x:780,y:400+frame,width:244,height:300,visible:true});
        assert.equal(utility.style.left,'10px','a newly reopened opposite gap does not make the entry hop between sides');
        leftPart.update({x:0,y:0,width:230,height:window.innerHeight,visible:true});
        assert.equal(utility.style.left,'800px','a physically blocked edge yields to the other measured safe gap');
        assert.equal(utility.style.top,'108px');assert.equal(reads,measured);
        assert.equal(document.querySelector('[data-mission-access="true"]'),mission);
      }finally{mirror.dispose();gauges.dispose();leftPart.dispose();HTMLElement.prototype.getBoundingClientRect=getBounds;}
    });

    await t.test('the dashboard preview shows confirmed cluster readings above its controls', async preview => {
      // The readings below provide their own immutable samples after the live sampler mounts.
      preview.mock.method(window, 'setInterval', () => 0);
      const original = telemetry.getState().data, speedUnit = prefs.getState().speedUnit;
      const data = { ...original, signal: 'live', engineOn: true, speedKph: 96.56, gear: 4, rpm: 3250,
        fuelLiters: 21.5, tempC: 95, cockpitMask: 64 | (6 << 7) | (1 << 4) };
      const update = async patch => act(async () => telemetry.setState({ data: { ...data, ...patch } }));
      const values = () => [...by('Current instrument readings').querySelectorAll('dd')].map(node => node.textContent);
      try {
        await act(async () => {
          prefs.setState({ speedUnit: 'mph' });
          root.render(h(BrightnessPage));
        });
        await update({});
        const summary = by('Current instrument readings');
        assert.ok(document.querySelector('.cockpit-brightness-page').firstElementChild.contains(summary));
        assert.equal(summary.querySelector('dt').textContent, 'MPH');
        assert.deepEqual(values(), ['60', '4', '3250', '21.5', '95', 'SPORT']);
        assert.equal(summary.querySelector('[data-sport="true"] dd').textContent, 'SPORT');
        await act(async () => prefs.setState({ speedUnit: 'kmh' }));
        await update({ cockpitMask: 64 | (8 << 7), gear: 0, speedKph: 0, fuelLiters: 0 });
        assert.equal(summary.querySelector('dt').textContent, 'KM/H');
        assert.deepEqual(values(), ['0', 'P', '3250', '0.0', '95', 'NORMAL']);
        assert.equal(summary.querySelector('[data-sport="true"]'), null);
        await update({ cockpitMask: 8 << 7, gear: 0 });
        assert.deepEqual(values(), ['97', 'N', '3250', '21.5', '95', 'NORMAL']);
        await update({ cockpitMask: 3 << 4, gear: -1, rpm: null, fuelLiters: null, tempC: NaN });
        assert.deepEqual(values(), ['97', 'R', '—', '—', '—', 'OFF']);
        for (const patch of [{ signal: 'stale', instrumentPower: 'running' },
          { engineOn: false, cabinMask: 0, resourceMask: 0 },
          { cockpitMask: null, gear: null, speedKph: null, fuelLiters: null, tempC: null, rpm: null }]) {
          await update(patch);
          assert.deepEqual(values(), Array(6).fill('—'));
          assert.equal(summary.querySelector('[data-sport="true"]'), null);
        }
      } finally {
        await act(async () => { prefs.setState({ speedUnit }); telemetry.setState({ data: original }); });
      }
    });

    await t.test('reset driver view clears only the active vehicle saved camera and leaves editor sessions explicit', async () => {
      const otherCamera = { ...DEFAULT_DRIVER, x:.8 }, tuning = { camera:DEFAULT_DRIVER, tuning:{} };
      await act(async () => {
        social.setState({ view:null });
        vehicleEditor.setState({ cameras:{brz:{...DEFAULT_DRIVER,x:.2},camaro:otherCamera}, presets:{brz:tuning}, view:'chase' });
        root.render(h(BrightnessPage));
      });
      const reset = () => [...document.querySelectorAll('button')].find(button => button.textContent === 'Reset driver view');
      assert.equal(reset().disabled,false);
      await click(reset());
      assert.equal(vehicleEditor.getState().cameras.brz,undefined);
      assert.deepEqual(vehicleEditor.getState().cameras.camaro,otherCamera);
      assert.deepEqual(vehicleEditor.getState().presets.brz,tuning);
      assert.equal(game.getState().camera,'FIRST_PERSON');
      assert.equal(reset().disabled,true);
      assert.equal(JSON.parse(localStorage.getItem('avenlab-vehicle-editor-v1')).state.cameras.brz,undefined);
      await act(async () => {
        vehicleEditor.getState().setCamera('brz',DEFAULT_DRIVER);
        vehicleEditor.setState({view:'driver'});
        social.setState({view:{alpha:{active:{mode:'editor'}}}});
      });
      assert.equal(reset().disabled,true);
      assert.match(document.body.textContent,/Use the Camera tab in World Editor while editing a vehicle/);
      await click(reset());
      assert.ok(vehicleEditor.getState().cameras.brz);
      assert.equal(vehicleEditor.getState().view,'driver');
      await act(async () => { social.setState({view:null}); vehicleEditor.setState({view:'chase',cameras:{},presets:{}}); });
    });

    await t.test('leaving view releases the captured wheel source while physical cockpit ownership remains stable', async () => {
      await render();
      assert.equal(document.querySelector('.driving-dashboard'),null);
      assert.equal(document.querySelector('.wheel-hud'),null);
      await pointer(wheel(),'pointerdown');
      const offscreen = targets();
      offscreen.wheel.visible = offscreen.instruments.visible = offscreen.wipers.visible = false;
      await act(async () => owner.update(true,offscreen));
      assert.equal(input.getState().input.steer,0,'departing touch owner releases steering');
      assert.equal(document.querySelector('.world-cockpit-wheel'),null);
      assert.equal(document.querySelector('[aria-label^="Open wiper stalk controls"]'),null);
      assert.equal(document.querySelector('.wheel-hud'),null);
      assert.equal(document.querySelector('.driving-dashboard'),null);
      assert.equal(document.querySelector('[data-futuristic-fallback]'),null);
      await act(async () => owner.update(true,targets()));
      assert.ok(document.querySelector('.world-cockpit-wheel'));
      assert.equal(input.getState().input.steer,0,'target returning never resumes a stale drag');
      await act(async () => owner.update(false,{}));
      assert.ok(document.querySelector('.wheel-hud .steering-control'),'leaving the native cockpit session restores ordinary controls');
      assert.ok(document.querySelector('.wheel-hud [aria-label="Steering column controls"]'));
      assert.ok(document.querySelector('.driving-dashboard'));
      assert.ok(document.querySelector('[data-floating-map]'));
    });

    await t.test('alternating movement resize and look-away projections cannot flash the legacy wheel cluster map or radio', async () => {
      await render();
      const prefsBefore = {...prefs.getState().hudGroups};
      for (let frame=0;frame<60;frame++) {
        const projected = {...targets(),console:{x:500+frame,y:350-frame,width:90+frame,height:40,visible:true}};
        for (const rect of Object.values(projected)) {rect.visible=frame%2===0;rect.x+=frame;rect.y-=frame;}
        await act(async () => {
          owner.update(true,projected);
          if (frame%10===0) window.dispatchEvent(new Event('resize'));
        });
        const state = useDriverCockpit.getState();
        for (const key of ['active','wheel','instruments','stalks','console']) assert.equal(state[key],true,`${key} at frame ${frame}`);
        assert.equal(document.querySelector('.wheel-hud'),null);
        assert.equal(document.querySelector('.driving-dashboard'),null);
        assert.equal(document.querySelector('[data-floating-map]'),null);
        assert.equal(document.querySelector('[data-floating-radio="true"]'),null);
        assert.equal(ui.getState().overlay,null);
      }
      assert.deepEqual(prefs.getState().hudGroups,prefsBefore,'ordinary widget preferences survive every projection update');
      assert.equal(cameraEvents,0);
    });

    await t.test('the prepared cockpit owns every redundant widget through look-away and HUD changes', async () => {
      await act(async () => prefs.getState().update({ hudGroups: { ...prefs.getState().hudGroups,
        hazards:true, performance:true, ignition:true, assists:true, parking:true, shifter:true } }));
      await render();
      const duplicates = '.hud-utilities, .drive-comms-slot, .drive-comms-fallback, .hud-assists, [data-driving-ignition]';
      const saved = {...prefs.getState().hudGroups};
      const essentials = ['.pedal-hud', '.hud-shifter', '.hud-parking'].map(selector => document.querySelector(selector));
      assert.ok(essentials.every(Boolean));
      assert.equal(document.querySelector(duplicates), null);
      await act(async () => owner.update(true,{}));
      assert.equal(document.querySelector(duplicates), null, 'looking away cannot duplicate an existing cockpit');
      await act(async () => prefs.getState().setHudGroup('futuristic',false));
      assert.equal(document.querySelector(duplicates), null, 'classic mode uses the same physical controls');
      await act(async () => owner.update(false,{}));
      assert.ok(document.querySelector('.drive-comms-slot'));
      assert.ok(document.querySelector('.console-foot-controls [data-driving-ignition]'));
      assert.ok(document.querySelector('.hud-assists [aria-label="Toggle ABS"]'));
      assert.ok(document.querySelector('[data-floating-map]'));
      assert.ok(document.querySelector('[data-floating-radio="true"]'));
      assert.ok(document.querySelector('.utility-climate'));
      await act(async () => prefs.getState().setHudGroup('futuristic',true));
      assert.ok(document.querySelector('.wheel-ignition-station [data-driving-ignition]'));
      assert.equal(document.querySelectorAll('[data-driving-ignition]').length, 1);
      await act(async () => owner.update(true, targets()));
      assert.equal(document.querySelector(duplicates), null);
      assert.deepEqual(prefs.getState().hudGroups,saved);
      assert.ok(essentials.every(node => node.isConnected), 'a HUD transition cannot release a held pedal or lever');

      await act(async () => root.render(h(DrivingOverlay, {hud:false})));
      assert.ok(document.querySelector('.world-cockpit-controls'));
      assert.equal(document.querySelector(duplicates),null);
      await act(async () => owner.update(false,{}));
      assert.ok(document.querySelector('.drive-comms-fallback'));
    });

    await t.test('a partially fitted cockpit retains its fallback controls', async () => {
      await act(async () => {
        prefs.getState().update({ hudGroups:{ ...prefs.getState().hudGroups, ignition:true, hazards:true, performance:true } });
        owner.dispose();
        owner = bindDriverCockpit('driver',{wheel:true,instruments:true,stalks:true,console:false});
        owner.update(true,targets());
      });
      await render();
      assert.ok(document.querySelector('.hud-assists [aria-label="Toggle ABS"]'));
      assert.ok(document.querySelector('.drive-comms-slot'));
      assert.ok(document.querySelector('.console-foot-controls [data-driving-ignition]'));
      assert.ok(document.querySelector('[data-hud-group="hazards"]'));
      assert.ok(document.querySelector('[data-hud-group="performance"]'));
      assert.ok(document.querySelector('[data-floating-map]'));
      assert.ok(document.querySelector('[data-floating-radio="true"]'));
      await act(async () => prefs.getState().setHudGroup('assists',false));
      assert.equal(document.querySelector('.hud-assists'),null);
    });

    await t.test('physical ABS and TRAC dials accept taps and stopped holds without the floating bank', async () => {
      const { bindBrzActions } = await load('vehicles/cockpit/brzActions.ts');
      const { createStackActions } = await load('vehicles/cockpit/brzCenterStack.ts');
      const { unpackCockpit } = await load('store/input/protocol/cockpitMasks.ts');
      const { Group, PerspectiveCamera } = await import('three');
      const model = new Group(), camera = new PerspectiveCamera(60, 2, .05, 10);
      camera.position.set(0,.57,1); camera.updateMatrixWorld(true);
      const stack = createStackActions({ active:() => true, confirmed:() => 3, pressHazard(){} });
      let binding;
      const assist = () => unpackCockpit(input.getState().input.cockpit_mask).assist;
      try {
        await render();
        await act(async () => { binding = bindBrzActions(stack); });
        binding.update(model,camera,{width:800,height:400},true);
        assert.equal(document.querySelector('.hud-assists'),null);
        const abs = by('Anti-lock braking'), trac = by('Traction control');
        assert.equal(trac.parentElement.hidden, false);
        await tap(abs);
        assert.equal(Boolean(input.getState().input.vehicleMask & VehicleFlags.ABS),false);
        await tap(trac);
        assert.equal(assist(),2);
        await pointer(trac,'pointerdown',18,200,200,50);
        await pointer(trac,'pointercancel',18,200,200,3400);
        await pointerClick(trac,18);
        assert.equal(assist(),2);
        await pointer(trac,'pointerdown',19,200,200,5000);
        await pointer(trac,'pointerup',19,200,200,8150);
        await pointerClick(trac,19);
        assert.equal(assist(),3,'the synthetic click after a long press cannot undo the lock');
        assert.equal(input.getState().input.steer,0);
      } finally {
        await act(async () => binding?.dispose());
      }
    });
  } finally {
    if (root) await act(async () => root.unmount());
    owner?.dispose();
    await server.close();
    dom.window.close();
    for (const [key, descriptor] of old) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});
