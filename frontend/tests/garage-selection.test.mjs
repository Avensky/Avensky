import test from 'node:test';
import assert from 'node:assert/strict';
import {act,createElement} from 'react';
import {createRoot} from 'react-dom/client';
import {renderToString} from 'react-dom/server';
import {JSDOM} from 'jsdom';
import {createServer} from 'vite';

// The real preview owns the React boundaries and camera interpolation. Only
// replace the WebGL surface and asset loading to control exactly when a swap resolves.
function garageTestServer() {
  return createServer({optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false,ws:false},appType:'custom',logLevel:'error',
    plugins:[{name:'garage-surface',enforce:'pre',
      transform(source,id){
        if(id.endsWith('/game/preview/VehiclePreview.tsx') || id.endsWith('/game/preview/GarageDeviceActor.tsx'))
          return source.replace(/from "(?:@react-three\/(?:fiber|drei)|\.\/(?:StagedVehiclePreviewModel|GarageEnvironment|PreviewTurntable|PreviewLoadingSeal|PreviewContactShadow)|\.\.\/characters\/(?:GarageDriver|FittingCameraOrbit|FittingMirrorDisplay))"/g,'from "virtual:garage-surface"')
            .replace('import { Html, PerspectiveCamera }','import { Html, PerspectiveCamera, useCharacterActor, useMotionGroup }')
            .replace('const characterActor = useRef<Group>(null);','const characterActor = useCharacterActor();')
            .replace('const motion = useRef<Group>(null);','const motion = useMotionGroup();')
            .replace(' ref={characterActor} matrixAutoUpdate={!characterOnly}', '')
            .replaceAll(' ref={motion}', '');
      },
      resolveId(id){if(id==='virtual:garage-surface')return '\0garage-test-surface';},
      load(id){if(id==='\0garage-test-surface')return `
        import {createElement as h, useLayoutEffect, useRef} from 'react';
        import {Group, PerspectiveCamera as Camera, Vector3} from 'three';
        export const camera = new Camera(), entryCamera = new Camera();
        const turntable = new Group(), scene = new Group(), invalidate = () => {};
        const motion = new Group(), characterActor = new Group(), characterTurn = new Group(), character = new Group();
        character.name = 'garage-driver'; characterTurn.add(character); characterActor.add(characterTurn);
        turntable.add(motion); motion.add(characterActor);
        export const useCharacterActor = () => useRef(characterActor);
        export const useMotionGroup = () => useRef(motion);
        export const getActorPosition = () => characterActor.getWorldPosition(new Vector3());
        export function setGarageMotion(turn, x, z) {
          turntable.rotation.y = turn;
          motion.position.set(x, 0, z);
        }
        let renderFrame, pending;
        export function waitForModel(model) {
          let ready;
          const promise = new Promise(resolve => { ready = resolve; });
          pending = { model, promise };
          return () => { pending = null; ready(); };
        }
        export const stepCamera = () => renderFrame({ frameloop: 'always', invalidate, scene }, 1 / 60);
        export const useFrame = callback => useLayoutEffect(() => { renderFrame = callback; }, [callback]);
        let size = { width: 1000, height: 500 };
        export const resizeSurface = (width,height) => { size = {width,height}; };
        export const useThree = selector => selector({ size, events: {}, get: () => ({camera:entryCamera}), invalidate });
        export const Html = () => null, PreviewContactShadow = () => null;
        export const FittingCameraOrbit = () => null, FittingMirrorDisplay = () => null;
        export function PerspectiveCamera({ref, children}) {
          useLayoutEffect(() => { ref.current = camera; return () => { ref.current = null; }; }, [ref]);
          return h('div', {'data-camera': true}, children);
        }
        export const VehiclePlatform = () => h("i", {"data-vehicle-platform": true});
        export function GarageEnvironment({onSettled, showroomEffects}) {
          useLayoutEffect(() => { onSettled(); }, [onSettled]);
          return h('div',{'data-garage':true, 'data-showroom-effects':showroomEffects});
        }
        export function PreviewTurntable({children, onReady}) {
          useLayoutEffect(() => { onReady(turntable); }, [onReady]);
          return h('div',null,children);
        }
        export const PreviewLoadingStatus=({label})=>h('span',{'data-summoning':label});
        export function GarageDriver({choice, previewPacks, upright}) {
          useLayoutEffect(() => { characterActor.matrixAutoUpdate = !upright; }, [upright]);
          return h('span', {'data-driver': choice.id, 'data-character-actor': previewPacks, 'data-upright': upright});
        }
        export function StagedVehiclePreviewModel({children,model, garageOpen, allowDriver, onSettled, onDriverFit, summon, active, diagnostics}) {
          if (pending?.model === model) throw pending.promise;
          const materialized = useRef(summon);
          useLayoutEffect(() => {
            const markers = ['High Angle', 'Driver Door'].map((view, index) => {
              const marker = new Group();
              marker.name = 'garage-view-' + view;
              marker.position.x = model === 'brz' ? 1 : 5 + index;
              const eye = new Group();
              eye.position.set(2, 3, 4);
              marker.add(eye); turntable.add(marker);
              return marker;
            });
            onSettled(model);
            if (allowDriver) onDriverFit({model,position:[model === 'brz' ? 2 : 9,0,1],scale:1,yaw:0});
            return () => markers.forEach(marker => marker.removeFromParent());
          }, [model, allowDriver, onSettled, onDriverFit]);
          return h('span',{'data-model':model,'data-garage-open':garageOpen,'data-materializes':materialized.current,'data-active':active,'data-diagnostics':diagnostics},active && children);
        }
      `;}
    }]});
}

test('the garage falls back to the favorite while keeping the Abilities preview active',async()=>{
  const vite=await garageTestServer();
  try{
    const {VehiclePreview}=await vite.ssrLoadModule('/src/game/preview/VehiclePreview.tsx');
    // useSyncExternalStore uses each store's initial snapshot during SSR.
    const {useUIStore:ui}=await vite.ssrLoadModule('/src/store/menus/uiStore.ts');
    const {useAlphaStore:alpha}=await vite.ssrLoadModule('/src/store/alpha/alphaStore.ts');
    const current=alpha.getInitialState(),screen=ui.getInitialState(),saved={hero:current.hero,previewHero:current.previewHero};
    const original=screen.screen;screen.screen='hero_select';
    const render=()=>renderToString(createElement(VehiclePreview,{awaitingHero:true}));
    try{
      Object.assign(current,{hero:null,previewHero:'brz'});
      assert.match(render(),/data-garage/);assert.match(render(),/data-model="ae86"/);
      Object.assign(current,{hero:'mechanic',previewHero:'brz'});
      assert.match(render(),/data-model="fortuner"/);
      assert.match(render(),/data-summoning="Summoning vehicle"/);
      Object.assign(current,{hero:null,previewHero:null});assert.match(render(),/data-model="ae86"/);
      screen.screen='heroes';current.previewHero='mini';assert.match(render(),/data-model="mini"/);
      const {useCharacterPreviewStore}=await vite.ssrLoadModule('/src/game/characters/characterPreviewStore.ts');
      const {useVehicleStudioStore}=await vite.ssrLoadModule('/src/game/heroes/vehicleStudioStore.ts');
      const preview=useCharacterPreviewStore.getInitialState();
      const studio=useVehicleStudioStore.getInitialState(),previousTab=studio.activeTab;
      try {
        studio.activeTab='abilities';
        assert.match(render(),/data-garage-open="true"/);
        preview.insideCar=true;
        const wardrobe=renderToString(createElement(VehiclePreview,{awaitingHero:true,wardrobeOpen:true}));
        assert.match(wardrobe,/data-showroom-effects="false"/);
        assert.match(render(),/data-showroom-effects="true"/);
        assert.match(wardrobe,/data-model="mini"/);
        assert.match(wardrobe,/data-diagnostics="false"/);
        assert.match(render(),/data-model="mini"/);
      } finally { preview.insideCar=false;studio.activeTab=previousTab; }
    }finally{Object.assign(current,saved);screen.screen=original;}
  }finally{await vite.close();}
});

test('a delayed vehicle swap retains the camera and mounted driver until a new shot is chosen',async()=>{
  const dom = new JSDOM('<div id="root"></div>', {url:'http://localhost'});
  const globals = {window:dom.window, document:dom.window.document, localStorage:dom.window.localStorage, IS_REACT_ACT_ENVIRONMENT:true};
  const prior = Object.fromEntries(Object.keys(globals).map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
  for (const [key,value] of Object.entries(globals)) Object.defineProperty(globalThis,key,{value,configurable:true});
  const vite = await garageTestServer();
  const root = createRoot(document.getElementById('root'));
  const load = path => vite.ssrLoadModule('/src/'+path);
  try {
    const {VehiclePreview} = await load('game/preview/VehiclePreview.tsx');
    const {useUIStore} = await load('store/menus/uiStore.ts');
    const {useAlphaStore} = await load('store/alpha/alphaStore.ts');
    const {usePreferencesStore} = await load('store/preferences/preferencesStore.ts');
    const {useGarageDrive} = await load('game/preview/garageDriveStore.ts');
    const {useCharacterPreviewStore} = await load('game/characters/characterPreviewStore.ts');
    const {useVehicleStudioStore} = await load('game/heroes/vehicleStudioStore.ts');
    const {camera,entryCamera,stepCamera,resizeSurface,waitForModel,getActorPosition,setGarageMotion} = await vite.ssrLoadModule('virtual:garage-surface');
    useUIStore.setState({screen:'heroes'});
    useAlphaStore.setState({previewHero:'brz'});
    useVehicleStudioStore.getState().setActiveTab('performance');
    useGarageDrive.setState({camera:'Driver Door', stage:'station'});
    await act(async()=>root.render(createElement(VehiclePreview,{awaitingHero:true})));
    stepCamera();
    const garage = document.querySelector('[data-garage]');
    assert.ok(document.querySelector('[data-vehicle-platform]'));
    assert.equal(camera.position.x,3);
    const position = camera.position.clone(), rotation = camera.quaternion.clone(), fov = camera.fov;
    const mountedCamera = document.querySelector('[data-camera]');
    const driver = document.querySelector('[data-driver]');
    assert(driver);
    const vehicle = document.querySelector('[data-model="brz"]');
    setGarageMotion(Math.PI / 3, 1, 2);
    await act(async()=>root.render(createElement(VehiclePreview,{awaitingHero:true,wardrobeOpen:true,characterOnly:true,fittingRoom:true})));
    stepCamera();
    assert.equal(document.querySelector('[data-vehicle-platform]'), null, 'the character stands on the workshop floor');
    assert.equal(document.querySelector('[data-model="brz"]'),vehicle,'the vehicle stays mounted');
    assert.equal(vehicle.dataset.active,'false','the fitting room suspends the vehicle');
    assert.equal(document.querySelector('[data-character-actor="true"][data-upright="true"]'),driver);
    const actorPosition = getActorPosition();
    assert(Math.hypot(actorPosition.x, actorPosition.y - .023, actorPosition.z)<1e-8,'fitting cancels the garage motion');
    assert.equal(document.querySelector('[data-camera]'),mountedCamera,'the fitting room retains the camera');
    const firstStep = camera.position.distanceTo(position), firstLensChange = Math.abs(camera.fov - fov);
    assert(firstStep > 0 && firstStep < 1, 'opening the fitting room starts with an intermediate position');
    for (let frame=0;frame<300;frame++) stepCamera();
    assert(camera.position.distanceTo(position) > 1, 'the fitting room arrives at the character');
    assert(Math.abs(camera.fov - fov) > firstLensChange, 'the camera blends the lens across frames');
    const fittingPosition = camera.position.clone();
    stepCamera();
    assert(camera.position.distanceTo(fittingPosition)<1e-8,'the fitting camera settles');
    assert.equal(useCharacterPreviewStore.getState().cockpitVehicle,null);
    setGarageMotion(0, 0, 0);
    await act(async()=>root.render(createElement(VehiclePreview,{awaitingHero:true,wardrobeOpen:true})));
    stepCamera();
    assert.ok(document.querySelector('[data-vehicle-platform]'), 'vehicle emotes restore the car platform');
    assert.equal(vehicle.dataset.active,'true','the Emotes tab keeps its vehicle');
    assert.equal(useCharacterPreviewStore.getState().cockpitVehicle,'brz');
    const {turnCharacter, turnGarage, useFittingTurnStore} = await load('game/characters/fittingControlsStore.ts');
    useCharacterPreviewStore.setState({camera:'Whole car'});
    for (let frame=0;frame<300;frame++) stepCamera();
    const wholeCarPosition = camera.position.clone();
    turnCharacter(1);
    for (let frame=0;frame<60;frame++) stepCamera();
    assert(camera.position.distanceTo(wholeCarPosition)<1e-6, 'the inner control leaves the garage fixed');
    const characterYaw = useFittingTurnStore.getState().characterYaw;
    turnGarage(-1);
    stepCamera();
    const firstOrbitStep = camera.position.distanceTo(wholeCarPosition);
    for (let frame=0;frame<300;frame++) stepCamera();
    assert(firstOrbitStep > 0 && firstOrbitStep < camera.position.distanceTo(wholeCarPosition),
      'the outer control smoothly orbits even in the Emotes whole-car shot');
    assert.equal(useFittingTurnStore.getState().characterYaw, characterYaw);
    turnGarage(1);
    for (let frame=0;frame<300;frame++) stepCamera();
    assert(camera.position.distanceTo(wholeCarPosition)<1e-6, 'opposite garage nudges return to the original view');
    useCharacterPreviewStore.setState({camera:'Full body'});
    await act(async()=>root.render(createElement(VehiclePreview,{awaitingHero:true})));
    stepCamera();
    assert.equal(driver.dataset.upright,'false');
    assert.equal(useGarageDrive.getState().stage,'station');
    assert.equal(document.querySelector('[data-camera]'),mountedCamera,'leaving fitting retains the camera');
    assert(camera.position.distanceTo(position)>.5,'returning to the garage eases back to its shot');
    for (let frame=0;frame<300;frame++) stepCamera();
    assert(camera.position.distanceTo(position)<1e-8);
    assert(camera.quaternion.angleTo(rotation)<1e-6);
    const finish = waitForModel('mini');
    await act(async()=>useAlphaStore.setState({previewHero:'mini'}));
    stepCamera();
    assert.equal(document.querySelector('[data-model]'),vehicle,'the last painted car stays visible while the selected car loads');
    const deviceActor = document.querySelector('[name="garage-device-actor"]');
    assert.ok(deviceActor, 'selecting another car exits the driving station and restores the room actor');
    const standingDriver = deviceActor.querySelector('[data-driver]');
    assert.ok(standingDriver);
    assert(camera.position.distanceTo(position)<1e-8);
    await act(async()=>finish());
    for (let frame=0;frame<15;frame++) stepCamera();
    assert.equal(document.querySelector('[data-model="mini"]').dataset.materializes,'true');
    assert.equal(document.querySelector('[data-driver]'),standingDriver);
    assert.equal(document.querySelector('[name="garage-device-actor"]'),deviceActor);
    assert(camera.position.distanceTo(position)<1e-8);
    assert(camera.quaternion.angleTo(rotation)<1e-6);
    assert.equal(useGarageDrive.getState().camera,'Driver Door');
    await act(async()=>useGarageDrive.getState().nextCamera());
    for (let frame=0;frame<15;frame++) stepCamera();
    assert(camera.position.distanceTo(position)>.5);
    await act(async()=>{
      usePreferencesStore.getState().update({reducedMotion:true});
      useAlphaStore.setState({previewHero:'tank'});
    });
    assert.equal(document.querySelector('[data-model="tank"]').dataset.materializes,'false');
    assert.equal(document.querySelector('[data-driver]'),standingDriver);

    // Re-enter from the live station camera with a fresh fitting room, then return mid-gesture.
    await act(async()=>root.render(null));
    usePreferencesStore.getState().update({reducedMotion:false});
    entryCamera.userData.hasGarageFrame = true;
    entryCamera.position.set(1.5, 1.85, 3.65);
    entryCamera.lookAt(0, .8, 0);
    entryCamera.fov = 65;
    entryCamera.setViewOffset(1000,500,87,-28,1000,500);
    await act(async()=>root.render(createElement(VehiclePreview,{wardrobeOpen:true,characterOnly:true,fittingRoom:true})));
    assert.equal(document.querySelector('[data-model]'), null, 'opening Wardrobe directly does not request a car');
    stepCamera();
    assert(camera.position.distanceTo(entryCamera.position)<1e-8, 'first workshop frame matches the displayed room');
    assert(camera.quaternion.angleTo(entryCamera.quaternion)<1e-6);
    assert(Math.abs(camera.fov - entryCamera.fov)<1e-8);
    assert.deepEqual(camera.view, entryCamera.view);
    for (let frame=0;frame<15;frame++) stepCamera();
    assert(camera.position.distanceTo(entryCamera.position)>.1);
    resizeSurface(390,844);
    useCharacterPreviewStore.setState({viewport:{left:6,top:93,width:378,height:429}});
    await act(async()=>root.render(createElement(VehiclePreview,{wardrobeOpen:true,characterOnly:true,fittingRoom:true,stationary:true})));
    stepCamera();
    assert.equal(camera.view.offsetX, 0, "orientation changes immediately center the lens on the new stage");
    assert.equal(camera.view.offsetY, 844/2 - (93+429/2));
    await act(async()=>root.render(null));
    assert(entryCamera.position.distanceTo(camera.position)<1e-8,'return starts at the current workshop eye');
    assert(entryCamera.quaternion.angleTo(camera.quaternion)<1e-6);
    assert(Math.abs(entryCamera.fov - camera.getEffectiveFOV())<1e-8);
    assert.deepEqual(entryCamera.view, camera.view);
    assert.equal(entryCamera.userData.returnedFromWorkshop,true);
  } finally {
    await act(async()=>root.unmount());
    await vite.close();
    dom.window.close();
    for (const [key,descriptor] of Object.entries(prior)) {
      if (descriptor) Object.defineProperty(globalThis,key,descriptor);
      else delete globalThis[key];
    }
  }
});
