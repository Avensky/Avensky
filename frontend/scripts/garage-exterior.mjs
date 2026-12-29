// Local-only queue. No downloads or credentials. Feed the existing public
// checkout and, optionally, a directory of already verified digest objects.
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseGlb } from "./garage-parts.mjs";
import { exteriorReport } from "./fleet-textures.mjs";
import { stagingTestVehicles, normalizedRoad } from "../src/vehicles/stagingTestVehicles.ts";
import { stagingCraftModels } from "../src/vehicles/stagingCraftModels.ts";
import { supportsLicensePlate } from "../src/vehicles/cosmetics/plateFits.ts";
import { cargoFits, hasNitrousFit } from "../src/vehicles/nitrousFits.ts";
import catalog from "../src/vehicles/generated/assetCatalog.json" with {type:"json"};
import world from "./staging-world-models.json" with {type:"json"};
import roster from "./staging-roster-models.json" with {type:"json"};
import craft from "./staging-air-water-models.json" with {type:"json"};
import marina from "./staging-marina-fleet.json" with {type:"json"};
import fleet from "./pending-fleet.json" with {type:"json"};

export function queue() {
  const rows=[];
  function add(id, tier, url, motion) {
    if (!url || !url.startsWith("/models/") || url.includes("..") || url.includes("\\"))
      throw Error("Unexpected asset path for "+id);
    const fit = hasNitrousFit(id) ? (cargoFits[id] ? "cargo" : "seat or model-specific") : "unverified";
    const existing=rows.find(r=>r.id===id && r.tier===tier);
    if (existing) {
      if(existing.url!==url)throw Error("Conflicting revision for "+id+"/"+tier);
      existing.motion=motion;
      return;
    }
    const plates=motion!=="ground" ? "review applicability" : tier==="full" && supportsLicensePlate(id) ? "check fitted holder" : "check model-specific mount";
    rows.push({id,tier,url,motion,plates,nitrous:motion==="ground"?fit:"not assessed"});
  }
  for (const [id,asset] of Object.entries(catalog.assets)) {
    const motion=asset.group==="land"?"ground":asset.group;
    add(id,"full",asset.model,motion);
    for (const [tier,path] of Object.entries(asset.lods??{})) add(id,tier,path,motion);
    for (const [name,path] of Object.entries(asset.variants??{})) add(id,"variant/"+name,path,motion);
  }
  for (const row of [...stagingTestVehicles,...normalizedRoad]) {
    add(row.id,"full",row.url,row.motion);
    const models=stagingCraftModels.find(x=>x.placement.id===row.id);
    models?.urls?.slice(1).forEach((url,i)=>add(row.id,"craft/"+(i+1),url,row.motion));
  }
  return rows;
}

export async function audit(directory) {
  const receipts=new Map([...world,...roster,...craft,...marina,...fleet].map(r=>[r.url,r]));
  const jobs=queue(), reports=new Map();
  for (const {url} of jobs) {
    if (reports.has(url)) continue;
    const meta=receipts.get(url);
    try {
      if (meta && !/^[a-f0-9]{64}$/.test(meta.sha256)) throw Error("Invalid receipt");
      const file=meta && directory ? resolve(directory,meta.sha256) : new URL("../public"+url,import.meta.url);
      const bytes=await readFile(file);
      if(bytes.toString("ascii",0,7)==="version") {reports.set(url,{status:"LFS pointer"});continue;}
      const sha=createHash("sha256").update(bytes).digest("hex");
      if(meta && (meta.size!==bytes.length || meta.sha256!==sha))throw Error("Wrong revision");
      reports.set(url,{sha256:sha,...exteriorReport(parseGlb(bytes))});
    } catch (e) {
      if(e.code==="ENOENT")reports.set(url,{status:"unavailable"});
      else { reports.set(url,{status:"invalid"}); process.exitCode=1; }
    }
  }
  const assets=[...reports.values()], index=new Map([...reports.keys()].map((url,i)=>[url,i]));
  return {summary:{assignments:jobs.length,files:assets.length,scanned:assets.filter(x=>x.sha256).length},
    variants:jobs.map(({url,...row})=>({...row,asset:index.get(url)})),assets};
}

if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const report=await audit(process.argv[2]);
  if (process.env.REQUIRE_FULL_FLEET==="1" && report.summary.scanned!==report.summary.files) process.exitCode=1;
  console.log(JSON.stringify(report,null,2));
}
