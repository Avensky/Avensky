import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {createServer} from 'vite';
import {act, createElement as h} from 'react';
import {createRoot} from 'react-dom/client';

test('character interactions wait for parts belonging to the requested vehicle', async () => {
  const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost/',pretendToBeVisual:true});
  const previous=new Map();
  for(const[key,value]of Object.entries({window:dom.window,document:dom.window.document,navigator:dom.window.navigator,
    HTMLElement:dom.window.HTMLElement,Event:dom.window.Event,CustomEvent:dom.window.CustomEvent,
    localStorage:dom.window.localStorage,requestAnimationFrame:dom.window.requestAnimationFrame.bind(dom.window),
    cancelAnimationFrame:dom.window.cancelAnimationFrame.bind(dom.window),IS_REACT_ACT_ENVIRONMENT:true})){
    previous.set(key,Object.getOwnPropertyDescriptor(globalThis,key));
    Object.defineProperty(globalThis,key,{value,writable:true,configurable:true});
  }
  HTMLElement.prototype.scrollIntoView=()=>{};
  let root,vite;
  try{
    vite=await createServer({appType:'custom',logLevel:'error',cacheDir:'node_modules/.vite-character-vehicle-readiness',
      optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false,ws:false,watch:null}});
    const load=path=>vite.ssrLoadModule('/src/'+path);
    const {CharacterPage}=await load('game/characters/CharacterPage.tsx');
    const {DEFAULT_CHARACTER}=await load('game/characters/characterCatalog.ts');
    const {useSocialStore:social}=await load('store/social/socialStore.ts');
    const {useUIStore:ui}=await load('store/menus/uiStore.ts');
    const {usePreferencesStore:prefs}=await load('store/preferences/preferencesStore.ts');
    const {useVehicleStudioStore:studio}=await load('game/heroes/vehicleStudioStore.ts');
    const {useCharacterPreviewStore:preview}=await load('game/characters/characterPreviewStore.ts');
    const {PANEL_INTERACTIONS,SIT_IN_CHAIR}=await load('game/characters/garageInteractions.tsx');
    prefs.setState({reducedMotion:false});
    social.setState({view:{profile:{id:'readiness-driver',name:'Driver',progression:{character:DEFAULT_CHARACTER}}}});
    ui.getState().setScreen('heroes','character');
    preview.setState({cockpitVehicle:'brz',cockpitAvailable:true});
    studio.getState().setAvailable('brz',['hood','trunk']);
    root=createRoot(document.getElementById('root'));
    await act(async()=>root.render(h(CharacterPage,{tab:'emotes',onReady:()=>{},beforeClose:{current:null}})));
    const button=label=>[...document.querySelectorAll('button')].find(node=>node.textContent===label);
    const click=label=>act(async()=>{const target=button(label);assert.ok(target,label);target.click();});
    if(button('Preview emotes').getAttribute('aria-expanded')==='false')await click('Preview emotes');
    await click('Interactions');
    const panels=()=>PANEL_INTERACTIONS.map(action=>[action.part,button(action.label)]);
    for(const[,control]of panels())assert.equal(control.disabled,false,'the loaded BRZ exposes its fitted panels');

    // Retain BRZ capability state just as the old preview remains in Suspense.
    // Selecting a Camaro must not expose the old car's panels in Emotes.
    await act(async()=>preview.setState({cockpitVehicle:'camaro',cockpitAvailable:false,emote:null}));
    assert.equal(studio.getState().availableVehicle,'brz');
    for(const[,control]of panels()){
      assert.equal(control.disabled,true,'retained geometry does not supply the new vehicle with a panel');
      await act(async()=>control.click());
      assert.equal(preview.getState().emote,null,'a disabled mismatched panel cannot start an interaction');
    }
    await click('Sit down');
    assert.equal(preview.getState().emote.id,SIT_IN_CHAIR,'ordinary character interactions remain available');

    await act(async()=>studio.getState().setAvailable('camaro',['trunk']));
    for(const[part,control]of panels())assert.equal(control.disabled,part!=='trunk','only the matching loaded car supplies supported parts');
    const trunk=PANEL_INTERACTIONS.find(action=>action.part==='trunk');
    await click(trunk.label);assert.equal(preview.getState().emote.id,trunk.id);

    await act(async()=>preview.setState({cockpitVehicle:null}));
    for(const[,control]of panels())assert.equal(control.disabled,true,'no requested vehicle has no vehicle interactions');
    await act(async()=>{preview.setState({cockpitVehicle:'brz'});studio.getState().setAvailable('brz',['hood']);});
    for(const[part,control]of panels())assert.equal(control.disabled,part!=='hood','reselecting an available model restores only its fitted parts');
  }finally{
    if(root)await act(async()=>root.unmount());
    await vite?.close();dom.window.close();
    for(const[key,value]of previous){if(value)Object.defineProperty(globalThis,key,value);else delete globalThis[key];}
  }
});
