#!/usr/bin/env node
/** Deterministic, source-safe Palm Avenue mall candidate for native review.
 * Node 24: node scripts/assets/build_shopping_mall_site.mjs --output /private/mall-site
 * This writes a separate draft, never the installed map or a readiness flag.
 * Current input bytes are pinned; no historical checkout or private mesh is needed.
 * --check-source reports compatibility only, before imports or any output writes.
 */
import {readFileSync,writeFileSync,mkdirSync,realpathSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';

const COMMIT='1004a315ac11494d3727ad5a6d5e9f28345ebf73';
const BASE_PATH='avenlab-server/src/assets/blocks/binational_practice_colliders.json';
const BASE_SHA='14916d563c6a057e4226b72fc7626862b97835c465564841ae125cccb1e5d0de';
const BASE_BLOB='650af1f8c3a05edc3cfd715530a529dd0abab40d';
const CANDIDATE_SHA='81645565777336d68257ff0b7935945829464558700bcb635f23cf042bf71251';
const SHELL='257e486746d10a72880b3a0d4a4609a52279161eb7c18b2bb3f0f25f9c8f7a4b';
const here=path.dirname(fileURLToPath(import.meta.url));
const args=new Map();
for(let i=2;i<process.argv.length;i++){
  const arg=process.argv[i];
  if(args.has(arg))throw Error(`Repeated argument: ${arg}`);
  if(arg==='--check-source')args.set(arg,true);
  else if(['--repo','--output'].includes(arg)&&process.argv[i+1]&&!process.argv[i+1].startsWith('--'))args.set(arg,process.argv[++i]);
  else throw Error('Expected --check-source or --output DIR, with optional --repo DIR');
}
if(args.has('--check-source')===args.has('--output'))throw Error('Choose exactly one of --check-source or --output DIR');
const repo=realpathSync(args.get('--repo')??path.resolve(here,'../..'));
const hash=b=>createHash('sha256').update(b).digest('hex');
const sourceHashes={
  'frontend/src/worldBuilder/document/terrainGrid.ts':'76f0b4b56c2897a855259b876af5f9d68c444722f066818a1383a6d42d5f13e1',
  'frontend/src/worldBuilder/document/layoutDocument.ts':'e5a21e106caf164845bd9e33e942cd822878b4a017f6890c72423bedab2c988c',
  'frontend/src/worldBuilder/document/mapDocument.ts':'0a5a2bf4569639fe35d310f6d56f5e556091401aeea9dfa2f41fe6fa1461d270',
  'frontend/src/worldBuilder/generation/sceneKits.ts':'08471f77da0b0782df9572cba04dcf2052e6bd6c1160049d80bd18143934e4b6',
  'frontend/src/worldBuilder/generation/shoppingMallScene.ts':'5aeca9cb5ded88504bf11d9e61df66349637d8460668baf71cb5a01bb16387e9',
  'frontend/src/worldBuilder/models/shoppingMallCatalog.ts':'e35a2ff79e87199faef03be5d93b7326cacf185d3341089178418f1be3ef6aaf',
};
const sourceFiles=Object.keys(sourceHashes);
const descriptorPath='avenlab-server/src/assets/models/shopping-mall.json';
const DESCRIPTOR_SHA='c2089ca4e10da54b6e6e65e9f2de87a7786ef106992d542f60cde690bd00414a';
function checkSource(){
  const mismatches=[],sourceIdentity={};
  const read=rel=>{try{return readFileSync(path.join(repo,rel));}catch(error){if(error.code==='ENOENT')return null;throw error;}};
  for(const rel of sourceFiles){
    const bytes=read(rel),actual=bytes===null?null:hash(bytes);
    if(actual!==sourceHashes[rel])mismatches.push({path:rel,reason:bytes===null?'missing':'sha256-mismatch',expected_sha256:sourceHashes[rel],actual_sha256:actual});
    if(bytes!==null)sourceIdentity[rel]=actual;
  }
  const baseBytes=read(BASE_PATH),baseSha=baseBytes===null?null:hash(baseBytes);
  if(baseSha!==BASE_SHA||baseBytes?.length!==1040480)mismatches.push({path:BASE_PATH,reason:baseBytes===null?'missing':'map-identity-mismatch',
    expected_sha256:BASE_SHA,actual_sha256:baseSha,expected_bytes:1040480,actual_bytes:baseBytes?.length??null});
  const descriptorBytes=read(descriptorPath);
  let descriptor=null,descriptorSha=null,descriptorReason=null;
  if(descriptorBytes===null)descriptorReason='missing';
  else{
    sourceIdentity[descriptorPath]=hash(descriptorBytes);
    try{descriptor=JSON.parse(descriptorBytes);}catch(error){if(error instanceof SyntaxError)descriptorReason='invalid-descriptor-json';else throw error;}
    if(!descriptorReason){
      if(!descriptor||typeof descriptor.ready!=='boolean')descriptorReason='invalid-descriptor-readiness';
      else{
        const normalized=structuredClone(descriptor);normalized.ready=false;
        descriptorSha=hash(JSON.stringify(normalized));
        if(descriptorSha!==DESCRIPTOR_SHA)descriptorReason='immutable-descriptor-mismatch';
      }
    }
  }
  if(descriptorReason)mismatches.push({path:descriptorPath,reason:descriptorReason,expected_sha256:DESCRIPTOR_SHA,actual_sha256:descriptorSha});
  return {status:{format:'avensky-shopping-mall-site-source-status',version:1,compatible:mismatches.length===0,mismatches},
    sourceIdentity,baseBytes,descriptor,descriptorSha};
}
const {status,sourceIdentity,baseBytes,descriptor,descriptorSha}=checkSource();
if(args.has('--check-source')){console.log(JSON.stringify(status));process.exit(0);}
if(!status.compatible)throw Error('Site source is stale; regenerate and review the candidate: '+JSON.stringify(status.mismatches));
// Resolve existing ancestors as well, so a symlink cannot redirect the output
// into the source checkout. Do this before creating directories or writing files.
let ancestor=path.resolve(args.get('--output'));const suffix=[];
while(!existsSync(ancestor)){suffix.unshift(path.basename(ancestor));ancestor=path.dirname(ancestor);}
const out=path.join(realpathSync(ancestor),...suffix);
if(out===repo||out.startsWith(repo+path.sep))throw Error('Output must remain outside the shared source checkout');
const base=JSON.parse(baseBytes), original=base.authored_layout;
if(original.objects.length!==2030||original.ground!==false||original.repeat!==false||(original.groups?.length??0)!==0)throw Error('Unexpected regional source contract');
const fromRepo=rel=>import(pathToFileURL(path.join(repo,rel)).href);
const {terrainPatch,validateTerrain}=await fromRepo(sourceFiles[0]);
const {parseLayout,layoutShapeCount}=await fromRepo(sourceFiles[1]);
const {parseMapDocument}=await fromRepo(sourceFiles[2]);
const {placeSceneKit}=await fromRepo(sourceFiles[3]);
const {shoppingMallReviewRoute}=await fromRepo(sourceFiles[4]);

const rect={x0:580,x1:860,z0:1860,z1:2220,y:2.455,buffer:8};
const road=original.objects.find(o=>o.id==='bin-ib-palm-3');
if(!road||road.yaw!==-180)throw Error('The pinned Palm road is absent or has changed');
const roadPart=road.parts.find(p=>p.solid!==false&&p.shape==='box');
const roadZ=road.position[2]+road.size[2]/2;
const roadTop=(x,z)=>{
  const a=road.yaw*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
  const u=((x-road.position[0])*c-(z-road.position[2])*s)/road.size[0];
  return road.position[1]+road.size[1]*(roadPart.position[1]+roadPart.size[1]/2+(roadPart.rise??0)*(u-roadPart.position[0])/roadPart.size[0]);
};
const routeX=724, width=3, embed=1.5, joinLift=.002;
const slope=(rect.y-roadTop(routeX,roadZ)-joinLift)/(rect.z0-roadZ);
const pathTop=z=>roadTop(routeX,roadZ)+joinLift+slope*(z-roadZ);
const walkStart=roadZ-.15,walkEnd=rect.z0+.15;

function terrainTriangles(o){
  const a=o.yaw*Math.PI/180,c=Math.cos(a),s=Math.sin(a),n=o.terrain.columns;
  const p=o.terrain.points.map(([x,y,z])=>[o.position[0]+c*x*o.size[0]+s*z*o.size[2],o.position[1]+y*o.size[1],o.position[2]-s*x*o.size[0]+c*z*o.size[2]]);
  const ts=[];for(let i=0;i<p.length-n;i++)if((i+1)%n)ts.push([p[i],p[i+n],p[i+1]],[p[i+1],p[i+n],p[i+n+1]]);
  return ts;
}
function triY(t,x,z){
  const [a,b,c]=t,det=(b[0]-a[0])*(c[2]-a[2])-(c[0]-a[0])*(b[2]-a[2]);
  if(Math.abs(det)<1e-12)return undefined;
  const v=((x-a[0])*(c[2]-a[2])-(c[0]-a[0])*(z-a[2]))/det;
  const w=((b[0]-a[0])*(z-a[2])-(x-a[0])*(b[2]-a[2]))/det;
  if(Math.min(1-v-w,v,w)<-1e-7)return undefined;
  return a[1]*(1-v-w)+b[1]*v+c[1]*w;
}
function surface(triangles,x,z){
  const hits=triangles.map(t=>triY(t,x,z)).filter(Number.isFinite);
  return hits.length?Math.max(...hits):undefined;
}
const land=original.objects.filter(o=>o.id.startsWith('binational-land-')&&o.terrain&&
  o.position[0]+o.size[0]/2>=rect.x0-rect.buffer&&o.position[0]-o.size[0]/2<=rect.x1+rect.buffer&&
  o.position[2]+o.size[2]/2>=walkStart&&o.position[2]-o.size[2]/2<=rect.z1+rect.buffer);
const landTris=land.flatMap(terrainTriangles);
const ground=(x,z)=>{const y=surface(landTris,x,z);if(y===undefined)throw Error(`Missing native terrain at ${x}, ${z}`);return y;};
const cross=(a,b)=>a[0]*b[1]-a[1]*b[0];
function crossings(a,b,triangles){
  const d=[b[0]-a[0],b[1]-a[1]],ts=[0,1];
  for(const t of triangles)for(let i=0;i<3;i++){
    const p=[t[i][0],t[i][2]],q=[t[(i+1)%3][0],t[(i+1)%3][2]],e=[q[0]-p[0],q[1]-p[1]],r=[p[0]-a[0],p[1]-a[1]],den=cross(d,e);
    if(Math.abs(den)>1e-10){const u=cross(r,e)/den,v=cross(r,d)/den;if(u>1e-8&&u<1-1e-8&&v>=-1e-8&&v<=1+1e-8)ts.push(u);}
  }
  const sorted=[...new Set(ts.map(n=>Number(n.toFixed(10))))].sort((x,y)=>x-y),distance=Math.hypot(...d);
  // Adjacent installed frames can differ by ten micrometres. Merge such knots
  // before seven-decimal normalized coordinates collapse them into one row.
  return sorted.filter((t,i)=>i===0||i===sorted.length-1||Math.min(t-sorted[i-1],1-t)*distance>.001);
}
const lerp=(a,b,t)=>a.map((n,i)=>n+(b[i]-n)*t);
const corners=[
  [[rect.x0-8,rect.z0-8],[rect.x0,rect.z0]],
  [[rect.x0-8,rect.z1+8],[rect.x0,rect.z1]],
  [[rect.x1+8,rect.z1+8],[rect.x1,rect.z1]],
  [[rect.x1+8,rect.z0-8],[rect.x1,rect.z0]],
];
const perimeterRows=[];
for(let side=0;side<4;side++){
  const [a,ai]=corners[side],[b,bi]=corners[(side+1)%4];
  const steps=crossings(a,b,landTris);
  for(const t of steps.slice(0,-1)){
    const p=lerp(a,b,t),q=lerp(ai,bi,t);
    perimeterRows.push([[p[0],ground(...p),p[1]],[q[0],rect.y,q[1]]]);
  }
}
perimeterRows.push(structuredClone(perimeterRows[0]));
const skirt=terrainPatch('bin-ib-mall-perimeter-grade','Mall · graded perimeter',perimeterRows,'#838466','terrain-grid','grass');
const skirtTris=terrainTriangles(skirt);
const surrounding=(x,z)=>Math.max(ground(x,z),surface(skirtTris,x,z)??-Infinity);

const outerX=[routeX-6,routeX+6],innerX=[routeX-width/2,routeX+width/2];
const zStations=new Set([walkStart,roadZ,rect.z0-8,rect.z0]);
for(const x of outerX)for(const t of crossings([x,walkStart],[x,rect.z0],[...landTris,...skirtTris]))zStations.add(walkStart+t*(rect.z0-walkStart));
const zs=[...zStations].sort((a,b)=>a-b).filter((z,i,a)=>i===0||z-a[i-1]>.001);
const rows=zs.map(z=>[
  [outerX[0],surrounding(outerX[0],z)-.005,z],
  [innerX[0],pathTop(z)-.02,z],
  [innerX[1],pathTop(z)-.02,z],
  [outerX[1],surrounding(outerX[1],z)-.005,z],
]);
// Row direction is south (+Z), with columns west -> east: positive-Y normals.
const shoulders=terrainPatch('bin-ib-mall-approach-grade','Mall · approach earth shoulders',rows,'#838466','terrain-grid','grass');
const midpoint=(walkStart+walkEnd)/2;
const footway={id:'bin-ib-mall-palm-walk',name:'Palm Avenue · mall footway',piece:'sidewalk',
  position:[routeX,pathTop(midpoint)-embed,midpoint],size:[walkEnd-walkStart,embed,width],yaw:-90,color:'#b6b0a3',locked:false,solid:true,
  parts:[{shape:'box',position:[0,.5,0],size:[1,1,1],rise:slope*(walkEnd-walkStart)/embed,solid:true}]};
const placed=placeSceneKit(original,'shopping-mall',null,[720,2.5,2030],0),layout=placed.layout;
const mall=layout.objects.at(-1),group=layout.groups.find(g=>g.id===placed.groupId);
if(mall.model.source_sha256!==SHELL||mall.size.join(',')!=='280.003998,21.45,360')throw Error('Mall catalog changed');
mall.id='bin-ib-shopping-mall';mall.name='Palm Avenue · Shopping Mall';
group.id='bin-ib-shopping-mall-site';group.name='Palm Avenue · mall site';group.objectIds=[mall.id,footway.id,skirt.id,shoulders.id];
layout.objects.push(footway,skirt,shoulders);
// Round only new world frames using the established regional generator precision.
for(const o of [footway,skirt,shoulders]){
  for(const k of ['position','size'])o[k]=o[k].map(n=>Number(n.toFixed(5)));
  o.yaw=Number(o.yaw.toFixed(6));
}
const candidate=structuredClone(base);candidate.authored_layout=layout;
for(const o of [skirt,shoulders])try{validateTerrain(o.terrain);}catch(e){throw Error(`${o.id}: ${e.message}`);}
parseLayout(layout);parseMapDocument(candidate);
for(let i=0;i<original.objects.length;i++)if(JSON.stringify(original.objects[i])!==JSON.stringify(layout.objects[i]))throw Error(`Existing object changed: ${original.objects[i].id}`);
for(const k of Object.keys(base))if(k!=='authored_layout'&&JSON.stringify(candidate[k])!==JSON.stringify(base[k]))throw Error(`Existing map metadata changed: ${k}`);
for(const k of Object.keys(original))if(k!=='objects'&&k!=='groups'&&JSON.stringify(layout[k])!==JSON.stringify(original[k]))throw Error(`Existing layout metadata changed: ${k}`);
const candidateBytes=Buffer.from(JSON.stringify(candidate)+'\n');
if(candidateBytes.length>1046528||layout.objects.length>2048)throw Error(`Regional budget exceeded: ${candidateBytes.length} bytes / ${layout.objects.length} objects`);
if(hash(candidateBytes)!==CANDIDATE_SHA||candidateBytes.length!==1043350||layout.objects.length!==2034)throw Error('Candidate differs from the reviewed four-object site');
const unloadedShapeCount=layoutShapeCount(layout.objects);
if(unloadedShapeCount+3>20480)throw Error('Hydrated shape budget exceeded');
const route=shoppingMallReviewRoute(layout);
const point=(id,label,z,y)=>({id,label,position:[routeX,y,z],level:'ground'});
const outward=[
  point('palm-road','Existing Palm road',roadZ-2,roadTop(routeX,roadZ-2)),
  point('street-before','Street before footway overlap',roadZ-.25,roadTop(routeX,roadZ-.25)),
  point('street-after','Footway after street join',roadZ+.25,pathTop(roadZ+.25)),
  point('footway-middle','Footway midpoint',(roadZ+rect.z0)/2,pathTop((roadZ+rect.z0)/2)),
  point('apron-before','Footway before apron overlap',rect.z0-.25,pathTop(rect.z0-.25)),
  point('apron-after','Apron after footway overlap',rect.z0+.25,rect.y),
  point('apron-middle','Authored apron midpoint',1905,rect.y),
  point('paving-before','Apron before 45 mm paving step',1949.75,rect.y),
  point('paving-after','North plaza after 45 mm paving step',1950.25,2.5),
  ...route.routes.find(r=>r.id==='north-entry').waypoints,
];
const routeId='palm-north-entry-roundtrip';
const waypoints=[...outward,...outward.slice(0,-1).reverse().map(p=>({...p,id:'return-'+p.id}))];
if(waypoints.length!==25||waypoints.some(p=>p.position.some(n=>!Number.isFinite(n)))||
  JSON.stringify(waypoints[0].position)!==JSON.stringify(waypoints.at(-1).position))throw Error('Invalid continuous site route');
const supportPoints=outward.map((p,i)=>({...p,position:[...p.position],expected_object:i<2?road.id:i<5?footway.id:mall.id}));
// The measured collider has a lower apron strip from local Z=-64.400009 to
// -64.0. At the outer-door ray (Z=-64.09), support is Y=-.045 locally / 2.455
// here. The capsule spans the raised edges, so its walking target stays at 2.5.
const thresholdSupport=supportPoints.find(p=>p.id==='north-outer-door');
if(!thresholdSupport)throw Error('Missing north outer-door support probe');
thresholdSupport.position[1]=rect.y;
// Verify both usable sides of the three-metre footway as well as its centre.
// The 1.1 m offset leaves more than one native capsule radius inside each edge.
for(const p of supportPoints.slice(1,5))for(const dx of [-1.1,1.1]){
  const [x,y,z]=p.position;
  supportPoints.push({...p,id:p.id+(dx<0?'-west':'-east'),position:[x+dx,p.expected_object===road.id?roadTop(x+dx,z):y,z]});
}
route.format='avensky-shopping-mall-site-review';
route.anchors=outward;
route.routes=[{id:routeId,label:'Palm street to north concourse and return without respawning',waypoints}];
route.site={
  base:{sha256:BASE_SHA,size:baseBytes.length,objects:original.objects.length},
  map:{sha256:CANDIDATE_SHA,size:candidateBytes.length,objects:layout.objects.length},
  descriptor_identity_sha256:descriptorSha,
  route_id:routeId,coordinate_space:'world; apply no additional mall transform',
  support_points:supportPoints,
  native_review:'required; this itinerary records targets, not completed physics evidence',
};
route.review.site_native_controller='required';
const patch={format:'avensky-shopping-mall-site-draft',version:1,status:'private candidate; not installed or accepted',source:{commit:COMMIT,path:BASE_PATH,sha256:BASE_SHA,git_blob:BASE_BLOB,
  authored_layout_sha256:hash(Buffer.from(JSON.stringify(original)+'\n')),authored_layout_digest_encoding:'JSON.stringify(authored_layout) plus LF; preserve original property order'},
  activation:{route:'Review-only source patch for the normal authorized World Builder editor_apply path',
    requires_current_authorized_world_export:true,requires_exact_base_match_or_regeneration_and_revalidation:true,
    commit_default_map:false,change_ready_flag:false,change_active_world:false},
  operations:{replaceExistingObjects:[],removeObjects:[],appendObjects:layout.objects.slice(original.objects.length),appendGroups:layout.groups},
  terrain_scope:{existing_tiles_changed:[],new_site_buffer:{x:[572,868],z:[1852,2228]},new_approach_buffer:{x:outerX,z:[walkStart,1860]},underlying_tiles:land.map(o=>o.id)}};
const metrics={format:'avensky-shopping-mall-site-build',version:1,status:'candidate; analytic validation and native replay are separate',source:{commit:COMMIT,map_sha256:BASE_SHA,map_git_blob:BASE_BLOB,source_files:sourceIdentity,
  descriptor_identity:{sha256:descriptorSha,encoding:'JSON.stringify parsed descriptor with only ready normalized to false',ready_at_generation:descriptor.ready}},
  candidate:{sha256:hash(candidateBytes),bytes:candidateBytes.length,objects:layout.objects.length},
  budget:{limits:{bytes:1046528,objects:2048,shapes:20480},remaining:{bytes:1046528-candidateBytes.length,objects:2048-layout.objects.length},unloaded_shape_count:unloadedShapeCount,hydrated_mall_shape_allowance:3,hydrated_shape_count:unloadedShapeCount+3},
  preservation:{existing_objects_unchanged:original.objects.length,removed_ids:[],changed_ids:[],all_existing_spawns_and_map_metadata_unchanged:true,existing_land_unchanged:land.map(o=>o.id)},
  additions:layout.objects.slice(original.objects.length).map(o=>({id:o.id,name:o.name,piece:o.piece,vertices:o.terrain?.points.length,triangles:o.terrain?2*(o.terrain.columns-1)*(o.terrain.points.length/o.terrain.columns-1):undefined})),
  approach:{road_id:road.id,street_edge_z:roadZ,street_surface_y:roadTop(routeX,roadZ),apron_edge:[routeX,rect.y,rect.z0],clear_width:width,horizontal_distance:rect.z0-roadZ,grade:slope,grade_percent:slope*100,street_join_lift:joinLift,endpoint_overlap_metres:.15,slab_thickness:embed},
  checks:{pinned_base_digest:true,pinned_relevant_source_files:true,pinned_candidate_digest:true,production_parseLayout:true,production_parseMapDocument:true,regional_budget:true,preserved_existing_objects_and_spawns:true},
  native_review:{route:routeId,waypoints:waypoints.length,support_points:supportPoints.length,required:true},
  limitations:['No readiness flag or active world is changed.','Generator checks do not establish native controller, vehicle, multiplayer, renderer, or physical-device acceptance.','This candidate requires the exact reviewed base and current source hashes. WorldCore reconciliation requires regeneration and revalidation.']};
mkdirSync(out,{recursive:true});
const write=(name,value)=>writeFileSync(path.join(out,name),JSON.stringify(value,null,2)+'\n');
writeFileSync(path.join(out,'shopping-mall-site.map.json'),candidateBytes);
write('shopping-mall-site.patch.json',patch);
write('shopping-mall-site.review.json',route);
write('shopping-mall-site.build.json',metrics);
console.log(JSON.stringify({candidate:metrics.candidate,budget:metrics.budget,additions:metrics.additions,approach:metrics.approach}));
