#!/usr/bin/env node
// Fixed inspection views of the actual installed-map renderer. Private local
// review fixtures are explicit inputs and are never copied into this checkout.
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { existsSync, mkdtempSync, readFileSync, realpathSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve, join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { build, createServer as createViteServer } from "../frontend/node_modules/vite/dist/node/index.js";

const repo=resolve(dirname(fileURLToPath(import.meta.url)),".."),args=process.argv.slice(2);
const option=name=>{const i=args.indexOf(name);return i<0?undefined:args[i+1]};
assert(option("--output")&&option("--assets"),"Use --output /review/directory --assets /private/review-assets.json");
const output=resolve(option("--output")),manifestBytes=readFileSync(option("--assets")),fixtures=JSON.parse(manifestBytes);
assert.equal(fixtures.kind,"reconstructed-reviewed-source-fixtures");
const sha=bytes=>createHash("sha256").update(bytes).digest("hex");
const browserFailures=[];
const chrome=[process.env.CHROME_BIN,"/usr/bin/chromium","/usr/bin/google-chrome"].find(file=>{
  if(!file||!existsSync(file))return false;
  try{execFileSync(file,["--version"],{timeout:5000,stdio:["ignore","pipe","pipe"]});return true}
  catch(error){browserFailures.push({file,error:String(error.stderr??error.message).trim().slice(-500)});return false}
});
assert(chrome,"A working Chromium executable is required before native scene capture. "+JSON.stringify(browserFailures));mkdirSync(output,{recursive:true});
const responses=new Map(),releaseId="south-bay-local-reviewed-fixture";
for(const asset of fixtures.assets){
  assert(/^\/models\/[A-Za-z0-9_./-]+\.glb$/.test(asset.url)&&!asset.url.includes(".."));
  const bytes=readFileSync(asset.file);assert.equal(bytes.length,asset.bytes);assert.equal(sha(bytes),asset.sha256);
  responses.set("/__staging-assets/"+releaseId+asset.url,bytes);
}
const mapFile=resolve(repo,"avenlab-server/src/assets/blocks/binational_practice_colliders.json"),mapBytes=readFileSync(mapFile);
const bindings=JSON.parse(readFileSync(resolve(repo,"frontend/src/worldBuilder/generation/southBayGreenPlacements.json")));
assert.equal(bindings.nativeMapSha256,sha(mapBytes),"Rebuild native vegetation bindings against this exact installed map first");
const quality=option("--quality")??"balanced",time=Number(option("--time")??120);
const development=args.includes("--dev");
assert(["fast","balanced","original"].includes(quality));assert(Number.isFinite(time));
const views=[
  {id:"East-H-Native-Green-Corridor",position:[1045.5758413817791,16.237599202185145,1428.5839019021487],
    target:[1150.2136717012118,17.130283672579495,1419.7881946513555],fov:67},
  {id:"South-Bay-Native-Green-Overview",position:[1995,570,1920],target:[1230,20,1055],fov:62},
];
const requested=option("--view");if(requested)assert(views.some(v=>v.id===requested),"Unknown native inspection camera");
const selected=requested?views.filter(v=>v.id===requested):views;
const entry="virtual:south-bay-native-review";
const source=`
  import React from "react";
  import * as THREE from "three";
  import {createRoot,extend,advance} from "@react-three/fiber";
  import {AuthoredWorld} from "/src/world/AuthoredWorld.tsx";
  import {WorldAtmosphere} from "/src/world/WorldAtmosphere.tsx";
  import {useWorldStore} from "/src/store/world/worldStore.ts";
  import {useNetworkStore} from "/src/store/session/networkStore.ts";
  import {useRenderSettingsStore} from "/src/store/presentation/renderSettingsStore.ts";
  import map from "/../avenlab-server/src/assets/blocks/binational_practice_colliders.json";
  extend(THREE);
  const views=${JSON.stringify(selected)},require=(value,message)=>{if(!value)throw Error(message)};
  const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
  globalThis.__southBayReady=(async()=>{
    const canvas=document.querySelector("canvas"),renderer=new THREE.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true});
    renderer.setPixelRatio(1);renderer.setSize(1280,800,false);renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1;
    renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
    const camera=new THREE.PerspectiveCamera(views[0].fov,1280/800,.1,9000);camera.position.fromArray(views[0].position);camera.lookAt(...views[0].target);
    const scene=new THREE.Scene(),root=createRoot(canvas);let clock=0;
    useWorldStore.setState({map});
    useNetworkStore.setState({snapshot:{simulation_time_s:${time},tick:${Math.round(time*60)},tick_dt_s:1/60,entities:[]}});
    useRenderSettingsStore.setState({cityQuality:${JSON.stringify(quality)},environmentMode:"glb",lowDetail:false,shadows:true});
    await root.configure({gl:renderer,camera,scene,shadows:true,size:{width:1280,height:800,top:0,left:0},dpr:1,frameloop:"never"});
    const draw=layout=>root.render(React.createElement(React.Fragment,null,
      React.createElement(WorldAtmosphere,{preset:map.sky,shadows:true,detailedReflections:true}),
      React.createElement(AuthoredWorld,{layout,tileX:0,tileZ:0,mode:"glb",cell:map.cell,surface:map.surface.road_y})));
    draw(map.authored_layout);
    const advanceFrame=async()=>{clock+=1/30;advance(clock,true);await frame()};
    for(let i=0;i<8;i++){await frame();await advanceFrame()}
    require(scene.getObjectByName("authored-world"),"Production AuthoredWorld is absent");
    globalThis.__southBayCapture=async id=>{
      const view=views.find(v=>v.id===id);require(view,"Unknown camera");camera.position.fromArray(view.position);camera.fov=view.fov;
      camera.lookAt(...view.target);camera.updateProjectionMatrix();camera.updateMatrixWorld();
      let actual=0,portable=0;
      for(let i=0;i<35;i++){
        await advanceFrame();await new Promise(resolve=>setTimeout(resolve,150));actual=portable=0;
        scene.getObjectByName("south-bay-green-corridors")?.traverse(object=>{
          if(object.name.startsWith("Authored tree stand"))actual++;if(object.name.startsWith("Scanned foliage"))portable++;
        });
        if(i>=5&&actual>=3&&portable===0)break;
      }
      const green=scene.getObjectByName("south-bay-green-corridors");require(green&&green.userData.treeCount>0,"Resident native tree owners are absent");
      require(actual>0,"Reviewed private tree fixtures did not reach the native renderer");
      if(id==="East-H-Native-Green-Corridor")require(green.userData.canopyRuns.find(run=>run.id==="east-h")?.trees===24,"The paired East H canopy is incomplete");
      renderer.render(scene,camera);const gl=renderer.getContext(),pixels=new Uint8Array(1280*800*4);gl.readPixels(0,0,1280,800,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      const background=[pixels[0],pixels[1],pixels[2]];let scenePixels=0;
      for(let i=0;i<pixels.length;i+=4)if(Math.max(...background.map((v,k)=>Math.abs(pixels[i+k]-v)))>15)scenePixels++;
      require(renderer.info.render.calls>10&&scenePixels>10000,"World geometry did not reach the framebuffer");require(gl.getError()===gl.NO_ERROR,"Native scene raised a WebGL error");
      const sun=scene.getObjectByName("geographic-sun")??scene.getObjectByName("world-sun");
      return {...view,drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles,geometries:renderer.info.memory.geometries,
        textures:renderer.info.memory.textures,scenePixels,actualReviewedTreeStands:actual,portableTreeStands:portable,
        vegetation:green.userData,sun:sun?{castShadow:sun.castShadow,mapSize:sun.shadow.mapSize.toArray(),intensity:sun.intensity}:null,
        png:canvas.toDataURL("image/png").split(",")[1]};
    };
    globalThis.__southBayCleanup=async()=>{
      const green=scene.getObjectByName("south-bay-green-corridors"),before=green.userData;
      const remove=before.sourceOwners.find(owner=>owner.id==="south-bay-bank-street-4--1-0")?.id??before.sourceOwners[0]?.id;
      if(remove){draw({...map.authored_layout,objects:map.authored_layout.objects.filter(item=>item.id!==remove)});
        for(let i=0;i<4;i++){await frame();await advanceFrame()}
        const after=scene.getObjectByName("south-bay-green-corridors")?.userData;
        require(!after?.sourceOwners.some(owner=>owner.id===remove),"Removed native ground retained vegetation");
      }
      root.unmount();await new Promise(resolve=>setTimeout(resolve,600));renderer.dispose();return{removedOwner:remove,ownerUnmountVerified:!!remove};
    };
    return{mapId:map.map_id,objects:map.authored_layout.objects.length};
  })();
`;
const {exactRegionalCatalogs}=await import("../frontend/scripts/exact-regional-catalogs.mts");
const config={root:resolve(repo,"frontend"),configFile:false,logLevel:"error",esbuild:{jsx:"automatic"},json:{stringify:true,namedExports:false},
  define:{__STAGING_ASSET_RELEASE__:JSON.stringify({id:releaseId,paths:Object.fromEntries(fixtures.assets.map(a=>[a.url,true]))})},
  plugins:[exactRegionalCatalogs(),{name:"south-bay-native-review",resolveId:id=>id===entry?"\0"+entry:undefined,load:id=>id==="\0"+entry?source:undefined}],
  build:{write:false,minify:false,assetsInlineLimit:0,rollupOptions:{input:entry,output:{format:"es",inlineDynamicImports:true}}}};
let vite,compiled=[],bundle="";
if(development){
  console.error("Starting incremental native module server");
  vite=await createViteServer({...config,cacheDir:join(output,"vite-cache"),appType:"custom",
    server:{middlewareMode:true,hmr:false,fs:{allow:[repo,realpathSync(resolve(repo,"frontend/node_modules"))] }},
    optimizeDeps:{noDiscovery:false,include:["react","react-dom/client","react/jsx-runtime","@react-three/fiber","@react-three/drei","three","zustand"]}});
}else{
  console.error("Bundling actual native South Bay renderer");
  const built=await build(config);compiled=(Array.isArray(built)?built[0]:built).output;bundle=compiled.find(item=>item.type==="chunk").code;
}
const publicAssets=new Map(compiled.filter(item=>item.type==="asset").map(item=>["/"+item.fileName,Buffer.from(item.source)]));
globalThis.gc?.();
const assetRequests=[],missing=[];
const server=createServer((request,response)=>{
  const url=request.url.split("?")[0];
  if(url==="/"){response.setHeader("content-type","text/html");response.end('<!doctype html><body style="margin:0"><canvas width="1280" height="800"></canvas><script type="module" src="'+(development?'/@id/__x00__'+entry:'/scene.js')+'"></script>')}
  else if(!development&&url==="/scene.js"){response.setHeader("content-type","text/javascript");response.end(bundle)}
  else if(publicAssets.has(url)){response.setHeader("content-type",url.endsWith(".svg")?"image/svg+xml":"application/octet-stream");response.end(publicAssets.get(url))}
  else if(responses.has(url)){const bytes=responses.get(url);assetRequests.push(url);response.setHeader("content-type","model/gltf-binary");response.end(bytes)}
  else if(vite)vite.middlewares(request,response,()=>{missing.push(url);response.statusCode=404;response.end()});
  else{missing.push(url);response.statusCode=404;response.end()}
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const profile=mkdtempSync(join(tmpdir(),"south-bay-native-chrome-"));
console.error("Starting bounded native Chromium capture");
const browser=spawn(chrome,["--headless","--no-sandbox","--disable-dev-shm-usage","--use-angle=swiftshader","--enable-unsafe-swiftshader",
  "--no-first-run","--remote-debugging-port=0","--user-data-dir="+profile,"about:blank"],{stdio:["ignore","ignore","pipe"]});
let socket,closed=false;const ended=new Promise(resolve=>browser.once("close",()=>{closed=true;resolve()}));
try{
  const endpoint=await new Promise((resolve,reject)=>{let log="";const timer=setTimeout(()=>reject(Error("Chromium startup timed out")),20000);
    browser.stderr.on("data",chunk=>{log=(log+chunk).slice(-16000);const match=log.match(/DevTools listening on (ws:\/\/[^\s]+)/);if(match){clearTimeout(timer);resolve(match[1])}});
    browser.once("error",reject);browser.once("close",()=>{clearTimeout(timer);reject(Error("Chromium closed: "+log.slice(-1500)))})});
  socket=new WebSocket(endpoint);await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject});let next=0;const pending=new Map();
  socket.onmessage=event=>{const data=JSON.parse(event.data),work=pending.get(data.id);if(!work)return;pending.delete(data.id);clearTimeout(work.timer);
    data.error?work.reject(Error(data.error.message)):work.resolve(data.result)};
  const call=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++next,timer=setTimeout(()=>{pending.delete(id);reject(Error(method+" timed out"))},180000);
    pending.set(id,{resolve,reject,timer});socket.send(JSON.stringify({id,method,params,...sessionId&&{sessionId}}))});
  const {targetId}=await call("Target.createTarget",{url:"about:blank"}),{sessionId}=await call("Target.attachToTarget",{targetId,flatten:true});
  const evaluate=async expression=>{const result=await call("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true},sessionId);
    if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description??result.exceptionDetails.text);return result.result.value};
  await call("Page.enable",{},sessionId);await call("Page.addScriptToEvaluateOnNewDocument",{source:'window.addEventListener("error",event=>{globalThis.__southBayError=event.error?.stack??event.message})'},sessionId);
  await call("Page.navigate",{url:`http://127.0.0.1:${server.address().port}/`},sessionId);
  const ready=await evaluate('new Promise((resolve,reject)=>{const start=Date.now();const poll=()=>{if(globalThis.__southBayError)reject(Error(globalThis.__southBayError));else if(globalThis.__southBayReady)globalThis.__southBayReady.then(resolve,reject);else if(Date.now()-start>90000)reject(Error("Native startup timed out"));else setTimeout(poll,50)};poll()})');
  const captured=[];
  for(const view of selected){console.error("Rendering "+view.id);const {png,...metadata}=await evaluate(`globalThis.__southBayCapture(${JSON.stringify(view.id)})`);
    const bytes=Buffer.from(png,"base64"),file=view.id+".png";writeFileSync(join(output,file),bytes);captured.push({...metadata,file,sha256:sha(bytes)});console.error("Saved "+join(output,file))}
  const cleanup=await evaluate("globalThis.__southBayCleanup()");
  const moduleSources=vite?[...vite.environments.client.moduleGraph.idToModuleMap.values()].flatMap(module=>{
    if(!module.file?.startsWith(repo+"/")||!existsSync(module.file))return[];
    return[{file:module.file.slice(repo.length+1),sha256:sha(readFileSync(module.file))}];
  }):[];
  const receipt={format:"avensky-south-bay-native-render-v1",...ready,sourceCommit:execFileSync("git",["rev-parse","HEAD"],{cwd:repo,encoding:"utf8"}).trim(),
    sourceState:"working-tree-preview",nativeMapSha256:sha(mapBytes),vegetationBindingsSha256:sha(readFileSync(resolve(repo,"frontend/src/worldBuilder/generation/southBayGreenPlacements.json"))),
    ...(development?{renderEntrySha256:sha(source),moduleSources}:{renderBundleSha256:sha(bundle)}),
    renderer:"Native AuthoredWorld + WorldAtmosphere / Chromium SwiftShader",buildMode:development?"Vite development module server":"Vite production bundle",viewport:[1280,800],quality,time,shadows:true,
    assetEvidence:fixtures.kind,privateSourcePayloadSha256:fixtures.sourcePayloadSha256,fixtureManifestSha256:sha(manifestBytes),
    fixtureAssets:fixtures.assets.map(({url,sha256,bytes,species,tier})=>({url,sha256,bytes,species,tier})),assetRequests,missingRequests:missing,
    limitations:[...fixtures.limitations,"Fixed native cameras and owner-unmount check; no current staging delivery, multiplayer, live driving or physical-phone performance claim.",
      "Buildings outside the supplied tree fixture set use the native renderer's installed-catalog fallback."],views:captured,cleanup};
  writeFileSync(join(output,"south-bay-native-render-receipt.json"),JSON.stringify(receipt,null,2)+"\n");console.log(JSON.stringify(receipt));
}finally{
  socket?.close();browser.kill("SIGTERM");await Promise.race([ended,new Promise(resolve=>setTimeout(resolve,2000))]);if(!closed)browser.kill("SIGKILL");
  server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await vite?.close();rmSync(profile,{recursive:true,force:true});
}
