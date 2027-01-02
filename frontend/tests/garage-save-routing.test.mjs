import assert from 'node:assert/strict';
import test from 'node:test';
import {JSDOM} from 'jsdom';
import {act, createElement as h, Fragment} from 'react';
import {createServer} from 'vite';

test('garage routes mobile previews, pending saves, late profile data and local reviews by car and player', async t => {
  const dom = new JSDOM('<main/>', {url:'http://localhost/', pretendToBeVisual:true});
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
    const {createRoot} = await import('react-dom/client');
    window.HTMLElement.prototype.scrollIntoView = () => {};
    server = await createServer({appType:'custom', logLevel:'error', cacheDir:'node_modules/.vite-garage-save-routing',
      optimizeDeps:{noDiscovery:true, include:[]}, server:{middlewareMode:true, hmr:false, ws:false, watch:null}});
    const load = path => server.ssrLoadModule('/src/' + path);
    const client = await load('net/socialClient.ts');
    const requests = [];
    client.setSocialConnection({readyState:1, send:body => requests.push(JSON.parse(body))});
    const {useSocialStore:social} = await load('store/social/socialStore.ts');
    const {useHeroLoadouts:cache} = await load('vehicles/cosmetics/heroLoadouts.ts');
    const {useSelectionStore:selection} = await load('store/selection/selectionStore.ts');
    const {useUIStore:ui} = await load('store/menus/uiStore.ts');
    const {HeroLoadoutSync, HeroWorkshop} = await load('game/heroes/HeroWorkshop.tsx');
    const profile = (id, body, revision) => ({id, name:id, progression:{
      default_hero:'brz',cosmetics_revision:revision,owned:['factory'],
      hero_loadouts:{brz:{body:'#002244'},camaro:{body,rimStyle:'five'}}
    }});
    const takeProfile = next => act(async () => social.setState({view:{profile:next,alpha:{skins:[]}}}));
    const receive = (request,progression) => act(async () => {
      client.receiveSocialResult({request_id:request.request_id,ok:true,data:progression});
    });
    const get = selector => document.querySelector(selector);
    const click = selector => act(async () => {
      const button = get(selector);
      assert.ok(button && !button.disabled && button.getAttribute('aria-disabled') !== 'true', selector);
      button.click();
    });
    const settle = () => act(async () => {await new Promise(resolve=>setTimeout(resolve,360));});
    const draft = () => cache.getState().draft;
    const paint = async () => {
      await click('[data-vehicle-customize]');
      await click('[data-look="color"]');
      await click('[data-look="custom"]');
      await click('[aria-label="Paint: Crimson red"]');
      await click('.look-commit [role=button]:last-child');
      await click('[data-look-back]');
      assert.equal(document.activeElement.dataset.look,'custom');
      await click('[data-look-back]');
      await click('[data-header-back]');
    };
    ui.getState().setScreen('heroes','vehicle');
    const parked = selection.getState().vehicleIndex;
    await takeProfile(profile('Alice','#222222',0));
    root = createRoot(get('main'));
    await act(async () => root.render(h(Fragment,null,h(HeroLoadoutSync),h(HeroWorkshop))));

    // A drag ending over a tile can be followed by a synthetic browser click.
    const tile = get('[data-hero=camaro]');
    assert.ok(tile,'the roster page must follow the main car when its profile first arrives');
    await act(async () => {
      for (const [type,y] of [['pointerdown',60],['pointermove',16],['pointerup',16]]) {
        const event = new window.MouseEvent(type,{bubbles:true,cancelable:true,clientY:y});
        Object.defineProperties(event,{pointerType:{value:'touch'},pointerId:{value:1}});
        tile.dispatchEvent(event);
      }
      tile.dispatchEvent(new window.MouseEvent('click',{bubbles:true,detail:1}));
    });
    assert.equal(draft().vehicle,'brz');
    await click('[data-hero=camaro]');
    assert.equal(draft().appearance.body,'#222222');
    await takeProfile(profile('Alice','#445566',1));
    assert.equal(draft().appearance.body,'#445566','the selected tile tracks the profile until edited');
    assert.equal(selection.getState().vehicleIndex,parked,'browsing must not change the gameplay pick');
    assert.equal(requests.length,0);

    await paint();
    assert.equal(draft().appearance.body,'#be1732');
    await click('[data-hero=brz]');
    await settle();
    assert.equal(requests.length,1);
    assert.equal(requests[0].hero,'camaro');
    assert.equal(requests[0].make_default,false);
    assert.equal(requests[0].appearance.rimStyle,'five');
    assert.equal(draft().appearance.body,'#002244');
    assert.equal(get('[data-hero=camaro] .hero-portrait-art').style.getPropertyValue('--portrait-paint'),
      '#be1732','the inactive Camaro tile still shows the pending paint');
    await click('[data-hero=camaro]');
    assert.equal(draft().appearance.body,'#be1732','the applied style is still pending');
    await takeProfile(profile('Alice','#556677',3));
    assert.equal(draft().appearance.body,'#be1732');
    await receive(requests[0],profile('Alice','#be1732',2).progression);
    assert.equal(draft().appearance.body,'#556677','an older receipt cannot mask a newer profile');

    await paint();
    await settle();
    assert.equal(requests.length,2);
    await takeProfile(profile('Bob','#998877',0));
    await receive(requests[1],profile('Alice','#be1732',4).progression);
    assert.equal(cache.getState().ownerId,'Bob');
    assert.equal(draft().appearance.body,'#998877');
    assert.equal(cache.getState().defaultHero,'brz');

    await click('#hero-workshop-role-tab-trucks');
    await click('[data-fleet-reference]');
    assert.equal(draft(),null,'a fleet display has no previous hero draft');
    await click('#hero-workshop-role-tab-all');
    await click('[data-open-filters]');
    await act(async () => {
      const field = get('[aria-label="Search vehicles"]');
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(field,'Subaru BRZ');
      field.dispatchEvent(new Event('input',{bubbles:true}));
    });
    await click('[data-filter-results]');
    assert.ok(get('[data-hero=brz][aria-pressed=true]'),'applying the search previews the matching vehicle');
    assert.equal(draft().vehicle,'brz');
    assert.equal(requests.length,2,'switching between filtered results never saves a new appearance');

    const parts = {wing:'pandem',hood:'mesa'};
    await act(async () => root.render(h(HeroWorkshop,{reviewHero:'ae86',reviewBody:{ae86_parts:parts}})));
    await paint();
    await settle();
    assert.equal(draft().appearance.body,'#be1732');
    assert.deepEqual(draft().appearance.ae86_parts,parts);
    assert.equal(requests.length,2,'a staging review must be local, even with a connected account');
    assert.equal(cache.getState().loadouts.ae86,undefined);

    await t.test('a late BRZ selection keeps custom wheels and equipment-only Rally on their own cars', async () => {
      await act(async () => root.render(null));
      requests.length = 0;
      const {installedGear} = await load('game/heroes/buildRecipe.ts');
      const first = {body:'#be1732',rimStyle:'wire',rimColor:'#223344'};
      const second = {body:'#004466',rimStyle:'mesh',rimColor:'#446688'};
      const collection = active => ({active,counts:{brz:2},finishes:{},veyrite:0});
      const progression = {
        default_hero:'brz', cosmetics_revision:0, garage_revision:0, cash:0,
        garage_vehicles:['brz'], garage_suspension:{}, garage_collection:collection({}),
        hero_loadouts:{brz:first},
      };
      await act(async () => {
        social.setState({registeredProfile:true,view:{worlds:[],alpha:{skins:[]},
          profile:{id:'driver',name:'Driver',active_character_id:'one',progression}}});
        cache.getState().adopt('driver','brz',progression.hero_loadouts);
        ui.setState({screen:'heroes',workshopEntry:'vehicle',overlay:null,isModeLoading:false});
        root.render(h(Fragment,null,h(HeroLoadoutSync),h(HeroWorkshop)));
      });
      const back = '[data-look-back]';
      const apply = '.look-commit [role=button]:last-child';
      await click('[data-vehicle-customize]');
      await click('[data-look="kits"]');
      await click('[data-kit-layer="cars"]');
      await click('[data-car-number="2"]');
      const selection = requests[0];
      assert.equal(selection.action,'garage_order');
      assert.equal(selection.order.kind,'select');

      // Back can unmount the order card while the server is still selecting car 2.
      await click(back);
      await click(back);
      await click('[data-look="rims"]');
      await click('[aria-label="Wheel type"] [role=button]:last-child');
      await click(apply);
      await settle();
      const wheels = requests[1];
      assert.equal(wheels.garage_copy,1);
      assert.equal(wheels.appearance.wheels.front.rim,'wire');
      assert.equal(wheels.appearance.wheels.rear.face,first.rimColor);

      const switched = {...progression, garage_revision:1, cosmetics_revision:1,
        garage_collection:collection({brz:2}),hero_loadouts:{brz:second}};
      await receive(selection,{...switched,character_slot_id:'one',order:selection.order});
      assert.equal(draft().appearance.body,second.body);
      assert.equal(draft().appearance.wheels,null);
      const before = installedGear('brz');
      await click('[data-look="kits"]');
      await click('[data-kit-layer="trail"]');
      await click('[data-trail-package="baja"]');
      assert.equal(draft().appearance.wheels.front.tread,'mud');
      await click('[data-trail-kit="rally"]');
      assert.equal(get('[data-pending-gear]'),null);
      await click(apply);
      await receive(wheels,{...progression,cosmetics_revision:1,hero_loadouts:{brz:wheels.appearance}});
      await settle();
      assert.equal(requests.length,3);
      const rally = requests[2];
      assert.equal(rally.action,'hero_loadout_save');
      assert.equal(rally.garage_copy,2);
      assert.equal(rally.make_default,false);
      assert.equal(rally.appearance.trailKit,'rally');
      assert.equal(rally.appearance.body,second.body);
      assert.equal(rally.appearance.rimStyle,second.rimStyle);
      assert.equal(rally.appearance.rimColor,second.rimColor);
      assert.ok(!Object.hasOwn(rally.appearance,'wheels'));
      await receive(rally,{...switched,cosmetics_revision:2,hero_loadouts:{brz:rally.appearance}});
      assert.equal(draft().appearance.body,second.body);
      assert.deepEqual(installedGear('brz'),before);
    });
  } finally {
    if (root) await act(async () => root.unmount());
    await server?.close();
    dom.window.close();
    for (const [key,value] of original) {
      if (value) Object.defineProperty(globalThis,key,value);
      else delete globalThis[key];
    }
  }
});
