import assert from 'node:assert/strict';
import test from 'node:test';
import {JSDOM} from 'jsdom';
import {act, createElement as h} from 'react';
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
    // React detects native input support when the client module loads.
    const {createRoot} = await import('react-dom/client');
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
    };
    const wraps = () => click('.look-grid [data-look="wraps"]');
    const rims = () => click('[data-look="rims"]');
    const fit = async () => {
      await click('.look-commit [role=button]:last-child');
      await click('.look-back');
    };
    const draft = () => cache.getState().draft.appearance;
    const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 380)); });
    const back = () => click('.menu-frame-title [data-header-back]');
    await choose('camaro');
    assert.ok(get('[data-look="wraps"] .look-art').style.backgroundImage);
    assert.equal(get('.look-menu [aria-label="Interface theme"]'), null);
    assert.equal(get('[aria-label="Expand wraps"],[aria-label="Stripes & wraps"],[data-look="stripes"]'), null);
    await wraps();
    assert.equal(get('.vehicle-wrap-recall'), null);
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
    const initialSaves = requests.length;
    await click('button[data-wrap]');
    assert.equal(draft().wrap, wrap);
    await click('.look-commit [role=button]:first-child');
    assert.deepEqual(draft(), FACTORY_APPEARANCE);
    assert.equal(requests.length, initialSaves, 'A discarded design never saves');
    await click('button[data-wrap]');
    await fit();
    assert.equal(document.activeElement.dataset.look, 'wraps');
    await rims();
    assert.equal(document.querySelectorAll('[data-rim-style]').length, RIM_STYLES.length);
    await click('[data-rim-style="five"]');
    await click('[aria-label="Rims: Gold"]');
    assert.equal(get('[aria-label="Rims"] output').textContent, 'Gold');
    await fit();
    const paint = async label => {
      await click('[data-look="color"]');
      if (get('[data-palette="custom"]')) await click('[data-palette="custom"]');
      await click('[aria-label="Paint: '+label+'"]');
      await click('.look-commit [role=button]:last-child');
      await click('.look-back');
    };
    await paint('Crimson red');
    assert.equal(get('[data-look="finish"]'), null);
    await click('[data-look="color"]');
    const {useGarageRimPreview} = await load('game/heroes/garageRimPreview.ts');
    const beforeStripesPreview = draft();
    await click('[data-look="stripes"]');
    const pattern = get('[aria-label="Stripe pattern"]');
    await act(async () => {
      pattern.value = '1';
      pattern.dispatchEvent(new Event('change', {bubbles:true}));
    });
    assert.equal(useGarageRimPreview.getState().wrap.style, 1);
    assert.equal(get('.look-commit'), null, 'Preview-only stripes do not promise a save');
    await back();
    assert.equal(document.activeElement.dataset.look, 'stripes');
    assert.equal(useGarageRimPreview.getState().wrap, null);
    assert.deepEqual(draft(), beforeStripesPreview, 'Back restores the wrap without changing the paint');
    await click('[data-look="finish"]');
    await click('[data-finish="matte"]');
    await click('.look-commit [role=button]:last-child');
    await click('.look-back');
    assert.equal(document.activeElement.dataset.look,'finish');
    await click('.look-back');
    const camaro = {...FACTORY_APPEARANCE, wrap, rimStyle:'five', rimColor:'#efb748', body:'#be1732', finish:'matte'};
    assert.deepEqual(draft(), camaro);
    await settle();
    assert.deepEqual(requests.at(-1).appearance, heroAppearanceForSave(camaro));
    await back();
    await choose('brz');
    assert.deepEqual(draft(), FACTORY_APPEARANCE);
    await paint('Cobalt blue');
    await rims();
    await click('[aria-label="Rims: Cyan"]');
    await click('[data-rim-style="wire"]');
    await fit();
    await wraps();
    await click('.vehicle-wrap-recall');
    const brz = {...FACTORY_APPEARANCE, wrap, rimStyle:'wire', rimColor:'#19ceec', body:'#1456d9'};
    assert.deepEqual(draft(), brz);
    assert.equal(get('[data-wrap][aria-pressed="true"]').dataset.wrap, wrap);
    await fit();
    await settle();
    assert.deepEqual(cache.getState().loadouts, {camaro, brz});
    assert.ok(requests.every(request => !request.make_default));
    await back();
    await choose('camaro');
    assert.deepEqual(draft(), camaro);
    await click('[data-look="color"]');
    if (get('[data-palette="custom"]')) await click('[data-palette="custom"]');
    assert.equal(get('[data-coast-finish]'), null, 'Coast 86 stays off the Camaro');
    await click('.paint-chip:first-child');
    await click('.look-commit [role=button]:last-child');
    await click('.look-back');
    await rims();
    assert.deepEqual(draft(), {...camaro, body:'factory'});
    await click('Reset rim color');
    assert.equal(get('[aria-label="Rims"] output').textContent, 'Factory');
    assert.deepEqual(draft(), {...camaro, body:'factory', rimColor:'factory'});
    await click('Reset rims');
    assert.deepEqual(draft(), {...FACTORY_APPEARANCE, wrap, finish:'matte'});
    await click('[data-rim-style="mesh"]');
    await fit();
    await wraps();
    await click('Remove wrap');
    assert.deepEqual(draft(), {...FACTORY_APPEARANCE, rimStyle:'mesh', finish:'matte'});
    await click('button[data-wrap]');
    await fit();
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
    assert.equal(useVehicleStudioStore.getState().detail, null, "painting leaves the Vehicle view alone by default");
    await act(async () => useVehicleStudioStore.getState().toggleFollow(true));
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

    // Color, text and part previews share Apply/Discard with the panels.
    const plateButton = '[data-look="plate"]';
    const text = '[aria-label="Plate text"]';
    const { useTextKeyboardStore: keyboard } = await load('store/text/keyboardStore.ts');
    const input = async (selector, val) => act(async () => {
      const el = get(selector);
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(el, val);
      el.dispatchEvent(new Event('input', {bubbles:true}));
      el.dispatchEvent(new Event('change', {bubbles:true}));
    });
    const plateCount = requests.length;
    await click(plateButton);
    assert.equal(useVehicleStudioStore.getState().detail, 'plate');
    assert.equal(get(text).maxLength, 8);
    await click('[aria-label="Open keyboard for Plate text"]');
    await act(async () => keyboard.getState().edit('ss-50!'));
    assert.equal(draft().plateText, 'SS-50');
    await act(async () => keyboard.getState().close());
    await click('[aria-label="Black & gold"]');
    assert.equal(draft().plateColor, '#17191e');
    assert.equal(draft().plateInk, '#ffce54');
    await discard();
    assert.deepEqual(draft(), FACTORY_APPEARANCE);
    await settle();
    assert.equal(requests.length, plateCount);
    await click('[aria-label="Pacific"]');
    await click('[aria-label="Open keyboard for Plate text"]');
    await act(async () => keyboard.getState().edit('cam 2017'));
    await act(async () => keyboard.getState().close());
    await input('[aria-label="Plate background"]', '#112233');
    await input('[aria-label="Plate lettering"]', '#112233');
    assert.ok(get('.plate-editor [role=status]'));
    await input('[aria-label="Plate lettering"]', '#f7df94');
    assert.equal(get('.plate-editor [role=status]'), null);
    await apply();
    await settle();
    const plated = {...FACTORY_APPEARANCE, plateText:'CAM 2017', plateColor:'#112233', plateInk:'#f7df94'};
    assert.deepEqual(requests.at(-1).appearance, heroAppearanceForSave(plated));
    await click('Reset plate');
    assert.deepEqual(draft(), FACTORY_APPEARANCE);
    await click('.look-back');
    assert.equal(document.activeElement, get(plateButton));
    assert.deepEqual(draft(), plated);
    await click('[data-look="color"]');
    const {camaroStripes} = await load('vehicles/cosmetics/camaroStripes.ts');
    const stripeGroup = '[aria-label="Camaro red stripes"]';
    const beforeStripes = requests.length;
    await click('[data-paint-target="body"]');
    for (const {id, style} of camaroStripes) {
      await click('[data-look="' + id + '"]');
      assert.equal(get(stripeGroup + ' [aria-pressed=true]').dataset.look, id);
      assert.deepEqual(draft(), {...plated, ...style});
    }
    await hood();
    await click('[data-look="white-spear"]');
    assert.equal(draft().hoodArt, 'spear');
    assert.equal(draft().trunkArt, 'factory');
    await accent();
    assert.equal(get('[aria-label="Custom hood stripe color"]').value, '#c51226');
    await click('[data-look="white-rally"]');
    assert.deepEqual(draft(), {...plated, ...camaroStripes[0].style});
    await discard();
    assert.deepEqual(draft(), plated);
    assert.equal(requests.length, beforeStripes, 'Preview and Discard keep saved paint untouched');
    await click('[data-paint-target="parts"]');
    assert.equal(get(stripeGroup), null);
    assert.equal(useVehicleStudioStore.getState().detail, 'leftDoor');
    assert.equal(get('[data-paint-part="spoilerColor"]'), null);
    await click('[aria-label="Left door color: Cobalt blue"]');
    await click('[data-paint-part="rightDoorColor"]');
    assert.equal(useVehicleStudioStore.getState().detail, 'rightDoor');
    await click('[aria-label="Right door color: Crimson red"]');
    await click('[data-paint-part="mirrorCapsColor"]');
    await click('[aria-label="Mirror caps color: Pearl white"]');
    await click('[data-paint-part="rearBumperColor"]');
    await click('[aria-label="Rear bumper color: Midnight"]');
    await click('Reset rear bumper');
    await click('[data-paint-part="roofColor"]');
    assert.equal(useVehicleStudioStore.getState().detail, 'roof');
    await click('[aria-label="Roof color: Carbon fiber"]');
    await apply();
    await settle();
    const twoTone = {...plated, roofColor:"#292e34", leftDoorColor:'#1456d9', rightDoorColor:'#be1732', mirrorCapsColor:'#f1f3f4'};
    assert.deepEqual(requests.at(-1).appearance, heroAppearanceForSave(twoTone));
    assert.deepEqual(cache.getState().loadouts, {camaro:twoTone, brz});
    await click('.look-back');
    await click(plateButton);
    await click('Reset plate');
    await apply();
    await settle();
    const reset = requests.at(-1).appearance;
    assert.equal(reset.plateText, undefined);
    assert.equal(reset.plateInk, undefined);
    assert.equal(reset.leftDoorColor, '#1456d9');
    await click('.look-back');
    await click('[data-look="restore"]');
    await apply();
    await settle();
    assert.deepEqual(cache.getState().loadouts, {camaro:FACTORY_APPEARANCE, brz});

    await click('[data-look="lights"]');
    await click('Brake lights');
    assert.equal(useVehicleStudioStore.getState().detail, 'tail');
    await click('Brake lights');
    assert.equal(useVehicleStudioStore.getState().detail, 'tail', 'keep the release visible');
    await click('Low beam');
    assert.equal(useVehicleStudioStore.getState().detail, 'nose');
    await click('.look-back');

    // Cargo mounts and the BRZ's separate trunk bottle belong with upgrades.
    const mounts = '[data-nitrous-open]';
    const bottle = '[data-trunk-prop="blue-bottle"]';
    const empty = '[data-trunk-prop="factory"]';
    const engineUpgrades = async () => {
      await click('#vehicle-studio-tab-performance');
      await click('[data-upgrades-open="engine"]');
    };
    assert.equal(get('[data-look="trunk-accessories"]'), null);
    await engineUpgrades();
    await click(mounts);
    assert.ok(get('.nitrous-kit'));
    assert.equal(get(bottle), null, 'cargo mounts cannot install the BRZ trunk bottle');
    await click('One nitrous bottle');
    await back();
    assert.ok(get('[data-part="nitrous"]'), 'fitting a cargo bottle immediately enables stage selection');
    await click(mounts);
    await click('Remove nitrous bottle');
    await back();
    assert.equal(get('[data-part="nitrous"]'), null);
    await back();
    await back();
    await choose('brz');
    // Try each pair on the saved BRZ with its existing wrap and wire wheels.
    const pairs = [
      ['Modern', '#618195', '#798189'], ['Classic', '#d36550', '#c5c8ce'], ['Vintage', '#81ad90', '#cbba9e'],
    ];
    const opening = requests.length;
    await click('[data-look="color"]');
    assert.equal(get(stripeGroup), null, 'Camaro paint presets stay off the BRZ');
    await click('[data-palette="custom"]');
    assert.equal(document.querySelectorAll('[data-coast-finish]').length, pairs.length);
    for (const [name, body, rimColor] of pairs) {
      await click('[data-coast-finish="' + name + '"]');
      assert.equal(get('[data-coast-finish][aria-pressed=true]').dataset.coastFinish, name);
      assert.deepEqual(draft(), {...brz, body, rimColor});
      await discard();
      assert.deepEqual(draft(), brz);
    }
    await settle();
    assert.equal(requests.length, opening, 'preview and discard are local');
    await click('[data-coast-finish="Classic"]');
    await apply();
    await settle();
    const classic = {...brz, body:'#d36550', rimColor:'#c5c8ce'};
    assert.equal(requests.length, opening + 1);
    assert.deepEqual(requests.at(-1).appearance, heroAppearanceForSave(classic, 'brz'));
    assert.deepEqual(cache.getState().loadouts, {camaro:FACTORY_APPEARANCE, brz:classic});
    await click('.look-back');
    await back();
    await choose('brz');
    assert.deepEqual(draft(), classic);

    const {initialWheels} = await load('game/heroes/wheelStudio.ts');
    const {normalizeHeroAppearance} = await load('vehicles/cosmetics/heroLoadouts.ts');
    const {coastFinishes, coastFinishPatch, matchesCoastFinish} = await load('vehicles/cosmetics/coastFinishes.ts');
    const wheels = initialWheels('brz');
    Object.assign(wheels.front, {lip:'#ffffff', rimWidth:95, face:'#c5c8ce'});
    Object.assign(wheels.rear, {hardware:'#111111', tireWidth:105, face:'#112233'});
    const fitted = {...classic, wheels};
    const originalFit = structuredClone(fitted);
    assert.equal(matchesCoastFinish(fitted, coastFinishes[1]), false, 'rear face must match too');
    for (const pair of coastFinishes) {
      const next = {...fitted, ...coastFinishPatch(fitted, pair)};
      const saved = normalizeHeroAppearance(heroAppearanceForSave(next, 'brz'), 'brz');
      assert.deepEqual(saved, {...classic, body:pair.body, wheels:{
        front:{...wheels.front, face:pair.rim}, rear:{...wheels.rear, face:pair.rim},
      }});
      assert.ok(matchesCoastFinish(saved, pair));
      assert.deepEqual(fitted, originalFit);
    }

    // Return to the previous custom colors with independent controls.
    await paint('Cobalt blue');
    await rims();
    await click('[aria-label="Rims: Cyan"]');
    await fit();
    await settle();
    assert.deepEqual(cache.getState().loadouts.brz, brz);
    const prior = requests.length;
    const studio = useVehicleStudioStore.getState;
    assert.equal(get('[data-look="trunk-accessories"]'), null);
    await click('[data-look="interior"]');
    assert.equal(get('.nitrous-kit'), null);
    await click('.look-back');
    await engineUpgrades();
    assert.equal(get('[data-part="nitrous"]'), null);
    assert.equal(studio().parts.trunk, false);
    await click(mounts);
    assert.equal(studio().parts.trunk, true);
    assert.equal(studio().detail, 'aero');
    assert.equal(get(empty).getAttribute('aria-pressed'), 'true');
    await click(bottle);
    assert.equal(get(bottle).textContent, 'Blue nitrous bottle');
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
    await back();
    assert.deepEqual(draft(), styledBrz);
    assert.equal(studio().parts.trunk, false);
    assert.equal(studio().detail, 'engine');
    assert.equal(document.activeElement, get(mounts));
    assert.ok(get('[data-part="nitrous"]'));
    await act(async () => studio().setPart('trunk', true));
    await click(mounts);
    await click(empty);
    await apply();
    await settle();
    assert.deepEqual(cache.getState().loadouts.brz, brz);
    await click('[data-nitrous-close]');
    assert.equal(studio().parts.trunk, true);
    assert.equal(get('[data-part="nitrous"]'), null);
    await click(mounts);
    await click(bottle);
    await apply();
    await settle();
    await click('#vehicle-studio-tab-paint');
    await click('[data-look="restore"]');
    assert.equal(draft().trunkProp, 'factory');
    await apply();
    await settle();
    assert.deepEqual(requests.at(-1).appearance, heroAppearanceForSave(FACTORY_APPEARANCE));

    // Open a fresh workshop with a saved, staggered custom wheel setup.
    const staggered = {...fitted, ...coastFinishPatch(fitted, coastFinishes[1])};
    await act(async () => root.render(null));
    cache.getState().adopt('alice', 'brz', {brz:staggered});
    await act(async () => root.render(h(HeroWorkshop)));
    await click('[data-hero="brz"]');
    await click('#vehicle-studio-tab-paint, #vehicle-appearance-tab-paint');
    await rims();
    assert.equal(get('[data-rim-style]'),null,'equipped sets open the axle controls');
    await click('.look-back');
    assert.deepEqual(draft(), staggered);
    await click('[data-look="color"]');
    await click('[data-palette="custom"]');
    const savedCount = requests.length;
    await click('[data-coast-finish="Modern"]');
    assert.equal(draft().wheels.rear.face, '#798189');
    await click('[data-coast-finish="Classic"]');
    assert.deepEqual(draft(), staggered);
    assert.equal(get('.look-commit [role=button]:last-child').getAttribute('aria-disabled'), 'true',
      'returning to the saved pair disables Apply');
    await settle();
    assert.equal(requests.length, savedCount);
    await click('[data-coast-finish="Vintage"]');
    await apply();
    await settle();
    const vintage = {...staggered, ...coastFinishPatch(staggered, coastFinishes[2])};
    assert.equal(requests.length, savedCount + 1);
    assert.deepEqual(requests.at(-1).appearance, heroAppearanceForSave(vintage, 'brz'));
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
