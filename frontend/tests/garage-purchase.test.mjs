import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';
import { act, createElement as h } from 'react';
import { createRoot } from 'react-dom/client';

test('suspension approval is scoped to one confirmed kit, vehicle and career', async () => {
  const dom = new JSDOM('<div id="root"></div>', {url:'http://localhost/', pretendToBeVisual:true});
  const saved = new Map();
  for (const [key,value] of Object.entries({ window:dom.window, document:dom.window.document, navigator:dom.window.navigator,
    HTMLElement:dom.window.HTMLElement, localStorage:dom.window.localStorage, WebSocket:dom.window.WebSocket,
    IS_REACT_ACT_ENVIRONMENT:true })) {
    saved.set(key,Object.getOwnPropertyDescriptor(globalThis,key));
    Object.defineProperty(globalThis,key,{value,configurable:true});
  }
  let vite, root;
  try {
    vite = await createServer({appType:'custom',logLevel:'error',cacheDir:'node_modules/.vite-garage-purchase',
      optimizeDeps:{noDiscovery:true},server:{middlewareMode:true,hmr:false,ws:false,watch:null}});
    const load = path => vite.ssrLoadModule('/src/'+path);
    const client = await load('net/socialClient.ts');
    const sent = [];
    client.setSocialConnection({readyState:1,send:data=>sent.push(JSON.parse(data))});
    const {useSocialStore:store} = await load('store/social/socialStore.ts');
    const {SuspensionShop} = await load('game/heroes/SuspensionShop.tsx');
    const {fittedSetting} = await load('net/rideSetup.ts');
    const profile = (id,cash) => ({id:'player',name:'Test',active_character_id:id,progression:{
      cash,garage_revision:0,garage_vehicles:['brz','ae86'],garage_suspension:{},
    }});
    const career = (id,cash) => act(async()=>store.setState({registeredProfile:true,view:{profile:profile(id,cash)}}));
    await career('one',500);
    root=createRoot(document.getElementById('root'));
    const render = vehicle=>act(async()=>root.render(h(SuspensionShop,{key:vehicle,vehicle,speedUnit:'mph',view:()=>{},close:()=>{}})));
    const click = selector => act(async()=>document.querySelector(selector).click());
    const install = '[data-ride-install]', springs = '[data-kit=springs]';
    await render('brz');
    await click('[data-kit=air]');
    assert.ok(document.querySelector(install).disabled);
    await click(springs);
    await click(install);
    assert.match(document.querySelector('.ss-quote').textContent,/50 AVB left/);
    assert.equal(fittedSetting('brz'),'stock');
    await click('[data-ride-discard]');
    assert.match(document.querySelector(install).textContent,/Review/);
    await click(install);
    await click('[data-mode=street]');
    assert.match(document.querySelector(install).textContent,/Review/);
    await click(install);
    await career('two',500);
    assert.match(document.querySelector(install).textContent,/Review/);
    await click(install);
    await render('ae86');
    await click(springs);
    assert.match(document.querySelector(install).textContent,/Review/);
    await click(install);
    assert.equal(sent.length,0);
    await act(async()=>{document.querySelector(install).click();document.querySelector(install).click();});
    assert.equal(sent.length,1);
    assert.equal(sent[0].action,'garage_suspension_buy');
    assert.equal(sent[0].price,450);
    assert.equal(sent[0].confirm,true);
    assert.equal(sent[0].character_slot_id,'two');
    assert.equal(fittedSetting('ae86'),'stock');
    const result = data => act(async()=>client.receiveSocialResult({request_id:sent.at(-1).request_id,ok:true,data}));
    const receipt = {character_slot_id:'two',vehicle:'ae86',kit:'springs',charged:450,cash:50,garage_revision:1,
      garage_suspension:{ae86:['springs']}};
    await result({...receipt,vehicle:'brz'});
    assert.equal(fittedSetting('ae86'),'stock');
    assert.equal(store.getState().view.profile.progression.cash,500);
    await click(install);
    await click(install);
    await result(receipt);
    assert.equal(store.getState().view.profile.progression.cash,50);
    assert.equal(fittedSetting('ae86'),'sport');
    await click('[data-mode=street]');
    await click(install);
    assert.equal(fittedSetting('ae86'),'street');
    assert.equal(sent.length,2,'an owned kit can be adjusted without a second charge');
    await render('brz');
    await click(springs);
    assert.ok(document.querySelector(install).disabled,'a different car needs its own kit');
    await career('three',500);
    await click(install);
    await click(install);
    await career('four',800);
    await result({...receipt,character_slot_id:'three',vehicle:'brz',garage_suspension:{brz:['springs']}});
    assert.equal(store.getState().view.profile.progression.cash,800);
    assert.equal(fittedSetting('brz'),'stock');
  } finally {
    if(root) await act(async()=>root.unmount());
    await vite?.close();
    dom.window.close();
    for(const [key,value] of saved) {
      if(value) Object.defineProperty(globalThis,key,value);
      else delete globalThis[key];
    }
  }
});
