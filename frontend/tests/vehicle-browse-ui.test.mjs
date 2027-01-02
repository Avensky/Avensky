import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {stagingTestVehicles} from '../src/vehicles/stagingTestVehicles.ts';
import {createServer} from 'vite';
import {act, createElement as h, Fragment, useLayoutEffect} from 'react';

test('vehicle browsing keeps cached references until the matching model is visible and loads character controls only on entry', {timeout:90000}, async () => {
  const dom=new JSDOM('<aside data-live-garage><canvas></canvas></aside><main id="root"></main>',{url:'http://localhost/',pretendToBeVisual:true});
  const original=new Map();
  for(const[key,value]of Object.entries({window:dom.window,document:dom.window.document,navigator:dom.window.navigator,
    HTMLElement:dom.window.HTMLElement,HTMLSelectElement:dom.window.HTMLSelectElement,Event:dom.window.Event,
    CustomEvent:dom.window.CustomEvent,localStorage:dom.window.localStorage,
    requestAnimationFrame:dom.window.requestAnimationFrame.bind(dom.window),cancelAnimationFrame:dom.window.cancelAnimationFrame.bind(dom.window),
    IS_REACT_ACT_ENVIRONMENT:true})){
    original.set(key,Object.getOwnPropertyDescriptor(globalThis,key));
    Object.defineProperty(globalThis,key,{value,writable:true,configurable:true});
  }
  HTMLElement.prototype.scrollIntoView=()=>{};
  const canvas=document.querySelector('canvas');
  const deferred='virtual:deferred-character-controls';
  const gate=Promise.withResolvers();
  const moduleReady=Promise.withResolvers();
  original.set('__vehicleBrowseCharacterReady',Object.getOwnPropertyDescriptor(globalThis,'__vehicleBrowseCharacterReady'));
  globalThis.__vehicleBrowseCharacterReady=()=>moduleReady.resolve();
  let characterLoads=0,root,vite;
  try{
    // React checks native input support at import time. Set up the DOM first.
    const {createRoot}=await import('react-dom/client');
    const paths={
      ...Object.fromEntries(['louisiana','hawaii-rescue','brz',...stagingTestVehicles.map(v=>v.id)]
        .map(id=>[`/textures/vehicles/portraits/${id}.webp`,true])),
      '/models/vehicles/flying/drones/hornet-quadcopter/model.glb':true,
      '/models/staging-air-water/ah-64.glb':true,
      '/models/staging-air-water/southwest-737.glb':true,
      '/models/staging-roster/uss-nimitz.glb':true,
      '/models/staging-roster/zbl-excavator-rig.glb':true,
      '/models/vehicles/land/sports-cars/supra-1998/model.glb':true,
      '/models/staging-evaluation/vehicles/traffic/garbage-truck.glb':true,
      '/models/staging-evaluation/vehicles/normalized/tacoma-baja.glb':true,
      '/models/staging-detail/tacoma-baja-27.glb':true,
      '/models/staging-detail/trucks/strand-rescue-08.glb':true,
    };
    vite=await createServer({appType:'custom',logLevel:'error',cacheDir:'node_modules/.vite-vehicle-browse-ui',
      define:{__STAGING_ASSET_RELEASE__:JSON.stringify({id:'garage-fleet-fixture',paths})},
      optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false,ws:false,watch:null},plugins:[{
        name:'deferred-character-controls',enforce:'pre',
        transform(source,id){if(id.endsWith('/game/heroes/HeroWorkshop.tsx'))
          return source.replace('import("../characters/CharacterPage")',`import(${JSON.stringify(deferred)})`);},
        resolveId(id){if(id===deferred)return '\0'+id;},
        async load(id){if(id==='\0'+deferred){
          characterLoads++;await gate.promise;
          return `import {createElement,useLayoutEffect} from 'react';
            globalThis.__vehicleBrowseCharacterReady();
            export function CharacterPage({onReady,tab}){
              useLayoutEffect(()=>{onReady(true);return()=>onReady(false);},[onReady]);
              return createElement('section',{'data-loaded-character-controls':tab},'Character controls');
            }`;
        }},
      }]});
    const load=path=>vite.ssrLoadModule('/src/'+path);
    const {filterVehicles,vehicleDirectory}=await load('game/alpha/vehicleDirectory.ts');
    const {HEROES}=await load('store/alpha/alphaStore.ts');
    const {availableFleet}=await load('game/social/stagingFleet.ts');
    const entries=vehicleDirectory(HEROES,availableFleet());
    const matches=(query,category='all')=>filterVehicles(entries,category,query).map(x=>x.id);
    assert.deepEqual(matches('mazda CX30'),['cx30']);
    assert.deepEqual(matches('Cruiser Toyota LAND'),['logistics']);
    assert.deepEqual(matches('support','suvs'),['mechanic','logistics','cx30']);
    assert.deepEqual(matches('737','cars'),[]);
    assert.deepEqual(matches('737','air'),['stage-southwest-737']);
    assert.deepEqual(matches('toyota 1998'),['stage-supra-1998']);
    assert.deepEqual(matches('   '),entries.map(x=>x.id));
    const {HeroWorkshop}=await load('game/heroes/HeroWorkshop.tsx');
    const {useUIStore:ui}=await load('store/menus/uiStore.ts');
    const {useSocialStore:social}=await load('store/social/socialStore.ts');
    const {useHeroLoadouts:loadouts}=await load('vehicles/cosmetics/heroLoadouts.ts');
    const {useVehicleStudioStore:studio}=await load('game/heroes/vehicleStudioStore.ts');
    const focus=studio.getState();
    focus.focusDetail('paint',true);
    assert.equal(studio.getState().detail,null,'ignore automatic focus outside the editor');
    focus.setActiveTab('paint');
    focus.focusDetail('paint',true);
    assert.equal(studio.getState().detail,null,'edits do not move the default Vehicle camera');
    focus.toggleFollow(true);
    focus.setAvailable('brz');
    assert.equal(studio.getState().detail,'paint','first mount preserves a pending edit');
    focus.toggleFollow();
    focus.focusDetail('glass',true);
    assert.equal(studio.getState().detail,'paint');
    focus.focusDetail('finish');
    assert.equal(studio.getState().detail,'finish','manual inspection remains available');
    focus.toggleFollow();
    assert.equal(studio.getState().detail,'glass','resume follows the latest edit while the camera was held');
    focus.setActiveTab('performance');
    assert.equal(studio.getState().detail,null);
    assert.equal(studio.getState().editDetail,null);
    focus.focusDetail('side',true);
    focus.toggleFollow(false);
    focus.focusDetail('aero',true);
    assert.equal(studio.getState().detail,'side');
    focus.setAvailable('camaro');
    focus.toggleFollow(true);
    assert.equal(studio.getState().detail,null,'a new vehicle cannot inherit a paused camera target');
    focus.setActiveTab(null);
    focus.reset();
    const {useVehicleBrowsePreview:browse}=await load('game/preview/vehicleBrowsePreviewStore.ts');
    const {usePreferencesStore:prefs}=await load('store/preferences/preferencesStore.ts');
    const {routeMenuAction}=await load('controls/inputRouting.ts');
    social.setState({view:{profile:{id:'browse-driver',name:'Driver',progression:{default_hero:'brz',hero_loadouts:{}}}}});
    loadouts.getState().adopt('browse-driver','brz');
    prefs.setState({menuHeaderStyle:'angled'});
    ui.getState().setScreen('heroes','vehicle');
    root=createRoot(document.getElementById('root'));
    await act(async()=>root.render(h(HeroWorkshop)));
    const click=selector=>act(async()=>{const target=document.querySelector(selector);assert.ok(target,selector);target.click();});
    const key=code=>act(async()=>document.activeElement.dispatchEvent(new window.KeyboardEvent('keydown',{code,bubbles:true,cancelable:true})));
    const control=action=>act(async()=>routeMenuAction(action));
    const reference=()=>document.querySelector('[data-vehicle-reference]');
    const selected=()=>document.querySelector('[data-grid-item][aria-pressed=true]');
    const previewCard=async selector=>{
      const card=document.querySelector(selector);
      assert.ok(card,selector);
      if(card!==selected())await click(selector);
      assert.ok(selected()===card,'a first tap previews without opening an editor');
      assert.equal(browse.getState().inspecting,false);
    };
    const refine=async(mode,value)=>{
      await click('[data-open-filters]');
      assert.equal(document.querySelector('[data-grid-item]'),null,'refinements replace the grid');
      assert.equal(document.querySelector('.vehicle-browser select'),null,'all refinements are tappable');
      await click('[data-filter-mode="'+mode+'"]');
      await click('[data-layer-option="'+value+'"]');
      assert.ok(selected(),'applying an available facet returns to a selected card');
    };
    const launch=()=>document.querySelector('.menu-frame-header [data-fleet-launch]');
    const favorite=()=>document.querySelector('.hero-workshop-actions [data-vehicle-favorite]');
    const fleetPrimary='.hero-workshop-actions [data-vehicle-inspect][aria-pressed=false]';
    const session = social.getState().view;
    const garage = async (titles, developer=false) => act(async()=>social.setState({view:{
      ...session,permissions:{game_master:developer},profile:{...session.profile,progression:{
        ...session.profile.progression,garage_vehicles:titles,owned:['supra'],hero_loadouts:{camaro:{}}
      }}
    }}));
    const vehicles = () => [...document.querySelectorAll('.vehicle-strip [data-hero]')].map(card=>card.dataset.hero);
    await garage(['brz','ae86']);
    assert.equal(document.querySelector('#hero-workshop-role-tab-law'),null);
    assert.deepEqual(vehicles(),['brz','ae86']);
    assert.equal(document.querySelector('[id="hero-workshop-role-tab-concepts"]'),null);
    await click('[data-hero="ae86"]');
    await garage(['brz']);
    assert.deepEqual(vehicles(),['brz']);
    assert.equal(reference()?.dataset.vehicleReference,'brz','a stale selection cannot show an unowned car');
    await act(async()=>social.setState(s=>({view:{...s.view,full_garage:true}})));
    assert.ok(vehicles().includes('camaro'),'verified staging reviewers have full access without game master permissions');
    await garage(['brz'],true);
    assert.ok(vehicles().includes('camaro'),'developers can review the full fleet');
    await previewCard('[data-hero="brz"]');
    await act(async()=>social.setState({view:session}));
    assert.equal(characterLoads,0,'Vehicle entry does not load character or wardrobe controls');
    assert.equal(reference().dataset.vehicleReference,'brz','the selected car is recognizable before its model loads');
    assert.match(reference().textContent,/Reference preview/);
    assert.equal(reference().querySelector('[data-cache-only]').dataset.cacheOnly,'true');
    assert.equal(document.querySelector('[aria-label="Zoom vehicle in"]'),null);
    await act(async()=>{studio.getState().setAvailable('gt86',[]);browse.setState({visibleVehicle:'ae86'});});
    assert.equal(reference().dataset.vehicleReference,'brz','another vehicle becoming available cannot dismiss this reference');
    await act(async()=>browse.setState({visibleVehicle:'brz'}));
    assert.equal(reference(),null,'the matching painted browse model replaces the reference');
    const rail=document.querySelector('.hero-preview-zoom--vertical');
    const slider=rail.querySelector('input[aria-orientation=vertical]');
    assert.equal(slider.getAttribute('aria-valuetext'),'100%');
    await act(async()=>selected().focus());
    await control('next_option');
    assert.ok(rail.contains(document.activeElement),'RT goes directly from the selected vehicle to zoom');
    assert.equal(slider.value,'0','toolbar navigation does not zoom or choose a vehicle');
    await act(async()=>slider.focus());
    await control('right');
    assert.equal(slider.getAttribute('aria-valuetext'),'115%');
    await key('ArrowLeft');
    assert.equal(slider.getAttribute('aria-valuetext'),'100%');
    await control('next_option');
    assert.ok(document.activeElement.matches('[data-open-filters], [aria-label="Show favorite vehicles"]'));
    await control('next_option');
    assert.ok(document.activeElement===selected(),'RT wraps to the selected vehicle');
    await control('right');
    assert.equal(document.activeElement.dataset.hero,'supra');
    assert.ok(selected()===document.activeElement,'D-pad focus previews the selected vehicle');
    assert.equal(loadouts.getState().defaultHero,'brz','D-pad previews do not set main');
    await control('left');
    assert.equal(selected().dataset.hero,'brz');
    await act(async()=>browse.setState({visibleVehicle:null}));
    assert.equal(reference().dataset.vehicleReference,'brz','releasing the browse model restores the reference');

    assert.deepEqual([...document.querySelectorAll('.hero-pick-tabs [role=tab]')].map(tab=>tab.textContent),
      ['ALL','ROAD','UTILITY','LAW','AIR','WATER','CONCEPTS']);
    assert.equal(document.querySelectorAll('[data-grid-item]').length,6);
    assert.match(document.querySelector('.vehicle-identity').textContent,/Sports coupe.*Garage.*Subaru BRZ/);
    assert.ok(!document.querySelector('.fleet-inspect, [data-open-vehicle-actions], [data-actions-back]'),
      'the catalog has no separate Customize or Actions toolbar');
    assert.equal(reference().querySelector("strong").textContent, "Subaru BRZ");
    const picker=document.querySelector('[data-vehicle-picker]');
    assert.equal(document.querySelectorAll('[data-vehicle-customize]').length,1);
    assert.ok(document.querySelector('.hero-workshop-actions [data-vehicle-customize]'));
    assert.ok(!document.querySelector('[data-vehicle-drive]:enabled'), 'a missing world cannot admit a departure');
    await click('#hero-workshop-role-tab-law');
    assert.equal(selected().dataset.hero,'enforcer','Law selects the first visible match when BRZ is out of scope');
    assert.match(document.querySelector('.vehicle-identity').textContent,/Marussia B2 Enforcer/);
    assert.equal(reference().dataset.vehicleReference,'enforcer');
    assert.equal(favorite().dataset.vehicleFavorite,'enforcer');
    await key('KeyY');
    assert.equal(favorite().getAttribute('aria-pressed'),'true');
    assert.deepEqual(prefs.getState().favoriteVehicles,['enforcer']);
    await key('KeyY');
    assert.equal(favorite().getAttribute('aria-pressed'),'false');
    assert.equal(loadouts.getState().defaultHero,'brz','Y never changes the main car');
    await control('previous_tab');
    assert.equal(picker.dataset.heroFilter,'trucks','LB moves to the preceding primary tab');
    await control('previous_tab');
    assert.equal(picker.dataset.heroFilter,'cars');
    await refine('Class','SUVs & crossovers');
    await refine('Make','Toyota');
    assert.deepEqual(vehicles().sort(),['logistics','mechanic']);
    assert.equal(document.querySelector('canvas'),canvas);
    await click('[data-open-filters]');
    assert.equal(document.querySelector('[data-open-layers], [data-layer-option=ground], [data-layer-option=law]'),null);
    await click('[data-filter-mode=Make]');
    assert.equal(document.querySelector('[data-layer-option=Toyota]').getAttribute('aria-pressed'),'true');
    await control('back');
    assert.equal(document.activeElement.dataset.filterMode,'Make','Back returns to the parent facet');
    await control('back');
    assert.ok(document.activeElement.matches('[data-open-filters]'),'Back from Refine restores its opener');
    assert.deepEqual(vehicles().sort(),['logistics','mechanic']);
    await click('[data-open-filters]');
    await click('[data-filter-clear]');
    await click('#hero-workshop-role-tab-all');
    if(!vehicles().includes('brz'))await click('[aria-label="Previous vehicles"]');
    await previewCard('[data-hero="brz"]');
    await click('[data-open-filters]');
    const search=picker.querySelector('input[type=search]');
    const swap=picker.querySelector('[aria-label="Swap vehicle and catalog"]');
    const originalOpening=picker.querySelector('[data-workshop-viewport]');
    await click('[aria-label="Swap vehicle and catalog"]');
    assert.equal(swap.getAttribute('aria-pressed'),'true');
    assert.ok(picker.hasAttribute('data-catalog-first'));
    assert.ok(search===picker.querySelector('input[type=search]'));
    assert.ok(originalOpening===picker.querySelector('[data-workshop-viewport]'),'a drawer swap preserves the centered opening');
    await click('[data-layer-back]');
    assert.equal(document.querySelector('canvas'),canvas);
    assert.equal(characterLoads,0);
    assert.equal(document.querySelector('[data-vehicle-customize]').disabled,false);
    assert.ok(!document.querySelector('[data-vehicle-inspect]'),'the live vehicle uses one room view');
    await click('.garage-hide-toggle');
    assert.equal(document.querySelector('.garage-hide-toggle').getAttribute('aria-pressed'),'true');
    assert.equal(browse.getState().inspecting,false,'hiding the interface keeps the same preview');
    await key('KeyY');
    assert.deepEqual(prefs.getState().favoriteVehicles,[],'a hidden menu cannot favorite the car');
    await control('back');
    assert.equal(document.querySelector('.garage-hide-toggle').getAttribute('aria-pressed'),'false');
    assert.equal(selected().dataset.hero,'brz');
    assert.ok(picker.hasAttribute('data-catalog-first'),'Back restores the chosen layout');
    await click('[data-open-filters]');
    await click('[aria-label="Swap vehicle and catalog"]');
    await click('[data-layer-back]');
    assert.equal(picker.hasAttribute('data-catalog-first'),false);
    await click('[aria-label="Next vehicles"]');
    assert.equal(document.querySelectorAll('[data-grid-item]').length,6);
    assert.ok(selected(),'paging keeps the vehicle preview on the visible page');
    await click('[aria-label="Previous vehicles"]');
    await click('#hero-workshop-role-tab-sea');
    for(const[model,device]of [['louisiana','keyboard'],['hawaii-rescue','controller']]){
      const src=`/__staging-assets/garage-fleet-fixture/textures/vehicles/portraits/${model}.webp`;
      await previewCard(`[data-hero="${model}"]`);
      assert.equal(reference().dataset.vehicleReference,model);
      assert.equal(reference().querySelector('img').getAttribute('src'),src);
      assert.equal(reference().querySelector('[data-cache-only]').dataset.cacheOnly,'true');
      assert.match(reference().textContent,/Select Customize for 3D/);
      assert.equal(document.querySelector('[aria-label="Zoom vehicle in"]'),null,'a static reference has no misleading 3D zoom');
      assert.ok(document.querySelector('.garage-hide-toggle'),'Hide interface remains reachable');
      assert.equal(characterLoads,0);
      await act(async()=>selected().focus());
      if(device==='keyboard')await key('Enter');else await control('activate');
      assert.ok(document.querySelector('.vehicle-studio'),'the existing device action opens the full inspection');
      assert.equal(reference().closest('.vehicle-studio-preview-area')?.className,'vehicle-studio-preview-area','Customize keeps the cached reference in its uncovered preview area');
      assert.match(reference().textContent,/Reference preview\. Full detail appears here when available/);
      assert.equal(document.querySelector('[aria-label="Zoom vehicle in"]'),null);
      await act(async()=>studio.getState().setAvailable(model,[]));
      assert.equal(reference(),null,'the matching full model replaces the pending inspection reference');
      await control('back');
      assert.ok(document.querySelector('[data-vehicle-picker]'));
      assert.equal(reference(),null,'Back to an already loaded detailed boat keeps the live preview authoritative');
      assert.ok(document.querySelector('[aria-label="Zoom vehicle in"]'));
    }
    await act(async()=>studio.getState().setAvailable(null));
    assert.equal(reference().dataset.vehicleReference,'hawaii-rescue','releasing its model restores the cached reference');
    assert.equal(loadouts.getState().defaultHero,'brz','previewing and inspecting never sets main');

    await click('[aria-label="Next vehicles"]');
    await refine('Class','Kayaks');
    assert.equal(document.querySelectorAll("[data-grid-item]").length, 2, "filter returns to page one");
    const typeQuery=async value=>{
      await click('[data-open-filters]');
      const field=document.querySelector('input[type=search]');
      await act(async()=>{
        field.focus();
        Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(field,value);
        field.dispatchEvent(new Event('input',{bubbles:true}));
      });
    };
    await typeQuery('no such kayak');
    await click('[data-filter-results]');
    assert.ok(document.querySelector(".vehicle-empty"));
    assert.ok(!document.querySelector('[data-vehicle-drive]:enabled,[data-vehicle-customize]:enabled,[data-vehicle-favorite]:enabled,[data-project-vehicle]:enabled'),
      'no stale vehicle actions are usable for empty results');
    await click('.vehicle-empty [data-filter-clear]');
    assert.equal(document.querySelectorAll("[data-grid-item]").length, 6);
    assert.equal(loadouts.getState().defaultHero, "brz");
    await typeQuery('Hawaii');
    await act(async()=>document.activeElement.dispatchEvent(new window.KeyboardEvent('keydown',{key:'Enter',code:'Enter',bubbles:true,cancelable:true})));
    assert.equal(selected().dataset.hero,'hawaii-rescue');
    await click('#hero-workshop-role-tab-law');
    assert.ok(document.querySelector('[data-hero=hawaii-rescue][aria-pressed=true]'),'military vessels stay selected across tabs');
    await refine('Class','Patrol');
    assert.ok(document.querySelector('[data-hero=interceptor]'));
    assert.ok(document.querySelector('[data-hero=enforcer]'));
    assert.equal(document.querySelector('[data-hero=brz]'),null);
    await click('#hero-workshop-role-tab-trucks');
    const study = document.querySelector('[data-fleet-reference]');
    assert.ok(study.querySelector('.fleet-portrait img'));
    await previewCard('[data-fleet-reference]');
    assert.equal(browse.getState().fleetIllustration, true);
    assert.equal(launch().disabled, true);
    assert.match(document.querySelector('.vehicle-identity').textContent, /Preview only.*Scale study/);
    assert.ok(document.querySelector('[data-hero=tank]'),'tracked vehicles stay available beside work trucks');
    assert.deepEqual([...document.querySelectorAll('[data-fleet-craft]')].map(node=>node.dataset.fleetCraft),
      ['review-strand-rescue-08','stage-garbage-truck','stage-zbl-excavator']);
    await previewCard('[data-fleet-craft="review-strand-rescue-08"]');
    assert.equal(launch().disabled,true);
    assert.match(launch().textContent,/Preview only/);
    await previewCard('[data-fleet-craft="stage-garbage-truck"]');
    const marina={id:44,staging_marina:true};
    await act(async()=>social.setState({view:{...session,worlds:[marina]}}));
    assert.match(launch().textContent,/Drive at marina/);
    const palm = {id:33,map:'binational_practice',mode:null,listed:true,locked:false,regional_garage_fleet:true};
    await act(async()=>social.setState({view:{...social.getState().view,
      regional_world_id:33,main_world_id:33,worlds:[palm]}}));
    assert.match(launch().textContent,/Drive Out/);
    assert.equal(launch().disabled,false);
    assert.equal(document.querySelector('[data-trunk-nitrous]'),null,'the work route uses the stock chassis');
    const {useWorkEquipment}=await load("game/heroes/workEquipmentStore.ts");
    await click(fleetPrimary);
    const moves=[];
    const equipment=()=>[...document.querySelectorAll('.work-print')].find(section=>section.querySelector('summary')?.textContent==='Rear hopper');
    assert.equal(equipment(),undefined,'wait until a matching rig is ready');
    await act(async()=>useWorkEquipment.setState({command:{
      id:"stage-garbage-truck",label:"Rear hopper",stops:[{name:"Closed",at:0},{name:"Half",at:.5},{name:"Open",at:1}],
      move:at=>moves.push(at),
    }}));
    const hopper=equipment().querySelector('select');
    await act(async()=>{hopper.value='0.5';hopper.dispatchEvent(new Event('change',{bubbles:true}));});
    assert.deepEqual(moves,[.5]);
    await control('back');
    await previewCard('[data-fleet-craft="review-strand-rescue-08"]');
    assert.equal(browse.getState().fleetVehicle.id,'review-strand-rescue-08');
    assert.equal(browse.getState().fleetIllustration,false);
    assert.match(launch().textContent,/Drive Out/);
    assert.equal(launch().disabled,false);
    assert.equal(document.querySelector('[data-trunk-nitrous]'),null);
    assert.equal(loadouts.getState().defaultHero,'brz');
    await click(fleetPrimary);
    assert.equal(equipment(),undefined,'switching vehicles hides the old rig');
    await act(async()=>useWorkEquipment.setState({command:undefined}));
    const finish = document.querySelector('[aria-label="Paint finish"]');
    assert.ok(finish);
    await act(async()=>{
      finish.value='Satin';
      finish.dispatchEvent(new Event('change',{bubbles:true}));
    });
    const paintKey='avensky.trialPaint.1.browse-driver.review-strand-rescue-08';
    assert.equal(JSON.parse(localStorage.getItem(paintKey)).finish,'Satin');
    assert.equal(localStorage.getItem('avensky.trialPaint.1.browse-driver.review-tacoma-single-cab'),null);
    await act(async()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Restore factory').click());
    assert.equal(localStorage.getItem(paintKey),null);
    await control('back');
    await click('#hero-workshop-role-tab-air');
    assert.deepEqual([...document.querySelectorAll('[data-fleet-craft]')].map(node=>node.dataset.fleetCraft).sort(),
      ['hornet-quadcopter','stage-ah-64','stage-southwest-737'],'all installed aircraft types appear');
    await refine('Access','trial');
    await refine('Class','Drones');
    assert.equal(document.querySelectorAll("[data-grid-item]").length, 1);
    assert.equal(selected().dataset.fleetCraft,'hornet-quadcopter','refining selects a visible trial');
    assert.equal(browse.getState().fleetPhase,'card');
    assert.ok(document.querySelector('.fleet-projection .fleet-portrait img'));
    assert.equal(document.querySelector('[aria-label="Zoom vehicle in"]'),null);
    await act(async()=>new Promise(resolve=>setTimeout(resolve,340)));
    assert.equal(browse.getState().fleetPhase,'card','waiting on a selected trial never requests 3D');
    assert.doesNotMatch(document.querySelector('.fleet-projection').textContent,/Preparing/);
    await click(fleetPrimary);
    assert.equal(browse.getState().fleetPhase,'loading','explicit Customize requests the model');
    assert.equal(browse.getState().inspecting,true);
    assert.equal(document.querySelector('.vehicle-browser'),null);
    await control('back');
    assert.equal(browse.getState().inspecting,false);
    assert.equal(document.activeElement.dataset.fleetCraft,'hornet-quadcopter');
    for(const [mode,value] of [['Class','Drones'],['Access','trial']]){
      await click('[data-open-filters]');
      await click('[data-filter-mode='+mode+']');
      assert.equal(document.querySelector('[data-layer-option="'+value+'"]').getAttribute('aria-pressed'),'true');
      await control('back');
      await control('back');
    }
    assert.equal(browse.getState().fleetPhase,'card','Back cancels an unfinished request');
    const drone=browse.getState().fleetVehicle;
    assert.equal(drone?.id,'hornet-quadcopter');
    await act(async()=>social.setState({view:{...social.getState().view,worlds:[palm,marina]}}));
    assert.equal(launch().disabled,true,'an assigned regional garage never redirects an unavailable aircraft to a marina');
    assert.doesNotMatch(launch().textContent,/marina/i);
    assert.equal(document.querySelector('.hero-main-hold'),null,'trial vehicles cannot overwrite the career favorite');
    assert.equal(loadouts.getState().defaultHero,'brz');
    await click('#hero-workshop-role-tab-sea');
    assert.deepEqual([...document.querySelectorAll('[data-fleet-craft]')].map(node=>node.dataset.fleetCraft),['stage-uss-nimitz']);
    await previewCard('[data-fleet-craft="stage-uss-nimitz"]');
    assert.equal(browse.getState().fleetVehicle?.id,'stage-uss-nimitz');
    const {settleFleetPreview}=await load('game/preview/vehicleBrowsePreviewStore.ts');
    await click('[data-fleet-craft="stage-uss-nimitz"]');
    assert.equal(browse.getState().inspecting,true,'tapping the selected vessel opens Inspect');
    assert.equal(document.querySelector('#vehicle-studio-tab-paint').getAttribute('aria-selected'),'true');
    await click('#vehicle-studio-tab-performance');
    assert.match(document.querySelector('.fleet-customizer').textContent,/Stock setup/);
    assert.equal(document.querySelector('[aria-label="Body tint"]'),null);
    await click('#vehicle-studio-tab-paint');
    await act(async()=>settleFleetPreview(drone,'ready'));
    assert.equal(browse.getState().fleetPhase,'loading','a late drone cannot replace the current profile');
    await act(async()=>settleFleetPreview(browse.getState().fleetVehicle,'failed'));
    assert.match(document.querySelector('.fleet-projection').textContent,/unavailable/);
    await click('[data-vehicle-action=retry]');
    assert.equal(browse.getState().fleetPhase,'loading','a failed request can be retried');
    assert.equal(launch().disabled,true);
    assert.doesNotMatch(launch().textContent,/marina/i);
    await act(async()=>social.setState({view:{...session,worlds:[marina]}}));
    assert.match(launch().textContent,/Sail at marina/,'standalone marina compatibility is retained');
    assert.equal(browse.getState().inspecting,true,'the header leaves the fleet view in place');
    await control('back');
    assert.equal(browse.getState().inspecting,false);
    await click('#hero-workshop-role-tab-cars');
    const visibleIds = () => [...document.querySelectorAll('.vehicle-strip [data-grid-item]')].map(el => el.dataset.hero || el.dataset.fleetCraft || el.dataset.fleetReference);
    assert.deepEqual(visibleIds(), ['brz','supra','skyline34','ae86','camaro','charger70']);
    await refine('Class','Pickups');
    assert.deepEqual(visibleIds(), ['sierra','review-tacoma-baja']);
    await act(async()=>social.setState({view:{...social.getState().view,
      main_world_id:palm.id,regional_world_id:palm.id,
      worlds:[{...palm,regional_garage_fleet:false,regional_baja_trial:true,regional_work_fleet:true},marina]}}));
    await previewCard('[data-fleet-craft="review-tacoma-baja"]');
    assert.equal(launch().disabled,true,'work-only server');
    assert.doesNotMatch(document.querySelector('[data-vehicle-picker]').textContent,/Palm Ave/);
    assert.equal(launch().dataset.fleetLaunch,'review-tacoma-baja');
    const star='[data-vehicle-favorite="review-tacoma-baja"]';
    await click(star);
    assert.equal(document.querySelector(star).getAttribute('aria-pressed'),'true');
    await click('[aria-label="Show favorite vehicles"]');
    assert.deepEqual(visibleIds(),['review-tacoma-baja']);
    assert.ok(document.querySelector('[data-grid-item][data-favorite=true]'));
    await click('[aria-label="Show favorite vehicles"]');
    await click(fleetPrimary);
    assert.ok(!document.querySelector('.menu-frame-header [data-open-character]'));
    assert.ok(document.querySelector('.fleet-customizer details[open] [aria-label="Body tint"]'));
    assert.equal(document.querySelector('.inspection-views'),null);
    await click('.vehicle-swatches [aria-label="Cobalt blue"]');
    assert.equal(JSON.parse(localStorage.getItem('avensky.trialPaint.1.browse-driver.review-tacoma-baja')).color,'#1456d9');
    assert.equal(loadouts.getState().defaultHero,'brz');
    await control('back');
    assert.equal(document.querySelector('.fleet-customizer'),null);
    assert.equal(document.querySelector(star).getAttribute('aria-pressed'),'true');
    await act(async()=>social.setState({view:{...social.getState().view,
      worlds:[palm]}}));
    assert.equal(launch().disabled,false);
    assert.match(launch().textContent,/Drive Out/);
    const {projectedVehicle,eligibleProjection,useGarageProjection}=await load('game/preview/garageProjection.ts');
    await act(async()=>selected().focus());
    await control('previous_option');
    assert.ok(document.activeElement.closest('.menu-frame-header [data-vehicle-zone="world"]'),
      'LT from the selected truck reaches the available world commands');
    assert.equal(document.activeElement.dataset.projectVehicle,'review-tacoma-baja');
    await control('right');
    assert.ok(document.activeElement===launch(),'the D-pad moves between available header commands');
    await control('left');
    assert.equal(document.activeElement.dataset.projectVehicle,'review-tacoma-baja');
    assert.equal(ui.getState().screen,'heroes','world commands wait for explicit activation');
    await control('next_option');
    assert.ok(document.activeElement===selected(),'RT returns to the current truck without departing');
    await control('previous_option');
    await control('activate');
    assert.equal(ui.getState().screen,'main');
    assert.equal(projectedVehicle()?.craft?.id,'review-tacoma-baja');
    assert.equal(loadouts.getState().defaultHero,'brz','projecting a truck keeps the saved default');
    const firstProjection=projectedVehicle();
    // Remount the vehicle panel as GameUI does when the walker returns to
    // the tool chest. Keep the live canvas and bay state outside the panel.
    await act(async()=>root.render(null));
    await act(async()=>{
      ui.getState().setScreen('heroes','vehicle');
      root.render(h(HeroWorkshop));
    });
    assert.equal(browse.getState().fleetVehicle?.id,'review-tacoma-baja');
    assert.equal(document.querySelector('canvas'),canvas);
    const reset='[data-project-vehicle="review-tacoma-baja"]';
    assert.match(document.querySelector(reset).textContent,/Return to platform/);
    await click(reset);
    assert.equal(ui.getState().screen,'main');
    assert.notEqual(projectedVehicle(),firstProjection,'explicit return requests a fresh placement');
    assert.equal(projectedVehicle()?.craft?.id,'review-tacoma-baja');
    assert.equal(loadouts.getState().defaultHero,'brz');
    assert.equal(JSON.parse(localStorage.getItem('avensky.trialPaint.1.browse-driver.review-tacoma-baja')).color,'#1456d9');
    const checkBay=patch=>eligibleProjection({...projectedVehicle(),...patch},social.getState(),'brz');
    assert.equal(checkBay({owner:'stale'}),null);
    assert.equal(checkBay({career:'stale'}),null);
    assert.equal(checkBay({main:'sierra'}),null);
    await act(async()=>{
      useGarageProjection.setState({selection:null});
      ui.getState().setScreen('heroes','vehicle');
    });
    assert.equal(document.querySelector('[data-trunk-nitrous]'),null);
    await click('#hero-workshop-role-tab-cars');
    await refine('Class','Pickups');
    await previewCard('[data-hero=sierra]');
    const clearFilters=async()=>{
      await click('[data-open-filters]');
      await click('[data-filter-clear]');
    };
    await clearFilters();
    await refine('Make','Toyota');
    assert.deepEqual(visibleIds().sort(), ['ae86','logistics','mechanic','review-tacoma-baja','stage-supra-1998','supra']);
    await refine('Collection','Classics');
    assert(visibleIds().includes('ae86'));
    assert.equal(document.querySelector('canvas'),canvas);
    assert.equal(browse.getState().fleetVehicle,null);
    await clearFilters();
    if(!visibleIds().includes('stage-supra-1998'))await click('[aria-label="Next vehicles"]');
    await previewCard('[data-fleet-craft="stage-supra-1998"]');
    await act(async()=>new Promise(resolve=>setTimeout(resolve,340)));
    assert.equal(browse.getState().fleetPhase,'card');
    await click(fleetPrimary);
    await act(async()=>settleFleetPreview(browse.getState().fleetVehicle,'ready'));
    const mount = '[data-trunk-nitrous]';
    assert.match(launch().textContent,/Drive Out/);
    assert.equal(document.querySelector(mount),null,'regional A80 takes running gear only');
    const regionalView = social.getState().view;
    await act(async()=>social.setState({view:{...session,worlds:[marina]}}));
    assert.match(launch().textContent,/marina/i);
    assert.equal(document.querySelector(mount).getAttribute('aria-pressed'),'false');
    await click(mount);
    assert.equal(document.querySelector(mount).getAttribute('aria-pressed'),'true');
    await click(mount);
    assert.equal(document.querySelector(mount).getAttribute('aria-pressed'),'false');
    await act(async()=>social.setState({view:regionalView}));
    assert.doesNotMatch(launch().textContent,/marina/i);
    assert.equal(document.querySelector(mount),null);
    assert.equal(document.querySelector('#vehicle-studio-tab-paint').getAttribute('aria-selected'),'true');
    assert.ok(document.querySelector('.fleet-customizer [aria-label="Body tint"]'));
    assert.doesNotMatch(document.querySelector('.fleet-customizer').textContent,/Tires & suspension/);
    await click('#vehicle-studio-tab-performance');
    assert.equal(document.querySelector('#vehicle-studio-tab-panel').getAttribute('aria-labelledby'),'vehicle-studio-tab-performance');
    assert.equal(document.querySelector('.fleet-customizer [aria-label="Body tint"]'),null);
    const setup=Array.from(document.querySelectorAll('.fleet-customizer button')).find(b=>b.textContent==='Tires & suspension');
    assert.ok(setup);
    await act(async()=>setup.click());
    assert.ok(document.querySelector('.trial-road-setup'));
    await click('[data-gear-layer=tires]');
    assert.ok(document.querySelector('[data-compound=mud]'));
    await click('[data-gear-back]');
    await click('[data-gear-layer=ride]');
    assert.ok(document.querySelector('[data-ride-preset=Baja]'));
    await click('[data-gear-back]');
    await control('back');
    assert.ok(document.querySelector('.fleet-customizer'));
    await click('#vehicle-studio-tab-paint');
    assert.ok(document.querySelector('.fleet-customizer [aria-label="Body tint"]'));
    await control('back');
    assert.ok(document.querySelector('#hero-workshop-role-tab-cars'));

    await act(async()=>ui.getState().setScreen('heroes'));
    await click('[data-open-character]');
    for(let attempt=0;attempt<10&&!characterLoads;attempt++)await act(async()=>new Promise(resolve=>setImmediate(resolve)));
    assert.equal(characterLoads,1,'only entering Character starts its module request');
    assert.match(document.querySelector('.hero-workshop-pending').textContent,/Preparing character controls/);
    assert.ok(document.querySelector('[data-header-back]:not(:disabled)'),'Back remains available while the editor loads');
    assert.equal(document.querySelector('canvas'),canvas);
    assert.equal(document.querySelectorAll('canvas').length,1,'the pending controls do not create another garage');
    await control('back');
    assert.ok(document.querySelector('[data-vehicle-picker]'),'Back cancels the pending view without waiting for its module');
    assert.equal(document.querySelector('.hero-workshop-pending'),null);
    await act(async()=>{gate.resolve();await moduleReady.promise;});
    assert.equal(document.querySelector('[data-loaded-character-controls]'),null,'a late module cannot reopen the page');
    await click('[data-open-character]');
    assert.ok(document.querySelector('[data-loaded-character-controls="attributes"]'));
    assert.equal(characterLoads,1,'returning reuses the loaded editor');
    assert.equal(document.querySelector('canvas'),canvas);
    await control('back');
    assert.ok(document.querySelector('[data-vehicle-picker]'));
  }finally{
    gate.resolve();
    if(root)await act(async()=>root.unmount());
    await vite?.close();dom.window.close();
    for(const[key,value]of original){if(value)Object.defineProperty(globalThis,key,value);else delete globalThis[key];}
  }
});

test('a rejected character-controls import keeps the garage and Back available and can be retried', {timeout:90000}, async () => {
  const dom=new JSDOM('<main id="root"></main>',{url:'http://localhost/',pretendToBeVisual:true});
  const original=new Map();
  const retry=Promise.withResolvers();
  let attempts=0,root,vite;
  for(const[key,value]of Object.entries({window:dom.window,document:dom.window.document,navigator:dom.window.navigator,
    HTMLElement:dom.window.HTMLElement,HTMLSelectElement:dom.window.HTMLSelectElement,Event:dom.window.Event,
    CustomEvent:dom.window.CustomEvent,localStorage:dom.window.localStorage,
    requestAnimationFrame:dom.window.requestAnimationFrame.bind(dom.window),cancelAnimationFrame:dom.window.cancelAnimationFrame.bind(dom.window),
    IS_REACT_ACT_ENVIRONMENT:true,__loadCharacterControls:()=>{
      attempts++;return attempts===1?Promise.reject(Error('Character controls fixture import failed')):retry.promise;
    }})){
    original.set(key,Object.getOwnPropertyDescriptor(globalThis,key));
    Object.defineProperty(globalThis,key,{value,writable:true,configurable:true});
  }
  HTMLElement.prototype.scrollIntoView=()=>{};
  function Controls({onReady}){
    useLayoutEffect(()=>{onReady(true);return()=>onReady(false);},[onReady]);
    return h('section',{'data-recovered-character-controls':true},'Character controls');
  }
  try{
    const {createRoot}=await import('react-dom/client');
    vite=await createServer({appType:'custom',logLevel:'error',cacheDir:'node_modules/.vite-vehicle-browse-ui-error',
      optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false,ws:false,watch:null},plugins:[{
        name:'reject-character-controls-once',enforce:'pre',
        transform(source,id){if(id.endsWith('/game/heroes/HeroWorkshop.tsx'))
          return source.replace('import("../characters/CharacterPage")','globalThis.__loadCharacterControls()');},
      }]});
    const load=path=>vite.ssrLoadModule('/src/'+path);
    const {HeroWorkshop}=await load('game/heroes/HeroWorkshop.tsx');
    const {useUIStore:ui}=await load('store/menus/uiStore.ts');
    const {useSocialStore:social}=await load('store/social/socialStore.ts');
    const {useHeroLoadouts:loadouts}=await load('vehicles/cosmetics/heroLoadouts.ts');
    const {routeMenuAction}=await load('controls/inputRouting.ts');
    social.setState({view:{profile:{id:'retry-driver',name:'Driver',progression:{default_hero:'brz',hero_loadouts:{}}}}});
    loadouts.getState().adopt('retry-driver','brz');
    ui.getState().setScreen('heroes');
    const caught=[];
    root=createRoot(document.getElementById('root'),{onCaughtError:error=>caught.push(error.message)});
    await act(async()=>root.render(h(Fragment,null,h('aside',{'data-live-garage':true},h('canvas')),h(HeroWorkshop))));
    const canvas=document.querySelector('canvas');
    const click=selector=>act(async()=>{const target=document.querySelector(selector);assert.ok(target,selector);target.click();});
    const back=()=>act(async()=>routeMenuAction('back'));
    assert.equal(attempts,0);
    await click('[data-open-character]');
    assert.match(document.querySelector('.hero-workshop-pending[role="alert"]').textContent,/Character controls couldn’t load/);
    assert.ok(document.querySelector('[data-header-back]:not(:disabled)'));
    assert.equal(document.querySelector('canvas'),canvas,'a rejected controls module does not unmount the shared garage');
    assert.deepEqual(caught,['Character controls fixture import failed']);
    await back();
    assert.ok(document.querySelector('[data-vehicle-picker]'),'Back works after the import fails');
    await click('[data-open-character]');
    await click('[data-retry-character]');
    assert.equal(attempts,2,'Retry starts a fresh lazy import');
    assert.equal(document.querySelector('.hero-workshop-pending [role="status"]')?.textContent, 'Preparing character controls…');
    assert.equal(document.querySelector('[role="alert"]'),null);
    await back();
    await act(async()=>retry.resolve({CharacterPage:Controls}));
    assert.ok(document.querySelector('[data-vehicle-picker]'),'finishing a retry cannot reopen a view the player left');
    await click('[data-open-character]');
    assert.ok(document.querySelector('[data-recovered-character-controls]'));
    assert.equal(attempts,2);
    assert.equal(document.querySelector('canvas'),canvas);
    assert.equal(document.querySelectorAll('canvas').length,1);
  }finally{
    retry.resolve({CharacterPage:Controls});
    if(root)await act(async()=>root.unmount());
    await vite?.close();dom.window.close();
    for(const[key,value]of original){if(value)Object.defineProperty(globalThis,key,value);else delete globalThis[key];}
  }
});
