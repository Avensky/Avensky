import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';
import { act, createElement as h } from 'react';
import { createRoot } from 'react-dom/client';

test('projected cockpit controls preserve input ownership, fallbacks and the assist bank', async (t) => {
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/', pretendToBeVisual: true });
  const old = new Map();
  for (const [key, value] of Object.entries({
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
  mocks.Dashboard = 'import {createElement as h} from "react"; export default function Dashboard(){return h("div",{"data-dashboard-fallback":true});}';
  mocks.FuturisticHUD = 'import {createElement as h} from "react"; export function FuturisticHUD({cockpit=false}){return cockpit ? null : h("div",{"data-futuristic-fallback":true});}';
  mocks.Minimap = 'import {createElement as h} from "react"; export function Minimap(){return h("div",{"data-floating-map":true});} export function ConsoleNavigationGlance(){return h("div",{"data-console-map":true});}';
  mocks.ConsoleDisplay = 'import {createElement as h} from "react"; export function ConsoleDisplay({showRadio,showMissions}){return h("div",{"data-floating-radio":showRadio,"data-mission-access":showMissions});}';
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
    const { DrivingHUD } = await load('ui/DrivingHUD.tsx');
    const { bindDriverCockpit, bindCockpitBlocker, projectCockpitPanel, projectCockpitTarget } = await load('vehicles/cockpit/cockpitProjection.ts');
    const { useCockpitView: cockpitView } = await load('ui/Cockpit/cockpitView.ts');
    const { VehicleStatusPage } = await load('ui/Cockpit/panels/VehicleStatusPage.tsx');
    const { BrightnessPage } = await load('ui/Cockpit/panels/BrightnessPage.tsx');
    const { useVehicleEditorStore: vehicleEditor, DEFAULT_DRIVER } = await load('worldBuilder/vehicleEditor/vehicleEditorStore.ts');
    const { useSocialStore: social } = await load('store/social/socialStore.ts');
    const { useInputStore: input } = await load('store/input/inputStore.ts');
    const { useUIStore: ui } = await load('store/menus/uiStore.ts');
    const { useNetworkStore: network } = await load('store/session/networkStore.ts');
    const { useGameStore: game } = await load('store/presentation/gameStore.ts');
    const { usePreferencesStore: prefs, DEFAULT_PREFERENCES, DEFAULT_HUD_GROUPS } = await load('store/preferences/index.ts');
    const { useVehicleConfigStore: config } = await load('store/session/vehicleConfigStore.ts');
    const { updateVehicleTelemetry, useVehicleTelemetryStore: telemetry } = await load('store/telemetry/vehicleTelemetryStore.ts');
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
    const pointer = async (element, type, id = 7, x = 247, y = 200) => act(async () => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.assign(event, { pointerId: id, button: 0, clientX: x, clientY: y });
      element.dispatchEvent(event);
    });
    const click = async element => act(async () => element.click());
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
      root.render(null); owner?.dispose(); owner = bindDriverCockpit('driver');
      input.getState().resetWorldControls();
      input.getState().setInput({ vehicleMask: entity.vehicle_mask });
      ui.setState({ screen: 'sandbox', overlay: null, isModeLoading: false });
      cockpitView.setState({ integrated: true, centerConsole: true, consoleTab: 'nav', gaugePlacement: 'console' });
      game.setState({ editor: false, camera: 'FIRST_PERSON' });
      prefs.getState().update({ ...DEFAULT_PREFERENCES, steeringTravel: 1, researchHud: true,
        hudGroups: { ...Object.fromEntries(Object.keys(DEFAULT_HUD_GROUPS).map(key => [key, false])),
          wheel: true, stalks: true, gauges: true, assists: true, futuristic: true, pedals: true,
          minimap: true, display: true, climate: true, missions: true } });
      fresh(); owner.update(true, targets(), true); cameraEvents = 0;
    }));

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

    await t.test('compact center-console targets reuse expanded pages and restore widgets when the face leaves view', async () => {
      await render();
      assert.ok(document.querySelector('[data-floating-map]'));
      const projected = { ...targets(), console: { x: 500, y: 350, width: 144, height: 44, visible: true } };
      await act(async () => owner.update(true, projected, true));
      assert.equal(document.querySelector('[data-floating-map]'), null);
      assert.equal(document.querySelector('[data-floating-radio="true"]'), null);
      assert.ok(document.querySelector('[data-mission-access="true"]'));
      assert.equal(document.querySelector('.utility-climate'), null);
      for (const [label, page] of [['Open navigation', 'navigation'], ['Open radio', 'radio'], ['Open car controls', 'vehicle']]) {
        await act(async () => ui.setState({ overlay: null }));
        await pointer(wheel(), 'pointerdown', 11);
        await pointer(by(label), 'pointerdown', 22);
        await pointer(by(label), 'pointerup', 22); await click(by(label));
        assert.equal(ui.getState().overlay, 'cockpit');
        assert.equal(ui.getState().cockpitTab, page);
        assert.equal(input.getState().input.steer, 0);
        assert.equal(cameraEvents, 0);
      }
      await act(async () => { ui.setState({ overlay: null }); projected.console.visible = false; owner.update(true, projected, true); });
      assert.equal(document.querySelector('.world-cockpit-console'), null);
      assert.ok(document.querySelector('[data-floating-map]'));
      assert.ok(document.querySelector('[data-floating-radio="true"]'));
      assert.equal(prefs.getState().hudGroups.climate, true, 'view changes do not overwrite saved visibility');
    });

    await t.test('large console supports keyboard tab selection, real car readouts and gauge access', async () => {
      await render();
      const projected = { ...targets(), console: { x: 500, y: 350, width: 260, height: 120, visible: true }, racingGauges: { x: 500, y: 290, width: 200, height: 44, visible: true } };
      await act(async () => {
        owner.update(true, projected, true);
        telemetry.setState({ data: { ...telemetry.getState().data, conditionFraction: .72, tempC: 93, boostFraction: .41 } });
      });
      const nav = by('NAV');
      await act(async () => nav.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true })));
      assert.equal(cockpitView.getState().consoleTab, 'car');
      assert.equal(document.activeElement.getAttribute('data-console-tab'), 'car');
      assert.match(document.querySelector('.center-console-page').textContent, /72% CONDITION/);
      assert.match(document.querySelector('.center-console-page').textContent, /ENGINE 93°C · NITROUS 41%/);
      assert.equal(ui.getState().overlay, null, 'tab selection does not open another input owner');
      await click(by('Open center console car controls'));
      assert.equal(ui.getState().cockpitTab, 'vehicle');
      await act(async () => ui.setState({ overlay: null }));
      await click(by('Open car condition and racing gauge readings'));
      assert.equal(ui.getState().cockpitTab, 'vehicle');
      assert.equal(input.getState().input.steer, 0);
      assert.equal(cameraEvents, 0);
    });

    await t.test('expanded car readings distinguish condition and temperature, gate Special and clear stale values', async () => {
      const data = { ...telemetry.getState().data, signal: 'live', engineOn: true, conditionFraction: .72, tempC: 93, boostFraction: .41, ultimateFraction: .55 };
      await act(async () => {
        world.setState({ map: { combat_allowed: false, combat_world_id: 0 } });
        telemetry.setState({ data }); root.render(h(VehicleStatusPage));
      });
      const reading = label => [...document.querySelectorAll('dt')].find(node => node.textContent === label)?.nextElementSibling?.textContent;
      assert.equal(reading('Car condition'), '72%');
      assert.equal(reading('Engine temperature'), '93°C');
      assert.equal(reading('Nitrous'), '41%');
      assert.equal(reading('Special'), undefined);
      await act(async () => world.setState({ map: { combat_allowed: true, combat_world_id: 0 } }));
      assert.equal(reading('Special'), '55%');
      await act(async () => telemetry.setState({ data: { ...data, signal: 'stale' } }));
      assert.equal(reading('Car condition'), '—');
      assert.equal(reading('Engine temperature'), '—');
      assert.equal(reading('Special'), '—');
      await act(async () => world.setState({ map: null }));
    });

    await t.test('old pillar/dash preferences migrate to the recessed console without discarding display choices', async () => {
      localStorage.setItem('avensky:driver-cockpit', JSON.stringify({ state: { integrated: false, gaugePlacement: 'pillar' }, version: 0 }));
      await cockpitView.persist.rehydrate();
      assert.equal(cockpitView.getState().integrated, false);
      assert.equal(cockpitView.getState().gaugePlacement, 'console');
      assert.equal(cockpitView.getState().centerConsole, true);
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
      assert.equal(clear.visible,true);
      const dock = document.createElement('aside'); document.body.append(dock);
      let bounds = { left:clear.x-40,top:clear.y-40,width:clear.width+80,height:clear.height+80 }, reads = 0;
      dock.getBoundingClientRect = () => { reads++; return bounds; };
      const release = bindCockpitBlocker('test-drive-dock',dock);
      try {
        assert.equal(projectCockpitPanel(model,camera,corners,viewport).visible,false);
        assert.equal(projectCockpitTarget(model,camera,new Vector3(0,0,.6),.03,viewport).visible,false);
        const measured = reads;
        for (let i=0;i<10;i++) projectCockpitPanel(model,camera,corners,viewport);
        assert.equal(reads,measured,'projection never reads DOM layout per frame');
        bounds = { left:700,top:200,width:120,height:150 };
        await act(async () => { window.dispatchEvent(new Event('resize')); await new Promise(resolve => window.requestAnimationFrame(resolve)); });
        assert.equal(projectCockpitPanel(model,camera,corners,viewport).visible,true);
      } finally { release(); dock.remove(); }
      assert.equal(projectCockpitPanel(model,camera,corners,viewport).visible,true);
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
      assert.match(document.body.textContent,/Exit vehicle camera editing to reset the driving view/);
      await click(reset());
      assert.ok(vehicleEditor.getState().cameras.brz);
      assert.equal(vehicleEditor.getState().view,'driver');
      await act(async () => { social.setState({view:null}); vehicleEditor.setState({view:'chase',cameras:{},presets:{}}); });
    });

    await t.test('offscreen controls restore accessible HUD fallbacks and release the departing wheel source', async () => {
      await render();
      assert.equal(document.querySelector('[data-dashboard-fallback]'), null);
      assert.equal(document.querySelector('.wheel-hud'), null);
      await pointer(wheel(), 'pointerdown');
      const offscreen = targets();
      offscreen.wheel.visible = offscreen.instruments.visible = offscreen.wipers.visible = false;
      await act(async () => owner.update(true, offscreen, true));
      assert.equal(input.getState().input.steer, 0);
      assert.equal(document.querySelector('.world-cockpit-wheel'), null);
      assert.equal(document.querySelector('[aria-label^="Open wiper stalk controls"]'), null);
      assert.ok(document.querySelector('.wheel-hud .steering-control'));
      assert.ok(document.querySelector('.wheel-hud [aria-label="Steering column controls"]'));
      assert.ok(document.querySelector('[data-dashboard-fallback]'));
      assert.ok(document.querySelector('[data-futuristic-fallback]'));
      await act(async () => owner.update(true, targets(), true));
      assert.equal(document.querySelector('.wheel-hud'), null);
      assert.equal(document.querySelector('[data-dashboard-fallback]'), null);
      assert.ok(document.querySelector('.world-cockpit-wheel'));
      assert.equal(input.getState().input.steer, 0);
    });

    await t.test('futuristic integrated instruments keep the real ABS/TRAC/VSC bank and honor its visibility preference', async () => {
      await render();
      assert.equal(document.querySelector('[data-futuristic-fallback]'), null);
      const bank = document.querySelector('.hud-assists .drive-assists');
      assert.ok(bank);
      assert.equal(bank.querySelectorAll('button').length, 3);
      const abs = by('Toggle ABS');
      assert.equal(abs.disabled, false);
      await click(abs);
      assert.equal(Boolean(input.getState().input.vehicleMask & VehicleFlags.ABS), false);
      assert.equal(Boolean(input.getState().input.vehicleMask & VehicleFlags.TCS), true);
      assert.equal(input.getState().input.steer, 0);
      await act(async () => prefs.getState().setHudGroup('assists', false));
      assert.equal(document.querySelector('.hud-assists'), null);
      await act(async () => prefs.getState().setHudGroup('assists', true));
      assert.ok(document.querySelector('.hud-assists [aria-label="Toggle ABS"]'));
    });

    await t.test('ignition keeps one owner when the integrated cluster leaves view and the ordinary HUD returns', async () => {
      await act(async () => prefs.getState().setHudGroup('ignition',true));
      await render();
      const count = () => document.querySelectorAll('[data-driving-ignition]').length;
      assert.equal(count(),1);
      assert.ok(document.querySelector('.console-foot-controls [data-driving-ignition]'));
      const offscreen = targets(); offscreen.instruments.visible = false;
      await act(async () => owner.update(true,offscreen,true));
      assert.equal(count(),1,'the physical cluster cannot take ignition access with it');
      assert.ok(document.querySelector('.console-foot-controls [data-driving-ignition]'));
      await act(async () => owner.update(false,{},false));
      assert.equal(count(),1);
      assert.ok(document.querySelector('.wheel-ignition-station [data-driving-ignition]'));
      await act(async () => prefs.getState().setHudGroup('futuristic',false));
      assert.equal(count(),1);
      assert.ok(document.querySelector('.console-foot-controls [data-driving-ignition]'));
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
