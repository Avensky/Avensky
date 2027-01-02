// One-time, read-only inventory for this PR. Only emit paths, exports and counts.
import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { posix as path } from "node:path";
const files = execFileSync("git",["ls-files","-z"],{encoding:"utf8",maxBuffer:8e6}).split("\0").filter(Boolean);
const tracked = new Set(files);
const src = files.filter(p=>p.startsWith("frontend/src/")&&/\.(tsx?|css|json|jsx?|glsl)$/.test(p));
const code = files.filter(p=>/\.(?:[cm]?[jt]sx?|py|rs|css|html|json|md|yaml|yml|ps1|sh|txt|toml)$/.test(p)&&!p.endsWith("package-lock.json")&&!p.endsWith("project-inventory.mjs"));
const emit=(k,items)=>{for(let i=0;i<items.length;i+=24)console.log("REPORT",k,JSON.stringify(items.slice(i,i+24)))};
const get=p=>readFileSync(p,"utf8");
const count=new Map(),uses=new Map(),references=new Map(),deps=new Map(),imports=new Map(),dynamic=[],origins=new Set(),nonIndex=new Set(),names=new Map(),exports=new Map();
const add=(m,n,p)=>{if(!m.has(n))m.set(n,new Set());m.get(n).add(p)};
const manifest=JSON.parse(get("frontend/package.json"));
const packages=Object.keys({...manifest.dependencies,...manifest.devDependencies});
for(const f of code){
 const s=get(f);
 if(f.endsWith(".md")||f.endsWith(".json")&&!f.endsWith("package.json")){
   for(const m of s.matchAll(/[A-Za-z0-9_.-]+\.(?:[cm]?[tj]sx?|css|py|sh)\b/g))add(references,m[0],f);
   continue;
 }
 for(const m of s.matchAll(/[A-Za-z0-9_.-]+\.(?:[cm]?[tj]sx?|css|py|sh)\b/g))add(references,m[0],f);
 if(!f.endsWith("package.json")){
   for(const k of packages)if(s.includes('"'+k+'"')||s.includes("'"+k+"'")||s.includes(k+"/")||s.includes("node_modules/"+k))add(deps,k,f);
 }
 if(!/\.(?:[cm]?[jt]sx?|css|html|py|sh|rs|yaml|yml)$/.test(f))continue;
 if(!f.endsWith("/index.ts")&&!f.endsWith("/index.tsx")){
   const tokens=new Set(s.match(/[A-Za-z_$][A-Za-z0-9_$]*/g));
   for(const t of tokens)count.set(t,(count.get(t)||0)+1);
 }
 const internal=f.startsWith("frontend/src/");
 if(internal&&/(?:import\s*\(\s*[\x60][^)]*\$\{|import\.meta\.glob|new URL\(\s*\x60[^\x60]*\$\{)/.test(s))dynamic.push(f);
 for(const m of s.matchAll(/(?:from\s*|import\s*(?:\(\s*)?|new URL\(\s*|require\(\s*|src\s*=\s*|@import\s*(?:url\(\s*)?|url\(\s*)["'\x60]([^"'\x60\n]+)["'\x60]/g)){
  let n=m[1].split(/[?#]/)[0];if(!n||!/^(\.|\/)/.test(n))continue;
  const key=n.startsWith("/")?"frontend"+n:path.join(path.dirname(f),n);
  const href=["",".ts",".tsx",".js",".jsx",".css",".json","/index.ts","/index.tsx","/index.js"].map(ext=>key+ext).find(p=>tracked.has(p));
  if(!href)continue;
  add(uses,href,f);add(imports,f,href);
  if(!f.endsWith("/index.ts")&&!f.endsWith("/index.tsx"))nonIndex.add(href);
  if(!internal)origins.add(href);
 }
 if(internal)for(const m of s.matchAll(/\bexport\s+(?:declare\s+)?(?:async\s+)?(?:const|let|var|class|enum|function|interface|type)\s+([a-zA-Z_$][a-zA-Z0-9_$]*)/g))add(exports,f,m[1]);
}
const mark=new Set();
for(const root of ["frontend/src/main.tsx","frontend/src/game/welcome/garageRoomElement.ts","frontend/src/game/welcome/signInController.tsx",...origins])mark.add(root);
for(const key of mark)for(const target of imports.get(key)||[])mark.add(target);
const shorten=p=>p.replace("frontend/src/",""),shortnames=p=>[...(references.get(path.basename(p))||[])].filter(q=>q!==p).map(q=>q.replace(/^frontend\/(tests|src|scripts)\//,"")).slice(0,6);
const describe=p=>[shorten(p),statSync(p).size,shortnames(p)];
emit("unreached",src.filter(p=>!mark.has(p)).map(describe));
emit("barrels",src.filter(p=>mark.has(p)&&!nonIndex.has(p)&&!p.endsWith("/index.ts")&&/\.[jt]sx?$/.test(p)).map(p=>[...describe(p),[...(exports.get(p)||[])].filter(n=>(count.get(n)||0)>1)]));
const solo=[];
for(const [f,list]of exports){const one=[...list].filter(n=>(count.get(n)||0)<=1&&!n.startsWith("__"));if(one.length)solo.push([shorten(f),...one])}
emit("alone",solo);emit("dynamic",dynamic);emit("pkg",packages.map(k=>[k,(deps.get(k)||new Set()).size,[...(deps.get(k)||[])].slice(0,3)]));
emit("misc",files.filter(p=>/^(?:frontend\/)?scripts\/[^/]+\.(mjs|js|py|sh)$/.test(p)&&!shortnames(p).length&&!uses.has(p)).map(describe));
emit("totals",[src.length,code.length,src.filter(p=>!mark.has(p)).length,solo.length]);
