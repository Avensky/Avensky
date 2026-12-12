#!/usr/bin/env node
// Render the generated club through the production world/LOD components.
// Private model exports stay on the operator host; no model bytes enter Git.
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve, join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { build } from "../frontend/node_modules/vite/dist/node/index.js";

const repo=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const args=process.argv.slice(2);
const option=(key,fallback)=>{const i=args.indexOf(key);return i<0?fallback:args[i+1];};
assert(option("--output"),"Use --output /path/to/review");
const output=resolve(option("--output"));
const roots=args.flatMap((arg,i)=>arg==="--assets"?[resolve(args[i+1])]:[]);
assert(roots.length,"Use --assets /path/to/private/exports (repeat for another export root)");
const chrome=[process.env.CHROME_BIN,"/usr/bin/google-chrome","/usr/bin/chromium","/usr/bin/chromium-browser"].find(p=>p&&existsSync(p));
assert(chrome,"Chromium is required");
const catalog=JSON.parse(readFileSync(join(repo,"avenlab-server/src/assets/models/landing-stage-pier.json"),"utf8"));
const files=new Map();
for(const asset of catalog.assets)for(const lod of asset.lods){
  const file=roots.map(root=>join(root,lod.url)).find(existsSync);
  if(!file)continue;
  const bytes=readFileSync(file);
  assert.equal(createHash("sha256").update(bytes).digest("hex"),lod.sha256,"Private export revision: "+lod.url);
  files.set(lod.url,bytes);
}
assert(files.size,"No matching native pier exports were supplied");
mkdirSync(output,{recursive:true});
const entry="virtual:yacht-club-review";
const source=`
  import React from "react";
  import * as THREE from "three";
  import {createRoot,extend,advance} from "@react-three/fiber";
  import {AuthoredWorld} from "/src/world/AuthoredWorld.tsx";
  import {WorldAtmosphere} from "/src/world/WorldAtmosphere.tsx";
  import {yachtClubLanding} from "/src/worldBuilder/generation/yachtClubLanding.ts";
  import {useWorldStore} from "/src/store/world/worldStore.ts";
  import {useNetworkStore} from "/src/store/session/networkStore.ts";
  import {useRenderSettingsStore} from "/src/store/presentation/renderSettingsStore.ts";
  import {useEditorPreferences} from "/src/worldBuilder/state/editorPreferences.ts";
  extend(THREE);
  const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
  const require=(ok,message)=>{if(!ok)throw Error(message);};
  const layout=yachtClubLanding(17);
  const map={schema_version:2,map_id:layout.map_id,sky:"clear_day",cell:[2000,2000],surface:{road_y:0},
    layout:{kind:"fixed_grid",origin:[0,0],size:[1,1]},visuals:[],roads:[],buildings:[],authored_layout:layout};
  const views=[
    {id:"yacht-club-overview",position:[210,160,230],target:[0,0,0]},
    {id:"yacht-club-waterfront",position:[-15,17,38],target:[-15,3,-37]},
    {id:"yacht-club-members",position:[-100,6,9],target:[-118,-.2,49]},
    {id:"yacht-club-amenities",position:[85,68,-4],target:[43,0,-44]},
    {id:"yacht-club-changing-room",position:[-53,2.1,-33],target:[-53,1.6,-49]},
  ];
  globalThis.__clubReady=(async()=>{
    const canvas=document.querySelector("canvas");
    const renderer=new THREE.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true});
    renderer.setPixelRatio(1);renderer.setSize(1440,900,false);renderer.toneMapping=THREE.ACESFilmicToneMapping;
    const camera=new THREE.PerspectiveCamera(55,1440/900,.1,2000),scene=new THREE.Scene(),root=createRoot(canvas);
    scene.background=new THREE.Color("#b4d3e6");
    useWorldStore.setState({map});
    useEditorPreferences.setState({detail:"high"});
    useRenderSettingsStore.setState({cityQuality:"balanced",environmentMode:"glb",lowDetail:false,shadows:false});
    useNetworkStore.setState({snapshot:{simulation_time_s:480,tick:28800,tick_dt_s:1/60,entities:[]}});
    await root.configure({gl:renderer,camera,scene,dpr:1,shadows:false,frameloop:"never",size:{width:1440,height:900,top:0,left:0}});
    root.render(React.createElement(React.Fragment,null,
      React.createElement(WorldAtmosphere,{preset:"clear_day",shadows:false,detailedReflections:false}),
      React.createElement(AuthoredWorld,{layout,tileX:0,tileZ:0,mode:"glb",cell:map.cell,surface:0})));
    for(let i=0;i<100&&!scene.getObjectByName("authored-world");i++)await frame();
    require(scene.getObjectByName("authored-world"),"Production world did not mount");
    let time=0;
    const metrics=()=>{let nativeDraws=0,nativeInstances=0;scene.traverse(o=>{if(o.name==="Landing Stage Pier · shared modules"){
      nativeDraws++;nativeInstances+=o.count;}});return {nativeDraws,nativeInstances,drawCalls:renderer.info.render.calls,
      triangles:renderer.info.render.triangles,geometries:renderer.info.memory.geometries,textures:renderer.info.memory.textures};};
    globalThis.__clubCapture=async id=>{
      const view=views.find(v=>v.id===id);require(view,"Unknown camera");
      camera.position.fromArray(view.position);camera.lookAt(...view.target);camera.updateMatrixWorld();
      for(let i=0;i<90;i++){time+=1/30;advance(time,true);await frame();}
      renderer.render(scene,camera);
      require(metrics().nativeDraws>0,"Native pier art did not mount; collision proxies are not visual acceptance");
      require(renderer.getContext().getError()===0,"WebGL error");
      return {...view,...metrics(),png:canvas.toDataURL("image/png").split(",")[1]};
    };
    return {views:views.map(v=>v.id),objects:layout.objects.length,nativeObjects:layout.objects.filter(o=>o.model?.asset.startsWith("lsp-")).length};
  })();
`;
console.error("Bundling the yacht club production scene");
const release={id:"local-yacht-club-review",paths:Object.fromEntries([...files.keys()].map(url=>[url,true]))};
const built=await build({root:join(repo,"frontend"),configFile:false,logLevel:"error",esbuild:{jsx:"automatic"},
  define:{__STAGING_ASSET_RELEASE__:JSON.stringify(release)},
  plugins:[{name:"yacht-club-review",resolveId:id=>id===entry?"\0"+entry:undefined,load:id=>id==="\0"+entry?source:undefined}],
  build:{write:false,minify:true,assetsInlineLimit:Infinity,rollupOptions:{input:entry,output:{format:"es",inlineDynamicImports:true}}}});
const bundle=(Array.isArray(built)?built[0]:built).output.find(v=>v.type==="chunk").code;
const html='<!doctype html><html><body style="margin:0"><canvas width="1440" height="900"></canvas><script type="module" src="/scene.js"></script></body></html>';
const server=createServer((request,response)=>{
  const url=request.url;
  if(url==="/"){response.setHeader("content-type","text/html");response.end(html);}
  else if(url==="/scene.js"){response.setHeader("content-type","text/javascript");response.end(bundle);}
  else {
    const model=url?.replace("/__staging-assets/"+release.id,"");
    const bytes=model&&files.get(model);
    if(bytes){response.setHeader("content-type","model/gltf-binary");response.end(bytes);}
    else {response.statusCode=404;response.end();}
  }
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const profile=mkdtempSync(join(tmpdir(),"yacht-club-review-"));
const browser=spawn(chrome,["--headless","--no-sandbox","--disable-dev-shm-usage","--use-angle=swiftshader",
  "--enable-unsafe-swiftshader","--no-first-run","--remote-debugging-port=0","--user-data-dir="+profile,"about:blank"],{stdio:["ignore","ignore","pipe"]});
let socket,closed=false;
const browserClosed=new Promise(resolve=>browser.once("close",()=>{closed=true;resolve();}));
try{
  const endpoint=await new Promise((resolve,reject)=>{
    let log="";const timer=setTimeout(()=>reject(Error("Chrome startup timed out")),20000);
    browser.stderr.on("data",chunk=>{log=(log+chunk).slice(-16000);const m=log.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if(m){clearTimeout(timer);resolve(m[1]);}});
    browser.once("error",error=>{clearTimeout(timer);reject(error);});
    browser.once("close",()=>{clearTimeout(timer);reject(Error("Chrome closed before inspection: "+log.slice(-1200)));});
  });
  socket=new WebSocket(endpoint);await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
  let next=0;const pending=new Map();
  socket.onmessage=event=>{const value=JSON.parse(event.data),work=pending.get(value.id);if(!work)return;
    pending.delete(value.id);clearTimeout(work.timer);value.error?work.reject(Error(value.error.message)):work.resolve(value.result);};
  const call=(method,params={},sessionId)=>new Promise((resolve,reject)=>{
    const id=++next,timer=setTimeout(()=>{pending.delete(id);reject(Error(method+" timed out"));},60000);
    pending.set(id,{resolve,reject,timer});socket.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}));
  });
  const {targetId}=await call("Target.createTarget",{url:"about:blank"});
  const {sessionId}=await call("Target.attachToTarget",{targetId,flatten:true});
  const evaluate=async expression=>{const v=await call("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true},sessionId);
    if(v.exceptionDetails)throw Error(v.exceptionDetails.exception?.description??v.exceptionDetails.text);return v.result.value;};
  await call("Page.enable",{},sessionId);
  await call("Page.addScriptToEvaluateOnNewDocument",{source:'window.addEventListener("error",e=>{globalThis.__clubError=e.error?.stack??e.message;});'},sessionId);
  await call("Page.navigate",{url:`http://127.0.0.1:${server.address().port}/`},sessionId);
  const ready=await evaluate('new Promise((resolve,reject)=>{const start=Date.now();const poll=()=>{if(globalThis.__clubError)reject(Error(globalThis.__clubError));else if(globalThis.__clubReady)globalThis.__clubReady.then(resolve,reject);else if(Date.now()-start>45000)reject(Error("Scene startup timed out"));else setTimeout(poll,50);};poll();})');
  const views=[];
  for(const id of ready.views){
    const {png,...view}=await evaluate(`globalThis.__clubCapture(${JSON.stringify(id)})`);
    const bytes=Buffer.from(png,"base64"),file=id+".png";writeFileSync(join(output,file),bytes);
    views.push({...view,file,sha256:createHash("sha256").update(bytes).digest("hex")});console.error("Captured",id,view.nativeDraws,"native draws");
  }
  const report={schemaVersion:1,sourceCommit:execFileSync("git",["rev-parse","HEAD"],{cwd:repo,encoding:"utf8"}).trim(),
    sourceState:execFileSync("git",["status","--porcelain"],{cwd:repo,encoding:"utf8"}).trim()?"working-tree-preview":"committed",
    renderBundleSha256:createHash("sha256").update(bundle).digest("hex"),renderer:"production AuthoredWorld / Chromium SwiftShader",
    viewport:[1440,900],privatePierFiles:files.size,...ready,views,
    evidence:"Actual generated pier models and clubhouse geometry. Other registered commercial furnishings use their native fallback when their private source is unavailable. Software rendering is not physical-device performance evidence."};
  writeFileSync(join(output,"yacht-club-review.json"),JSON.stringify(report,null,2)+"\n");
  console.log(JSON.stringify({output,views:views.length,nativeObjects:ready.nativeObjects}));
}finally{
  socket?.close();if(!closed)browser.kill("SIGTERM");
  await Promise.race([browserClosed,new Promise(resolve=>setTimeout(resolve,2000))]);
  if(!closed)browser.kill("SIGKILL");server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
  rmSync(profile,{recursive:true,force:true});
}
