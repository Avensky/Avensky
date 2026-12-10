#!/usr/bin/env node
// Inspect the real River Valley generator and production scene at fixed clocks.
// --source-root allows the same cameras to compare an earlier checkout.
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { existsSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve, join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { build } from "../frontend/node_modules/vite/dist/node/index.js";

const scriptRepo = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); return i < 0 ? fallback : args[i + 1]; };
assert(option("--output"), "Use --output /path/to/review-directory");
const repo = resolve(option("--source-root", scriptRepo));
const output = resolve(option("--output"));
const frames = Number(option("--frames", 0));
assert(Number.isInteger(frames) && frames >= 0 && frames <= 180, "--frames must be 0..180");
const shadows = !args.includes("--no-shadows");
const chrome = [process.env.CHROME_BIN, "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"]
  .find(path => path && existsSync(path));
assert(chrome, "Chrome is required for the production scene capture");
mkdirSync(output, { recursive: true });
const entry = "virtual:river-lighting-review";
const source = `
  import React from "react";
  import * as THREE from "three";
  import { Lensflare } from "three/examples/jsm/objects/Lensflare.js";
  import { createRoot, extend, advance } from "@react-three/fiber";
  import { AuthoredWorld } from "/src/world/AuthoredWorld.tsx";
  import { WorldAtmosphere } from "/src/world/WorldAtmosphere.tsx";
  import { riverValley, valleyMap, valleyAlignment, valleyStats } from "/src/worldBuilder/generation/riverValley.ts";
  import { valleyDefault } from "/src/worldBuilder/document/valleyProfile.ts";
  import { useWorldStore } from "/src/store/world/worldStore.ts";
  import { useNetworkStore } from "/src/store/session/networkStore.ts";
  import { useRenderSettingsStore } from "/src/store/presentation/renderSettingsStore.ts";
  import { waterSurfaceAt } from "/src/worldBuilder/generation/waterRegions.ts";
  extend(THREE);
  const require = (value, message) => { if (!value) throw Error(message); };
  const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
  const layout = riverValley();
  const map = valleyMap(layout);
  const rows = valleyAlignment(valleyDefault);
  const waters = layout.objects.filter(o => o.piece === "coastal-water-visual" || o.piece === "excavated-water");
  const at = rows[24], road = rows[11].road, ahead = rows[24].road;
  const views = [
    {id:"river-bank",name:"River bank and shallow margins",position:[at.x+at.half+2,3.5,at.z-8],target:[rows[35].x,1,rows[35].z],time:480},
    {id:"river-drive",name:"Road beside the river",position:[road[0]-2,road[1]+1.6,road[2]],target:[ahead[0],ahead[1]+1.2,ahead[2]],time:480},
    {id:"river-crossing",name:"Crossing, banks and both wooded slopes",position:[85,37,118],target:[0,3,0],time:480},
    {id:"river-overview",name:"Valley and continuous road",position:[156,148,260],target:[0,10,-10],time:480},
    {id:"river-golden-hour",name:"Low sunlight across the valley",position:[92,44,92],target:[-100,13,-25],time:1200},
    {id:"river-overcast",name:"River in overcast weather",position:[at.x+at.half+2,3.5,at.z-8],target:[rows[35].x,1,rows[35].z],time:145},
  ];
  globalThis.__riverReady = (async () => {
    const canvas = document.querySelector("canvas");
    const renderer = new THREE.WebGLRenderer({ canvas, antialias:true, preserveDrawingBuffer:true });
    renderer.setPixelRatio(1); renderer.setSize(1280,720,false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.shadowMap.enabled = ${shadows}; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const camera = new THREE.PerspectiveCamera(55,1280/720,.1,2400);
    const scene = new THREE.Scene();
    const root = createRoot(canvas);
    useWorldStore.setState({ map });
    useRenderSettingsStore.setState({cityQuality:"balanced",environmentMode:"glb",lowDetail:false,shadows:${shadows}});
    const setTime = time => useNetworkStore.setState({ snapshot:{simulation_time_s:time,tick:Math.round(time*60),tick_dt_s:1/60,entities:[]} });
    setTime(480);
    await root.configure({gl:renderer,camera,scene,dpr:1,shadows:${shadows},frameloop:"never",size:{width:1280,height:720,top:0,left:0}});
    require(renderer.shadowMap.enabled===${shadows},"Capture shadow setting was not applied");
    root.render(React.createElement(React.Fragment,null,
      React.createElement(WorldAtmosphere,{preset:map.sky,shadows:${shadows},detailedReflections:true}),
      React.createElement(AuthoredWorld,{layout,tileX:0,tileZ:0,mode:"glb",cell:map.cell,surface:map.surface.road_y})
    ));
    for(let i=0;i<120&&!scene.getObjectByName("authored-world");i++) await frame();
    require(scene.getObjectByName("authored-world"),"The production scene did not mount");
    let advanceTime=0;
    const settle = async (position,target,time,steps=4) => {
      camera.position.fromArray(position);camera.lookAt(...target);camera.updateMatrixWorld();setTime(time);
      for(let i=0;i<steps;i++){advanceTime+=1/30;advance(advanceTime,true);await frame();}
      renderer.render(scene,camera);
      require(renderer.getContext().getError()===0,"Production river raised a WebGL error");
    };
    const metrics = () => {
      const sun=scene.getObjectByName("geographic-sun")??scene.getObjectByName("world-sun");
      const flares=[];scene.traverse(o=>{if(o.userData?.sunFlare) flares.push({name:o.name,visible:o.visible,state:o.userData.sunFlare});});
      return {drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles,effectiveShadows:renderer.shadowMap.enabled,
        geometries:renderer.info.memory.geometries,textures:renderer.info.memory.textures,
        sun:sun?{position:sun.position.toArray(),target:sun.target.position.toArray(),castShadow:sun.castShadow,
          shadowSize:sun.shadow.mapSize.toArray(),color:sun.color.toArray(),intensity:sun.intensity}:null,
        flares};
    };
    globalThis.__riverCapture = async id => {
      const view=views.find(v=>v.id===id);require(view,"Unknown review camera");
      await settle(view.position,view.target,view.time);
      require(renderer.info.render.calls>5,"River geometry did not render");
      return {...view,...metrics(),png:canvas.toDataURL("image/png").split(",")[1]};
    };
    globalThis.__riverMovieFrame = async (index,total) => {
      const t=index/Math.max(1,total-1),n=18+t*30,lo=Math.floor(n),mix=n-lo;
      const a=rows[lo],b=rows[Math.min(rows.length-1,lo+1)],x=a.x+(b.x-a.x)*mix,z=a.z+(b.z-a.z)*mix;
      const half=a.half+(b.half-a.half)*mix;
      const look=rows[Math.min(rows.length-1,lo+10)];
      // Two 1/30 s updates per 15 fps movie frame preserve real-time ripple speed.
      await settle([x+half+3,5.5,z-10],[look.x,1.5,look.z],480+index/15,2);
      return canvas.toDataURL("image/png").split(",")[1];
    };
    globalThis.__riverCleanup = async () => {
      const resources=new Set(),released=new Set(),shared=new Set();
      scene.traverse(o=>{
        // The installed addon owns one immutable quad shared by every flare.
        // Its instance teardown deliberately retains that module-level geometry.
        if(o.geometry===Lensflare.Geometry)shared.add(o.geometry);
        else if(o.geometry)resources.add(o.geometry);
        for(const material of [o.material,o.customDepthMaterial].flat())if(material?.dispose)resources.add(material);
      });
      for(const r of resources)r.addEventListener("dispose",()=>released.add(r));
      root.unmount();await new Promise(resolve=>setTimeout(resolve,650));
      const remaining=scene.children.filter(o=>o.name!=="").map(o=>o.name);
      require(released.size===resources.size,"Scene retained an instance-owned geometry or material");
      require(remaining.length===0,"Scene retained a named object after teardown");
      renderer.dispose();
      return {trackedResources:resources.size,releasedResources:released.size,
        sharedAddonGeometries:shared.size,remainingNamedObjects:remaining};
    };
    return {views:views.map(v=>v.id),objects:layout.objects.length,waterKinds:[...new Set(waters.map(o=>o.piece))],
      waterSamples:[0,60,145,480,1200].map(seconds=>({seconds,height:waterSurfaceAt(waters,rows[36].x,rows[36].z,seconds)})),
      route:valleyStats(rows),mapId:map.map_id,recipe:layout.valley};
  })();
`;
console.error("Bundling the production river scene from",repo);
const built = await build({root:resolve(repo,"frontend"),configFile:false,logLevel:"error",esbuild:{jsx:"automatic"},
  plugins:[{name:"river-lighting-review",resolveId:id=>id===entry?"\0"+entry:undefined,load:id=>id==="\0"+entry?source:undefined}],
  build:{write:false,minify:true,assetsInlineLimit:Infinity,rollupOptions:{input:entry,output:{format:"es",inlineDynamicImports:true}}}});
const bundle=(Array.isArray(built)?built[0]:built).output.find(v=>v.type==="chunk").code;
const html='<!doctype html><html><body style="margin:0"><canvas width="1280" height="720"></canvas><script type="module" src="/scene.js"></script></body></html>';
const server=createServer((request,response)=>{
  if(request.url==="/"){response.setHeader("content-type","text/html");response.end(html);}
  else if(request.url==="/scene.js"){response.setHeader("content-type","text/javascript");response.end(bundle);}
  else {response.statusCode=404;response.end();}
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const profile=mkdtempSync(join(tmpdir(),"river-lighting-"));
const browser=spawn(chrome,["--headless","--no-sandbox","--disable-dev-shm-usage","--use-angle=swiftshader",
  "--enable-unsafe-swiftshader","--no-first-run","--remote-debugging-port=0","--user-data-dir="+profile,"about:blank"],{stdio:["ignore","ignore","pipe"]});
let socket,closed=false;
const browserClosed=new Promise(resolve=>browser.once("close",()=>{closed=true;resolve();}));
try {
  const endpoint=await new Promise((resolve,reject)=>{
    let log="";const timer=setTimeout(()=>reject(Error("Chrome startup timed out")),20000);
    browser.stderr.on("data",chunk=>{log=(log+chunk).slice(-16000);const match=log.match(/DevTools listening on (ws:\/\/[^\s]+)/);if(match){clearTimeout(timer);resolve(match[1]);}});
    browser.once("error",error=>{clearTimeout(timer);reject(error);});
    browser.once("close",()=>{clearTimeout(timer);reject(Error("Chrome closed: "+log.slice(-1000)));});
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
  await call("Page.addScriptToEvaluateOnNewDocument",{source:'window.addEventListener("error",e=>{globalThis.__riverError=e.error?.stack??e.message;});'},sessionId);
  await call("Page.navigate",{url:`http://127.0.0.1:${server.address().port}/`},sessionId);
  const ready=await evaluate('new Promise((resolve,reject)=>{const start=Date.now();const poll=()=>{if(globalThis.__riverError)reject(Error(globalThis.__riverError));else if(globalThis.__riverReady)globalThis.__riverReady.then(resolve,reject);else if(Date.now()-start>45000)reject(Error("Scene startup timed out"));else setTimeout(poll,50);};poll();})');
  const views=[];
  for(const id of ready.views){
    const {png,...view}=await evaluate(`globalThis.__riverCapture(${JSON.stringify(id)})`);
    const bytes=Buffer.from(png,"base64"),file=id+".png";writeFileSync(join(output,file),bytes);
    views.push({...view,file,sha256:createHash("sha256").update(bytes).digest("hex")});
    console.error("Captured",id,view.drawCalls,"draws");
  }
  if(frames){
    const movieDir=join(output,"frames");mkdirSync(movieDir,{recursive:true});
    for(let i=0;i<frames;i++){
      const png=await evaluate(`globalThis.__riverMovieFrame(${i},${frames})`);
      writeFileSync(join(movieDir,`${String(i).padStart(4,"0")}.png`),Buffer.from(png,"base64"));
      if(i%15===0)console.error("Recorded river frame",i,"of",frames);
    }
  }
  const cleanup=await evaluate("globalThis.__riverCleanup()");
  assert.equal(cleanup.remainingNamedObjects.length,0,"Scene objects survived unmount");
  const workingChanges=execFileSync("git",["status","--porcelain"],{cwd:repo,encoding:"utf8"}).trim().split("\n").filter(Boolean);
  const report={schemaVersion:1,sourceCommit:execFileSync("git",["rev-parse","HEAD"],{cwd:repo,encoding:"utf8"}).trim(),
    sourceTree:execFileSync("git",["rev-parse","HEAD^{tree}"],{cwd:repo,encoding:"utf8"}).trim(),
    sourceState:workingChanges.length?"working-tree-preview":"committed",workingChanges,
    renderBundleSha256:createHash("sha256").update(bundle).digest("hex"),renderer:"production AuthoredWorld + WorldAtmosphere / Chromium SwiftShader",
    viewport:[1280,720],dpr:1,quality:"balanced",shadows,frames,fps:15,...ready,views,cleanup,
    evidence:"Generated editable River Valley, fixed clocks/cameras, actual production scene and real React teardown. Software rendering; not physical-device frame-time evidence. No purchased River Mountains assets are claimed."};
  writeFileSync(join(output,"river-lighting-review.json"),JSON.stringify(report,null,2)+"\n");
  console.log(JSON.stringify({output,views:views.length,frames,waterKinds:ready.waterKinds,cleanup}));
} finally {
  socket?.close();if(!closed)browser.kill("SIGTERM");
  await Promise.race([browserClosed,new Promise(resolve=>setTimeout(resolve,2000))]);
  if(!closed)browser.kill("SIGKILL");server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
  rmSync(profile,{recursive:true,force:true});
}
