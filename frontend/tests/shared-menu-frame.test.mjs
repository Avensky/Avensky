import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {createServer} from 'vite';
import {act,createElement as h,Profiler} from 'react';
import {createRoot} from 'react-dom/client';

test('Career, Settings and Worlds/Social share themed controller chrome without changing their owners',async t=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost/',pretendToBeVisual:true}),saved=new Map();let vite,root;
 for(const [key,value]of Object.entries({window:dom.window,document:dom.window.document,navigator:dom.window.navigator,HTMLElement:dom.window.HTMLElement,HTMLInputElement:dom.window.HTMLInputElement,HTMLSelectElement:dom.window.HTMLSelectElement,Event:dom.window.Event,CustomEvent:dom.window.CustomEvent,localStorage:dom.window.localStorage,requestAnimationFrame:dom.window.requestAnimationFrame.bind(dom.window),cancelAnimationFrame:dom.window.cancelAnimationFrame.bind(dom.window),IS_REACT_ACT_ENVIRONMENT:true})){
  saved.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{value,writable:true,configurable:true});
 }
 dom.window.HTMLElement.prototype.scrollIntoView=()=>{};document.hasFocus=()=>true;
 try{
  vite=await createServer({server:{middlewareMode:true,hmr:false,ws:false},appType:'custom',logLevel:'error'});const load=path=>vite.ssrLoadModule('/src/'+path);
  const {ThemeController}=await load('theme/ThemeController.tsx'),{usePreferencesStore:prefs,sanitizePreferences}=await load('store/preferences/preferencesStore.ts'),{useSocialStore:social}=await load('store/social/socialStore.ts'),{useUIStore:ui}=await load('store/menus/uiStore.ts');
  await t.test('inactive routes request no menu modules and revisiting a page reuses its import', async () => {
   const imports = [];
   const pages = await createServer({
    server:{middlewareMode:true,hmr:false,ws:false}, appType:'custom',logLevel:'error',
    plugins:[{name:'trace-menu-imports',enforce:'pre',load(id){
     const page = /\/(SettingsMenu|CareerMenu|MissionsMenu)\.tsx$/.exec(id)?.[1];
     if (page) {
      imports.push(page);
      return 'export function '+page+'(){return "'+page+'"}';
     }
    }}],
   });
   const container = document.createElement('div');
   const menu = createRoot(container);
   try {
    const {DeferredMenu} = await pages.ssrLoadModule('/src/game/menus/DeferredMenu.tsx');
    const open = async route => {
     await act(async () => menu.render(h(DeferredMenu, {route})));
     for(let i=0; i<100 && container.querySelector('[role=status]'); i++)
      await act(async () => { await new Promise(resolve=>setTimeout(resolve,10)); });
    };
    for (const route of ['main','sandbox','pause']) await open(route);
    assert.deepEqual(imports, []);
    for (const route of ['settings','career','missions','settings']) {
     await open(route);
     assert.equal(container.textContent.toLowerCase(), route+'menu');
     await open('main');
     assert.equal(container.textContent, '');
    }
    assert.deepEqual(imports, ['SettingsMenu','CareerMenu','MissionsMenu']);
   } finally {
    await act(async()=>menu.unmount());
    await pages.close();
   }
  });
  const {CareerMenu}=await load('game/menus/CareerMenu.tsx'),{SettingsMenu}=await load('game/menus/SettingsMenu.tsx'),{SocialPanel}=await load('game/social/SocialPanel.tsx');
  const {SelectionHeader,SelectionFooter}=await load('game/alpha/SelectionChrome.tsx');
  social.setState({available:true,message:'CONNECTED',view:{profile:{id:'player',name:'FRAME DRIVER'},players:[],teammates:[],requests:[],groups:[],world_invites:[],current_world_id:null,worlds:[],maps:['road_precision'],limits:{active_worlds:0,max_active_worlds:3,active_players:1,max_players:10}}});
  root=createRoot(document.getElementById('root'));
  await t.test('header badge ignores equivalent snapshots and hidden XP but updates visible progress', async () => {
   const {ProgressBadge} = await load('game/alpha/ProgressBadge.tsx');
   const view = social.getState().view;
   const progress = {tier:'Bronze',color:'#abcdef',level:4,prestige:1,xp:10,required_xp:100,credits:20};
   const publish = async patch => act(async () => {
    social.setState({view:{...view,profile:{...view.profile,progression:{...progress,...patch}}}});
   });
   let commits = 0;
   const badge = compact => h(Profiler,{id:'badge',onRender:()=>commits++},h(ProgressBadge,{compact}));
   try {
    await publish({});
    await act(async () => root.render(badge(true)));
    commits = 0;
    for (let i=0; i<10; i++) await publish({xp:10+i,career:{id:i}});
    assert.equal(commits, 0);
    await publish({credits:30});
    assert.match(document.querySelector('.alpha-progress').textContent,/30 CREDITS/);
    await act(async () => root.render(badge(false)));
    await publish({xp:75,required_xp:120});
    const bar = document.querySelector('.alpha-progress progress');
    assert.equal(bar.value,75);
    assert.equal(bar.max,120);
   } finally {
    await act(async () => { root.render(null); social.setState({view}); });
   }
  });
  const render=async(component,screen)=>{await act(async()=>{ui.setState({screen,overlay:null});root.render(h('div',null,h(ThemeController),h(component)));});};
  await t.test('text, lighting and cockpit changes leave unrelated palette tokens untouched', async () => {
   const saved = prefs.getState();
   const html = document.documentElement;
   const style = html.style;
   const writes = [];
   const original = style.setProperty;
   const update = async patch => {
    writes.length = 0;
    await act(async () => prefs.getState().update(patch));
   };
   await act(async () => root.render(h(ThemeController)));
   const palette = style.getPropertyValue('--app-panel');
   assert(palette);
   style.setProperty = function(name, ...args) {
    writes.push(name);
    return original.call(this, name, ...args);
   };
   try {
    for (const scale of [1.05, 1.1, 1.15, 1.2]) {
     await update({menuTextScale:scale});
     assert.deepEqual(writes, ['--menu-text-scale']);
     assert.equal(style.getPropertyValue('--menu-text-scale'), String(scale));
    }
    const changes = [];
    const observer = new dom.window.MutationObserver(records => changes.push(...records));
    observer.observe(html, {attributes:true});
    try {
     await update({garageEffects:{accentBrightness:1.5}});
     changes.push(...observer.takeRecords());
     assert.deepEqual(changes.map(record => record.attributeName), ['data-garage-brightness']);
    } finally {
     observer.disconnect();
    }
    assert.deepEqual(writes, []);
    assert.equal(html.dataset.garageBrightness, '1.5');
    await update({highContrast:true, reducedMotion:true});
    assert.equal(html.dataset.garageGlow, '0');
    assert.equal(html.dataset.reduceMotion, 'true');
    assert.deepEqual(writes, []);
    for (const matchCockpit of [!saved.vehicleCosmetics.matchCockpit, saved.vehicleCosmetics.matchCockpit]) {
     await update({vehicleCosmetics:{matchCockpit}});
     assert.deepEqual(writes, ['--vehicle-accent']);
     assert.equal(html.dataset.matchCockpit, String(matchCockpit));
     if (!matchCockpit) assert.equal(style.getPropertyValue('--vehicle-accent'), '#a13c3d');
    }
    assert.equal(style.getPropertyValue('--app-panel'), palette);
    await update({garageEffects:{theme:'auto'},theme:'strawberry'});
    assert.equal(html.dataset.garageTheme, 'strawberry');
    await update({garageEffects:{theme:'navy'}});
    assert.equal(html.dataset.uiTheme, 'strawberry');
    assert.equal(html.dataset.garageTheme, 'navy');
   } finally {
    style.setProperty = original;
    await update({menuTextScale:saved.menuTextScale, garageEffects:saved.garageEffects,
     reducedMotion:saved.reducedMotion, highContrast:saved.highContrast,
     vehicleCosmetics:saved.vehicleCosmetics, theme:saved.theme});
   }
  });
  prefs.getState().update({inputDevice:'controller',menuHeaderStyle:'angled'});
  for(const [Component,screen,title]of [[CareerMenu,'career','CAREER'],[SettingsMenu,'settings','SETTINGS'],[SocialPanel,'social','SOCIAL']])await t.test(`${title} uses shared header Back and keeps the footer B action`,async()=>{
   await render(Component,screen);assert(document.querySelector('.menu-frame[role="dialog"]'));assert.equal(document.querySelector('.menu-frame-header h1').textContent.toUpperCase(),title);
   const header=document.querySelector('.menu-frame-header.angled-tab-header');
   const left=header.querySelector('.angled-header-left');
   assert(left.querySelector(':scope > .tabbed-angled-scroll [role="tab"][aria-selected="true"]'));
   assert(left.querySelector(':scope > .menu-frame-title > button:first-child[aria-label="Back"]'));
   assert(header.querySelector(':scope > .menu-header-actions'), 'the right dock can wrap independently');
   assert.equal(header.querySelector('.menu-frame-title .menu-logo'),null);
   assert.equal(header.querySelector(':scope > div:first-child > small'),null);
   for(const style of ['angled','classic']){
    await act(async()=>prefs.getState().update({menuHeaderStyle:style}));
    assert.equal(document.querySelector('.menu-frame-header [data-controller-key="B"]'),null);
    assert(document.querySelector('.menu-frame-footer button[aria-label="Back"] [data-controller-key="B"]'));
    await act(async()=>document.querySelector('.menu-frame-title > button[aria-label="Back"]').click());
    assert.equal(ui.getState().screen,'main');
    await render(Component,screen);
   }
   await act(async()=>prefs.getState().update({menuHeaderStyle:'angled'}));
   for(const theme of ['white','strawberry','deep-purple','pit-wall','navy']){await act(async()=>prefs.getState().update({theme}));assert.equal(document.documentElement.dataset.uiTheme,theme);assert(document.documentElement.style.getPropertyValue('--app-panel'));}
   assert.equal(social.getState().view.profile.id,'player','styling never changes the authenticated player');
  });
  await t.test('changing sections scrolls the tab strip and leaves Back pinned', async()=>{
   await render(SettingsMenu,'settings');
   const strip=document.querySelector('.angled-header-left > .tabbed-angled-scroll');
   const leading=strip.previousElementSibling;
   const tabs=strip.querySelectorAll('[role="tab"]');
   Object.defineProperties(strip,{clientWidth:{value:220},scrollWidth:{value:620}});
   strip.getBoundingClientRect=()=>new window.DOMRect(80,0,220,44);
   leading.getBoundingClientRect=()=>new window.DOMRect(0,0,90,44);
   const last=tabs[tabs.length-1];
   last.getBoundingClientRect=()=>new window.DOMRect(600-strip.scrollLeft,0,100,44);
   tabs[0].getBoundingClientRect=()=>new window.DOMRect(90-strip.scrollLeft,0,90,44);
   await act(async()=>last.click());
   assert.equal(last.getBoundingClientRect().right,strip.getBoundingClientRect().right);
   await act(async()=>tabs[0].click());
   assert.equal(strip.scrollLeft,0,'returning to the start reveals the first tab beside Back');
  });
  await t.test('Settings still updates preferences and Social keeps world creation behind its request owner',async()=>{
   await render(SettingsMenu,'settings');const previous=prefs.getState().showTouchControls;const hud=[...document.querySelectorAll('[role="tab"]')].find(node=>node.textContent==='HUD');assert(hud);await act(async()=>hud.click());const row=document.querySelector('[data-menu-row="touch-visible"]');
   assert(row);await act(async()=>row.click());assert.notEqual(prefs.getState().showTouchControls,previous);
   await render(SocialPanel,'social');assert(document.querySelector('input[aria-label="WORLD INVITE CODE"]')||document.querySelector('input'));
   assert([...document.querySelectorAll('button')].some(button=>button.textContent.includes('CREATE & JOIN')));
   assert.equal(ui.getState().screen,'social');
   await act(async()=>document.querySelector('.menu-frame-footer button[aria-label="Back"]').click());assert.equal(ui.getState().screen,'main');
  });
  await t.test('Play and Hero chrome reuse the same controller components without an opaque scene shell',async()=>{
   let backs=0;
   for(const title of ['PLAY','HEROES']){
    const backAction={onClick:()=>backs++};
    await act(async()=>root.render(h('section',{className:'hero-selection'},h(SelectionHeader,{title,eyebrow:`${title} LABEL`,backAction}),h('main',{'aria-label':'Open garage scene'}),h(SelectionFooter,{chat:true,secondaryTabs:true,selectLabel:'Choose hero',backAction},h('button',null,'CONTINUE')))));
    assert.equal(document.querySelector('.menu-frame'),null,'shared chrome must not add the opaque full-screen panel');
    assert.equal(document.querySelector('.menu-frame-header h1').textContent,title);
    assert.equal(document.querySelector('.menu-frame-header small').textContent,`${title} LABEL`);
    assert.equal(document.querySelector('.menu-frame-header').dataset.menuChrome,'scene');
    assert.equal(document.querySelector('.menu-frame-footer').dataset.menuChrome,'scene');
    const shortcuts=document.querySelector('[aria-label="Menu shortcuts"]');
    assert.match(shortcuts.textContent,/Choose hero/);assert.match(shortcuts.textContent,/Chat/);assert.match(shortcuts.textContent,/Field/);
    assert.equal(document.querySelector('.menu-frame-header [data-controller-key="B"]'),null);
    await act(async()=>document.querySelector('.menu-frame-header button[aria-label="Back"]').click());
    await act(async()=>document.querySelector('.menu-frame-footer button[aria-label="Back"]').click());
   }
   assert.equal(backs,4);assert.equal(social.getState().view.profile.id,'player');
  });
  await t.test('input choice persists and renders one prompt family with an accessible touch Back',async()=>{
   assert.equal(sanitizePreferences({}).inputDevice,'browser');
   assert.equal(sanitizePreferences({inputDevice:'invalid'}).inputDevice,'browser');
   await act(async()=>prefs.getState().update({inputDevice:'browser',menuHeaderStyle:'angled'}));
   await render(SettingsMenu,'settings');
   const footer=document.querySelector('.menu-frame-footer');
   assert(footer.querySelector('[data-keyboard-key=Enter]'));
   assert.equal(footer.querySelector('[data-controller-key]'),null);
   const controllerTab=[...document.querySelectorAll('[role=tab]')].find(node=>node.textContent==='Controller');
   await act(async()=>controllerTab.click());
   const inputDevice=document.querySelector('[data-menu-row=input-device]');
   assert.match(inputDevice.textContent,/Browser \/ Mobile/);
   await act(async()=>inputDevice.click());
   assert.equal(prefs.getState().inputDevice,'keyboard');
   await act(async()=>inputDevice.click());
   assert.equal(prefs.getState().inputDevice,'controller');
   assert.equal(JSON.parse(localStorage.getItem('avenlab-preferences-v1')).state.inputDevice,'controller');
   assert(footer.querySelector('[data-controller-key=A]'));
   assert.equal(footer.querySelector('[data-keyboard-key]'),null);
   await act(async()=>inputDevice.click());
   assert.equal(prefs.getState().inputDevice,'touch');
   assert.equal(footer.querySelector('kbd'),null);
   await act(async()=>footer.querySelector('button[aria-label=Back]').click());
   assert.equal(ui.getState().screen,'main');
  });
  await t.test('one input subscription serves the footer and every shortcut, including after preference changes', async () => {
   const {activeMenuDevice, reportMenuDevice} = await load('controls/activeMenuDevice.ts');
   const {MenuInputDeviceContext} = await load('components/controller/useMenuInputDevice.ts');
   const {MenuShortcuts} = await load('components/controller/MenuShortcuts.tsx');
   const previous = prefs.getState().inputDevice;
   const activity = activeMenuDevice.getState();
   await act(async () => root.render(null));
   const subscribe = activeMenuDevice.subscribe;
   let live = 0, back = 0;
   activeMenuDevice.subscribe = listener => {
    const stop = subscribe(listener);
    live++;
    return () => { live--; stop(); };
   };
   try {
    const props = {chat:true, secondaryTabs:true, backAction:{onClick:()=>back++}};
    await act(async () => {
     prefs.getState().update({inputDevice:'browser'});
     reportMenuDevice('keyboard');
     root.render(h(SelectionFooter, props));
    });
    const footer = document.querySelector('footer');
    assert.equal(footer.querySelectorAll('kbd').length, 6);
    assert.equal(live, 1);
    await act(async () => reportMenuDevice('controller'));
    assert.equal(footer.dataset.inputDevice, 'controller');
    assert.equal(footer.querySelectorAll('[data-controller-key]').length, 8);
    assert.equal(live, 1);
    await act(async () => prefs.getState().update({inputDevice:'touch'}));
    assert.equal(live, 0);
    assert.equal(footer.querySelector('kbd'), null);
    await act(async () => footer.querySelector('[aria-label=Back]').click());
    assert.equal(back, 1);
    await act(async () => prefs.getState().update({inputDevice:'browser'}));
    assert.equal(live, 1);
    assert(footer.querySelector('[data-controller-key=B]'));
    await act(async () => root.render(h(MenuInputDeviceContext.Provider, {value:'keyboard'}, h(SelectionFooter, props))));
    assert.equal(live, 0);
    assert(document.querySelector('[data-keyboard-key=Esc]'));
    const {SecondaryTabRow} = await load('components/menus/SecondaryTabRow.tsx');
    await act(async () => root.render(h(SecondaryTabRow, null, 'Preview')));
    assert.equal(live, 1, 'both trigger glyphs share input');
    assert.equal(document.querySelectorAll('[data-controller-key]').length, 2);
    await act(async () => root.render(h(MenuShortcuts, props)));
    assert.equal(live, 1);
    await act(async () => root.render(null));
    assert.equal(live, 0);
   } finally {
    await act(async () => root.render(null));
    activeMenuDevice.subscribe = subscribe;
    reportMenuDevice(activity);
    prefs.getState().update({inputDevice:previous});
   }
  });
  await t.test('calibration tabs keep a square POV preview that follows the saved controls', async () => {
   await act(async () => prefs.getState().update({ menuHeaderStyle: 'angled', fov: 75, controllerDeadzone: 0.3 }));
   await render(SettingsMenu, 'settings');
   const selectTab = async (label) => {
    const tab = [...document.querySelectorAll('[role="tab"]')].find(node => node.textContent === label);
    assert(tab.querySelector('svg[aria-hidden="true"]'));
    await act(async () => tab.click());
    return document.querySelector('.tabbed-menu-preview .calibration-preview');
   };
   assert(document.querySelector('.angled-tab-header--chamfered'));
   assert.equal(document.querySelector('.menu-frame-content .menu-panel-frame'), null);
   const display = await selectTab('Display');
   const projection = display.querySelector('.calibration-world');
   const initialTransform = projection.getAttribute('transform');
   await act(async () => document.querySelector('[data-menu-row="fov"]').click());
   assert.match(display.textContent, /85°/);
   assert.notEqual(projection.getAttribute('transform'), initialTransform);
   assert.equal((await selectTab('HUD')).dataset.calibrationPreview, 'hud');
   assert.equal((await selectTab('Keyboard')).dataset.calibrationPreview, 'keyboard');
   const controller = await selectTab('Controller');
   const reticle = controller.querySelector('.calibration-reticle');
   const initialAim = reticle.getAttribute('transform');
   await act(async () => document.querySelector('[data-menu-row="deadzone"]').click());
   assert.match(controller.textContent, /Steering output0%/);
   assert.notEqual(reticle.getAttribute('transform'), initialAim);
  });
 }finally{if(root)await act(async()=>root.unmount());await vite?.close();dom.window.close();for(const[key,value]of saved)if(value)Object.defineProperty(globalThis,key,value);else delete globalThis[key];}
});
