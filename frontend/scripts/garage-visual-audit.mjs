import { textureReport } from "./fleet-textures.mjs";
import { chromium } from 'playwright-core';
import { readFileSync, writeFileSync, existsSync, mkdirSync, symlinkSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';

const rows=JSON.parse(readFileSync('batch.json'));
const release=JSON.parse(readFileSync('asset-release.json'));
const start=()=>chromium.launch({channel:"chrome",args:["--enable-unsafe-swiftshader","--use-angle=swiftshader"]});
const bays=JSON.parse(readFileSync("frontend/src/vehicles/engine/fleetBays.json"));
const atlasPath="/textures/vehicles/normalized-portraits.webp";
const atlas=release.assets[atlasPath];
const sheet=readFileSync(join(process.env.RUNNER_TEMP,"fleet",atlas.sha256));
if(sheet.length!==atlas.size || createHash("sha256").update(sheet).digest("hex")!==atlas.sha256)
  throw Error("Portrait sheet release mismatch");
const results=[];
for(const row of rows){
  const result={id:row.id,release:release.id,shots:[],errors:[]};
  results.push(result);
  const browser=await start();
  // Serve a verified GLB on loopback like the staging gateway. Encoding
  // large assets as DevTools messages can exhaust the browser process.
  const local=join('web','__staging-assets',release.id,row.url);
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
    const catalog=result.textures.exterior;
    result.textures.exterior={status:catalog.status,unclassified:catalog.unclassified,
      reviewCount:catalog.review.length,
      counts:Object.fromEntries(Object.entries(catalog.parts).map(([name,ids])=>[name,ids.length]))};
    result.errors.push(...result.textures.problems);
    if(result.textures.missingUV.length || result.textures.unassigned)
      result.errors.push("Missing UVs or material assignments");
    await page.route('**/__staging-assets/**',route=>{
      const url=decodeURIComponent(new URL(route.request().url()).pathname);
      if(url==='/__staging-assets/'+release.id+atlasPath)
        return route.fulfill({body:sheet,contentType:"image/webp"});
      if(url==='/__staging-assets/'+release.id+row.url){
        result.requested=true;
        return route.continue();
      }
      const path='frontend/public/'+url.split('/').slice(3).join('/');
      return existsSync(path)?route.fulfill({path}):route.continue();
    });
    await page.route('**/__alpha/entry/logo.svg',route=>route.fulfill({path:'frontend/public/images/logo.svg'}));
    page.on('pageerror',e=>result.errors.push(e.name));
    page.on('console',m=>{if(/shader error|VALIDATE_STATUS|shader is not compiled|context lost/i.test(m.text()))result.errors.push("WebGL error");});
    page.on("console",m=>{
      if(/GLTFLoader.*couldn.t load texture|GLTFLoader.*could not load texture|texture.*failed to decode/i.test(m.text()))
        result.errors.push("Texture decode failed");
    });
    await page.goto("http://127.0.0.1:8312/?vehicle-review="+row.id,{waitUntil:"domcontentloaded"});
    await page.locator('[data-preview-ready="'+row.id+'"]').waitFor({timeout:65000});
    if(!result.requested)throw Error("Missing staging asset request");
    await page.waitForTimeout(2800);
    await page.locator('.vehicle-choice[aria-pressed=true] img[src^="data:image/"]').waitFor({timeout:5000}).catch(()=>{});
    const shot=async view=>{
      const frame=await page.screenshot({path:"captures/"+row.id+"-"+view+".jpg",quality:89,timeout:45000});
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
        if(result.wheel.review)console.log("::notice::"+row.id+" check wheel "+result.wheel.review);
      }
    };
    await shot("browse");
    result.profile=await page.locator('.vehicle-choice[aria-pressed=true] img[src^="data:image/"]').count()>0;
    await page.getByRole("button",{name:"Inspect 3D",exact:true}).click();
    const expectBay=row.kind!=="Motorcycle" && !row.id.startsWith("review-model-3-");
    result.bay=bays[row.id];
    if(!result.bay || (await page.locator("[data-inspection-view=Engine]").count()===1)!==expectBay)
      result.errors.push("Engine option mismatch");
    for(const view of ["Rims","Engine"]){
      if(view==="Engine" && !expectBay)continue;
      await page.locator('[data-inspection-view='+view+']').click();
      await page.waitForTimeout(1450);
      if(view==="Engine"){
        result.mounted=await page.locator("canvas[data-engine-bay]").first().getAttribute("data-engine-bay",{timeout:30000});
        if(result.mounted!==row.id+":"+result.bay)result.errors.push("Mounted engine mismatch");
      }
      await shot(view);
    }
    if (expectBay) {
      await page.locator('[data-inspection-view=Rims]').click();
      await page.locator('canvas[data-engine-bay]').waitFor({state:"detached", timeout:5000});
      await page.waitForTimeout(1450);
      await shot("after-engine");
    }
    // Rig and repaint a fresh copy after the visual checks. The diagnostic
    // does not save a profile or change the model in the garage.
    await page.goto("http://127.0.0.1:8312/?fleet-check="+row.id,{waitUntil:"domcontentloaded"});
    await page.getByRole("button",{name:"Run fleet check",exact:true}).click();
    await page.getByRole("status").filter({hasText:"Complete"}).waitFor({timeout:90000});
    const item=page.locator("main li").first();
    const raw=await item.getAttribute("data-fleet-report",{timeout:5000});
    if(!raw)throw Error("Fleet check: "+await item.innerText());
    const report=JSON.parse(raw);
    // Keep the numerical fit candidates in the local inspector only.
    if(report.cabin){
      const cabin=report.cabin;
      report.cabin={
        contacts:cabin.glazingContacts.length, overlaps:cabin.possibleExhaustConflicts.length,
        rays:cabin.rays, obstructed:cabin.possibleSightlineBlocks.length,
        eyeAvailable:cabin.eyeAvailable, bottles:cabin.bottleCandidates.length,
        exhaustParts:cabin.exhaustParts.length,
      };
    }
    result.integration=report;
    const exterior=result.integration.exterior;
    if(!exterior) result.errors.push("Missing exterior diagnostics");
    else result.errors.push(...exterior.regressions);
    if(!result.profile)result.errors.push("Missing generated portrait");
    if(await page.locator("[data-atlas]").getAttribute("data-atlas")!=="Verified")
      result.errors.push("Portrait atlas not verified");
  }catch(error){
    result.errors.push(error.message.split("\n")[0].slice(0,135));
    await page.screenshot({path:"captures/"+row.id+"-diagnostic.jpg",timeout:5000}).catch(()=>{});
  }finally{
    console.log(JSON.stringify(result));
    writeFileSync("captures/report-"+process.env.BATCH+".json",JSON.stringify(results,null,2));
    rmSync(local,{force:true});
    await browser.close().catch(()=>{});
  }
}
if(results.some(r=>r.errors.length))process.exitCode=1;
