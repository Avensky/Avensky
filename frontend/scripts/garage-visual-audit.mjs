import { chromium } from 'playwright-core';
import { readFileSync, writeFileSync, existsSync, mkdirSync, symlinkSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';

const rows=JSON.parse(readFileSync('batch.json'));
const release=JSON.parse(readFileSync('asset-release.json'));
const start=()=>chromium.launch({channel:"chrome",args:["--enable-unsafe-swiftshader","--use-angle=swiftshader"]});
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
    await page.route('**/__staging-assets/**',route=>{
      const url=decodeURIComponent(new URL(route.request().url()).pathname);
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
    await page.goto("http://127.0.0.1:8312/?vehicle-review="+row.id,{waitUntil:"domcontentloaded"});
    await page.locator('[data-preview-ready="'+row.id+'"]').waitFor({timeout:65000});
    if(!result.requested)throw Error("Missing staging asset request");
    await page.waitForTimeout(2800);
    await page.locator('.vehicle-choice[aria-pressed=true] img[src^="data:image/"]').waitFor({timeout:5000}).catch(()=>{});
    const shot=async view=>{
      await page.screenshot({path:"captures/"+row.id+"-"+view+".jpg",quality:89,timeout:45000});
      result.shots.push(view);
    };
    await shot("browse");
    result.profile=await page.locator('.vehicle-choice[aria-pressed=true] img[src^="data:image/"]').count()>0;
    await page.getByRole("button",{name:"Inspect 3D",exact:true}).click();
    for(const view of ["Rims","Engine"]){
      if(view==="Engine" && (row.kind==="Motorcycle"||row.id.startsWith("review-model-3-")))continue;
      await page.locator('[data-inspection-view='+view+']').click();
      await page.waitForTimeout(1450);
      await shot(view);
    }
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
