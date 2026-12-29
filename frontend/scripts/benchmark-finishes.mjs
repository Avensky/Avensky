// Use the synthetic finish fixture by default. The optional coupe run
// requires the repository's full-detail model in the local checkout.
import { createServer } from "vite";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH||"playwright-core");
const coupe=process.argv.includes("--coupe");
const file=coupe?"tests/fixtures/coupe-render.mjs":"tests/fixtures/avensky-finishes.mjs";
const server=await createServer({configFile:false,resolve:{dedupe:["three"]},server:{host:"127.0.0.1",port:0},
  optimizeDeps:{entries:[file],force:coupe,include:coupe?[
    "three","three/examples/jsm/loaders/DRACOLoader.js","three/examples/jsm/loaders/GLTFLoader.js",
    "three/examples/jsm/libs/meshopt_decoder.module.js","three/examples/jsm/utils/SkeletonUtils.js",
  ]:[]}});
let browser;
try {
  await server.listen();
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN,
    args:["--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-dev-shm-usage"]});
  const page=await browser.newPage();
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("console",m=>{if(m.type()==="error" || /shader error|context lost/i.test(m.text()))errors.push(m.text());});
  const url=server.resolvedUrls.local[0];
  await page.route("**/*",route=>{
    const path=route.request().url();
    if(!path.startsWith(url))return route.abort();
    if(path===url+"bench")return route.fulfill({contentType:"text/html",body:"<body></body>"});
    if(path.endsWith("/favicon.ico"))return route.fulfill({status:204});
    return route.continue();
  });
  await page.goto(url+"bench");
  const stats=await page.evaluate(async path=>(await import(path)).measure(),"/"+file);
  console.log(JSON.stringify(stats));
  assert.deepEqual(errors,[]);
  if(coupe) {
    assert.equal(stats.contextError,0);
    assert.deepEqual(stats.views.map(v=>v.angle),["front","rear","side"]);
    assert.equal(stats.diagnostics.meshes,25);
    assert.deepEqual(stats.diagnostics.mismatch,[],"trim, arches, full kit and factory reset must match every part");
    assert.deepEqual(stats.diagnostics.missing,[]);
    assert.ok(stats.drawCounts.length===1 && stats.drawCounts[0]>0,"width and kit must preserve draw count");
    for(const v of stats.views) {
      assert.ok(v.trimOnly>20 && v.base>100 && v.wide>100 && v.trim>20 && v.build>200,"visible changes in each view");
      assert.equal(v.reset,0,"factory reset must restore the image");
    }
  } else {
    assert.equal(stats.designs,6);
    assert.equal(stats.rimSets,4);
    assert.equal(stats.liveTreadTextures,1);
    assert.equal(stats.treadMaps,1);
    assert.equal(stats.disposed,1);
    assert.equal(stats.afterRemoval,0);
    assert.equal(stats.contextError,0);
    assert.ok(stats.lightChange>0);
    assert.ok(stats.uniquePaints>=6);
    assert.equal(stats.warmCalls,stats.coldCalls);
  }
} finally {
  await browser?.close();
  await server.close();
}
