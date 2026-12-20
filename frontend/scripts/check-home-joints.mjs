// Run against the Vite preview with private rigs, or a self-contained
// offline build. Requires Playwright and a WebGL-capable Chromium.
import { createRequire } from "node:module";
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const {chromium} = require(process.env.PLAYWRIGHT_MODULE_PATH || "playwright");
const args=process.argv.slice(2);
const option=flag=>{
  const i=args.indexOf(flag);
  if(i<0)return null;
  if(!args[i+1]||args[i+1].startsWith("--"))throw Error("Missing value for "+flag);
  return args[i+1];
};
const file=option("--file");
const url=new URL(file?pathToFileURL(resolve(file)).href:option("--url") || "http://localhost:5174/previews/home-greetings.html");
const scrapeContact=args.includes("--scrape-contact");
const carryContact=args.includes("--carry-contact");
const loadContact=args.includes("--dishwasher-contact"),unloadContact=args.includes("--unload-dishwasher-contact");
const dishwasherContact=loadContact||unloadContact;
const rinseCupContact=args.includes("--rinse-cup-contact");
const washContact=args.includes("--wash-contact");
if([scrapeContact,carryContact,washContact,rinseCupContact,loadContact,unloadContact].filter(Boolean).length>1)throw Error("Choose one contact scan");
if(scrapeContact||carryContact||washContact||rinseCupContact||dishwasherContact){
  const hero=option("--hero")||"Vesper";
  if(!["Dorian","Vesper"].includes(hero))throw Error("--hero must be Dorian or Vesper");
  url.searchParams.set("take",dishwasherContact?(unloadContact?"unloadDishwasher":"loadDishwasher"):rinseCupContact?"rinseCup":washContact?"washDishes":carryContact?"carryDishes":"scrapeScraps");
  if(carryContact){const side=option("--side")||"1";if(!["1","-1"].includes(side))throw Error("--side must be 1 or -1");url.searchParams.set("sink",side);}
  url.searchParams.set("solo",hero);
}
const browser=await chromium.launch({headless:true,
  executablePath:process.env.CHROMIUM_EXECUTABLE_PATH || undefined,
  args:["--disable-background-timer-throttling",...JSON.parse(process.env.CHROMIUM_ARGS_JSON||"[]")]});
try {
  const page=await browser.newPage({reducedMotion:"reduce"});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.goto(url.href,{waitUntil:"domcontentloaded"});
  await page.waitForFunction(()=>window.homeMotionQA && !document.getElementById("jointAll").disabled,null,{timeout:60000});
  if(scrapeContact||carryContact||washContact||rinseCupContact||dishwasherContact){
    const result=await page.evaluate(kind=>kind==="dishwasher"?window.homeMotionQA.scanDishwasherContact():kind==="rinseCup"?window.homeMotionQA.scanRinseCupContact():kind==="wash"?window.homeMotionQA.scanWashContact():kind==="carry"?window.homeMotionQA.scanCarryContact():window.homeMotionQA.scanScrapeContact(),dishwasherContact?"dishwasher":rinseCupContact?"rinseCup":washContact?"wash":carryContact?"carry":"scrape");
    result.pageErrors=errors;
    const output=resolve(option("--json")||(dishwasherContact?(unloadContact?"unload-dishwasher-contact.json":"dishwasher-contact.json"):rinseCupContact?"rinse-cup-contact.json":washContact?"wash-contact.json":carryContact?"carry-contact.json":"scrape-contact.json"));
    await writeFile(output,JSON.stringify(result,null,2)+"\n");
    console.log(result.hero+" · "+result.frames+" fitted contact frames at "+result.hz+" Hz");
    for(const [key,metric] of Object.entries(result.metrics))console.log(key, (metric.value*1000).toFixed(3)+" mm at "+metric.time.toFixed(3)+" s");
    console.log(result.findings.length+" contact flags");
    if(result.findings.length||errors.length)process.exitCode=1;
  }else{
    const result=await page.evaluate(()=>window.homeMotionQA.scanAll({fast:true}));
    result.pageErrors=errors;
    const output=resolve(option("--json")||"home-joints.json");
    await writeFile(output,JSON.stringify(result,null,2)+"\n");
    console.log(result.scenes+" scenes, "+result.scanned+"/"+result.expected+" cases, "+result.actorFrames+" actor frames");
    console.log(result.clear+" clear, "+result.review+" for review, "+result.failed+" failed, "+result.errors+" unavailable");
    for(const row of result.rows)if(row.level)console.log(row.label,"·",row.error||row.actors.flatMap(a=>a.findings.map(f=>
      a.name+" "+f.part+" "+f.key+" "+f.value+f.unit+" at "+f.time.toFixed(3)+" s")).join(", "));
    for(const message of errors)console.error(message);
    if(!result.complete||!result.scanned||errors.length||result.errors||result.failed||(args.includes("--strict")&&result.review))
      process.exitCode=1;
  }
} finally {
  await browser.close();
}
