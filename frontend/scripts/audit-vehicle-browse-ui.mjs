import assert from 'node:assert/strict';
import {readFile, writeFile, mkdir, rm} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createServer} from 'vite';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {dirname, resolve} from 'node:path';
// Actual workshop DOM/style audit. The shared 3D garage is omitted deliberately.
// PLAYWRIGHT_MODULE_PATH/CHROMIUM_EXECUTABLE_PATH/CHROMIUM_ARGS_JSON follow audit-fleet-vehicle-preview.mjs.
const frontend=fileURLToPath(new URL('../',import.meta.url));
const option=name=>{const at=process.argv.indexOf(name);if(at>=0&&!process.argv[at+1])throw Error(name+' needs a value');return at<0?undefined:process.argv[at+1];};
const output=resolve(option('--images')||'/tmp/vehicle-browse-ui-views');
const reportPath=resolve(option('--output')||resolve(output,'layout.json'));
const viewport=option('--viewport'),selectedModel=option('--model');
if(viewport)assert(['desktop','phone','landscape'].includes(viewport));
if(selectedModel)assert(['brz','louisiana','hawaii-rescue'].includes(selectedModel));
const studio=process.argv.includes('--studio');
const cardsOnly=process.argv.includes('--cards-only');
const portraitFolder=option('--portraits'), releaseFile=option('--release');
assert(!releaseFile || portraitFolder, '--release needs --portraits');
// Exercise the real private route without copying any portrait to public/.
// The optional directory stores exact, release-pinned <selection-id>.webp files.
const portraits = new Map();
let release;
if(portraitFolder){
 const {readRelease,stagingRelease}=await import('./staging-release.mjs');
 release=releaseFile?readRelease(releaseFile):stagingRelease(process.env.AVENSKY_PREBUILT_ASSETS);
 for(const [path,pin] of Object.entries(release.assets)){
  const match=path.match(/^\/textures\/vehicles\/portraits\/([a-z0-9-]+\.webp)$/);
  if(!match)continue;
  const bytes=await readFile(resolve(portraitFolder,match[1]));
  assert.equal(bytes.length,pin.size,path);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),pin.sha256,path);
  portraits.set('/__staging-assets/'+release.id+path,bytes);
 }
 assert(portraits.size,'No individual factory portraits in the staging release');
}
assert(!(cardsOnly && studio), 'Run the card sweep separately from --studio');
const {chromium}=process.env.PLAYWRIGHT_PATH ? createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH) : createRequire(process.env.PLAYWRIGHT_MODULE_PATH||import.meta.url)('playwright');
let vite,browser,createdFixture=false;
try {
const fixture=resolve(frontend,'tests/fixtures/vehicle-browse-ui-audit.html');
await writeFile(fixture,`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Vehicle browser UI layout fixture</title><main id="root"></main><script type="module">
import {createElement} from 'react';
import {createRoot} from 'react-dom/client';
import '/src/index.css';
import {flushSync} from 'react-dom';
import {grSupraInstalled,a91Id} from '/src/vehicles/grSupraInstalled.ts';
window.expectedPortrait=id=>grSupraInstalled&&id==='supra'?a91Id:id;
import {VehiclePicture} from '/src/game/heroes/VehicleLayers.tsx';
import {HeroWorkshop} from '/src/game/heroes/HeroWorkshop.tsx';
import {entries,initialCatalogPosition} from '/src/game/heroes/workshopCatalog.ts';
import {workshopResults} from '/src/game/heroes/workshopGroups.ts';
import {useVehicleStudioStore} from '/src/game/heroes/vehicleStudioStore.ts';
import {useUIStore} from '/src/store/menus/uiStore.ts';
import {useSocialStore} from '/src/store/social/socialStore.ts';
import {useHeroLoadouts} from '/src/vehicles/cosmetics/heroLoadouts.ts';
import {usePreferencesStore} from '/src/store/preferences/preferencesStore.ts';
import {useAppTheme} from '/src/theme/useAppTheme.ts';
const home={id:33,map:'binational_practice',mode:null,listed:true,locked:false,regional_garage_fleet:true};
useSocialStore.setState({view:{full_garage:true,regional_world_id:home.id,main_world_id:home.id,worlds:[home],
 profile:{id:'browse-fixture',name:'Driver',progression:{default_hero:'brz',hero_loadouts:{}}}}});
// The top-level grid groups siblings. Exercise every underlying build too.
window.checkFactoryBuilds=async releaseId=>{
 const host=document.createElement('div');
 host.hidden=true;
 document.body.append(host);
 const root=createRoot(host), ids=[];
 try{
  for(let i=0;i<entries.length;i+=10){
   const batch=entries.slice(i,i+10);
   flushSync(()=>root.render(batch.map(item=>createElement(VehiclePicture,{key:item.id,item,appearance:null}))));
   const images=host.querySelectorAll('img');
   if(images.length!==batch.length || host.querySelector('svg'))throw Error('Missing build image at '+i);
   await Promise.all(batch.map(async ({id},index)=>{
    const image=images[index];
    await image.decode();
    if(image.dataset.rosterPortrait!==id || image.naturalWidth!==512 || image.naturalHeight!==300 ||
       new URL(image.currentSrc).pathname!=='/__staging-assets/'+releaseId+'/textures/vehicles/portraits/'+window.expectedPortrait(id)+'.webp')
      throw Error('Incorrect variant portrait '+id);
   }));
   ids.push(...batch.map(item=>item.id));
  }
  return ids;
 }finally{root.unmount();host.remove()}
};
window.fixtureIds=()=>workshopResults(entries,'all',initialCatalogPosition('brz'),'brz').results.map(item=>item.id);
useHeroLoadouts.getState().adopt('browse-fixture','brz');
usePreferencesStore.setState({menuHeaderStyle:'angled',inputDevice:navigator.maxTouchPoints?'touch':'controller'});
useUIStore.getState().setScreen('heroes','vehicle');
window.openHeroes=()=>useUIStore.getState().setScreen('heroes');
window.fixturePanels=enabled=>useVehicleStudioStore.getState().setAvailable(enabled?'brz':null,enabled?['door-left','door-right','hood','trunk']:[]);
window.__retryLoads=0;globalThis.__loadCharacterControls=()=>{window.__retryLoads++;return window.__retryLoads===1?Promise.reject(Error('UI fixture import failed')):Promise.resolve({CharacterPage:()=>createElement('section',{'data-retry-recovered':true},'Recovered character controls')});};
function Fixture(){useAppTheme();return createElement(HeroWorkshop);}
createRoot(document.getElementById('root')).render(createElement(Fixture));
</script>`,{flag:'wx'});createdFixture=true;
vite=await createServer({root:frontend,
 define:release?{__STAGING_ASSET_RELEASE__:JSON.stringify({id:release.id,paths:Object.fromEntries(Object.keys(release.assets).map(url=>[url,true]))})}:{},
 plugins:[{name:'fixture-character-import-error',enforce:'pre',transform(source,id){if(id.endsWith('/game/heroes/HeroWorkshop.tsx'))return source.replace('import("../characters/CharacterPage")','globalThis.__loadCharacterControls()');}}],appType:'mpa',logLevel:'error',cacheDir:'node_modules/.vite-vehicle-browse-ui-audit',optimizeDeps:{entries:['tests/fixtures/vehicle-browse-ui-audit.html']},server:{host:'127.0.0.1',port:0,hmr:false,ws:false,watch:null}});
 await vite.listen();await mkdir(output,{recursive:true});
 browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.CHROMIUM_EXECUTABLE_PATH}:{}),args:JSON.parse(process.env.CHROMIUM_ARGS_JSON||'[]')});
 const failures=[],models=[],views=[];
 const sizes=[['desktop',1440,900,false],['phone',390,844,true],['landscape',844,390,true]];
 if(studio)sizes.push(['small-phone',320,568,true],['compact-landscape',568,320,true],['tablet',1024,600,true]);
 for(const[name,width,height,mobile]of sizes){
  if(viewport&&viewport!==name)continue;
  console.log('Opening '+name);
  const page=await browser.newPage({viewport:{width,height},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1});
  if(release)await page.route('**/__staging-assets/**/textures/vehicles/portraits/*.webp',route=>{
   const body=portraits.get(new URL(route.request().url()).pathname);
   return body ? route.fulfill({body,contentType:'image/webp'}) : route.abort();
  });
  page.on('pageerror',error=>failures.push(error.message));
  page.on('request',request=>{if(/\.glb(?:$|\?)/.test(request.url()))models.push(request.url());});
  await page.goto(vite.resolvedUrls.local[0]+'tests/fixtures/vehicle-browse-ui-audit.html',{waitUntil:'domcontentloaded',timeout:120000});
  await page.locator('[data-vehicle-picker]').waitFor({timeout:120000});
  const footer='.hero-workshop-actions';
  const commands='.menu-frame-header .menu-header-actions';
  if(studio){
   await page.locator('[data-vehicle-reference=brz] img').evaluate(image=>image.decode());
   await page.screenshot({path:output+'/'+name+'-catalog.png'});
  }
  assert.equal(await page.locator('[data-open-vehicle-actions],.fleet-inspect,[data-vehicle-inspect],[data-open-character]').count(),0);
  await page.locator(commands+' [data-vehicle-drive]:enabled').waitFor();
  assert.equal(await page.locator(commands+' [data-project-vehicle]').count(),1);
  assert.equal(await page.locator(commands+' :is(button,[role=button]):not([data-project-vehicle],[data-vehicle-drive])').count(),0);
  await page.locator(footer+' [data-vehicle-favorite]').waitFor();
  const shortcuts=await page.evaluate(({commands,footer})=>{
   const bounds=node=>node.getBoundingClientRect();
   const box=node=>{
    const r=bounds(node),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
    return {x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height,
     reachable:node.matches(':disabled')||node.contains(hit),key:node.querySelector('[data-controller-key]')?.dataset.controllerKey};
   };
   const buttons=selector=>[...document.querySelectorAll(selector)].map(box);
   return {
    device:document.querySelector('.alpha-selection-footer').dataset.inputDevice,
    tab:box(document.querySelector('.hero-pick-tabs [aria-selected=true]')),
    strip:bounds(document.querySelector('.tabbed-angled-scroll')).toJSON(),
    world:buttons(commands+' :is([data-vehicle-drive],[data-project-vehicle])'),
    direct:buttons(footer+' :is([data-vehicle-customize],.hero-main-hold,[data-vehicle-favorite])'),
   };
  },{commands,footer});
  views.push({name,section:'shortcuts',...shortcuts});
  const context=name+' vehicle shortcuts '+JSON.stringify(shortcuts);
  assert.equal(shortcuts.device,mobile?'touch':'controller',context);
  assert.equal(shortcuts.direct.length,3,context);
  assert.equal(shortcuts.world.length,2,context);
  assert(shortcuts.tab.reachable,context);
  const overlap=(a,b)=>a.x<b.right-1 && b.x<a.right-1 && a.y<b.bottom-1 && b.y<a.bottom-1;
  assert(shortcuts.world.every(command=>!overlap(shortcuts.strip,command)),context);
  for(const group of [shortcuts.direct,shortcuts.world]){
   assert(group.every((b,i)=>b.reachable && b.x>=-1 && b.right<=width+1 && b.y>=-1 && b.bottom<=height+1 &&
    b.width>0 && b.height>0 && (!mobile || b.width>=44 && b.height>=44) &&
    !group.slice(i+1).some(other=>overlap(b,other))),context);
  }
  if(!mobile)assert.deepEqual(shortcuts.direct.map(b=>b.key).sort(),['A','X','Y'],context);
  if(studio){
   const press=selector=>mobile?page.locator(selector).tap():page.locator(selector).click();
   const selected='[data-hero="brz"][aria-pressed=true]';
   const zoom='[data-vehicle-picker] .hero-preview-zoom--vertical[data-vehicle-zone=zoom]';
   const checkZoom=async section=>{
    const rail=page.locator(zoom);
    await rail.waitFor();
    await page.screenshot({path:output+'/'+name+'-'+section+'.png'});
    const layout=await rail.evaluate(element=>{
     const box=node=>node.getBoundingClientRect();
     const rect=box(element), preview=box(element.closest('.hero-picker-preview'));
     const obstacles=document.querySelectorAll('.vehicle-browser,.hero-workshop-actions,.menu-header-actions,.vehicle-identity,.vehicle-stage');
     const overlaps=[...obstacles].filter(node=>{
      const other=box(node);
      return rect.left<other.right && rect.right>other.left && rect.top<other.bottom && rect.bottom>other.top;
     }).map(node=>node.className);
     return {rail:rect.toJSON(), preview:preview.toJSON(), controls:[...element.children].map(node=>box(node).toJSON()),
      overlaps, scrollWidth:document.documentElement.scrollWidth};
    });
    views.push({name,section,...layout});
    const {rail:r,preview:p,controls}=layout;
    const context=name+' '+section+' '+JSON.stringify(layout);
    assert(r.left>=Math.max(0,p.left)-1 && r.right<=Math.min(width,p.right)+1 &&
      r.top>=Math.max(0,p.top)-1 && r.bottom<=Math.min(height,p.bottom)+1,context);
    assert(controls.length===5 && controls.every((c,i)=>c.width>=44 && c.height>=44 &&
      c.left>=r.left-1 && c.right<=r.right+1 && c.bottom<=r.bottom+1 && c.top>=(i?controls[i-1].bottom:r.top)-1),context);
    assert(!layout.overlaps.length && layout.scrollWidth<=width,context);
   };
   await page.locator(selected).waitFor();
   assert.equal(await page.locator('[data-vehicle-customize]').count(),1);
   assert.equal(await page.locator('.vehicle-browser select').count(),0);
   // Stand in for the renderer's ready signal. This fixture never downloads a model.
   await page.evaluate(()=>window.fixturePanels(true));
   await press(zoom+' [aria-label="Zoom vehicle in"]');
   await page.locator(zoom+' input[aria-orientation=vertical][aria-valuetext="115%"]').waitFor();
   await checkZoom('zoom');
   const cards=await page.locator('.vehicle-strip .hero-roster-grid').evaluate(grid=>{
    const bounds=grid.getBoundingClientRect();
    return [...grid.querySelectorAll('[data-grid-item]')].map(card=>{
     const rect=card.getBoundingClientRect(),label=card.querySelector('.vehicle-choice-name').getBoundingClientRect();
     return {height:rect.height,top:rect.top-bounds.top,bottom:bounds.bottom-label.bottom};
    });
   });
   assert(cards.length && cards.every(c=>c.height>=44 && c.top>=-1 && c.bottom>=-1),
    name+' catalog fits every card and label '+JSON.stringify(cards));
   await press(zoom+' [aria-label="Reset vehicle zoom"]');
   await page.locator(zoom+' input[aria-valuetext="100%"]').waitFor();
   const favorite=footer+' [data-vehicle-favorite]';
   await press(favorite);
   await page.locator(favorite+'[aria-pressed=true]').waitFor();
   await press(favorite);
   await page.locator(favorite+'[aria-pressed=false]').waitFor();
   const eye=zoom+' .garage-hide-toggle';
   await press(eye);
   await page.locator(eye+'[aria-pressed=true]').waitFor();
   assert.equal(await page.locator('.vehicle-browser').isVisible(),false);
   const restore=await page.locator(eye).boundingBox();
   assert(restore && restore.width>=44 && restore.height>=44 &&
    restore.y>=0 && restore.y<=16 && restore.x>=width-restore.width-16 && restore.x+restore.width<=width,
    name+' Show interface must clear the centered car '+JSON.stringify(restore));
   await page.screenshot({path:output+'/'+name+'-hidden.png'});
   if(mobile)await press(eye);
   else await page.keyboard.press('Escape');
   await page.locator(eye+'[aria-pressed=false]').waitFor();
   await page.locator(selected).waitFor();
   await press('[data-open-filters]');
   await page.locator('[data-layer-back]').waitFor();
   assert.equal(await page.locator('[data-grid-item],.vehicle-browser select,[data-vehicle-customize],[data-vehicle-favorite]').count(),0);
   await checkZoom('filters');
   await press('[data-filter-mode=Class]');
   await page.locator('[data-layer-option]').first().waitFor();
   await press('[data-layer-back]');
   await page.locator('[data-filter-mode=Class]').waitFor();
   const swap='[aria-label="Swap vehicle and catalog"]';
   if(width>height){
    await press(swap);
    await page.locator('[data-vehicle-picker][data-catalog-first]').waitFor();
    await checkZoom('catalog-left');
    await press(swap);
   }
   await press('[data-layer-back]');
   await page.locator(selected).waitFor();
   await page.evaluate(()=>window.fixturePanels(false));
   await page.locator('[data-vehicle-reference=brz]').waitFor();
   const checkHeader=async section=>{
    const bounds=await page.evaluate(()=>{
     const box=selector=>document.querySelector(selector).getBoundingClientRect();
     const readout=document.querySelector('.vehicle-look')??document.querySelector('.vehicle-studio-main');
     const panel=box('.vehicle-studio-inspector');
     const first=box('#vehicle-studio-tab-paint'),label=box('#vehicle-studio-tab-paint .scene-header-tab-label');
     return {
      tabInset:label.left-first.left-box('#vehicle-studio-tab-paint .angled-header-edge').width/2,
      header:Math.max(box('.menu-frame-header').bottom,box('[data-header-back]').bottom),
      backdrop:readout.getBoundingClientRect().top+parseFloat(getComputedStyle(readout,'::before').top),
      panel:panel.top, inset:box('.vehicle-studio-panel-heading h2').left-panel.left,
      width:document.documentElement.scrollWidth
     };
    });
    views.push({name,section,...bounds});
    await page.screenshot({path:output+'/'+name+'-'+section+'.png'});
    const context=name+' '+section+' '+JSON.stringify(bounds);
    assert(Math.min(bounds.backdrop,bounds.panel)>=bounds.header-1,context);
    assert(bounds.inset>=4 && bounds.tabInset>=3 && bounds.width<=width,context);
    assert.equal(await page.locator('.menu-frame-header .menu-header-actions').count(),0);
   };
   if(mobile)await press('[data-vehicle-customize]');
   else {
    await page.locator('.hero-pick-tabs [aria-selected=true]').focus();
    await page.evaluate(()=>window.dispatchEvent(new CustomEvent('avenlab:panel-action',{detail:'activate'})));
   }
   await page.locator('[data-look=wraps]').waitFor();
   await checkHeader('appearance');
   await page.locator('[data-look=wraps]').scrollIntoViewIfNeeded();
   await page.screenshot({path:output+'/'+name+'-tiles.png'});
   await press('[data-look=wraps]');
   const checkTiles=async (selector,section)=>{
    const tiles=page.locator(selector);
    await tiles.first().waitFor();
    assert.equal(await page.locator('.look-menu select').count(),0,section+' has no dropdown');
    const sizes=await tiles.evaluateAll(items=>items.map(item=>{
      const box=item.getBoundingClientRect();
      return {width:box.width,height:box.height,fits:box.left>=0 && box.right<=innerWidth+1};
    }));
    assert(sizes.every(t=>t.width>=44 && t.height>=44 && t.fits),name+' '+section+' '+JSON.stringify(sizes));
    // Decode the actual tile artwork before capturing, including CSS sprite sheets.
    await tiles.evaluateAll(async items=>{
     const sources=new Set();
     for(const item of items){
      for(const img of item.querySelectorAll('img')) sources.add(img.src);
      const art=item.querySelector('i.look-art');
      if(art){
       const background=getComputedStyle(art).backgroundImage;
       if(background.startsWith('url("')) sources.add(background.slice(5,-2));
      }
     }
     await Promise.all([...sources].map(src=>{const img=new Image();img.src=src;return img.decode();}));
     await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    });
    await page.screenshot({path:output+'/'+name+'-'+section+'.png'});
   };
   await checkTiles('[data-collection]','collections');
   assert.equal(await page.locator('[data-collection]').count(),3);
   await press('[data-collection="Midnight Ink"]');
   await checkTiles('button[data-wrap]','designs');
   await press('[data-wrap="catrina-de-oro"]');
   await page.locator('[data-crop=circle]').waitFor();
   await press('[data-look-back]');
   assert.equal(await page.locator('[data-collection="Midnight Ink"]').evaluate(el=>el===document.activeElement),true);
   await press('[data-look-back]');
   await press('[data-look=color]');
   await checkTiles('.paint-categories [data-look]','paint');
   await press('[data-look=custom]');
   await checkTiles('.paint-grid .paint-chip','swatches');
   await press('[data-look-back]');
   await press('[data-look=stripes]');
   await page.locator('[aria-label="Stripe pattern"]').waitFor();
   await checkTiles('[data-stripe]','stripes');
   await press('[data-look-back]');
   await page.locator('[data-look=finish]').waitFor();
   await press('[data-look-back]');
   const checkKitCards=async (selector,section)=>{
    const choices=page.locator(selector);
    await choices.first().waitFor();
    const count=await choices.count();
    assert.equal(await choices.and(page.getByRole('button',{name:/\S/})).count(),count,name+' '+section+' named buttons');
    assert.equal(await page.locator('[data-editor=kits] .look-options :is(select,table,ul,ol):visible').count(),0,
      name+' '+section+' keeps the chooser image-first');
    const cards=await choices.evaluateAll(async items=>Promise.all(items.map(async item=>{
     const grid=item.closest('.kit-grid'), panel=item.closest('.vehicle-studio-panel-content');
     const art=item.querySelector('.vehicle-choice-art :is(svg,img)'),label=item.querySelector('.vehicle-choice-name');
     if(art instanceof HTMLImageElement)await art.decode();
     const box=item.getBoundingClientRect(),image=art?.getBoundingClientRect(),bounds=panel.getBoundingClientRect();
     return {label:label?.innerText.trim(),width:box.width,height:box.height,
      card:item.matches('.hero-portrait-card.vehicle-choice.kit-card') && grid && getComputedStyle(grid).gridTemplateColumns.split(' ').length===2,
      visible:art?.checkVisibility({opacityProperty:true,visibilityProperty:true}) && image.width>=20 && image.height>=20 && label?.checkVisibility(),
      fits:box.left>=Math.max(0,bounds.left)-1 && box.right<=Math.min(innerWidth,bounds.right)+1 &&
        grid?.scrollWidth<=grid?.clientWidth+1 && panel.scrollWidth<=panel.clientWidth+1 && document.documentElement.scrollWidth<=innerWidth+1};
    })));
    views.push({name,section,cards});
    assert(cards.every(c=>c.card && c.label && c.visible && c.fits && c.width>=44 && c.height>=44),
      name+' '+section+' '+JSON.stringify(cards));
    await page.screenshot({path:output+'/'+name+'-'+section+'.png'});
   };
   await press('[data-look=kits]');
   const trail='[data-kit-layer=trail]';
   await page.locator(trail).scrollIntoViewIfNeeded();
   assert.equal(await page.locator('[data-trail-kit]:visible').count(),0);
   await checkKitCards('[data-kit-layer]','body-kits');
   await press(trail);
   await page.locator('[data-trail-kit=rally]').scrollIntoViewIfNeeded();
   assert.equal(await page.locator('[data-kit-layer]:visible').count(),0);
   assert.deepEqual(await page.locator('[data-trail-kit]').evaluateAll(items=>items.map(i=>i.dataset.trailKit).sort()),
     ['baja','factory','rally']);
   await checkKitCards('[data-trail-kit]','off-road');
   await press('[data-look-back]');
   assert(await page.locator(trail).evaluate(el=>el===document.activeElement),name+' returns focus to off-road equipment');
   await press('[data-look-back]');
   assert(await page.locator('[data-look=kits]').evaluate(el=>el===document.activeElement),name+' returns focus to Body kits');
   await press('[data-look=interior]');
   const checkCabin=async section=>{
    const stats=await page.locator('.brz-cabin').evaluate(cabin=>{
     const panel=cabin.closest('.vehicle-studio-panel-content');
     const controls=[...cabin.querySelectorAll('[role=button],input')];
     const undersized=controls.filter(el=>{
      const r=el.getBoundingClientRect();
      return r.width<44 || r.height<44;
     }).map(el=>el.getAttribute('aria-label')||el.textContent);
     const clipped=[...cabin.querySelectorAll('[data-cabin-part]')].filter(card=>{
      const art=card.querySelector('.vehicle-choice-art svg'), label=card.querySelector('.vehicle-choice-name');
      return !art?.checkVisibility() || art.getBoundingClientRect().height<20 ||
        label.scrollWidth>label.clientWidth+1 || card.scrollHeight>card.clientHeight+1;
     }).map(el=>el.dataset.cabinPart);
     return {width:panel.clientWidth,height:panel.clientHeight,content:panel.scrollHeight,
       fits:panel.scrollWidth<=panel.clientWidth+1 && panel.scrollHeight<=panel.clientHeight+1,
       undersized,clipped};
    });
    views.push({name,section,...stats});
    await page.screenshot({path:output+'/'+name+'-'+section+'.png'});
    console.log(name,section,JSON.stringify(stats));
   };
   assert.equal(await page.locator('[data-cabin-part]').count(),11);
   await checkCabin('interior');
   const trim='[data-cabin-part=steering-trim]';
   await press(trim);
   await press('[data-cabin-shade=Cognac]');
   await checkCabin('interior-colors');
   await press('[data-look-back]');
   assert(await page.locator(trim).evaluate(el=>el===document.activeElement && el.hasAttribute('data-preview')),name+' returns to the previewed trim');
   await checkCabin('interior-preview');
   await press('[data-cabin-discard]');
   assert.equal(await page.locator('[data-cabin-part][data-preview]').count(),0);
   await press('[data-look-back]');
   assert(await page.locator('[data-look=interior]').evaluate(el=>el===document.activeElement),name+' returns focus to Interior');
   await page.evaluate(()=>window.fixturePanels(true));
   await press('[data-look=panels]');
   await press('[data-bodywork=hood]');
   await page.locator('[data-bodywork=hood][aria-pressed=true]').waitFor();
   await checkTiles('[data-bodywork]','bodywork');
   if(height>width){
    const zoom=await page.locator('.vehicle-studio .hero-preview-zoom--vertical').boundingBox();
    const panel=await page.locator('.vehicle-studio-inspector').boundingBox();
    assert(zoom.y+zoom.height<=panel.y+1,name+' zoom stays above the appearance panel');
   }
   await press('[data-bodywork=hood]');
   await page.locator('[data-bodywork=hood][aria-pressed=false]').waitFor();
   await page.evaluate(()=>window.fixturePanels(false));
   await press('#vehicle-studio-tab-performance');
   await page.locator('[data-upgrades-open=engine]').waitFor();
   await checkHeader('performance');
   await press('[data-upgrades-open=suspension]');
   await page.locator('[data-gear-layer=tires]').scrollIntoViewIfNeeded();
   await checkKitCards('[data-gear-layer]','running-gear');
   await press('[data-gear-layer=tires]');
   await checkKitCards('[data-compound]','compounds');
   await press('[data-compound=mud]');
   await page.locator('[data-compound=mud][aria-pressed=true]').waitFor();
   await press('[data-gear-back]');
   assert(await page.locator('[data-gear-layer=tires]').evaluate(el=>el===document.activeElement),name+' restores compound focus');
   await press('[data-gear-layer=ride]');
   await checkKitCards('[data-ride-preset]','spring-presets');
   await press('[data-ride-preset=Rally]');
   await page.locator('[data-ride-preset=Rally][aria-pressed=true]').waitFor();
   await press('[data-gear-back]');
   await press('[data-gear-layer=contact]');
   await press('.running-gear button[aria-label="Decrease pressure"]');
   assert.equal(await page.locator('.running-gear output[aria-label="Pressure"]').innerText(),'90%');
   await press('[data-gear-back]');
   await press('[data-gear-layer=tires]');
   await page.locator('[data-compound=mud][aria-pressed=true]').waitFor();
   await press('[data-gear-back]');
   await press('[data-upgrades-back]');
   await press('[data-upgrades-open=engine]');
   await page.locator('[data-nitrous-open]').scrollIntoViewIfNeeded();
   await page.screenshot({path:output+'/'+name+'-engine.png'});
   await press('[data-nitrous-open]');
   await page.locator('[data-trunk-prop=blue-bottle]').waitFor();
   await page.screenshot({path:output+'/'+name+'-nitrous.png'});
   const preview=await page.locator('.vehicle-studio-preview-area').boundingBox();
   const inspector=await page.locator('.vehicle-studio-inspector').boundingBox();
   assert(preview.x+preview.width<=inspector.x+1,name+' keeps the preview clear of the open nitrous list');
   await page.close();
   continue;
  }
  // Page through the current grouped catalog, including any installed trials.
  const expected=await page.evaluate(()=>window.fixtureIds());
  const strip=await page.evaluate(async releaseId=>{
   const ids=[];
   let pages=0, maximum=0, images=0;
   const query=selector=>document.querySelector(selector);
   const frame=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
   const id=card=>card.dataset.hero||card.dataset.fleetCraft||card.dataset.fleetReference;
   const first=id(query('[data-grid-item]'));
   do {
    const grid=query('.vehicle-strip .hero-roster-grid');
    const cards=[...grid.querySelectorAll('[data-grid-item]')];
    if(!cards.length || cards.length>6 || grid.scrollWidth>grid.clientWidth+1 || ++pages>window.fixtureIds().length)throw Error("Invalid portrait strip");
    maximum=Math.max(maximum,cards.length);
    for(const card of cards){
     ids.push(id(card));
     const image=card.querySelector('img[data-roster-portrait]');
     if(!image || image.dataset.rosterPortrait!==id(card))throw Error('Missing or incorrect portrait '+id(card));
     await image.decode();
     const source=new URL(image.currentSrc).pathname;
     const privatePath='/__staging-assets/'+releaseId+'/textures/vehicles/portraits/'+window.expectedPortrait(id(card))+'.webp';
     if(releaseId && (source!==privatePath || image.naturalWidth!==512 || image.naturalHeight!==300))
       throw Error('Incorrect released portrait '+id(card));
     if(image.clientHeight<20 || !image.naturalWidth || !image.naturalHeight || image.style.width.endsWith('%'))
       throw Error('Invalid portrait frame '+id(card));
     images++;
    }
    const next=query('[aria-label="Next vehicles"]');
    if(!next)break;
    next.click();
    await frame();
   }while(id(query('[data-grid-item]'))!==first);
   return {pages, maximum, total:ids.length, unique:new Set(ids).size, images, release:releaseId, ids};
  },release?.id ?? null);
  assert.deepEqual(strip.ids.slice().sort(),expected.sort(),name+' all selectable IDs have a portrait');
  assert.equal(strip.unique,strip.total,name+' each vehicle appears once');
  assert([2,4,6].includes(strip.maximum),name+' catalog pages use whole rows');
  if(release) {
   strip.builds=await page.evaluate(id=>window.checkFactoryBuilds(id),release.id);
   assert.equal(new Set(strip.builds).size,strip.builds.length,name+' distinct selections');
  }
  views.push({name,strip});
  if(cardsOnly){
   await page.close();
   continue;
  }
  for(const model of ['brz','louisiana','hawaii-rescue']){
   if(selectedModel&&selectedModel!==model)continue;
   if(model!=='brz'){
    await page.locator('#hero-workshop-role-tab-sea').click();
    await page.locator('[data-hero-filter=sea]').waitFor();
   }
   const choice=page.locator('[data-hero="'+model+'"]');
   const more=page.locator('[aria-label="Next vehicles"]');
   for(let i=0;i<strip.pages && !await choice.count() && await more.count();i++)await more.click();
   assert.equal(await choice.count(),1,name+' can browse to '+model);
   if(await choice.getAttribute('aria-pressed')!=='true')await choice.click();
   // A belongs to pagination while an arrow has focus. Return it to the car.
   await choice.focus();
   await page.locator('[data-vehicle-customize]').waitFor();
   await page.locator('[data-vehicle-reference="'+model+'"]').waitFor();
   await page.locator('[data-vehicle-reference] img').evaluate(async image=>{await image.decode();});
   const bounds=await page.evaluate(()=>{
    const rect=selector=>{const element=document.querySelector(selector);if(!element)throw Error('Missing '+selector);const r=element.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom};};
    const footer=document.querySelector('.alpha-selection-footer')?.offsetHeight ? rect('.alpha-selection-footer') : {y:innerHeight};
    return {stage:rect('.hero-picker-preview'),image:rect('.vehicle-reference-preview img'),caption:rect('.vehicle-reference-preview figcaption'),roster:rect('.hero-workshop-picker>.hero-roster'),footer,customize:rect('[data-vehicle-customize]'),hide:rect('.garage-hide-toggle'),scrollWidth:document.documentElement.scrollWidth,viewportWidth:innerWidth,viewportHeight:innerHeight};
   });
   await writeFile(resolve(output,name+'-'+model+'-bounds.json'),JSON.stringify(bounds,null,2)+'\n');
   await page.screenshot({path:output+'/'+name+'-'+model+'.png'});
   assert(bounds.image.width>100&&bounds.image.height>40,name+' image is visible');
   assert(bounds.caption.y>=bounds.stage.y&&bounds.caption.bottom<=bounds.stage.bottom&&bounds.caption.x>=bounds.stage.x&&bounds.caption.right<=bounds.stage.right,name+' caption fits stage');
   const hideOverlapsCaption=bounds.hide.x<bounds.caption.right&&bounds.hide.right>bounds.caption.x&&bounds.hide.y<bounds.caption.bottom&&bounds.hide.bottom>bounds.caption.y;
   assert(!hideOverlapsCaption,name+' Hide Interface does not cover the caption');
   assert(bounds.caption.bottom<=bounds.footer.y,name+' caption does not cover footer');
   assert(bounds.scrollWidth<=bounds.viewportWidth,name+' has no horizontal overflow');
   if(mobile)assert(bounds.customize.height>=44,name+' Customize is touch-sized');
   views.push({name,model,...bounds});
   await page.locator('[data-vehicle-customize]').click();
   await page.locator('.vehicle-studio-preview-area [data-vehicle-reference]').waitFor();
   const inspection=await page.evaluate(()=>{
    const rect=selector=>{const r=document.querySelector(selector).getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom};};
    const footer=document.querySelector('.alpha-selection-footer')?.offsetHeight ? rect('.alpha-selection-footer') : {y:innerHeight};
    return {stage:rect('.vehicle-studio-preview-area'),image:rect('.vehicle-reference-preview img'),caption:rect('.vehicle-reference-preview figcaption'),inspector:rect('.vehicle-studio-inspector'),footer};
   });
   assert(inspection.image.width>100&&inspection.image.height>40,name+' pending inspection image is visible');
   assert(inspection.caption.y>=inspection.stage.y&&inspection.caption.bottom<=inspection.stage.bottom&&inspection.caption.x>=inspection.stage.x&&inspection.caption.right<=inspection.stage.right,name+' pending inspection caption fits stage');
   assert(inspection.caption.bottom<=inspection.footer.y,name+' pending inspection caption avoids footer');
   await page.screenshot({path:output+'/'+name+'-'+model+'-customize.png'});
   views.push({name,model,inspection});
   await page.locator('[data-header-back]').click();
   await page.locator('[data-vehicle-picker]').waitFor();
  }
  await page.evaluate(()=>window.openHeroes());
  await page.locator('[data-open-character]').click();
  const retryButton=page.locator('[data-retry-character]');
  await retryButton.waitFor();
  const retryBounds=await retryButton.evaluate(button=>{
    const rect=button.getBoundingClientRect(), hit=document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2);
    return {width:rect.width,height:rect.height,pointerEvents:getComputedStyle(button).pointerEvents,hit:hit===button||button.contains(hit)};
  });
  assert(retryBounds.width>=44&&retryBounds.height>=44&&retryBounds.hit,name+' Retry has a 44px hittable surface');
  await page.screenshot({path:output+'/'+name+'-retry.png'});
  await retryButton.click();
  await page.locator('[data-retry-recovered]').waitFor();
  assert.equal(await page.evaluate(()=>window.__retryLoads),2);
  views.push({name,retry:retryBounds});
  await page.close();
 }
 const cabinViews=views.filter(view=>view.section?.startsWith('interior'));
 for(const {name,section,fits,undersized,clipped} of cabinViews){
  assert(fits && !undersized.length && !clipped.length,name+' '+section+' must fit with 44px targets and visible part art');
 }
 assert.deepEqual(failures,[]);assert.deepEqual(models,[],'static chooser must not request a full model');
 const sources=['src/game/heroes/VehicleBrowser.tsx','src/game/heroes/workshopGroups.ts','src/game/heroes/workshopCatalog.ts','src/game/heroes/HeroWorkshop.tsx','src/game/heroes/VehicleStudio.tsx','src/game/heroes/VehicleAppearance.tsx','src/theme/vehicleStudio.css','src/game/heroes/heroWorkshop.css','src/game/characters/characterTabs.ts','src/game/preview/vehicleBrowsePreviewStore.ts'];
 sources.push('src/game/heroes/BrzCabinColors.tsx','src/game/heroes/BrzCabinProfile.tsx','src/game/heroes/brzCabinColors.css','src/game/heroes/vehicleStudioStore.ts');
 sources.push('src/vehicles/grSupraInstalled.ts','src/game/preview/RosterPortrait.tsx','src/game/preview/vehiclePortraitFrame.ts','src/game/alpha/HeroPortrait.tsx','src/game/heroes/FleetProfile.tsx','src/game/heroes/VehicleActions.tsx','src/game/heroes/HoldMainButton.tsx','src/game/heroes/VehicleLayers.tsx','src/game/heroes/vehicleMenuFlow.ts','src/game/heroes/vehicleFilters.css',
  'src/game/preview/PreviewZoom.tsx','src/game/preview/PreviewZoomSlider.tsx','src/game/preview/previewZoomSlider.css');
 const sourceSha256=Object.fromEntries(await Promise.all(sources.map(async path=>[path,createHash('sha256').update(await readFile(resolve(frontend,path))).digest('hex')])));
 const report={cardsOnly,head:execFileSync('git',['rev-parse','HEAD'],{cwd:frontend,encoding:'utf8'}).trim(),node:process.version,browser:browser.version(),harnessSha256:createHash('sha256').update(await readFile(fileURLToPath(import.meta.url))).digest('hex'),sourceSha256,fixture:'Real HeroWorkshop UI and styles; shared 3D garage omitted. Character loading is simulated. No device/GPU timing claims.',views,failures,modelRequests:models};
 await mkdir(dirname(reportPath),{recursive:true});
 await writeFile(reportPath,JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({browser:browser.version(),views:views.length,failures,modelRequests:models,output}));
}finally{await browser?.close();await vite?.close();if(createdFixture)await rm(resolve(frontend,'tests/fixtures/vehicle-browse-ui-audit.html'),{force:true});}
