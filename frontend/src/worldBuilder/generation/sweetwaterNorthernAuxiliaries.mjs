// Held native-source adapters for the northern I-5 auxiliary lanes.
// The four-lane centreline pair is the coordinated candidate from the regional
// port fit. Expand only the landward (right) edge, in two individual tapers.
// One row source supplies pavement, directional lane guides, seams and the
// outer barrier line. No production registry or retained road is modified.
import {buildSweetwaterReferencePlan,projectSweetwaterReferencePlan} from './sweetwaterReferencePlan.mjs';
import {fitNorthSweetwaterPair,portRibbonOverlap} from './sweetwaterRegionalPorts.mjs';
import {fitSouthBayRoad} from './southBayCorridors.ts';
import {terrainPatch} from '../document/terrainGrid.ts';
import {landSurvey} from './landSurvey.ts';

const width=3.65,half=4*width/2,clamp=t=>Math.max(0,Math.min(1,t));
const ease=t=>(t=clamp(t),t*t*t*(10+t*(-15+6*t)));
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const at=(p,d)=>[p[0]+p[3]*d,p[1],p[2]+p[4]*d];
const center=i=>-half+(i+.5)*width;
const edges=r=>[at(r,-r[6]),at(r,r[7])];

function rowAt(rows,s){
 if(s<=0)return rows[0].slice();
 if(s>=rows.at(-1)[5])return rows.at(-1).slice();
 let i=1;while(rows[i][5]<s)i++;
 const a=rows[i-1],b=rows[i],t=(s-a[5])/(b[5]-a[5]),r=mix(a,b,t);
 const norm=Math.hypot(r[3],r[4]);r[3]/=norm;r[4]/=norm;r[5]=s;
 return r;
}

// Compute the actual companion branch seam, not an assumed six-lane disk.
// Both local branch and core end at the same station and tangent. The inner
// edge is the core's outer travel edge; the outer recovery shoulder is the
// branch's actual end width.
function compoundSeam(core,branch,end){
 const a=core.rows.at(end),b=branch.rows.at(end),d=[b[0]-a[0],b[2]-a[2]];
 const lateral=d[0]*a[3]+d[1]*a[4],along=d[0]*a[4]-d[1]*a[3];
 const expected=half+width;
 if(Math.abs(lateral-expected)>1e-3||Math.abs(along)>1e-3||Math.abs(a[1]-b[1])>1e-3||
   Math.hypot(a[3]-b[3],a[4]-b[4])>1e-3||Math.abs(a[7]-half)>1e-3||Math.abs(b[6]-width)>1e-3)
   throw Error('Sweetwater auxiliary seam is not a shared lane edge: '+branch.id);
 return {core:a,branch:b,outer:b[7]-width,
   innerEdgeResidual:Math.hypot(...at(a,half).map((v,i)=>v-at(b,-width)[i])),
   outerEdgeResidual:Math.hypot(...at(a,half+width+b[7]).map((v,i)=>v-at(b,b[7])[i]))};
}

// These are provisional game taper lengths, not road-design standards.
// A full-width interval between the tapers admits a distinct lane
// change before the next lane opens/drops. All remaining length is kept
// at the native and compound boundaries, not used for lane compression.
function stages(length){
 const first=length*.20,second=length*.50,T=length*.23;
 return [{lane:4,from:first,to:first+T},{lane:5,from:second,to:second+T}];
}
function sourceRows(adapter,direction,seam){
 const length=adapter.length,tapers=stages(length);
 const station=q=>direction==='south'?q:length-q;
 const opening=s=>direction==='south'?s:length-s;
 const all=[...adapter.rows.map(r=>r[5]),...tapers.flatMap(t=>[station(t.from),station(t.to)])]
   .sort((a,b)=>a-b).filter((v,i,a)=>!i||v-a[i-1]>1e-7);
 const rows=all.map(s=>{
   const p=rowAt(adapter.rows,s),q=opening(s);
   const fractions=tapers.map(t=>ease((q-t.from)/(t.to-t.from)));
   const shoulder=adapter.port.right-half+(seam.outer-(adapter.port.right-half))*ease(q/length);
   p[7]=half+width*fractions.reduce((a,b)=>a+b,0)+shoulder;
   return p;
 });
 const local=rows.at(direction==='south'?-1:0),native=rows.at(direction==='south'?0:-1);
 // Pin the unchanged retained cross-section and actual local group width.
 native[7]=adapter.port.right;local[7]=half+2*width+seam.outer;
 const knots=[0,...tapers.flatMap(t=>[station(t.from),station(t.to)]),length].sort((a,b)=>a-b);
 return {rows,length,tapers,knots,opening,station};
}

// A directed guide is never given the width of an incomplete lane. The
// through lanes remain at fixed 3.65m offsets; a diagonal crossover uses
// the new shoulder/taper pavement until its outside lane is full width.
// At the reverse mouth the crossover shifts from the dropping lane before
// the paved boundary narrows. Preserve each movement as an independent ID.
function guides(source,direction,coreId,branchId,nativeId){
 const {rows,knots,tapers,opening,station}=source;
 const result=[],last=knots.length-1,localIndex=direction==='south'?last:0;
 const find=s=>knots.findIndex(k=>Math.abs(k-s)<1e-7);
 const node=(lane,j)=>j===localIndex?(lane<4?coreId+':'+lane:branchId+':'+(lane-4)):
   j===last-localIndex?nativeId+':'+lane:`${direction}:lane-${lane}:station-${j}`;
 const append=(id,from,to,offset,start,end,kind='travel')=>{
   const points=rows.filter(r=>r[5]>=start-1e-7&&r[5]<=end+1e-7).map(r=>({station:r[5],point:at(r,offset(r[5])),normal:r.slice(3,5),offset:offset(r[5])}));
   if(points.length<2)throw Error('Empty lane guide '+id);
   result.push({id,from,to,width,kind,points});
 };
 // Split every continuing lane at the crossover nodes: edge references
 // must correspond to real, coincident graph vertices. Neither direction
 // shares the native boundary's ID with the opposing carriageway.
 const travel=(lane,first,end)=>{
   for(let j=first;j<end;j++)append(`${direction}-lane-${lane}-run-${j}`,
     node(lane,j),node(lane,j+1),()=>center(lane),knots[j],knots[j+1]);
 };
 for(let i=0;i<4;i++)travel(i,0,last);
 for(const t of tapers){
   const a=station(t.from),b=station(t.to),start=Math.min(a,b),end=Math.max(a,b),
     merge=s=>center(t.lane-1)+width*ease((opening(s)-t.from)/(t.to-t.from));
   const first=find(start),lastTaper=find(end),key=direction+'-aux-'+t.lane;
   append(key+'-taper',node(direction==='south'?t.lane-1:t.lane,first),
     node(direction==='south'?t.lane:t.lane-1,lastTaper),merge,start,end,'taper');
   if(direction==='south')travel(t.lane,lastTaper,last);
   else travel(t.lane,0,first);
 }
 return result;
}

// Use the production road fitter to keep geometric and physical faces
// synchronized. Pin every taper end and start, then emit the same native
// two-column terrainPatch used by South Bay roadway objects. Supply the
// retained row indices to the candidate navigation/paint/barrier owners.
function fitPavement(source,id){
 const parts=[],rows=source.rows;
 for(let j=1;j<source.knots.length;j++){
   const lo=source.knots[j-1],hi=source.knots[j],
     first=rows.findIndex(r=>Math.abs(r[5]-lo)<1e-7),last=rows.findIndex(r=>Math.abs(r[5]-hi)<1e-7);
   const originals=rows.slice(first,last+1);
   if(originals.length<4)throw Error('Insufficient auxiliary fitting stations');
   const fit=fitSouthBayRoad({id,rows:originals},{plan:.035,height:.005,surface:.01});
   parts.push({first,last,retainedRows:fit.indices.map(i=>i+first),maxPlanError:fit.maximumPlanError,maxSurfaceError:fit.maximumSurfaceError});
 }
 const retainedRows=parts.flatMap((part,i)=>part.retainedRows.slice(i?1:0));
 // Pack once, not five times: avoid independently rounded coordinates at
 // internal taper boundaries while still pinning the source knots.
 const object=terrainPatch(id,'Sweetwater · I-5 northern transition',retainedRows.map(i=>edges(rows[i])),'#515961','terrain-grid','firm');
 object.terrain.traffic='one-way';
 return {object,parts,retainedRows};
}

function buildDirection(direction,adapter,ref,coreId,branchId){
 const seam=compoundSeam(ref.get(coreId),ref.get(branchId),direction==='south'?0:-1),
   source=sourceRows(adapter,direction,seam),id='sweetwater-north-'+direction+'-adapter',
   pavement=fitPavement(source,id),laneGuides=guides(source,direction,coreId,branchId,adapter.port.roadId);
 const ground=landSurvey([pavement.object]);
 let missing=0,maxHeightError=0,boundaryInsetSamples=0,guideContactSamples=0;
 // Ray-equivalent heightfield screen at lane centre and both travel edges.
 // Each sample uses the *fitted* terrain triangles, not the raw guide grade.
 for(const guide of laneGuides)for(const {station,point} of guide.points){
   const p=rowAt(source.rows,station);
   for(const sign of [-1,0,1]){
     guideContactSamples++;
     const q=[point[0]+sign*width/2*p[3],point[1],point[2]+sign*width/2*p[4]];
     let h=ground(q[0],q[2]);
     // The normalized production terrainGrid rounds to seven decimals.
     // At the *external* boundary only, screen a 0.1 mm inward probe
     // if the exact point rounded outside. Report these separately;
     // full native boundary transitions still require joined replay.
     if(h===undefined&&(station===0||station===source.length)){
       const d=station===0?1e-4:-1e-4;
       h=ground(q[0]+d*p[4],q[2]-d*p[3]);
       if(h!==undefined)boundaryInsetSamples++;
     }
     if(h===undefined)missing++;else maxHeightError=Math.max(maxHeightError,Math.abs(h-q[1]));
   }
 }
 const barrier=pavement.retainedRows.map(index=>at(source.rows[index],source.rows[index][7]));
 return {id,direction,source,pavement,laneGuides,barrier,seam,
   receipt:{nativeRoadId:adapter.port.roadId,nativeRow:adapter.port.index,rawRows:source.rows.length,
     fittedRows:pavement.retainedRows.length,
     triangles:2*(pavement.retainedRows.length-1),
     guideContactSamples,missingGuideContact:missing,boundaryInsetSamples,maxGuideHeightError:maxHeightError,
     maxPlanError:Math.max(...pavement.parts.map(p=>p.maxPlanError)),maxSurfaceError:Math.max(...pavement.parts.map(p=>p.maxSurfaceError))}};
}

export function buildSweetwaterNorthernAuxiliaries(nativeRoads,plan=buildSweetwaterReferencePlan()){
 const projected=projectSweetwaterReferencePlan(plan),ref=new Map(projected.map(r=>[r.id,r])),
   pair=fitNorthSweetwaterPair(nativeRoads,projected);
 if(!pair.selected)throw Error('No coordinated north port pair');
 const south=buildDirection('south',pair.selected.south,ref,'i5-south-core','ramp-i5-sr54-2'),
   north=buildDirection('north',pair.selected.north,ref,'i5-north-core','ramp-i5-sr54-3');
 const superseded=new Set(['i5-south-approach','i5-north-5-merge','i5-north-5-taper']);
 const retained=nativeRoads.flatMap(r=>{
   if(r.id===pair.selected.south.port.roadId)return [{...r,rows:r.rows.slice(0,pair.selected.south.port.index+1)}];
   if(r.id===pair.selected.north.port.roadId)return [{...r,rows:r.rows.slice(pair.selected.north.port.index)}];
   return superseded.has(r.id)?[]:[r];
 });
 const fitted=a=>a.pavement.retainedRows.map(i=>a.source.rows[i]);
 const screen=rows=>{
   const conflicts=[];
   for(const a of [south,north])for(const r of [...retained,...projected]){
     const hit=portRibbonOverlap(rows(a),r.rows);
     if(hit.conflictArea>1e-3)conflicts.push({direction:a.direction,roadId:r.id,...hit});
   }
   return {conflicts,mutual:portRibbonOverlap(rows(south),rows(north))};
 };
 const raw=screen(a=>a.source.rows),fittedScreen=screen(fitted);
 return {south,north,raw,fittedScreen,activation:false};
}
