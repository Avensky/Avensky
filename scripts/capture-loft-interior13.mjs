#!/usr/bin/env node
// Export inspection frames from the production prefab renderer with private local
// GLBs. This is a local renderer/persistence check, not a staging or device test.
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { build } from '../frontend/node_modules/vite/dist/node/index.js';
import { exactRegionalCatalogs } from '../frontend/scripts/exact-regional-catalogs.mts';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
function option(name) {
  const index = args.indexOf(name);
  assert(index >= 0 && args[index + 1], `Use ${name} /absolute/path`);
  return resolve(args[index + 1]);
}
const source = option('--source'), output = option('--output');
mkdirSync(output, { recursive: true });
const manifest = JSON.parse(readFileSync(join(repo, 'frontend/scripts/staging-loft-interior-13.json'), 'utf8'));
const entries = Array.isArray(manifest) ? manifest : Object.entries(manifest).map(([url, data]) => ({ url, ...data }));
assert(entries.length > 0, 'The reviewed loft manifest is empty');
const responses = new Map();
for (const entry of entries) {
  assert(/^\/models\/[A-Za-z0-9_./-]+\.glb$/.test(entry.url) && !entry.url.split('/').includes('..'), 'Unexpected asset URL');
  const nested = resolve(source, '.' + entry.url);
  const bytes = readFileSync(existsSync(nested) ? nested : join(source, basename(entry.url)));
  assert.equal(bytes.toString('ascii', 0, 4), 'glTF');
  assert.equal(bytes.length, entry.size);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), entry.sha256);
  responses.set(entry.url, bytes);
}
const entry = 'virtual:loft-interior13-review';
const browserSource = `
  import React from 'react';
  import * as THREE from 'three';
  import { createRoot, extend, advance } from '@react-three/fiber';
  import { ModelInstances } from '/src/worldBuilder/models/ModelMeshes.tsx';
  import { placeSceneKit } from '/src/worldBuilder/generation/sceneKits.ts';
  import { emptyLayout } from '/src/worldBuilder/document/layoutDocument.ts';
  import { configureLayoutPreview, useLayoutStore } from '/src/worldBuilder/state/layoutStore.ts';
  import { useEditorPreferences } from '/src/worldBuilder/state/editorPreferences.ts';
  import { useRenderSettingsStore } from '/src/store/presentation/renderSettingsStore.ts';
  import loft from '/src/worldBuilder/generation/loftInterior13Layout.json';
  extend(THREE);
  const require = (value, message) => { if (!value) throw Error(message); };
  const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
  globalThis.__loftReady = (async () => {
    configureLayoutPreview();
    const original = placeSceneKit(emptyLayout('workshop_yard'), 'loft-interior-13', null, [0,0,0]).layout;
    await useLayoutStore.getState().initialize('workshop_yard', original);
    useEditorPreferences.setState({ detail:'high' });
    useRenderSettingsStore.setState({ cityQuality:'original', lowDetail:false, shadows:false });
    const canvas = document.querySelector('canvas');
    const renderer = new THREE.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true});
    renderer.setPixelRatio(1); renderer.setSize(1440,900,false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1;
    const camera = new THREE.PerspectiveCamera(65,1440/900,.04,150);
    camera.position.set(3.6,1.7,-6.5); camera.lookAt(-1,1.4,4);
    const scene = new THREE.Scene(); scene.background = new THREE.Color('#aeb8c2');
    function Room() {
      const doc = useLayoutStore(s=>s.doc);
      if (!doc) return null;
      return React.createElement(React.Fragment,null,
        React.createElement('hemisphereLight',{args:['#ffffff','#26333e',1.3]}),
        React.createElement('directionalLight',{position:[100,200,-80],intensity:2}),
        React.createElement(ModelInstances,{objects:doc.objects,exclude:null,wireframe:false,collisionOnly:false}));
    }
    const root = createRoot(canvas);
    await root.configure({gl:renderer,camera,scene,size:{width:1440,height:900,top:0,left:0},dpr:1,frameloop:'never'});
    root.render(React.createElement(Room));
    let clock = 0;
    const settle = async (count=8) => { for(let i=0;i<count;i++){clock+=1/30;advance(clock,true);await frame();} };
    function counts() {
      let proxies=0,visuals=0,owners=0;
      scene.traverse(o=>{if(o.name==='garage-structural-lod')proxies++;if(o.name.startsWith('prefab-visual-'))visuals++;if(o.name.startsWith('prefab-scene-loft-interior-13-'))owners++;});
      return {proxies,visuals,owners};
    }
    const start=performance.now();
    do { await settle(4); } while((counts().proxies || !counts().visuals) && performance.now()-start<45000);
    require(counts().proxies===0 && counts().visuals>=original.objects.length, 'Not all loft components reached the actual model renderer: '+JSON.stringify(counts()));
    require(counts().owners===original.objects.length,'Loft placement count disagrees with actual rendering');
    const views = [
      {id:'living-room',position:[3.6,1.7,-6.5],target:[-1,1.3,4]},
      {id:'kitchen',position:[2.8,1.7,5.3],target:[.1,1.4,11.8]},
      {id:'mezzanine',position:[2.9,4.95,10.5],target:[-2.5,4.25,4.6]},
      {id:'entrance',position:[0,1.7,-16],target:[0,1.65,-7]},
    ];
    globalThis.__loftCapture = async id => {
      const view=views.find(v=>v.id===id);require(view,'Unknown camera');
      camera.position.fromArray(view.position);camera.lookAt(...view.target);camera.updateMatrixWorld();
      await settle(6);renderer.render(scene,camera);
      require(renderer.getContext().getError()===0,'WebGL raised an error');
      return {...view,...counts(),drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles,
        textures:renderer.info.memory.textures,geometries:renderer.info.memory.geometries,png:canvas.toDataURL('image/png').split(',')[1]};
    };
    globalThis.__loftPersistence = async () => {
      const store=useLayoutStore;
      const item=store.getState().doc.objects.find(o=>o.model.asset.includes('coffee')) ?? store.getState().doc.objects.find(o=>o.model.asset.includes('armchair'));
      require(item,'No movable lounge furniture');
      const before={id:item.id,position:[...item.position],yaw:item.yaw};
      const position=[item.position[0]+.45,item.position[1],item.position[2]-.3],yaw=item.yaw+15;
      store.getState().select(item.id);store.getState().update({position,yaw});
      require(await store.getState().save(),'Actual layout store did not save');
      store.setState({doc:null,projectId:null});
      await store.getState().initialize('workshop_yard',original);
      const restored=store.getState().doc.objects.find(o=>o.id===item.id);
      require(JSON.stringify(restored.position)===JSON.stringify(position)&&restored.yaw===yaw,'Furniture edit was lost after reload');
      require(store.getState().doc.objects.length===original.objects.length,'Reload changed the room inventory');
      require(restored.model.source_sha256===item.model.source_sha256,'Reload changed the collision revision');
      await settle(8);
      return {saved:true,reloaded:true,before,after:{id:restored.id,position:restored.position,yaw:restored.yaw},objects:store.getState().doc.objects.length};
    };
    return {placements:original.objects.length,views:views.map(v=>v.id),bounds:loft.bounds,renderer:counts()};
  })();
`;
console.error('Bundling the production loft renderer');
const built = await build({root:join(repo,'frontend'),configFile:false,logLevel:'error',
  esbuild:{jsx:'automatic'},plugins:[exactRegionalCatalogs(),{name:'loft-review',
    resolveId:id=>id===entry?'\0'+entry:undefined,load:id=>id==='\0'+entry?browserSource:undefined}],
  build:{write:false,minify:true,assetsInlineLimit:Infinity,rollupOptions:{input:entry,output:{format:'es',inlineDynamicImports:true}}}});
const bundle=(Array.isArray(built)?built[0]:built).output.find(item=>item.type==='chunk').code;
const html='<!doctype html><html><body style="margin:0;background:#18202b"><canvas width="1440" height="900"></canvas><script type="module" src="/scene.js"></script></body></html>';
const requests=[];
const server=createServer((request,response)=>{
  if(request.url==='/'){response.setHeader('content-type','text/html');response.end(html);}
  else if(request.url==='/scene.js'){response.setHeader('content-type','text/javascript');response.end(bundle);}
  else if(responses.has(request.url)){const bytes=responses.get(request.url);requests.push(request.url);
    response.setHeader('content-type','model/gltf-binary');response.setHeader('content-length',bytes.length);response.end(bytes);}
  else {response.statusCode=404;response.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
if (args.includes('--serve')) {
  console.log(JSON.stringify({url:`http://127.0.0.1:${server.address().port}/`,mode:'private local review'}));
  await new Promise(()=>{});
}
const chrome=[process.env.CHROME_BIN,'/usr/bin/google-chrome','/usr/bin/chromium'].find(path=>path&&existsSync(path));
assert(chrome,'Chromium is required');
const profile=mkdtempSync(join(tmpdir(),'loft-review-'));
const browser=spawn(chrome,['--headless','--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader',
  '--enable-unsafe-swiftshader','--no-first-run','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:['ignore','ignore','pipe']});
let socket,closed=false;
const browserClosed=new Promise(resolve=>browser.once('close',()=>{closed=true;resolve();}));
try {
  const endpoint=await new Promise((resolve,reject)=>{
    let log='';const timer=setTimeout(()=>reject(Error('Chromium startup timed out')),20000);
    browser.stderr.on('data',chunk=>{log=(log+chunk).slice(-16000);const match=log.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if(match){clearTimeout(timer);resolve(match[1]);}});
    browser.once('error',error=>{clearTimeout(timer);reject(error);});
    browser.once('close',()=>{clearTimeout(timer);reject(Error('Chromium closed during startup: '+log.slice(-1000)));});
  });
  socket=new WebSocket(endpoint);await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
  let next=0;const pending=new Map();
  socket.onmessage=event=>{const data=JSON.parse(event.data),work=pending.get(data.id);if(!work)return;
    pending.delete(data.id);clearTimeout(work.timer);data.error?work.reject(Error(data.error.message)):work.resolve(data.result);};
  const call=(method,params={},sessionId)=>new Promise((resolve,reject)=>{
    const id=++next,timer=setTimeout(()=>{pending.delete(id);reject(Error(method+' timed out'));},60000);
    pending.set(id,{resolve,reject,timer});socket.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}));
  });
  const {targetId}=await call('Target.createTarget',{url:'about:blank'});
  const {sessionId}=await call('Target.attachToTarget',{targetId,flatten:true});
  const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},sessionId);
    if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
  await call('Page.enable',{},sessionId);
  await call('Page.addScriptToEvaluateOnNewDocument',{source:'window.addEventListener("error",e=>{globalThis.__loftError=e.error?.stack??e.message;});'},sessionId);
  await call('Page.navigate',{url:`http://127.0.0.1:${server.address().port}/`},sessionId);
  const ready=await evaluate('new Promise((resolve,reject)=>{const t=Date.now();const poll=()=>{if(globalThis.__loftError)reject(Error(globalThis.__loftError));else if(globalThis.__loftReady)globalThis.__loftReady.then(resolve,reject);else if(Date.now()-t>45000)reject(Error("Loft startup timed out"));else setTimeout(poll,50);};poll();})');
  const views=[];
  for(const id of ready.views){
    const {png,...view}=await evaluate(`globalThis.__loftCapture(${JSON.stringify(id)})`);
    const bytes=Buffer.from(png,'base64'),file=id+'.png';writeFileSync(join(output,file),bytes);
    views.push({...view,file,sha256:createHash('sha256').update(bytes).digest('hex')});
  }
  const persistence=await evaluate('globalThis.__loftPersistence()');
  const {png,...edited}=await evaluate('globalThis.__loftCapture("living-room")');
  writeFileSync(join(output,'living-room-edited.png'),Buffer.from(png,'base64'));
  const missing=entries.filter(entry=>!requests.includes(entry.url));
  assert.deepEqual(missing,[],'Every declared loft asset must load in the actual renderer');
  const report={schemaVersion:1,verified:true,sourceCommit:execFileSync('git',['rev-parse','HEAD'],{cwd:repo,encoding:'utf8'}).trim(),
    sourceState:execFileSync('git',['status','--porcelain'],{cwd:repo,encoding:'utf8'}).trim()?'working-tree-preview':'committed',
    renderBundleSha256:createHash('sha256').update(bundle).digest('hex'),renderer:'Production ModelInstances/ModelMesh in Chromium SwiftShader',
    lighting:'World Builder hemisphere 1.3 and directional 2; no shadows',viewport:[1440,900],
    evidence:'Private local exports, actual prefab renderer, and real layout-store save/reload. No staging, multiplayer, native-walker, or physical-device claim.',
    ...ready,uniqueModelRequests:new Set(requests).size,modelBytes:entries.reduce((n,entry)=>n+entry.size,0),views,persistence,editedView:edited};
  writeFileSync(join(output,'loft-render-review.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report));
} finally {
  socket?.close();browser.kill('SIGTERM');
  await Promise.race([browserClosed,new Promise(resolve=>setTimeout(resolve,2000))]);
  if(!closed)browser.kill('SIGKILL');server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
  rmSync(profile,{recursive:true,force:true});
}
