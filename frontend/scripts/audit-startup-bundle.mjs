// Measure one current snapshot, or compare initial static JavaScript closures
// using the same installed assets and current Vite configuration. The staging
// plugin still copies non-streamed public files; those are not closure bytes.
import {execFileSync} from 'node:child_process';
import {mkdtemp, readFile, writeFile, rm, mkdir} from 'node:fs/promises';
import {resolve, dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {build} from 'vite';

const frontend=fileURLToPath(new URL('../',import.meta.url)),repo=resolve(frontend,'..');
const option=name=>{const at=process.argv.indexOf(name);return at===-1?undefined:process.argv[at+1];};
const baseline=option('--baseline'), current=process.argv.includes('--current'), output=option('--output'), mode=option('--mode') ?? 'production';
if((Boolean(baseline)===current)||!output)throw Error('Use --current OR --baseline <git-ref>, plus --output <report.json> [--mode staging]');
if(baseline)execFileSync('git',['rev-parse','--verify',baseline+'^{commit}'],{cwd:repo,stdio:'ignore'});
const revision=execFileSync('git',['rev-parse','HEAD'],{cwd:repo,encoding:'utf8'}).trim();
const originals=new Map();
const paths=baseline ? execFileSync('git',['diff','--name-only',baseline,'--','frontend/src','packages'],{cwd:repo,encoding:'utf8'})
  .trim().split('\n').filter(path=>/\.(tsx?|jsx?|json|css)$/.test(path)) : [];
const currentSourceSha256={};
for(const path of paths){
  try { currentSourceSha256[path]=createHash('sha256').update(await readFile(resolve(repo,path))).digest('hex'); }
  catch { currentSourceSha256[path]=null; }
  try { originals.set(resolve(repo,path),execFileSync('git',['show',baseline+':'+path],{cwd:repo,encoding:'utf8',stdio:['ignore','pipe','ignore']})); }
  catch { /* A new module has no imports in the baseline source graph. */ }
}
const temporary=await mkdtemp(resolve(tmpdir(),'avenlab-bundle-'));
async function measure(name,restore){
 const outDir=resolve(temporary,name);
 const colliderChunks = new Set();
 const auditColliders = {
  name: 'audit-world-colliders',
  generateBundle(_, bundle) {
   for (const chunk of Object.values(bundle)) {
    if (chunk.type === 'chunk' && Object.keys(chunk.modules).some(id =>
     id.endsWith('/assets/models/commercial-buildings.json') || id.endsWith('/assets/roads/road-colliders.json')))
     colliderChunks.add(chunk.fileName);
   }
  },
 };
 await build({root:frontend,mode,plugins:[auditColliders,restore && {
  name:'audit-baseline-source',enforce:'pre',
  transform(source,id){return originals.get(id.split('?')[0])??source;},
 }],build:{outDir,emptyOutDir:true,copyPublicDir:false,manifest:true}});
 const manifest=JSON.parse(await readFile(resolve(outDir,'.vite/manifest.json'),'utf8'));
 const entry=manifest['index.html'];
 if(!entry)throw Error('The game entry is missing from the Vite manifest');
 const fileSizes=new Map();
 async function measureFile(path){
  if(!fileSizes.has(path)){
   const bytes=await readFile(resolve(outDir,path));
   fileSizes.set(path,{path,bytes:bytes.length,gzipBytes:gzipSync(bytes).length});
  }
  return fileSizes.get(path);
 }
 async function closure(roots){
  const seen=new Set(),javascript=new Set(),css=new Set();
  function visit(key){
   if(seen.has(key))return;seen.add(key);
   const item=manifest[key];if(!item)throw Error('Missing manifest dependency '+key);
   javascript.add(item.file);
   for(const path of item.css??[])css.add(path);
   for(const dependency of item.imports??[])visit(dependency);
  }
  for(const root of roots)visit(root);
  const files=await Promise.all([...javascript].map(measureFile));
  const cssFiles=await Promise.all([...css].map(measureFile));
  return {keys:seen,files,cssFiles};
 }
 const totals=files=>({bytes:files.reduce((sum,item)=>sum+item.bytes,0),gzipBytes:files.reduce((sum,item)=>sum+item.gzipBytes,0)});
 const initial=await closure(['index.html']);
 const main=await closure(['index.html',...(manifest['src/game/GameUI.tsx'] ? ['src/game/GameUI.tsx'] : [])]);
 const mainFiles=new Set(main.files.map(item=>item.path)),mainCss=new Set(main.cssFiles.map(item=>item.path));
 const optional={};
 for(const key of ['src/game/alpha/HeroSelection.tsx','src/game/heroes/HeroWorkshop.tsx']){
  const item=manifest[key];
  if(item)optional[key]={...await measureFile(item.file),inInitialClosure:initial.keys.has(key)};
 }
 const dynamicRoutes={};
 for(const [key,item] of Object.entries(manifest)){
  if(!item.isDynamicEntry)continue;
  const route=await closure([key]);
  const incremental=route.files.filter(item=>!mainFiles.has(item.path));
  const incrementalCss=route.cssFiles.filter(item=>!mainCss.has(item.path));
  dynamicRoutes[key]={
   entry:await measureFile(item.file),inInitialClosure:initial.keys.has(key),inMainClosure:main.keys.has(key),
   staticJavaScript:totals(route.files),incrementalJavaScriptAfterMain:totals(incremental),
   staticCss:totals(route.cssFiles),incrementalCssAfterMain:totals(incrementalCss),
   files:route.files,cssFiles:route.cssFiles,
  };
 }
 return {
  initialJavaScriptBytes:totals(initial.files).bytes,
  initialJavaScriptGzipBytes:totals(initial.files).gzipBytes,
  throughMainJavaScriptBytes:totals(main.files).bytes,
  throughMainJavaScriptGzipBytes:totals(main.files).gzipBytes,
  initialCss:totals(initial.cssFiles),throughMainCss:totals(main.cssFiles),
  worldColliderChunksThroughMain:main.files.filter(item=>colliderChunks.has(item.path)).map(item=>item.path),
  files:initial.files,throughMainFiles:main.files,initialCssFiles:initial.cssFiles,throughMainCssFiles:main.cssFiles,
  optional,dynamicRoutes,
 };
}
try {
 const before=baseline ? await measure('baseline',true) : undefined,after=await measure('current',false);
 const report={revision,...(baseline ? {baseline,baselineRevision:execFileSync('git',['rev-parse',baseline],{cwd:repo,encoding:'utf8'}).trim()} : {}),mode,
  currentSourceSha256,harnessSha256:createHash('sha256').update(await readFile(fileURLToPath(import.meta.url))).digest('hex'),
  method:'Current Vite configuration and available asset metadata. A baseline, when requested, restores JavaScript, TypeScript, JSON and CSS source before transforms using that same configuration. Static manifest import closures of index.html and GameUI; each optional route reports its own static closure and additional files absent from Main. Dynamic descendants, runtime assets, HTML, fonts and transfer overhead are excluded; CSS is separate. Node zlib default gzip per file. These are build bytes, not startup latency, FPS, decoded memory or GPU residency.',
  ...(before ? {before} : {}),after};
 await mkdir(dirname(resolve(output)),{recursive:true});
 await writeFile(output,JSON.stringify(report,null,2)+'\n');
 if(after.worldColliderChunksThroughMain.length)throw Error('World collider geometry loaded before entering gameplay: '+after.worldColliderChunksThroughMain.join(', '));
 console.log(JSON.stringify({output,...(before ? {before:before.initialJavaScriptGzipBytes} : {}),after:after.initialJavaScriptGzipBytes}));
}finally{await rm(temporary,{recursive:true,force:true});}
