// Private offline baker. See docs/VEHICLE_CUSTOMIZATION_INTAKE.md for inputs and review.
import { createServer } from 'node:http';
import { basename, dirname, resolve, join, sep } from 'node:path';
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { build } from 'vite';
import { readRelease, root } from './staging-release.mjs';
import { encodePortrait, portraitJobs, reviewSheet, verifyModel } from './roster-portraits.mjs';
import { portraitTextures } from './portrait-textures.mjs';

const [releaseFile, catalogFile, objects, target] = process.argv.slice(2);
if (!target || !process.env.CHROMIUM) throw Error('Set CHROMIUM and supply release, catalog, objects and output paths');
const output = join(realpathSync(dirname(resolve(target))),basename(resolve(target)));
if (output === resolve(root) || output.startsWith(resolve(root) + sep)) throw Error('Keep private renders outside the checkout');
const jobs = portraitJobs(readRelease(releaseFile),JSON.parse(readFileSync(catalogFile,'utf8')));
mkdirSync(output,{mode:0o700});
const frontend = resolve(root,'frontend');
const bundle = await build({
  configFile:false, root:frontend, publicDir:false, logLevel:'error',
  define:{'process.env.NODE_ENV':'"production"','__STAGING_ASSET_RELEASE__':'null'},
  build:{minify:false,write:false,rollupOptions:{output:{inlineDynamicImports:true}},
    lib:{entry:'scripts/render-vehicle-portrait.mjs',name:'Studio',formats:['iife']}},
});
const studio = bundle[0].output[0].code;
let model;
const server = createServer(({url},res) => {
  res.setHeader('Cache-Control','no-store');
  if (url === '/') return res.end('<!doctype html><title>Portrait studio</title>');
  if (url === '/source.glb' && model) return res.writeHead(200,{'Content-Type':'model/gltf-binary'}).end(model);
  if (url === '/studio.js') return res.writeHead(200,{'Content-Type':'text/javascript'}).end(studio);
  if (/^\/draco\/draco_(?:decoder\.wasm|decoder\.js|wasm_wrapper\.js)$/.test(url)) {
    const bytes = readFileSync(join(frontend,'public',url));
    return res.writeHead(200,{'Content-Type':url.endsWith('.js')?'text/javascript':'application/wasm'}).end(bytes);
  }
  res.writeHead(404).end();
});
await new Promise(ok => server.listen(0,'127.0.0.1',ok));
const base = 'http://127.0.0.1:' + server.address().port;
const manifest = [], evidence = [];
let browser, page, count = 0;
try {
  for (const {pin,options} of jobs) {
    const bytes = readFileSync(join(objects,pin.sha256));
    verifyModel(bytes,pin);
    model = await portraitTextures(bytes);
    if (!page || count >= 10) {
      await browser?.close();
      browser = await chromium.launch({executablePath:process.env.CHROMIUM,
        args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
      page = await browser.newPage();
      await page.route('**/*', route => route.request().url().startsWith(base+'/') ? route.continue() : route.abort());
      await page.goto(base);
      await page.addScriptTag({url:base+'/studio.js'});
      count = 0;
    }
    const {image,...stats} = await page.evaluate(o => window.Studio.portrait(o), options);
    model = undefined;
    manifest.push(await encodePortrait(options.id,Buffer.from(image,'base64'),output));
    evidence.push({id:options.id,source:pin.sha256,...stats});
    count = pin.size > 44000000 ? 10 : count+1;
  }
} finally {
  await browser?.close();
  server.close();
}
await reviewSheet(evidence.map(row => row.id),output);
for (const [name,rows] of [['portraits',manifest],['evidence',evidence]]) {
  writeFileSync(join(output,name+'.json'),JSON.stringify(rows,null,2)+'\n',{mode:0o600,flag:'wx'});
}
