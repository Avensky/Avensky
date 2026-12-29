import assert from 'node:assert/strict';
import test from 'node:test';
import {JSDOM} from 'jsdom';
import {act, createElement as h} from 'react';
import {createServer} from 'vite';

test('BRZ Body kits opens each installed Coast car and returns without saving a loadout', async () => {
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
    const paths = Object.fromEntries(ids.map(id=>['/models/vehicles/land/sports-cars/'+id.slice(6)+'/model.glb',true]));
    paths['/models/vehicles/land/sports-cars/brz/model.glb']=true;
    server = await createServer({appType:'custom', logLevel:'error', cacheDir:'node_modules/.vite-coast-trials',
      define:{__STAGING_ASSET_RELEASE__:JSON.stringify({id:'fixture',paths})},
      optimizeDeps:{noDiscovery:true, include:[]}, server:{middlewareMode:true, hmr:false, ws:false, watch:null}});
    const load = path => server.ssrLoadModule('/src/' + path);
    // Supply only a pair of test registrations for this isolated garage.
    const {stagingTestVehicles}=await load('vehicles/stagingTestVehicles.ts');
    const sample=stagingTestVehicles.find(car=>car.id==='stage-supra-1998');
    for(const id of ids) {
      if(!stagingTestVehicles.some(car=>car.id===id))stagingTestVehicles.push({
        ...sample,id,label:id,wheels:[],url:'/models/vehicles/land/sports-cars/'+id.slice(6)+'/model.glb'
      });
    }
    const client = await load('net/socialClient.ts');
    const requests = [];
    client.setSocialConnection({readyState:1, send:body => {
      const request = JSON.parse(body);
      requests.push(request);
      queueMicrotask(() => client.receiveSocialResult({request_id:request.request_id, ok:true, data:{}}));
    }});
    const {useSocialStore} = await load('store/social/socialStore.ts');
    const progression = {default_hero:'brz', hero_loadouts:{}, owned:['factory'], tier:'BRONZE',
      prestige:0, level:1, xp:0, required_xp:100, credits:0};
    useSocialStore.setState({view:{profile:{id:'alice',name:'Alice',progression},alpha:{skins:[]},worlds:[{id:'local',staging_marina:true}]}});
    const {useHeroLoadouts:cache} = await load('vehicles/cosmetics/heroLoadouts.ts');
    cache.getState().adopt('alice', 'brz');
    const {useUIStore} = await load('store/menus/uiStore.ts');
    useUIStore.setState({screen:'heroes', overlay:null, isModeLoading:false});
    const {HeroLoadoutSync, HeroWorkshop} = await load('game/heroes/HeroWorkshop.tsx');
    const get = selector => document.querySelector(selector);
    root = createRoot(get('#root'));
    await act(async () => root.render(h('div', null, h(HeroLoadoutSync), h(HeroWorkshop))));
    const click = selector => act(async () => {
      const button = (selector.startsWith("[") || selector.startsWith("#") ? get(selector) : null) ?? [...document.querySelectorAll('button,[role=button]')].find(b => b.textContent === selector);
      assert.ok(button && !button.disabled && !button.closest('[hidden]'), 'Expected an active button for ' + selector);
      button.click();
    });
    const {useVehicleBrowsePreview:store,settleFleetPreview}=await load('game/preview/vehicleBrowsePreviewStore.ts');
    const {hasFleetTrial, vehicleEntry}=await load('game/heroes/workshopCatalog.ts');
    const initial=JSON.stringify(cache.getState().loadouts);
    for(const id of ids) {
      await act(async()=>root.render(h('div', null, h(HeroLoadoutSync), h(HeroWorkshop,{key:id}))));
      assert.ok(hasFleetTrial(id));
      assert.equal(vehicleEntry(id).access,'trial');
      await click('[data-hero="brz"]');
      await click('#vehicle-studio-tab-paint, #vehicle-appearance-tab-paint');
      await click('[data-look="kits"]');
      assert.equal(document.querySelectorAll('[data-coast-trial]').length,2);
      await click('[data-coast-trial="'+id+'"]');
      const {fleetVehicle,fleetPhase,inspecting}=store.getState();
      assert.equal(fleetVehicle.id,id);
      assert.equal(fleetPhase,'loading');
      assert.equal(inspecting,true);
      const drive=()=>get('[data-fleet-launch="'+id+'"]');
      assert.equal(drive()?.disabled,true);
      await act(async()=>settleFleetPreview(fleetVehicle,'failed'));
      assert.equal(drive()?.disabled,true);
      await click('Retry 3D');
      await act(async()=>settleFleetPreview(fleetVehicle,'ready'));
      assert.equal(drive()?.disabled,false);
      await click('‹ Catalog');
      assert.equal(store.getState().inspecting,false);
      assert.equal(JSON.stringify(cache.getState().loadouts),initial);
    }
    assert.equal(requests.filter(x=>x.appearance || x.type==='staging_fleet_select').length,0);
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
