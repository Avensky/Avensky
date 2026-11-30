import test from 'node:test';
import { openApparelCategory, selectColorChannel } from './fixtures/apparel-navigation.mjs';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';

test('skin coverage accepts a double-sided hit inside the sample range and checks triangle corners', async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error',
    optimizeDeps: { noDiscovery: true, include: [] } });
  try {
    const { prepareWardrobeCoverage, wardrobeCoverageSurface } = await vite.ssrLoadModule('/src/game/characters/wardrobeCoverage.ts');
    const a = new Vector3(-1, -1, 0), b = new Vector3(1, -1, 0), c = new Vector3(0, 2, 0);
    const center = new Vector3();
    for (const [depth, covered] of [[-.02, false], [0, false], [.011, true], [.041, false]]) {
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new Float32BufferAttribute([-.2, -.2, depth, .2, -.2, depth, 0, .2, depth], 3));
      geometry.setIndex([0, 2, 1]);
      const surface = wardrobeCoverageSurface(geometry);
      try {
        const covers = prepareWardrobeCoverage([surface], .001);
        assert.equal(covers(center, a, b, c, false), covered, `coverage at depth ${depth}`);
        assert.equal(covers(center, a, b, c, true), false, 'the small patch does not cover the corners');
      } finally {
        surface.geometry.dispose();
        geometry.dispose();
      }
    }
  } finally {
    await vite.close();
  }
});

test('the Laced Bodice tries its other authored tier before legacy models', async () => {
  const both = { garage: true, mobile: true };
  const standaloneRoot = '/models/characters/female/wardrobe/corsets';
  const bundledRoot = '/models/characters/wardrobe';
  const choice = { set: 'gothic-01', shirt: 'none', waist: 'tucked' };
  for (const available of [both, { garage: true, mobile: false }, { garage: false, mobile: true }]) {
    const vite = await createServer({
      define: {
        __STANDALONE_CORSET_LODS__: JSON.stringify({ 'gothic-laced-bodice': available, 'gothic-01': both }),
        __BUNDLED_WARDROBE_LODS__: JSON.stringify({ 'gothic-01': both }),
      },
      server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error',
    });
    try {
      const { corsetModelUrl, corsetModelUrls } = await vite.ssrLoadModule('/src/game/characters/wardrobe.ts');
      for (const [view, preferred, alternative] of [['garage', 'garage', 'mobile'], ['portrait', 'mobile', 'garage']]) {
        const authored = [preferred, alternative].filter(tier => available[tier])
          .map(tier => `${standaloneRoot}/gothic-laced-bodice.${tier}.glb`);
        const bundled = `${bundledRoot}/gothic-01.${preferred}.glb`;
        assert.deepEqual(corsetModelUrls(choice, view), [...authored, `${standaloneRoot}/gothic-01.${preferred}.glb`, bundled]);
        assert.equal(corsetModelUrl(choice, view), authored[0]);
        assert.deepEqual(corsetModelUrls(choice, view, { useStandalone: false }), [bundled]);
      }
    } finally {
      await vite.close();
    }
  }
});

test('saved Underbust presets fall back and standalone corsets select an available model tier', async () => {
 const vite=await createServer({define:{__WARDROBE_SET_IDS__:JSON.stringify(['gothic-04','gothic-05']),
  __STANDALONE_CORSET_LODS__:JSON.stringify({'gothic-02':{garage:true,mobile:false},'gothic-04':{garage:true,mobile:true},'gothic-05':{garage:false,mobile:true}}),
  __BUNDLED_WARDROBE_LODS__:JSON.stringify({'gothic-01':{garage:true,mobile:false},'gothic-05':{garage:true,mobile:true}})},
  server:{middlewareMode:true,hmr:false,ws:false},appType:'custom',logLevel:'error'});
 try {
  const {corsetModelUrl,hasTuckedUnderbust,hasUnderbustCut,resolveWardrobe,wardrobeModelUrl,resolveCharacterWardrobe,withWardrobeWaist}=await vite.ssrLoadModule('/src/game/characters/wardrobe.ts');
  const {DEFAULT_CHARACTER,characterLook}=await vite.ssrLoadModule('/src/game/characters/characterCatalog.ts');
  const {villagerModelUrl}=await vite.ssrLoadModule('/src/game/characters/villagerModel.ts');
  const {wornClothing}=await vite.ssrLoadModule('/src/game/characters/clothingPieces.ts');
  const archived={set:'gothic-04',shirt:'under',waist:'over'};
  assert.equal(resolveWardrobe(archived),undefined);
  assert.deepEqual(resolveWardrobe(archived,{includeRetired:true}),{set:'gothic-04',shirt:'none',waist:'over'});
  const saved={...DEFAULT_CHARACTER,wardrobe:archived};
  const look=characterLook(saved);
  const stock=characterLook(DEFAULT_CHARACTER);
  const trial={...saved,wardrobeTrial:archived};
  const trialLook=characterLook(trial);
  assert.equal(look.wardrobe,undefined);
  for(const view of ['garage','portrait']){
   assert.equal(wardrobeModelUrl(archived,view),null);
   assert.equal(villagerModelUrl(look,view),villagerModelUrl(stock,view));
   assert.equal(villagerModelUrl(trialLook,view),villagerModelUrl(stock,view));
   assert.equal(corsetModelUrl(trialLook.corset,view),`/models/characters/female/wardrobe/corsets/gothic-04.${view==='garage'?'garage':'mobile'}.glb`);
   assert.equal(corsetModelUrl({...trialLook.corset,waist:'tucked'},view),corsetModelUrl(trialLook.corset,view),
    'missing rebuilt Tucked loads the original standalone model');
  }
  assert(!wornClothing(trial).includes('shirt'));
  const legacyLayered = { ...trial, garments: { top: 'top-02', skirt: 'gothic-skirt-04' } };
  assert(wornClothing(legacyLayered).includes('shirt'));
  assert(!wornClothing(legacyLayered).includes('corset'));
  assert.equal(characterLook(legacyLayered).garments.skirt,'gothic-skirt-04');
  assert.equal(characterLook(legacyLayered).corset,undefined);
  assert.equal(resolveCharacterWardrobe(legacyLayered),undefined);
  assert.equal(withWardrobeWaist(legacyLayered,'tucked'),legacyLayered);
  assert(!wornClothing(saved).includes('shirt'));
  assert.match(corsetModelUrl({...archived,set:'gothic-02'},'portrait'),/gothic-02\.garage\.glb$/);
  assert.equal(corsetModelUrl({...archived,set:'gothic-05'},'garage'),'/models/characters/female/wardrobe/corsets/gothic-05.mobile.glb');
  assert.equal(corsetModelUrl({...archived,set:'gothic-01'},'garage'),'/models/characters/wardrobe/gothic-01.garage.glb');
  assert.equal(corsetModelUrl({...archived,set:'gothic-01'},'portrait'),'/models/characters/wardrobe/gothic-01.garage.glb');
  assert.equal(corsetModelUrl({...archived,set:'gothic-03'},'garage'),null);
  assert.equal(hasUnderbustCut(),false);
  assert.equal(hasUnderbustCut("original"),false);
  assert.equal(hasTuckedUnderbust(),false);
  assert.equal(corsetModelUrl({...archived,cut:'original'},'garage'),
    corsetModelUrl(archived,'garage'),'a saved Original Cut still loads if its models are absent');
  assert.equal(resolveWardrobe({...archived,waist:'tucked',cut:'original'},{includeRetired:true}).cut,undefined);
  assert.deepEqual(saved.wardrobe,{set:'gothic-04',shirt:'under',waist:'over'},'loading a retired preset preserves the saved selection');
 }finally{await vite.close();}
});

test('wardrobe coverage stays on, mask buffers are isolated, and layer changes reuse buffers', async () => {
 const vite=await createServer({server:{middlewareMode:true,hmr:false,ws:false},appType:'custom',logLevel:'error'});
 try {
  const {resolveWardrobe,prepareWardrobe,wardrobeModelUrl}=await vite.ssrLoadModule('/src/game/characters/wardrobe.ts');
  assert.equal(resolveWardrobe({set:'../file',shirt:'none',waist:'tucked'}),undefined);
  for(const shirt of ['none','under','over'])for(const waist of ['tucked','over']){
   assert.deepEqual(resolveWardrobe({set:'gothic-05',shirt,waist}),{set:'gothic-05',shirt:'none',waist});
  }
  assert.equal(wardrobeModelUrl({set:'unknown',shirt:'under',waist:'over'},'garage'),null);
  const {characterLook}=await vite.ssrLoadModule('/src/game/characters/characterCatalog.ts');
  assert.equal(characterLook({id:'jules-okafor',outfit:'race-crew',wardrobe:{set:'gothic-01',shirt:'under',waist:'over'}}).wardrobe,undefined);
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute([0,0,0,1,0,0,0,1,0,1,1,0],3));
  geometry.setAttribute('_aven_coverage',new Float32BufferAttribute([2,2,2,0],1));
  geometry.setIndex([0,1,2,1,2,3]);
  const build=()=>{
   const root=new Group(),body=new Mesh(geometry,new MeshStandardMaterial());body.userData.wardrobeRole='body';root.add(body);
   for(const role of ['bottom','shorts','corset-tucked','corset-over','shirt-under','shirt-over-tucked','shirt-over-over']){
    const part=new Group();part.name=role;part.userData.wardrobeRole=role;root.add(part);
   }
   return {root,body,wardrobe:prepareWardrobe(root)};
  };
  const a=build(),b=build();
  a.wardrobe.apply({set:'gothic-05',shirt:'none',waist:'tucked'});
  assert(a.root.getObjectByName('corset-tucked').visible);
  assert(!a.root.getObjectByName('shirt-under').visible);
  assert.equal(a.root.getObjectByName('shorts').visible,false);
  assert(!a.root.getObjectByName('shirt-over-over').visible);
  assert.equal(a.body.geometry.drawRange.count,6);
  assert.equal(b.body.geometry.index.count,6);
  assert.deepEqual([...geometry.index.array],[0,1,2,1,2,3]);
  const buffer=a.body.geometry.index;
  const version=buffer.version;
  a.wardrobe.apply({set:'gothic-05',shirt:'under',waist:'tucked'});
  assert(!a.root.getObjectByName('shirt-under').visible);
  assert.equal(buffer.version,version,'legacy shirt changes do no buffer work');
  a.wardrobe.apply({set:'gothic-05',shirt:'over',waist:'over'});
  assert.equal(a.body.geometry.index,buffer,'switches keep one GPU index allocation');
  assert.equal(a.body.geometry.drawRange.count,3);
  assert(!a.root.getObjectByName('shirt-over-over').visible);
  assert(a.root.getObjectByName('corset-over').visible);
  assert(!a.root.getObjectByName('corset-tucked').visible);
  assert.equal(a.root.getObjectByName('shorts').visible,false);
  a.wardrobe.dispose();b.wardrobe.dispose();
  assert.equal(a.body.geometry,geometry);
  assert.deepEqual([...geometry.index.array],[0,1,2,1,2,3]);
 }finally{await vite.close();}
});

test('Dressing room swaps tops and corsets and saves approved waist fits', async () => {
 const {JSDOM}=await import('jsdom');const {act,createElement:h}=await import('react');const {createRoot}=await import('react-dom/client');
 const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost/',pretendToBeVisual:true}),original=new Map();let root,vite;
 const globals={window:dom.window,document:dom.window.document,navigator:dom.window.navigator,HTMLElement:dom.window.HTMLElement,Event:dom.window.Event,localStorage:dom.window.localStorage,IS_REACT_ACT_ENVIRONMENT:true};
 for(const[k,v]of Object.entries(globals)){original.set(k,Object.getOwnPropertyDescriptor(globalThis,k));Object.defineProperty(globalThis,k,{configurable:true,writable:true,value:v});}
 HTMLElement.prototype.scrollIntoView=()=>{};
 HTMLElement.prototype.attachEvent=()=>{};
 HTMLElement.prototype.detachEvent=()=>{};
 try{
  vite=await createServer({define:{__FITTED_HAIR_IDS__:JSON.stringify(['hair-01']),__WARDROBE_SET_IDS__:JSON.stringify(['gothic-01','gothic-02','gothic-03','gothic-04','gothic-05']),
   __STANDALONE_CORSET_LODS__:JSON.stringify({'gothic-02':{garage:true,mobile:false},'gothic-04':{garage:true,mobile:true},
    'gothic-underbust-vest':{garage:true,mobile:true},'gothic-underbust-vest-original-cut':{garage:true,mobile:true},
    'gothic-underbust-vest-tucked':{garage:true,mobile:true}}),
   __BUNDLED_WARDROBE_LODS__:JSON.stringify({'gothic-03':{garage:true,mobile:true},'gothic-05':{garage:true,mobile:true}}),
   __DRESSING_ROOM_IMPORTED_IDS__:JSON.stringify(['gothic-skirt-04','top-02'])},server:{middlewareMode:true,hmr:false,ws:false},appType:'custom',logLevel:'error'});
  const {CharacterPage}=await vite.ssrLoadModule('/src/game/characters/CharacterPage.tsx');
  const {DEFAULT_CHARACTER,characterLook}=await vite.ssrLoadModule('/src/game/characters/characterCatalog.ts');
  const {corsetModelUrls}=await vite.ssrLoadModule('/src/game/characters/wardrobe.ts');
  const {useCharacterPreviewStore:camera}=await vite.ssrLoadModule('/src/game/characters/characterPreviewStore.ts');
  const {useSocialStore:social}=await vite.ssrLoadModule('/src/store/social/socialStore.ts');
  const {useUIStore:ui}=await vite.ssrLoadModule('/src/store/menus/uiStore.ts');
  ui.getState().setScreen('heroes');
  const client=await vite.ssrLoadModule('/src/net/socialClient.ts');const requests=[],previews=[];
  client.setSocialConnection({readyState:WebSocket.OPEN,send:value=>requests.push(JSON.parse(value))});
  const character={...DEFAULT_CHARACTER,prop:'shop-bag',identity:'nonbinary',wardrobe:{set:'gothic-04',shirt:'under',waist:'tucked'}};
  social.setState({view:{profile:{id:'wardrobe-test',name:'Driver',progression:{character}}}});
  const beforeClose={current:null}, wardrobeNavigation={current:null};root=createRoot(document.getElementById('root'));
  const pageProps={beforeClose,wardrobeNavigation,onReady:()=>{},onPreview:c=>previews.push(c)};
  const showTab=tab=>act(async()=>root.render(h(CharacterPage,{...pageProps,tab})));
  await showTab('appearance');
  const back=()=>act(async()=>{assert(wardrobeNavigation.current.back());});
  const click=async selector=>{
    // Item controls in the parent gallery become reachable through the shared Back tab.
    if (document.querySelector(selector)?.closest('.dressing-wardrobe[hidden]')) await back();
    await act(async()=>{
      const button=document.querySelector(selector);
      assert(button && !button.closest('[hidden]'),selector);
      button.click();
    });
  };
  const open=(category, collection)=>openApparelCategory(category,{back,click},undefined,collection);
  const layer=async(label)=>act(async()=>{const button=[...document.querySelectorAll('.dressing-layer-options button')].find(e=>e.textContent===label);assert(button,label);button.click();});
  await open('outfits', 'Dresses');
  assert.equal(document.querySelectorAll('[data-wardrobe-item^="gothic-"]').length,0,'separate corsets do not occupy whole-outfit tiles');
  assert.equal(document.querySelector('[data-wardrobe-item="gothic-04"]'),null);
  assert.deepEqual(previews.at(-1).wardrobe,character.wardrobe,'opening the editor preserves the retired preset');
  assert.equal(requests.length,0,'browsing categories does not save');
  await open('corsets');
  assert.equal(document.querySelectorAll('[aria-label="Gothic corsets"] [data-wardrobe-item]').length,6);
  await click('[aria-label="Gothic corsets"] [data-wardrobe-item="gothic-02"]');
  assert.deepEqual(previews.at(-1).wardrobeTrial,{set:'gothic-02',shirt:'none',waist:'tucked'},'Sweetheart tries on tucked with one installed model tier');
  await click('[aria-label="Gothic corsets"] [data-wardrobe-item="gothic-04"]');
  assert.deepEqual(previews.at(-1).wardrobeTrial,{set:'gothic-04',shirt:'none',waist:'over'});
  const cutButtons='[aria-label="Vest cut"] button';
  assert.equal(document.querySelector(`${cutButtons}:first-child`).getAttribute('aria-pressed'),'true');
  const braToggle='[aria-label="Item details"] [data-wardrobe-toggle="bra"]';
  assert.equal(document.querySelector(braToggle).textContent.trim(),'Put on bra');
  await click(braToggle);
  assert.equal(previews.at(-1).bra,true);
  await click(`${cutButtons}:last-child`);
  const originalCut=characterLook(previews.at(-1)).corset;
  assert.deepEqual(originalCut,{set:'gothic-04',shirt:'none',waist:'over',cut:'original'});
  assert.equal(document.querySelector(braToggle).textContent.trim(),'Remove bra');
  const braStyles='[aria-label="Bra style"] button';
  await click(`${braStyles}:last-child`);
  assert.equal(previews.at(-1).appearance.bra_style,'push-up');
  assert.equal(previews.at(-1).bra,true);
  assert.equal(document.querySelector(`${braStyles}:last-child`).getAttribute('aria-pressed'),'true');
  await click(`${braStyles}:first-child`);
  assert.equal(previews.at(-1).appearance.bra_style,undefined);
  await click(braToggle);
  assert.equal(previews.at(-1).bra,false);
  for (const [view,tier] of [['garage','garage'],['portrait','mobile']]) {
    assert.deepEqual(corsetModelUrls(originalCut,view).slice(0,2).map(url=>url.split('/').at(-1)),
      [`gothic-underbust-vest-original-cut.${tier}.glb`,`gothic-underbust-vest.${tier}.glb`]);
  }
  assert.equal(document.querySelector('[data-dressing-piece="shirt"]'),null);
  await layer('Roomy over skirt');
  assert.equal(previews.at(-1).wardrobeEase,1);
  await layer('Wide over skirt');
  assert.equal(previews.at(-1).wardrobeEase,2);
  assert.equal(previews.at(-1).wardrobeTrial.cut,'original','waist ease preserves the Over cut');
  await layer('Tucked into skirt');
  assert.equal(previews.at(-1).wardrobeTrial.waist,'tucked');
  assert.equal(previews.at(-1).wardrobeTrial.cut,undefined);
  assert.equal(document.querySelector(cutButtons),null,'Tucked has one authored cut');
  assert.equal(previews.at(-1).wardrobeEase,undefined);
  assert.deepEqual(previews.at(-1).wardrobe,character.wardrobe);
  for (const [view,tier] of [['garage','garage'],['portrait','mobile']]) {
    assert.deepEqual(corsetModelUrls(characterLook(previews.at(-1)).corset,view).slice(0,2).map(url=>url.split('/').at(-1)),
      [`gothic-underbust-vest-tucked.${tier}.glb`,`gothic-04.${tier}.glb`]);
  }
  assert.equal(document.querySelector(braToggle).textContent.trim(),'Put on bra');
  await click(braToggle);
  assert.equal(previews.at(-1).bra,true,'the rebuilt Tucked fit accepts the optional bra');
  await click(braToggle);
  assert.equal(previews.at(-1).bra,false);
  await click('[data-apparel-open-color]');
  for (const slot of ['Main','Binding','Front panel','Lining','Hardware']) {
    await selectColorChannel(slot);
    assert(document.querySelector(`[data-detail-page=color] [aria-label="${slot} color"]`), `Tucked exposes the ${slot} dye group`);
  }
  await back();
  await open('tops');
  await click('[data-wardrobe-item="top-02"]');
  assert.equal(previews.at(-1).garments.top,'top-02');
  assert.equal(previews.at(-1).wardrobeTrial,undefined,'a top replaces the vest');
  assert.equal(characterLook(previews.at(-1)).corset,undefined);
  assert.equal(document.querySelector('[aria-label="Item details"] dd:last-child').textContent,'Middle');
  await click('[data-wardrobe-item="remove-top"]');
  assert.equal(previews.at(-1).garments.top,'top-02','turning off a layer keeps its selection for restore');
  assert.equal(characterLook(previews.at(-1)).garments?.top,undefined);
  assert.equal(characterLook(previews.at(-1)).corset,undefined);
  await click('[data-wardrobe-item="remove-top"]');
  assert.equal(characterLook(previews.at(-1)).garments.top,'top-02');
  await open('corsets');
  await click('[data-wardrobe-item="gothic-02"]');
  assert.equal(characterLook(previews.at(-1)).garments?.top,undefined,'a corset replaces the shirt');
  assert.equal(characterLook(previews.at(-1)).corset.set,'gothic-02');
  assert.equal(document.querySelector('[aria-label="Item details"] dd:last-child').textContent,'Middle');
  await click('[data-wardrobe-item="remove-corset"]');
  assert.equal(characterLook(previews.at(-1)).corset,undefined);
  assert.equal(characterLook(previews.at(-1)).garments?.top,undefined);
  assert.equal(camera.getState().selectedPiece,'corset','the close-up stays at the corset area even when the corset is off');
  await open('footwear');
  assert.equal(camera.getState().selectedPiece,'shoes');
  await open('corsets');
  assert.equal(camera.getState().selectedPiece,'corset','opening Corsets replaces the previous shoe camera');
  await click('[data-wardrobe-item="gothic-04"]');
  assert.equal(previews.at(-1).removedClothing,undefined,'selecting a corset restores that layer');
  assert.equal(previews.at(-1).garments?.top,undefined);
  assert.equal(document.querySelector('[data-dressing-piece="shirt"]'),null);
  await click('[aria-label="Clear Gothic corsets"]');
  assert.equal(previews.at(-1).wardrobeTrial,undefined);
  assert.equal(previews.at(-1).garments?.top,undefined);
  await click('[data-wardrobe-item="gothic-04"]');
  assert.equal(previews.at(-1).garments?.top,undefined);
  await open('bottoms', 'Gothic skirts');
  await click('[data-wardrobe-item="gothic-skirt-04"]');
  assert.equal(previews.at(-1).garments.skirt,'gothic-skirt-04');
  assert.equal(previews.at(-1).wardrobeTrial.set,'gothic-04','changing skirts keeps the selected corset');
  await open('headwear');
  await click('[data-wardrobe-item="remove-bonnet-bow"]');
  assert.deepEqual(previews.at(-1).removedClothing,['bonnet-bow']);
  await click('[data-wardrobe-item="remove-hat"]');
  assert.deepEqual(previews.at(-1).removedClothing,['bonnet-bow','hat']);
  await click('[data-wardrobe-item="remove-hat"]');
  assert.deepEqual(previews.at(-1).removedClothing,['bonnet-bow'],'restoring the bonnet keeps the bow off');
  await click('[data-wardrobe-item="remove-bonnet-bow"]');
  assert.equal(previews.at(-1).removedClothing,undefined);
  await showTab('emotes');
  assert.equal(previews.at(-1).wardrobeTrial.set,'gothic-04','the try-on carries into Emotes');
  assert(await beforeClose.current());
  assert.equal(requests.length,0,'trying the vest does not send a profile save');
  await showTab('appearance');
  await open('corsets');
  await click('[data-wardrobe-item="gothic-04"]');
  await click('[aria-label="Clear Gothic corsets"]');
  assert.equal(previews.at(-1).wardrobeTrial,undefined);
  assert.equal(previews.at(-1).garments.skirt,'gothic-skirt-04','removing the corset keeps the separate skirt');
  assert.equal(previews.at(-1).garments.top,undefined);
  await open('outfits', 'Dresses');
  // Start a fresh, equippable look before fitting the individual corsets.
  await click('[data-wardrobe-item=dockwear]');
  await open('corsets');
  await click('[data-wardrobe-item=gothic-03]');
  assert.deepEqual(previews.at(-1).wardrobeTrial,{set:'gothic-03',shirt:'none',waist:'over'},'Ruffled starts in its reviewed over-skirt fit');
  await layer('Wide over skirt');
  assert.equal(previews.at(-1).wardrobeEase,2,'the fitting room can compare wider hems');
  await layer('Tucked into skirt');
  await click('[data-wardrobe-item=gothic-03]');
  assert.equal(previews.at(-1).wardrobeTrial.waist,'tucked','reselecting Ruffled preserves the active fit');
  await click('[data-wardrobe-item=gothic-02]');
  assert.deepEqual(previews.at(-1).wardrobeTrial,{set:'gothic-02',shirt:'none',waist:'tucked'},'Sweetheart tries the preferred tucked fit');
  await click('[data-wardrobe-item=gothic-05]');
  assert.deepEqual(previews.at(-1).wardrobeTrial,{set:'gothic-05',shirt:'none',waist:'tucked'},'High Collar tries the preferred tucked fit');
  assert.equal(document.querySelector('[aria-label="Shirt layer"]'),null);
  assert.equal(document.querySelector('[data-dressing-piece="shirt"]'),null);
  assert.equal(previews.at(-1).prop,'shop-bag');assert.equal(previews.at(-1).identity,'nonbinary');
  assert.equal(requests.length,0,'previewing fit choices never saves the profile');
  await click('.dressing-details [data-equip-outfit]');
  assert.equal(requests.length,1);
  assert.deepEqual(requests[0].character.wardrobeTrial,{set:'gothic-05',shirt:'none',waist:'tucked'});
  assert.equal(requests[0].character.wardrobe,undefined);
  assert.equal(requests[0].character.wardrobeEase,undefined);
  assert.equal(requests[0].character.removedClothing,undefined);
  await act(async()=>{client.receiveSocialResult({request_id:requests[0].request_id,ok:true,data:{character:requests[0].character}});await beforeClose.current();});
  assert.deepEqual(social.getState().view.profile.progression.character.wardrobeTrial,requests[0].character.wardrobeTrial);
  await act(async()=>{
    const {view}=social.getState();
    social.setState({view:{...view,profile:{...view.profile,progression:{
      ...view.profile.progression,character_outfits:{Village:DEFAULT_CHARACTER},
    }}}});
  });
  await open('saved');
  await click('[aria-label="Village"]');
  assert.equal(previews.at(-1).wardrobeTrial,undefined,'an unlayered saved look also previews');
  await act(async()=>{
    const button=document.querySelector('[aria-label="Clear saved outfit preview"]');
    assert(button);
    button.click();
  });
  assert.equal(previews.at(-1).wardrobeTrial.set,'gothic-05');
  assert(await beforeClose.current());
  assert.equal(requests.length,1,'opening and leaving a saved preview do not save an equipped character');
  await open('props');
  await click('[data-wardrobe-item=empty-hands]');
  assert.equal(previews.at(-1).prop, undefined);
  assert.equal(requests.length, 1);
  await click('[data-discard-item-preview]');
  assert.equal(previews.at(-1).prop, 'shop-bag');
  assert.equal(document.activeElement.dataset.wardrobeItem, 'empty-hands');
  await click('[data-wardrobe-item=empty-hands]');
  await click('[data-equip-item]');
  assert.equal(requests.at(-1).character.prop, undefined);
  async function confirmItem() {
    const request = requests.at(-1);
    await act(async () => { client.receiveSocialResult({request_id:request.request_id, ok:true, data:{character:request.character}}); await beforeClose.current(); });
  }
  await confirmItem();
  await click('[data-wardrobe-item=shop-bag]');
  assert.equal(camera.getState().selectedPiece, 'bag');
  await click('.dressing-details [data-wardrobe-back]');
  assert.equal(previews.at(-1).prop, undefined, 'Back abandons the bag preview');
  await click('.dressing-catalog [data-wardrobe-back]');
  assert.equal(document.activeElement.dataset.category, 'props');
  await click('.dressing-categories [data-wardrobe-back]');
  assert.equal(document.activeElement.dataset.apparelEntry, 'overwear');
  await open('tops');
  await click('[data-wardrobe-item=top-02]');
  while (!document.querySelector('[data-wardrobe-hairstyles]')) await back();
  await click('[data-wardrobe-hairstyles]');
  await click('[data-creator-option=hair-01]');
  assert.equal(previews.at(-1).appearance.hair, 'hair-01');
  assert.equal(camera.getState().camera, 'Hair');
  assert.equal(document.querySelector('[data-body-back]').getAttribute('aria-label'), 'Back to Hairstyle');
  await click('[data-discard-item-preview]');
  assert.equal(previews.at(-1).appearance.hair, 'natural');
  assert.equal(document.activeElement.dataset.creatorOption, 'hair-01');
  await click('[data-creator-option=hair-01]');
  assert.equal(document.querySelector('[data-hairstyle-portrait]').dataset.hairstylePortrait, 'hair-01');
  await back();
  assert.equal(previews.at(-1).appearance.hair, 'hair-01', 'the browsed cut stays visible in the list');
  assert.equal(document.querySelector('[data-equip-item]').textContent, 'Equip');
  assert.equal(document.querySelector('[data-discard-item-preview]').textContent, 'Discard');
  await click('[data-equip-item]');
  assert.equal(requests.at(-1).character.appearance.hair, 'hair-01');
  assert.notEqual(requests.at(-1).character.garments?.top, 'top-02', 'only the inspected style enters the save');
  assert.equal(previews.at(-1).garments.top, 'top-02', 'the apparel trial remains available');
  await confirmItem();
  await click('[data-body-back]');
  assert.ok(document.activeElement.hasAttribute('data-wardrobe-hairstyles'));
  await showTab('body');
  await click('[data-body-section=hairstyle]');
  await click('[data-creator-option=natural]');
  await back();
  assert.equal(previews.at(-1).appearance.hair, 'natural', 'Back to the gallery keeps the pending cut');
  await click('[data-discard-item-preview]');
  assert.equal(previews.at(-1).appearance.hair, 'hair-01', 'discarding from the gallery restores the equipped cut');
  assert.equal(requests.length, 3, 'discard and Back never enqueue a save');

 }finally{
  if(root)await act(async()=>root.unmount());await vite?.close();dom.window.close();
  for(const[k,d]of original){if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k];}
 }
});
