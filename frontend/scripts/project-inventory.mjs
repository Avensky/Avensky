import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
const paths=execFileSync("git",["ls-files","-z"],{encoding:"utf8",maxBuffer:8e6}).split("\0").filter(p=>/\.(?:[cm]?[jt]sx?|css|rs|py|md|txt|sh|json|toml|html|svg|cmd|ps1|ya?ml)$/i.test(p)&&!p.includes('project-inventory.mjs'));
const terms=["DebugLateralForceVisualizer","DebugNormalForceVisualizer","DebugRayVisualizer","MenuFlareBackground","GameScene","LoadingScreen","SelectionScreen","SelectionUI","AlphaAccountPanel","Swarm","brzDashShortcuts","terrainTestMap","LibraryTabs","prepareBrzDashShortcuts","buildTerrainTestMap","TERRAIN_TEST_TITLE","TEST_LAYOUT_ID","silver-strand-1to1-pilot","VehicleRotatingCamera","MenuFlareLoop","alphaAccountPanel","hero-role-tabs","HeroRoleTabs","alpha-account-","alpha-setting","alpha-profile-","menu-flare","left-arrow.svg","right-arrow.svg","loading-bar","selection-wrapper","selection-bar","selection-name","selection-select","le-categories","purple-sunflare","lodash-es","dedupe","DebugSpring","smokeSwarm","swarm","announceRadioEquipment","STAGING_SIGN_IN_PATH","action-overlay","theme-toggle","useStore","ControllerAction","ControllerGuide","ThemePreferences","DebugRay","forceColor","drawLateralForce","ActionButton","PARKING_PULL_MS","brzHandbrakeAngle","instrumentFraction","sameTeammateCard","carriedFlag","packetDiagnostics","DRIVING_VIEWS","GarageVehicleLoading"];
const hits=new Map(terms.map(t=>[t,[]])),chunks=[],orphan=[],patterns=[],ids=new Map();
for(const p of paths){
 const src=readFileSync(p,'utf8'),short=p.replace(/^frontend\/src\//,"");
 for(const t of terms)if(src.includes(t))hits.get(t).push(short);
 if(!p.startsWith("frontend/src/")||!/\.(?:tsx?|jsx?|css)$/.test(p))continue;
 let start,block=[];
 const flush=()=>{if(block.length>=5&&block.some(l=>/(\bimport |=>|^function |[}{;]\s*$|\bconst |\breturn |^\s*<\/?\w)/.test(l)))chunks.push([short,start,block.length]);block=[]};
 src.split('\n').forEach((l,i)=>{if(l.trim().startsWith('//')){if(!block.length)start=i+1;block.push(l.trim().slice(2).trim())}else flush()});flush();
 for(const m of src.matchAll(/\/\*([\s\S]{200,}?)\*\//g))if(!m[1].includes("*/")&&/\b(?:const |function |import |return <)|<\w+\s+\w+=|\.[a-zA-Z-]+\s*\{/.test(m[1]))chunks.push([short,src.slice(0,m.index).split('\n').length,"block_"+m[1].length]);
 if(p.endsWith(".css"))continue;
 for(const m of src.matchAll(/\bexport\s+(?:default\s+)?(?:async\s+)?(?:function|const|class)\s+([A-Za-z_$][\w$]*)/g)){
  if(m[1].length<5||!/^[$\w]+$/.test(m[1]))continue;
  if((src.match(new RegExp("\\b"+m[1]+"\\b","g"))||[]).length===1)ids.set(m[1],short);
 }
}
const words=new Map();
for(const p of paths.filter(p=>!p.endsWith("/index.ts")&&!p.endsWith(".json")&&!p.endsWith(".md"))){
 const s=readFileSync(p,"utf8");
 for(const word of new Set(s.match(/[$\w]+/g)))if(ids.has(word))words.set(word,(words.get(word)||0)+1);
}
const emit=(key,items)=>{for(let i=0;i<items.length;i+=15)console.log("REPORT",key,JSON.stringify(items.slice(i,i+15)))};
emit("chunks",chunks);emit("exports",[...ids].filter(([n,p])=>words.get(n)===1));
emit("mentions",[...hits].map(([k,v])=>[k,v.length,v.slice(0,26)]));
emit("totals",[paths.length,chunks.length,words.size]);
