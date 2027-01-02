import assert from 'node:assert/strict';
import test from 'node:test';
import {JSDOM} from 'jsdom';
import {act, createElement as h} from 'react';
import {createServer} from 'vite';

test('BRZ Coast body kits preview, inspect, save and restore without selecting a fleet car', async () => {
  const dom = new JSDOM('<div id="root"></div>', {url:'http://localhost/', pretendToBeVisual:true});
  const {window} = dom;
  const original = new Map();
  let server, root;
  try {
    const globals = {window, IS_REACT_ACT_ENVIRONMENT:true};
    for (const key of ['document','navigator','HTMLElement','HTMLSelectElement','Event','CustomEvent',
      'localStorage','requestAnimationFrame','cancelAnimationFrame']) globals[key] = window[key];
    for (const [key, value] of Object.entries(globals)) {
      original.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
      Object.defineProperty(globalThis, key, {value, writable:true, configurable:true});
    }
    // React detects native input support when the client module loads.
    const {createRoot} = await import('react-dom/client');
    window.HTMLElement.prototype.scrollIntoView = () => {};
    const ids = ['stage-coast-86-v1','stage-coast-86-v2'];
    const paths = {
      '/models/vehicles/land/sports-cars/brz/model.glb':true,
      '/models/vehicles/land/sports-cars/coast-86-core/model.glb':true,
      '/models/vehicles/land/sports-cars/coast-86-panels/model.glb':true,
    };
    server = await createServer({appType:'custom', logLevel:'error', cacheDir:'node_modules/.vite-coast-kit',
      define:{__STAGING_ASSET_RELEASE__:JSON.stringify({id:'fixture',paths})},
      optimizeDeps:{noDiscovery:true, include:[]}, server:{middlewareMode:true, hmr:false, ws:false, watch:null}});
    const load = path => server.ssrLoadModule('/src/' + path);
    const {coastInstalled,useCoastReady,useCoastError}=await load('vehicles/coastInstalled.ts');
    assert.equal(coastInstalled,true);
    const {useVehicleStudioStore:studio}=await load('game/heroes/vehicleStudioStore.ts');
    const client = await load('net/socialClient.ts');
    const requests = [];
    client.setSocialConnection({readyState:1, send:body => {
      const request = JSON.parse(body);
      requests.push(request);
      queueMicrotask(() => client.receiveSocialResult({request_id:request.request_id, ok:true, data:{}}));
    }});
    const {useSocialStore} = await load('store/social/socialStore.ts');
    const saved = {body:'#1456d9', spoiler:'sport', frontBumper:'track'};
    const progression = {default_hero:'brz', hero_loadouts:{brz:saved}, owned:['factory','lagoon'], tier:'BRONZE',
      prestige:0, level:1, xp:0, required_xp:100, credits:0};
    useSocialStore.setState({view:{profile:{id:'alice',name:'Alice',progression},alpha:{skins:[{id:'lagoon',name:'Lagoon',color:'#008080'},{id:'locked',name:'Locked',color:'#505050',cost:10}]},worlds:[{id:'local',staging_marina:true}]}});
    const {useHeroLoadouts:cache} = await load('vehicles/cosmetics/heroLoadouts.ts');
    cache.getState().adopt('alice', 'brz', progression.hero_loadouts);
    const {useUIStore} = await load('store/menus/uiStore.ts');
    useUIStore.setState({screen:'heroes', overlay:null, isModeLoading:false});
    const {HeroLoadoutSync, HeroWorkshop} = await load('game/heroes/HeroWorkshop.tsx');
    const get = selector => document.querySelector(selector);
    root = createRoot(get('#root'));
    await act(async () => root.render(h('div', null, h(HeroLoadoutSync), h(HeroWorkshop))));
    const click = selector => act(async () => {
      const button = (selector.startsWith("[") || selector.startsWith("#") || selector.startsWith(".") ? get(selector) : null) ?? [...document.querySelectorAll('button,[role=button]')].find(b => b.textContent === selector);
      assert.ok(button && !button.disabled && button.getAttribute('aria-disabled')!=='true' && !button.closest('[hidden]'), 'Expected an active button for ' + selector);
      button.click();
    });
    const {useVehicleBrowsePreview:store}=await load('game/preview/vehicleBrowsePreviewStore.ts');
    const {hasFleetTrial, vehicleEntry}=await load('game/heroes/workshopCatalog.ts');
    for (const id of ids) {
      assert.equal(hasFleetTrial(id),false);
      assert.equal(vehicleEntry(id),undefined);
    }
    const saves=()=>requests.filter(row=>row.appearance);
    const settle=()=>act(async()=>{await new Promise(resolve=>setTimeout(resolve,380));});
    const draft=()=>cache.getState().draft.appearance;
    const layer = async id => {
      const active=get("[data-kit-back]")?.dataset.kitBack;
      if (active===id) return;
      const nested = id==='base' || id==='wide';
      const up = async from => {
        await click("[data-look-back]");
        assert.equal(document.activeElement.dataset.kitLayer,from);
      };
      if (active && active!=='variants') await up(active);
      const inVariants=get("[data-kit-back]")?.dataset.kitBack==='variants';
      if (nested && !inVariants) await click('[data-kit-layer=variants]');
      if (!nested && inVariants) await up('variants');
      if (id) await click('[data-kit-layer="'+id+'"]');
    };
    const base=id=>click('[data-coast-base="'+id+'"]');
    const kit=id=>click('[data-coast-kit="'+id+'"]');
    const door=side=>click('[data-coast-door="door-'+side+'"]');
    const apply='.look-commit [role=button]:last-child';
    const discard='.look-commit [role=button]:first-child';
    const originalLook=cache.getState().loadouts.brz;
    await click('[data-hero="brz"]');
    await click('#vehicle-studio-tab-paint, #vehicle-appearance-tab-paint');
    await click('[data-look="kits"]');
    await act(async()=>{
      studio.getState().setAvailable('brz',['door-left','door-right']);
      studio.getState().toggleFollow(true);
    });
    assert.equal(get('[data-coast-base]'),null);
    assert.equal(get('[data-kit-layer=base]'),null);
    assert.equal(get('[data-kit-layer=wide]'),null);
    assert.ok(get('[data-kit-layer=variants] .vehicle-choice-art'));
    await layer('base');
    assert.equal(document.querySelectorAll('[data-coast-base]').length,3);
    await layer('wide');
    assert.equal(document.querySelectorAll('[data-coast-kit]').length,3);
    await layer('frontBumper');
    assert.ok(get('[data-kit="frontBumper"][data-profile="track"][aria-pressed="true"]'));
    await layer('wide');
    await kit('v1');
    assert.deepEqual(draft(),{...originalLook,coast_base:'gt86',coast_kit:'v1'});
    await layer(null);
    assert.equal(get('[data-kit-layer=frontBumper]'),null);
    await layer('wide');
    assert.equal(get('[data-coast-pending]').textContent,'Loading body parts…');
    assert.equal(get(apply).getAttribute('aria-disabled'),'true');
    await act(async()=>useCoastError.setState(true));
    assert.match(get('[data-coast-pending]').textContent,/unavailable/i);
    await click(discard);
    assert.deepEqual(draft(),originalLook);
    assert.equal(saves().length,0);
    await act(async()=>{
      useCoastError.setState(false);
      useCoastReady.setState(true);
    });
    // Discard a widebody while inside one of its exclusive part pickers.
    await kit('v2');
    await layer('wing');
    await click(discard);
    assert.deepEqual(draft(),originalLook);
    assert.equal(get('[data-kit-back]'),null);
    assert.equal(get('[data-kit-layer=wing]'),null);
    assert.ok(get('[data-kit-layer=frontBumper]'));
    assert.equal(saves().length,0);
    await layer('wide');
    await kit('v2');
    assert.equal(get('[data-kit-back]').dataset.kitBack,'wide');
    assert.equal(draft().coast_base,'gt86');
    await layer('base');
    await base('frs');
    const part=(name,profile)=>click('[data-coast-part="'+name+'"][data-profile="'+profile+'"]');
    await layer('wing');
    await part('wing','track');
    assert.equal(draft().spoiler,'track');
    await part('wing','factory');
    assert.equal(draft().spoiler,'factory');
    await part('wing','sport');
    await layer('diffuser');
    await part('diffuser','sport');
    const wide={...originalLook,coast_base:'frs',coast_kit:'v2',rearBumper:'sport'};
    assert.deepEqual(draft(),wide);
    await layer('doors');
    for (const side of ['left','right']) {
      await door(side);
      assert.equal(studio.getState().parts['door-'+side],true);
      assert.equal(studio.getState().detail,side+'Door');
      assert.deepEqual(draft(),wide);
      assert.ok(get('[data-editor="kits"]'));
    }
    assert.equal(saves().length,0);
    assert.equal(store.getState().fleetVehicle,null);
    await click(apply);
    await settle();
    assert.equal(saves().length,1);
    assert.equal(saves()[0].hero,'brz');
    assert.equal(saves()[0].appearance.coast_kit,'v2');
    assert.equal(saves()[0].appearance.coast_base,'frs');
    assert.equal(saves()[0].appearance.spoiler,'sport');
    assert.equal(saves()[0].appearance.rearBumper,'sport');
    assert.deepEqual(cache.getState().loadouts.brz,wide);
    await layer(null);
    await click('[data-look-back]');
    assert.equal(studio.getState().parts['door-left'],false);
    assert.equal(studio.getState().parts['door-right'],false);

    await click('[data-look="color"]');
    assert.equal(get('[aria-label="Unlocked hero skin"]'),null);
    await click('[data-look-back]');
    await click('[data-look="kits"]');
    await layer('skins');
    assert.equal(get('[data-skin="locked"]').disabled,true);
    await click('[data-skin="lagoon"]');
    assert.deepEqual(draft(),{...wide,skin:'lagoon',body:'#008080'});
    await click(discard);
    await layer(null);
    await click('[data-look-back]');
    await click('[data-look="color"]');
    for (const [id,label,color] of [['hood','Hood','Midnight'],['trunk','Trunk','Pearl white'],['parts','Wing','Torch red']]) {
      await click('[data-paint-target="'+id+'"]');
      await click('[aria-label="'+label+' color: '+color+'"]');
      await click('[data-look-back]');
      assert.equal(document.activeElement.dataset.look,id);
    }
    assert.deepEqual(draft(),{...wide,hoodColor:'#131820',trunkColor:'#f1f3f4',spoilerColor:'#c30d24'});
    await click('[data-paint-target="parts"]');
    await click('[aria-label="Wing color: Match trunk"]');
    assert.equal(draft().spoilerColor,'factory');
    await click(discard);
    assert.deepEqual(draft(),wide);
    await click('[data-look-back]');
    await click('[data-look-back]');
    await click('[data-look="kits"]');
    await layer('base');
    await base('gt86');
    assert.equal(draft().coast_kit,'v2');
    await layer('wide');
    await kit('stock');
    assert.deepEqual(draft(),{...wide,coast_base:'gt86',coast_kit:'stock'});
    await layer(null);
    assert.equal(get('[data-kit-layer=frontBumper]'),null);
    await layer('wide');
    await click(discard);
    assert.deepEqual(draft(),wide);
    await layer('diffuser');
    await part('diffuser','factory');
    await layer('base');
    await base('brz');
    await layer(null);
    assert.equal(get('[data-kit-layer=wing]'),null);
    assert.deepEqual(draft(),originalLook);
    await layer('frontBumper');
    assert.ok(get('[data-kit="frontBumper"][data-profile="track"][aria-pressed="true"]'));
    await click(apply);
    await settle();
    assert.equal(saves().length,2);
    assert.deepEqual(cache.getState().loadouts.brz,originalLook);
    assert.equal(store.getState().fleetVehicle,null);
    assert.ok(requests.every(row=>row.action!=='staging_fleet_select' && row.type!=='staging_fleet_select'));
  } finally {
    if (root) await act(async () => root.unmount());
    await server?.close();
    window.close();
    for (const [key, descriptor] of original) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});
