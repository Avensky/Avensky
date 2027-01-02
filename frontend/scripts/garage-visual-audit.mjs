import { batchMetrics, expectsEngine, pageFault } from "./garage-audit-metrics.mjs";
import { textureReport } from "./fleet-textures.mjs";
import { chromium } from 'playwright-core';
import { readFileSync, writeFileSync, existsSync, mkdirSync, symlinkSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';

const hosted = process.env.GITHUB_ACTIONS === "true";
const rows=JSON.parse(readFileSync('batch.json'));
const release=JSON.parse(readFileSync('asset-release.json'));
const start=()=>chromium.launch({channel:"chrome",args:["--enable-unsafe-swiftshader","--use-angle=swiftshader"]});
const bays=JSON.parse(readFileSync("frontend/src/vehicles/engine/fleetBays.json"));
const portraitPath=id=>"/textures/vehicles/portraits/"+id+".webp";
const portraits=new Map(rows.map(({id})=>{
  const path=portraitPath(id);
  const pin=release.assets[path];
  if(!pin)throw Error("Missing factory portrait release");
  const bytes=readFileSync(join(process.env.RUNNER_TEMP,"fleet",pin.sha256));
  if(bytes.length!==pin.size || createHash("sha256").update(bytes).digest("hex")!==pin.sha256)
    throw Error("Factory portrait release mismatch");
  return ["/__staging-assets/"+release.id+path, bytes];
}));
// Serve the default room through the same local staging gateway as the vehicle.
// Never stub, bypass, or suppress failed model loads.
if (hosted || existsSync("room.json")) {
  for (const {url, size, sha256} of JSON.parse(readFileSync("room.json"))) {
    const source=join(process.env.RUNNER_TEMP,"fleet",sha256);
    const bytes=readFileSync(source);
    if(bytes.length!==size || createHash("sha256").update(bytes).digest("hex")!==sha256 ||
       release.assets[url]?.sha256!==sha256 || release.assets[url].size!==size)
      throw Error("Garage fixture release mismatch");
    const path=join("web","__staging-assets",release.id,url);
    mkdirSync(dirname(path),{recursive:true});
    symlinkSync(source,path);
  }
}
const results=[];
for(const row of rows){
  const result={id:row.id,release:release.id,shots:[],errors:[]};
  results.push(result);
  const browser=await start();
  // Serve a verified GLB on loopback like the staging gateway. Encoding
  // large assets as DevTools messages can exhaust the browser process.
  const local=join('web','__staging-assets',release.id,row.url);
  let phase="model";
  const page=await browser.newPage({viewport:{width:1024,height:576}});
  try{
    const bytes=readFileSync(join(process.env.RUNNER_TEMP,"fleet",row.sha256));
    const hash=createHash("sha256").update(bytes).digest("hex");
    if(hash!==row.sha256||bytes.length!==row.size||release.assets[row.url]?.sha256!==hash||release.assets[row.url].size!==bytes.length)
      throw Error("Release mismatch");
    mkdirSync(dirname(local),{recursive:true});
    symlinkSync(join(process.env.RUNNER_TEMP,"fleet",row.sha256),local);
    result.sha256=hash;
    result.size=bytes.length;
    result.textures=textureReport(bytes);
    result.errors.push(...result.textures.problems);
    if(result.textures.missingUV.length || result.textures.unassigned)
      result.errors.push("Missing UVs or material assignments");
    await page.route('**/__staging-assets/**',route=>{
      const url=decodeURIComponent(new URL(route.request().url()).pathname);
      if(portraits.has(url))
        return route.fulfill({body:portraits.get(url),contentType:"image/webp"});
      if(url==='/__staging-assets/'+release.id+row.url){
        result.requested=true;
        return route.continue();
      }
      const path='frontend/public/'+url.split('/').slice(3).join('/');
      return existsSync(path)?route.fulfill({path}):route.continue();
    });
    await page.route('**/__alpha/entry/logo.svg',route=>route.fulfill({path:'frontend/public/images/logo.svg'}));
    page.on('pageerror',e=>{
      result.errors.push(e.name);
      (result.faults ??= []).push({type:pageFault(e),integration:phase==="fleet-integration"});
    });
    page.on('console',m=>{if(/shader error|VALIDATE_STATUS|shader is not compiled|context lost/i.test(m.text()))result.errors.push("WebGL error");});
    page.on("console",m=>{
      if(/GLTFLoader.*couldn.t load texture|GLTFLoader.*could not load texture|texture.*failed to decode/i.test(m.text()))
        result.errors.push("Texture decode failed");
    });
    await page.goto("http://127.0.0.1:8312/?vehicle-review="+row.id+"&camera-audit=1",{waitUntil:"domcontentloaded"});
    const picker=page.locator('[data-preview-ready="'+row.id+'"]');
    await picker.waitFor({timeout:65000});
    if(!result.requested)throw Error("Missing staging asset request");
    await page.waitForTimeout(2800);
    const selected=page.locator('.vehicle-choice[data-fleet-craft="'+row.id+'"][aria-pressed=true]');
    await selected.waitFor({state:"visible",timeout:10000});
    const factory=selected.locator('img[data-roster-portrait="'+row.id+'"]');
    const factoryCard=await factory.evaluate(async (image,path)=>{
      await image.decode();
      return new URL(image.currentSrc).pathname===path && image.naturalWidth===512 && image.naturalHeight===300;
    },"/__staging-assets/"+release.id+portraitPath(row.id),{timeout:10000});
    const shot=async view=>{
      const frame=await page.screenshot({
        type:"jpeg",quality:89,timeout:45000,
        ...(hosted ? {} : {path:"captures/"+row.id+"-"+view+".jpg"}),
      });
      // Decode the actual canvas composite in memory. A ready flag alone can
      // remain set after a renderer/context failure. Reject a blank center.
      const visible=await page.evaluate(async encoded=>{
        const bytes=Uint8Array.from(atob(encoded), c=>c.charCodeAt(0));
        const image=await createImageBitmap(new Blob([bytes],{type:"image/jpeg"}));
        const ctx=new OffscreenCanvas(32,18).getContext("2d");
        ctx.drawImage(image,image.width/4,image.height/4,image.width/2,image.height/2,0,0,32,18);
        image.close();
        const pixels=ctx.getImageData(0,0,32,18).data;
        let min=765,max=0;
        for(let n=0;n<pixels.length;n+=4){
          const light=pixels[n]+pixels[n+1]+pixels[n+2];
          min=Math.min(min,light); max=Math.max(max,light);
        }
        return max-min>6;
      },frame.toString("base64"));
      if(!visible)result.errors.push("Blank inspection frame");
      result.shots.push(view);
      if(view==="Rims"){
        // Sample the fixed inspection camera, inside the tire. Flag outliers
        // for visual review only. Black race wheels can be intentional.
        result.wheel=await page.evaluate(async encoded=>{
          const bytes=Uint8Array.from(atob(encoded), c=>c.charCodeAt(0));
          const image=await createImageBitmap(new Blob([bytes],{type:"image/jpeg"}));
          const radius=88, size=2*radius;
          const ctx=new OffscreenCanvas(size,size).getContext("2d");
          ctx.drawImage(image,radius-image.width/2,radius-image.height/2);
          image.close();
          const pixels=ctx.getImageData(0,0,size,size).data;
          let sum=0, dark=0, bright=0, count=0;
          for(let i=0;i<size*size;i++){
            if((i%size-radius)**2+(Math.floor(i/size)-radius)**2>=radius**2)continue;
            const [r,g,b]=[pixels[i*4],pixels[i*4+1],pixels[i*4+2]];
            sum+=(r+g+b)/3;
            if(Math.max(r,g,b)<28)dark++;
            if(Math.min(r,g,b)>223)bright++;
            count++;
          }
          const mean=Math.round(sum/count);
          const review=mean>145||bright/count>.035?"highlights":dark/count>.65?"shadows":null;
          return {mean,dark:dark/count,bright:bright/count,review};
        },frame.toString("base64"));
        if(!hosted && result.wheel.review)console.log("::notice::"+row.id+" check wheel "+result.wheel.review);
      }
    };
    phase="catalog";
    await shot("browse");
    phase="enter-inspection";
    // The ready preview and its single primary shortcut share a workshop.
    const workshop=page.locator(".hero-workshop").filter({has:picker});
    await workshop.locator('[data-vehicle-inspect][aria-pressed=false]').click();
    const catalog=workshop.getByRole("button",{name:"‹ Catalog",exact:true,pressed:true});
    await catalog.waitFor({state:"visible",timeout:10000});
    phase="portrait-capture";
    // The software renderer shares its queue with the full exterior frame.
    // Measure one capture, with the same bound as the hosted fleet check.
    // A slow result is visible in the report. A missing one still fails.
    const captureStart=performance.now();
    try {
      await page.locator('[data-portrait-ready="'+row.id+'"]').waitFor({state:"attached",timeout:hosted ? 90000 : 30000});
    } finally {
      result.portraitMs=Math.round(performance.now()-captureStart);
      if(hosted)console.log("Garage check",results.length,"portrait wait ms",result.portraitMs);
    }
    const expectBay=expectsEngine(row);
    result.bay=bays[row.id];
    if(!result.bay || (await page.locator("[data-inspection-view=Engine]").count()===1)!==expectBay)
      result.errors.push("Engine option mismatch");
    for(const view of ["Rims","Engine"]){
      if(view==="Engine" && !expectBay)continue;
      phase=view;
      await page.locator('[data-inspection-view='+view+']').click();
      await page.waitForTimeout(1450);
      if(view==="Engine"){
        result.mounted=await page.locator("canvas[data-engine-bay]").first().getAttribute("data-engine-bay",{timeout:30000});
        if(result.mounted!==row.id+":"+result.bay)result.errors.push("Mounted engine mismatch");
      }
      await shot(view);
    }
    phase="portrait-card";
    await catalog.click();
    const portrait=selected.locator('img[src^="data:image/"]');
    await portrait.waitFor({state:"visible",timeout:10000});
    result.profile=await portrait.evaluate(async image=>{
      await image.decode();
      return image.naturalWidth===512 && image.naturalHeight===300;
    });
    // Rig and repaint a fresh copy after the visual checks. The diagnostic
    // does not save a profile or change the model in the garage.
    phase="fleet-integration";
    await page.goto("http://127.0.0.1:8312/?fleet-check="+row.id,{waitUntil:"domcontentloaded"});
    await page.getByRole("button",{name:"Run fleet check",exact:true}).click();
    await page.getByRole("status").filter({hasText:"Complete"}).waitFor({timeout:90000});
    const item=page.locator("main li").first();
    const raw=await item.getAttribute("data-fleet-report",{timeout:5000});
    if(!raw)throw Error("Fleet check: "+await item.innerText());
    result.integration=JSON.parse(raw);
    if(!result.profile)result.errors.push("Missing generated portrait");
    result.factoryVerified=factoryCard && await page.locator("[data-roster-check]").getAttribute("data-roster-check")==="Verified";
    if(!result.factoryVerified)
      result.errors.push("Factory portrait not verified");
  }catch(error){
    // Emit only the public catalog position and known phases. Never log the
    // browser exception, private captures, response content or storage paths.
    if(hosted)console.log("Garage check",results.length,"stopped at",phase,
      error?.name==="TimeoutError"?"timeout":"failure");
    result.errors.push(error.message.split("\n")[0].slice(0,135));
    if(!hosted)await page.screenshot({path:"captures/"+row.id+"-diagnostic.jpg",timeout:5000}).catch(()=>{});
  }finally{
    if(!hosted){
      console.log(JSON.stringify(result));
      writeFileSync("captures/report-"+process.env.BATCH+".json",JSON.stringify(results,null,2));
    }
    rmSync(local,{force:true});
    await browser.close().catch(()=>{});
  }
}
const metrics=batchMetrics(rows,results);
if(hosted){
  console.log(JSON.stringify(metrics));
  if(process.env.GITHUB_STEP_SUMMARY)
    writeFileSync(process.env.GITHUB_STEP_SUMMARY, "### Published garage batch " + process.env.BATCH +
      "\n\n" + Object.entries(metrics).map(([k,v])=>"- "+k+" "+v).join("\n")+"\n",{flag:"a"});
}
if(metrics.failed)process.exitCode=1;
