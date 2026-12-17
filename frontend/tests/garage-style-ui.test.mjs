import assert from 'node:assert/strict';
import test from 'node:test';
import {JSDOM} from 'jsdom';
import {act, createElement as h} from 'react';
import {createRoot} from 'react-dom/client';
import {createServer} from 'vite';

test('Garage shares designs on request and saves paint, finish, wrap and rims per car', async () => {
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
    window.HTMLElement.prototype.scrollIntoView = () => {};
    server = await createServer({appType:'custom', logLevel:'error', cacheDir:'node_modules/.vite-garage-style-ui',
      optimizeDeps:{noDiscovery:true, include:[]}, server:{middlewareMode:true, hmr:false, ws:false, watch:null}});
    const load = path => server.ssrLoadModule('/src/' + path);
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
    useSocialStore.setState({view:{profile:{id:'alice',name:'Alice',progression},alpha:{skins:[]}}});
    const {FACTORY_APPEARANCE, heroAppearanceForSave, useHeroLoadouts:cache} = await load('vehicles/cosmetics/heroLoadouts.ts');
    const {GARAGE_WRAPS, RIM_STYLES} = await load('vehicles/cosmetics/garageStyles.ts');
    cache.getState().adopt('alice', 'brz');
    const {useUIStore} = await load('store/menus/uiStore.ts');
    useUIStore.setState({screen:'heroes', overlay:null, isModeLoading:false});
    const {HeroLoadoutSync, HeroWorkshop} = await load('game/heroes/HeroWorkshop.tsx');
    const get = selector => document.querySelector(selector);
    root = createRoot(get('#root'));
    await act(async () => root.render(h('div', null, h(HeroLoadoutSync), h(HeroWorkshop))));
    const click = selector => act(async () => {
      const button = get(selector) ?? [...document.querySelectorAll('button,[role=button]')].find(b => b.textContent === selector);
      assert.ok(button && !button.disabled && !button.closest('[hidden]'), 'Expected an active button for ' + selector);
      button.click();
    });
    const choose = async car => {
      await click('[data-hero="' + car + '"]');
      await click('#vehicle-studio-tab-paint, #vehicle-appearance-tab-paint');
      await click('[aria-label="Expand wraps"]');
      await click('[aria-label="Expand rims"]');
    };
    const draft = () => cache.getState().draft.appearance;
    const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 380)); });
    const back = () => click('.menu-frame-title [data-header-back]');
    await choose('camaro');
    assert.equal(get('.vehicle-wrap-recall'), null);
    assert.equal(document.querySelectorAll('[data-rim-style]').length, RIM_STYLES.length);
    const collection = get('[aria-label="Wrap collection"]');
    const designs = [];
    for (const option of collection.options) {
      await act(async () => {
        collection.value = option.value;
        collection.dispatchEvent(new Event('change', {bubbles:true}));
      });
      for (const button of document.querySelectorAll('button[data-wrap]')) {
        assert.ok(button.querySelector('img').getAttribute('src'));
        designs.push(button.dataset.wrap);
      }
    }
    assert.deepEqual(designs.sort(), GARAGE_WRAPS.map(design => design.id).sort());
    assert.deepEqual(draft(), FACTORY_APPEARANCE, 'Browsing never applies a design');
    const wrap = get('button[data-wrap]').dataset.wrap;
    await click('button[data-wrap]');
    await click('[data-rim-style="five"]');
    await click('[aria-label="Rims: Gold"]');
    assert.equal(get('[aria-label="Rims"] output').textContent, 'Gold');
    const paint = async label => {
      await click('[data-look="color"]');
      if (get('[data-palette="custom"]')) await click('[data-palette="custom"]');
      await click('[aria-label="Paint: '+label+'"]');
      await click('.look-commit [role=button]:last-child');
      await click('.look-back');
    };
    await paint('Crimson red');
    await click('[data-look="finish"]');
    await click('[data-finish="matte"]');
    await click('.look-commit [role=button]:last-child');
    await click('.look-back');
    const camaro = {...FACTORY_APPEARANCE, wrap, rimStyle:'five', rimColor:'#efb748', body:'#be1732', finish:'matte'};
    assert.deepEqual(draft(), camaro);
    await settle();
    assert.deepEqual(requests.at(-1).appearance, heroAppearanceForSave(camaro));
    await back();
    await choose('brz');
    assert.deepEqual(draft(), FACTORY_APPEARANCE);
    await paint('Cobalt blue');
    await click('[aria-label="Expand wraps"]');
    await click('[aria-label="Expand rims"]');
    await click('[aria-label="Rims: Cyan"]');
    await click('[data-rim-style="wire"]');
    await click('.vehicle-wrap-recall');
    const brz = {...FACTORY_APPEARANCE, wrap, rimStyle:'wire', rimColor:'#19ceec', body:'#1456d9'};
    assert.deepEqual(draft(), brz);
    assert.equal(get('[data-wrap][aria-pressed="true"]').dataset.wrap, wrap);
    await settle();
    assert.deepEqual(cache.getState().loadouts, {camaro, brz});
    assert.ok(requests.every(request => !request.make_default));
    await back();
    await choose('camaro');
    assert.deepEqual(draft(), camaro);
    await click('[data-look="color"]');
    if (get('[data-palette="custom"]')) await click('[data-palette="custom"]');
    await click('.paint-chip:first-child');
    await click('.look-commit [role=button]:last-child');
    await click('.look-back');
    await click('[aria-label="Expand wraps"]');
    await click('[aria-label="Expand rims"]');
    assert.deepEqual(draft(), {...camaro, body:'factory'});
    await click('Reset rim color');
    assert.equal(get('[aria-label="Rims"] output').textContent, 'Factory');
    assert.deepEqual(draft(), {...camaro, body:'factory', rimColor:'factory'});
    await click('Reset rims');
    assert.deepEqual(draft(), {...FACTORY_APPEARANCE, wrap, finish:'matte'});
    await click('[data-rim-style="mesh"]');
    await click('Remove wrap');
    assert.deepEqual(draft(), {...FACTORY_APPEARANCE, rimStyle:'mesh', finish:'matte'});
    await click('button[data-wrap]');
    await settle();

    // Body, hood and trunk share one preview and one explicit save.
    const before = draft();
    const count = requests.length;
    const apply = () => click('.look-commit [role=button]:last-child');
    const discard = () => click('.look-commit [role=button]:first-child');
    const hood = () => click('[data-paint-target="hood"]');
    const trunk = () => click('[data-paint-target="trunk"]');
    const accent = () => click('[data-panel-channel="accent"]');
    const {useVehicleStudioStore} = await load('game/heroes/vehicleStudioStore.ts');
    await click('[data-look="color"]');
    await hood();
    assert.equal(useVehicleStudioStore.getState().detail, 'engine');
    assert.equal(get('[data-panel-art][aria-pressed=true]').dataset.panelArt, 'factory');
    assert.equal(get('[aria-label="Hood color: Match body"]').getAttribute('aria-pressed'), 'true');
    assert.equal(document.querySelectorAll('[data-panel-art]').length, 8);
    await click('[aria-label="Hood color: Crimson red"]');
    await click('[data-panel-art="heritage"]');
    await accent();
    assert.equal(get('[aria-label="Custom hood stripe color"]').value, '#ef7023');
    await click('[aria-label="Hood stripe color: Pearl white"]');
    await trunk();
    assert.equal(useVehicleStudioStore.getState().detail, 'aero');
    await click('[data-panel-art="rally"]');
    await accent();
    assert.equal(get('[aria-label="Custom trunk stripe color"]').value, '#20232a');
    await click('[data-panel-art="lone-wolf"]');
    assert.equal(get('[data-panel-channel="accent"]'), null);
    await click('[aria-label="Trunk color: Midnight"]');
    await click('[data-paint-target="body"]');
    if (get('[data-palette="custom"]')) await click('[data-palette="custom"]');
    await click('[aria-label="Paint: Cobalt blue"]');
    const painted = {...before, body:'#1456d9', hoodColor:'#be1732', hoodArt:'heritage',
      hoodAccent:'#f1f3f4', trunkColor:'#131820', trunkArt:'lone-wolf'};
    assert.deepEqual(draft(), painted);
    await settle();
    assert.equal(requests.length, count, 'Paging and previewing must not save');
    await apply();
    await settle();
    assert.equal(requests.length, count + 1);
    assert.deepEqual(requests.at(-1).appearance, heroAppearanceForSave(painted));
    assert.equal(requests.at(-1).make_default, false);
    assert.deepEqual(cache.getState().loadouts, {camaro:painted, brz});

    await hood();
    await click('[aria-label="Hood color: Match body"]');
    assert.deepEqual(draft(), {...painted, hoodColor:'factory'});
    await click('Reset hood');
    assert.deepEqual(draft(), {...painted, hoodColor:'factory', hoodArt:'factory', hoodAccent:'factory'});
    await discard();
    assert.deepEqual(draft(), painted);
    await trunk();
    await click('Reset trunk');
    assert.deepEqual(draft(), {...painted, trunkColor:'factory', trunkArt:'factory'});
    await click('.look-back');
    assert.deepEqual(draft(), painted);
    await click('[data-look="restore"]');
    assert.deepEqual(draft(), FACTORY_APPEARANCE);
    await discard();
    await settle();
    assert.equal(requests.length, count + 1, 'Back and Discard cancel panel edits and reset previews');
    assert.deepEqual(draft(), painted);
    await click('[data-look="restore"]');
    await apply();
    await settle();
    assert.deepEqual(requests.at(-1).appearance, heroAppearanceForSave(FACTORY_APPEARANCE));
    assert.deepEqual(cache.getState().loadouts, {camaro:FACTORY_APPEARANCE, brz});

    // The BRZ is the only measured trunk. Opening this page borrows the lid
    // until Back, without closing a lid the player already had open.
    const accessories = '[data-look="trunk-accessories"]';
    const bottle = '[data-trunk-prop="blue-bottle"]';
    const empty = '[data-trunk-prop="factory"]';
    assert.equal(get(accessories), null);
    await back();
    await choose('brz');
    const prior = requests.length;
    const studio = useVehicleStudioStore.getState;
    assert.equal(studio().parts.trunk, false);
    await click(accessories);
    assert.equal(studio().parts.trunk, true);
    assert.equal(studio().detail, 'aero');
    assert.equal(get(empty).getAttribute('aria-pressed'), 'true');
    await click(bottle);
    assert.equal(get(bottle).textContent, 'Blue nitrous bottle (cosmetic)');
    const styledBrz = {...brz, trunkProp:'blue-bottle'};
    assert.deepEqual(draft(), styledBrz);
    await discard();
    assert.deepEqual(draft(), brz);
    await settle();
    assert.equal(requests.length, prior);
    await click(bottle);
    await apply();
    await settle();
    assert.equal(requests.length, prior + 1);
    assert.deepEqual(requests.at(-1).appearance, heroAppearanceForSave(styledBrz));
    assert.deepEqual(cache.getState().loadouts.brz, styledBrz);
    await click(empty);
    assert.deepEqual(draft(), brz);
    await click('.look-back');
    assert.deepEqual(draft(), styledBrz);
    assert.equal(studio().parts.trunk, false);
    assert.equal(studio().detail, null);
    assert.equal(document.activeElement, get(accessories));
    await act(async () => studio().setPart('trunk', true));
    await click(accessories);
    await click('.look-back');
    assert.equal(studio().parts.trunk, true);
    await click('[data-look="restore"]');
    assert.equal(draft().trunkProp, 'factory');
    await apply();
    await settle();
    assert.deepEqual(requests.at(-1).appearance, heroAppearanceForSave(FACTORY_APPEARANCE));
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
