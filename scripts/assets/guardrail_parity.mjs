// Offline comparison before damage, streaming or physics installation.
import {execFileSync} from "node:child_process";
import {copyFileSync, mkdirSync, mkdtempDisposableSync, readFileSync, symlinkSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join, resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {isFence} from "../../frontend/src/worldBuilder/fences/catalog.ts";
import {railObjects} from "../../frontend/src/worldBuilder/fences/railRuns.ts";
import {savedLayouts} from "./authored_tunnels.mjs";

const root=fileURLToPath(new URL("../../",import.meta.url));
const metal=o=>isFence(o.piece) || o.piece==="downtown-metal-barrier";

// Rust retains compact parents to preserve layout indices, but turns off
// their collision. The editor replaces those parents with fitted panels.
export function editorMasks(objects) {
  const panels=railObjects(objects).filter(metal);
  const kept=new Set(panels.map(o=>o.id));
  const replaced=objects.filter(o=>metal(o) && !kept.has(o.id));
  return [...panels,...replaced].map(o=>[o.id,o.piece,kept.has(o.id) && o.solid,
    o.parts.filter(p=>p.solid!==false && p.shape==="box").length]);
}

export function compareMasks(expected,actual) {
  function index(rows) {
    if (!Array.isArray(rows)) throw Error("Malformed rail export");
    const result=new Map();
    for (const row of rows) {
      if (!Array.isArray(row)) throw Error("Malformed rail mask");
      const [id,piece,solid,parts]=row;
      if (row.length!==4 || typeof id!=="string" || !id || typeof piece!=="string" || !piece ||
          typeof solid!=="boolean" || !Number.isSafeInteger(parts) || parts<0)
        throw Error("Malformed rail mask: "+id);
      if (result.has(id)) throw Error("Duplicate rail identity: "+id);
      result.set(id,row);
    }
    return result;
  }
  const editor=index(expected), server=index(actual), issues=[];
  for (const [id,row] of editor) {
    const match=server.get(id);
    if (!match || row.some((v,i)=>match[i]!==v))
      issues.push({id,editor:row.slice(1),server:match?.slice(1) ?? null});
  }
  for (const [id,row] of server) if (!editor.has(id)) issues.push({id,editor:null,server:row.slice(1)});
  return {rows:editor.size,active:expected.filter(r=>r[2] && r[3]>0).length,issues};
}

export function railCases() {
  const saved=savedLayouts().map(m=>({name:m.map_id,layout:m.authored_layout}));
  const summit=saved.find(m=>m.name==="summit_crossing").layout;
  const bridge=summit.objects.find(o=>o.id==="viaduct");
  const shoulders=summit.objects.filter(o=>o.id.startsWith("river-rail-"));
  if (!bridge || !shoulders.length) throw Error("Missing Summit bridge fixture");
  const fixture=(name,objects)=>({name,layout:{...summit,objects,groups:[]},synthetic:true});
  const embedded=[bridge,...shoulders].map(o=>({...o,id:"land-12-"+o.id}));
  const visual=structuredClone(bridge), hidden=structuredClone(bridge);
  visual.model.collision.walls=false;
  hidden.model.visible.walls=false;
  return [...saved,fixture("prefixed",embedded),fixture("foreign-prefix",[bridge,...embedded.slice(1)]),
    fixture("visual-only",[visual]),fixture("hidden",[hidden]),fixture("disabled",[{...bridge,solid:false}])];
}

// Give Cargo a test-only manifest and the real locked dependencies. No
// production target or source file is added or modified in the server tree.
function exportMasks(cases) {
  using work=mkdtempDisposableSync(join(tmpdir(),"rail-masks-"));
  const scratch=work.path;
  const dir=join(scratch,"runner");
  const server=join(root,"avenlab-server");
  const manifest=readFileSync(join(server,"Cargo.toml"),"utf8").replace("[package]","[package]\nautobins = false");
  const script=JSON.stringify(join(root,"scripts/assets/guardrail_export.rs"));
  symlinkSync(join(root,"frontend"),join(scratch,"frontend"),"dir");
  mkdirSync(dir);
  symlinkSync(join(server,"src"),join(dir,"src"),"dir");
  copyFileSync(join(server,"Cargo.lock"),join(dir,"Cargo.lock"));
  writeFileSync(join(dir,"Cargo.toml"),manifest+'\n[[test]]\nname = "guardrail_export"\npath = '+script+'\n');
  writeFileSync(join(dir,"layouts.json"),JSON.stringify(cases.map(c=>c.layout)));
  execFileSync("cargo",["test","--locked","--offline","--test","guardrail_export","--","--exact","export_guardrail_masks"],
    {cwd:dir,stdio:["ignore",2,2]});
  return JSON.parse(readFileSync(join(dir,"masks.json"),"utf8"));
}

export function parityReport(cases,exported) {
  if (!Array.isArray(exported) || exported.length!==cases.length)
    throw Error("Incomplete rail export");
  const report=cases.map(({name,layout,synthetic=false},i)=>({
    name,synthetic,...compareMasks(editorMasks(layout.objects),exported[i]),
  }));
  if (!report.some(r=>!r.synthetic && r.active)) throw Error("No active saved rails");
  return report;
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const cases=railCases();
  const report=parityReport(cases,exportMasks(cases));
  console.log(JSON.stringify(report,null,2));
  if (report.some(r=>r.issues.length)) process.exitCode=1;
}
