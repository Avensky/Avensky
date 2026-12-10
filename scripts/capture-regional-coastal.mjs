#!/usr/bin/env node
// Render the sealed coastal course with the actual AuthoredWorld components.
// These fixed inspection cameras are not ship/aircraft or physical-device runs.
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { existsSync, mkdtempSync, readFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve, join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { build } from "../frontend/node_modules/vite/dist/node/index.js";
import { exactRegionalCatalogs } from "../frontend/scripts/exact-regional-catalogs.mts";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2), index = args.indexOf("--output");
assert(index >= 0 && args[index + 1], "Use --output /path/to/review-directory");
assert(process.env.REGIONAL_MODEL_SOURCE_ROOT, "REGIONAL_MODEL_SOURCE_ROOT is required");
const chrome = [process.env.CHROME_BIN, "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"]
  .find(path => path && existsSync(path));
assert(chrome, "Chrome is required for the production scene capture");
const output = resolve(args[index + 1]);
mkdirSync(output, { recursive: true });
const fixture = JSON.parse(readFileSync(resolve(repo, "frontend/tests/fixtures/regional-coastal-route.json"), "utf8"));
const dependencies = fixture.regional_manifest.asset_dependencies;
assert.equal(dependencies.length, 2, "The review uses only the two already verified models");
const responses = new Map();
for (const dependency of dependencies) {
  assert(/^\/models\/[A-Za-z0-9_./-]+\.glb$/.test(dependency.url) && !dependency.url.split("/").includes(".."));
  const bytes = readFileSync(resolve(process.env.REGIONAL_MODEL_SOURCE_ROOT, "." + dependency.url));
  assert.equal(bytes.length, dependency.size);
  assert.equal(createHash("sha256").update(bytes).digest("hex"), dependency.sha256);
  responses.set(dependency.url, bytes);
}

const entry = "virtual:regional-coastal-review";
const source = `
  import React from "react";
  import * as THREE from "three";
  import { createRoot, extend, advance } from "@react-three/fiber";
  import { AuthoredWorld } from "/src/world/AuthoredWorld.tsx";
  import { RegionalModelContext, regionalModelsCommitted } from "/src/world/regionalModelContext.tsx";
  import { createRegionalByteTransport } from "/src/world/regionalByteTransport.ts";
  import { createRegionalModelPool, prepareRegionalModels } from "/src/world/regionalPreparedModels.ts";
  import { regionalSourceHash, validateRegionalManifestStructure } from "/src/world/regionalManifest.ts";
  import { coastalRouteViews } from "/src/worldBuilder/generation/regionalCoastalRouteGeometry.ts";
  import { useWorldStore } from "/src/store/world/worldStore.ts";
  import fixture from "/tests/fixtures/regional-coastal-route.json";
  extend(THREE);
  const require = (value, message) => { if (!value) throw Error(message); };
  const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
  globalThis.__coastalReady = (async () => {
    validateRegionalManifestStructure(fixture);
    require(await regionalSourceHash(fixture) === fixture.regional_manifest.source_hash, "The sealed scene source failed verification");
    const requests = [];
    const transport = createRegionalByteTransport({
      cache: { read: async () => undefined, write: async () => {}, remove: async () => {} },
      resolveUrl: url => url,
      fetch: (url, options) => { requests.push(url); return fetch(url, options); },
    });
    const pool = createRegionalModelPool({ load: transport.load, resolveUrl: url => url });
    const prepared = await prepareRegionalModels(fixture, fixture.authored_layout.objects, new AbortController().signal, pool);
    const models = { resources: prepared.resources, committed: new Map() };
    const canvas = document.querySelector("canvas");
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1); renderer.setSize(1280, 720, false);
    renderer.setClearColor("#8fb9d0");
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1;
    const camera = new THREE.PerspectiveCamera(55, 1280/720, .1, 3000);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#8fb9d0");
    scene.fog = new THREE.Fog("#8fb9d0", 850, 1700);
    const root = createRoot(canvas);
    useWorldStore.setState({ map: fixture });
    await root.configure({ gl: renderer, camera, scene, size: { width:1280, height:720, top:0, left:0 },
      dpr:1, frameloop:"never" });
    root.render(React.createElement(React.Fragment, null,
      React.createElement("hemisphereLight", { args:["#d8edff", "#a29374", 2.4] }),
      React.createElement("directionalLight", { position:[-180, 240, 120], intensity:3.5, color:"#fff2d5" }),
      React.createElement(RegionalModelContext.Provider, { value:models },
        React.createElement(AuthoredWorld, { layout:fixture.authored_layout, tileX:0, tileZ:0,
          mode:"glb", cell:fixture.cell, surface:fixture.surface.road_y })),
    ));
    for (let i=0; i<120 && !regionalModelsCommitted(prepared.resources, models.committed); i++) await frame();
    require(regionalModelsCommitted(prepared.resources, models.committed), "Actual scene models did not commit");
    require(scene.getObjectByName("authored-world"), "The production authored scene is absent");
    globalThis.__coastalCapture = async id => {
      const view = coastalRouteViews.find(view => view.id === id);
      require(view, "Unknown repeatable camera");
      camera.position.fromArray(view.position); camera.lookAt(...view.target); camera.updateMatrixWorld();
      // Fixed simulation time and two actual frames give deterministic weather uniforms.
      advance(10, true); await frame(); advance(10, true);
      renderer.render(scene, camera);
      const gl = renderer.getContext(), pixels = new Uint8Array(1280*720*4);
      gl.readPixels(0,0,1280,720,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      const background = [pixels[0],pixels[1],pixels[2]];
      let scenePixels=0;
      for(let i=0;i<pixels.length;i+=4) if (Math.max(...background.map((v,k)=>Math.abs(pixels[i+k]-v)))>15) scenePixels++;
      require(renderer.info.render.calls > 5 && scenePixels > 10000, "Course geometry did not reach the framebuffer");
      require(gl.getError()===gl.NO_ERROR, "Production scene raised a WebGL error");
      return { id, name:view.name, position:view.position, target:view.target,
        drawCalls:renderer.info.render.calls, triangles:renderer.info.render.triangles,
        geometries:renderer.info.memory.geometries, textures:renderer.info.memory.textures, scenePixels,
        png:canvas.toDataURL("image/png").split(",")[1] };
    };
    globalThis.__coastalCleanup = async () => {
      root.unmount(); await new Promise(resolve=>setTimeout(resolve,600)); prepared.release();
      require(pool.snapshot().owners===0, "The capture retained decoded-model owners");
      return { requests, decodedPool:pool.snapshot() };
    };
    return { views:coastalRouteViews.map(view=>view.id), modelPlacements:prepared.resources.size,
      objects:fixture.authored_layout.objects.length, modelRequests:requests.length };
  })();
`;
console.error("Bundling the production coastal scene");
const built = await build({ root: resolve(repo, "frontend"), configFile: false, logLevel: "error",
  esbuild: { jsx: "automatic" },
  plugins: [exactRegionalCatalogs(), { name: "regional-coastal-review", resolveId: id => id === entry ? "\0"+entry : undefined,
    load: id => id === "\0"+entry ? source : undefined }],
  build: { write:false, minify:true, assetsInlineLimit:Infinity,
    rollupOptions: { input:entry, output:{ format:"es", inlineDynamicImports:true } } },
});
const bundle = (Array.isArray(built) ? built[0] : built).output.find(item=>item.type==="chunk").code;
console.error("Starting the bounded Chromium scene capture");
const html = '<!doctype html><html><body style="margin:0"><canvas width="1280" height="720"></canvas><script type="module" src="/scene.js"></script></body></html>';
const requestedModels = [];
const server = createServer((request,response) => {
  if (request.url==="/") { response.setHeader("content-type","text/html"); response.end(html); }
  else if (request.url==="/scene.js") { response.setHeader("content-type","text/javascript"); response.end(bundle); }
  else if (responses.has(request.url)) {
    const bytes=responses.get(request.url); requestedModels.push(request.url);
    response.setHeader("content-type","model/gltf-binary"); response.setHeader("content-length",bytes.length); response.end(bytes);
  } else { response.statusCode=404; response.end(); }
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const profile=mkdtempSync(join(tmpdir(),"coastal-review-"));
const browser=spawn(chrome,["--headless","--no-sandbox","--disable-dev-shm-usage","--use-angle=swiftshader",
  "--enable-unsafe-swiftshader","--no-first-run","--remote-debugging-port=0","--user-data-dir="+profile,"about:blank"],
  {stdio:["ignore","ignore","pipe"]});
let socket, closed=false;
const browserClosed=new Promise(resolve=>browser.once("close",()=>{closed=true;resolve();}));
try {
  const endpoint=await new Promise((resolve,reject)=>{
    let log=""; const timeout=setTimeout(()=>reject(Error("Chrome startup timed out")),20000);
    browser.stderr.on("data",chunk=>{log=(log+chunk).slice(-16000);const match=log.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if(match){clearTimeout(timeout);resolve(match[1]);}});
    browser.once("error",error=>{clearTimeout(timeout);reject(error);});
    browser.once("close",()=>{clearTimeout(timeout);reject(Error("Chrome closed during startup: "+log.slice(-1000)));});
  });
  socket=new WebSocket(endpoint); await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
  let next=0;const pending=new Map();
  socket.onmessage=event=>{const data=JSON.parse(event.data),work=pending.get(data.id);if(!work)return;
    pending.delete(data.id);clearTimeout(work.timer);data.error?work.reject(Error(data.error.message)):work.resolve(data.result);};
  const call=(method,params={},sessionId)=>new Promise((resolve,reject)=>{
    const id=++next,timer=setTimeout(()=>{pending.delete(id);reject(Error(method+" timed out"));},60000);
    pending.set(id,{resolve,reject,timer});socket.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}: {})}));
  });
  const {targetId}=await call("Target.createTarget",{url:"about:blank"});
  const {sessionId}=await call("Target.attachToTarget",{targetId,flatten:true});
  const evaluate=async expression=>{const result=await call("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true},sessionId);
    if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;};
  await call("Page.enable",{},sessionId);
  await call("Page.addScriptToEvaluateOnNewDocument",{source:'window.addEventListener("error", event=>{globalThis.__coastalError=event.error?.stack??event.message;});'},sessionId);
  await call("Page.navigate",{url:`http://127.0.0.1:${server.address().port}/`},sessionId);
  const ready=await evaluate('new Promise((resolve,reject)=>{const started=Date.now();const poll=()=>{if(globalThis.__coastalError)reject(Error(globalThis.__coastalError));else if(globalThis.__coastalReady)globalThis.__coastalReady.then(resolve,reject);else if(Date.now()-started>45000)reject(Error("Scene startup timed out"));else setTimeout(poll,50);};poll();})');
  const views=[];
  for(const id of ready.views){
    const {png,...report}=await evaluate(`globalThis.__coastalCapture(${JSON.stringify(id)})`);
    const bytes=Buffer.from(png,"base64"),filename=id+".png";
    writeFileSync(join(output,filename),bytes);
    views.push({...report,file:filename,sha256:createHash("sha256").update(bytes).digest("hex")});
  }
  const cleanup=await evaluate("globalThis.__coastalCleanup()");
  assert.equal(requestedModels.length,2,"Repeated placements must share verified model transfers");
  const report={schemaVersion:1,verified:true,sourceCommit:execFileSync("git",["rev-parse","HEAD"],{cwd:repo,encoding:"utf8"}).trim(),
    sourceTree:execFileSync("git",["rev-parse","HEAD^{tree}"],{cwd:repo,encoding:"utf8"}).trim(),
    sourceHash:fixture.regional_manifest.source_hash,world:fixture.regional_manifest.world_id,
    renderer:"production AuthoredWorld / Chromium SwiftShader",viewport:[1280,720],dpr:1,
    evidence:"Full authored layout loaded for fixed inspection views; separate live test covers residency and driving. No physical-device, boat, or aircraft claim.",
    ...ready,views,cleanup};
  writeFileSync(join(output,"regional-coastal-review.json"),JSON.stringify(report,null,2)+"\n");
  console.log(JSON.stringify(report));
} finally {
  socket?.close();browser.kill("SIGTERM");
  await Promise.race([browserClosed,new Promise(resolve=>setTimeout(resolve,2000))]);
  if(!closed)browser.kill("SIGKILL");
  server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
  rmSync(profile,{recursive:true,force:true});
}
