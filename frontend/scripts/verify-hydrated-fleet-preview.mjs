// Run with --fixture in credential-free CI or against the private Hornet scratch root.
// Only numeric measurements leave the browser. No screenshots or GLB data are saved.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { loadFleetHydrationPlan } from './hydrate-fleet-assets.mjs';
import { vehicleModelUrl } from '../src/vehicles/assetCatalog.ts';

const frontend = fileURLToPath(new URL('../', import.meta.url));
const url = vehicleModelUrl('hornet-quadcopter');
const entry = loadFleetHydrationPlan().get(url);
assert.ok(entry);
const fixture = process.argv[2] === '--fixture';
if (!fixture) {
  assert.equal(url, process.env.PILOT_URL);
  assert.equal(entry.sha256, process.env.PILOT_SHA);
  assert.equal(entry.size, Number(process.env.PILOT_SIZE));
}
const working = await mkdtemp(join(tmpdir(), 'fleet-render-'));
const publicDir = fixture ? join(working, 'public') :
  join(process.env.RUNNER_TEMP, 'fleet-hydration', 'frontend', 'public');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

function triangle() {
  const positions = Buffer.from(new Float32Array([-1,-1,0, 1,-1,0, 0,1,0]).buffer);
  const doc = JSON.stringify({
    asset: {version:'2.0'}, scene:0, scenes:[{nodes:[0]}], nodes:[{mesh:0}],
    meshes:[{primitives:[{attributes:{POSITION:0},material:0}]}],
    materials:[{doubleSided:true}], buffers:[{byteLength:positions.length}],
    bufferViews:[{buffer:0,byteOffset:0,byteLength:positions.length}],
    accessors:[{bufferView:0,componentType:5126,type:'VEC3',count:3,min:[-1,-1,0],max:[1,1,0]}],
  });
  const json = Buffer.from(doc.padEnd(Math.ceil(doc.length/4)*4,' '));
  const header = Buffer.alloc(20), binary = Buffer.alloc(8);
  header.write('glTF'); header.writeUInt32LE(2,4);
  header.writeUInt32LE(28+json.length+positions.length,8);
  header.writeUInt32LE(json.length,12); header.write('JSON',16);
  binary.writeUInt32LE(positions.length); binary.write('BIN\0',4);
  return Buffer.concat([header,json,binary,positions]);
}

let vite, chrome, timer;
try {
  let digest = entry.sha256;
  if (fixture) {
    const path = join(publicDir, url.slice(1)), bytes = triangle();
    await mkdir(dirname(path), {recursive:true});
    await writeFile(path, bytes, {flag:'wx'});
    digest = hash(bytes);
  }
  const token = randomUUID();
  const {promise,resolve,reject} = Promise.withResolvers();
  vite = await createServer({
    root:frontend, configFile:false, envFile:false, publicDir, appType:'mpa',
    logLevel:'error', cacheDir:join(working,'vite-cache'),
    optimizeDeps:{noDiscovery:true,include:['three','three/addons/loaders/GLTFLoader.js']},
    server:{host:'127.0.0.1',port:0,hmr:false,ws:false,watch:null,cors:false,
      fs:{strict:true,allow:[frontend, publicDir, working]}},
    plugins:[{name:'numeric-fleet-preview-result',configureServer(server) {
      server.middlewares.use((req,res,next)=>{
        if (req.method !== 'POST' || req.url !== '/__result/'+token) return next();
        let data = '';
        req.on('data',chunk=>{ if (data.length < 1024) data += chunk; });
        req.on('end',()=>{
          res.writeHead(204).end();
          try {
            if (data.length>1024) throw Error();
            resolve(JSON.parse(data));
          } catch { reject(Error('Invalid preview measurements')); }
        });
      });
    }}],
  });
  await vite.listen();
  const origin = 'http://127.0.0.1:'+vite.httpServer.address().port;
  const response = await fetch(origin+url,{redirect:'error'});
  assert.equal(response.status,200);
  assert.equal(hash(Buffer.from(await response.arrayBuffer())), digest);
  const page = origin+'/tests/fixtures/hydrated-hornet.html#'+token+'/'+digest;
  const args = ['--headless','--disable-dev-shm-usage','--enable-unsafe-swiftshader',
    '--use-angle=swiftshader','--disable-background-networking','--no-first-run',
    '--disable-extensions','--disable-sync','--no-default-browser-check',
    '--user-data-dir='+join(working,'browser'),page];
  chrome = spawn('google-chrome',args,{stdio:'ignore',
    env:{PATH:process.env.PATH,HOME:working,LANG:'en_US.UTF-8'}});
  chrome.once('error',()=>reject(Error('Chrome did not start')));
  chrome.once('exit',()=>reject(Error('Chrome exited before preview completed')));
  timer = setTimeout(()=>reject(Error('Fleet browser preview timed out')),60000);
  const report = await promise;
  if (!report.ok) throw Error('Fleet preview failed at '+String(report.stage).replace(/[^a-z-]/g,'').slice(0,24));
  assert.ok(Number.isSafeInteger(report.meshes) && report.meshes >= (fixture?1:11));
  assert.ok(Number.isSafeInteger(report.triangles) && report.triangles >= (fixture?1:100));
  assert.ok(Number.isSafeInteger(report.pixels) && report.pixels >= 100);
  console.log('Verified local Vite URL and Three.js WebGL preview',report.meshes,'meshes,',
    report.triangles,'triangles,',report.pixels,'visible pixels');
} finally {
  clearTimeout(timer);
  if (chrome?.pid && chrome.exitCode === null && chrome.signalCode === null) {
    await new Promise(done=>{chrome.once('exit',done);chrome.kill();});
  }
  await vite?.close();
  await rm(working,{recursive:true,force:true,maxRetries:4,retryDelay:250});
}
