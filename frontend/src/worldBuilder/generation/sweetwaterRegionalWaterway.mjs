// Held regional waterway fit. The original coast and the reference road
// plan are immutable; this replaces only a candidate between two surveyed
// bank sections, and retains the entire downstream native tail verbatim.
import {nativeSweetwaterBankGeometry} from './sweetwaterBankGeometry.mjs';
import {buildSweetwaterReferencePlan,projectSweetwaterReferencePlan} from './sweetwaterReferencePlan.mjs';
import {portRibbonOverlap} from './sweetwaterRegionalPorts.mjs';
import {terrainPatch,validateTerrain} from '../document/terrainGrid.ts';
import {landSurvey} from './landSurvey.ts';
import {packBikeSamples} from './sweetwaterBikeway.mjs';

const clamp=t=>Math.max(0,Math.min(1,t));
const ease=t=>(t=clamp(t),t*t*t*(10+t*(-15+6*t)));
const mix=(a,b,t)=>a+(b-a)*t;
const run=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const slope=(a,b)=>(b[1]-a[1])/(b[0]-a[0]);
const coreStart=-30,coreEnd=190,nativeEnd=11,bikeStart=-55;

function frame(plan){
 const {origin:[ox,oz],east:[ex,ez],south:[sx,sz]}=plan.localFrame;
 return {toLocal:([x,z])=>[(x-ox)*ex+(z-oz)*ez,(x-ox)*sx+(z-oz)*sz],
   toWorld:([x,y,z])=>[ox+x*ex+z*sx,y,oz+x*ez+z*sz],
   normal:([x,z])=>[x*ex+z*sx,x*ez+z*sz]};
}

// z(x) quintic Hermite, with matching values, tangents and zero curvature
// at each existing straight native segment and reference straight core.
function transition(a,b,da,db){
 const d=b[0]-a[0],v=da*d,w=db*d,p=b[1]-a[1]-v,q=w-v;
 const c=[a[1],v,0,10*p-4*q,-15*p+7*q,6*p-3*q];
 return x=>{
   const t=clamp((x-a[0])/d),z=c[0]+c[1]*t+c[3]*t**3+c[4]*t**4+c[5]*t**5,
     dz=(c[1]+3*c[3]*t*t+4*c[4]*t**3+5*c[5]*t**4)/d,
     ddz=(6*c[3]*t+12*c[4]*t*t+20*c[5]*t**3)/d**2;
   return {z,dz,curvature:ddz/(1+dz*dz)**1.5};
 };
}

function profileAt(native,side,index){
 const [x,z]=native.axis[index],row=side.rows[index];
 return (side.sign<0?row:row.slice().reverse()).map(p=>[Math.hypot(p[0]-x,p[2]-z),p[1]]);
}

function centerRows(native,plan){
 const f=frame(plan),axis=native.axis.map(f.toLocal),
   first=axis[0],last=axis[nativeEnd];
 if(nativeEnd%2!==1||Math.hypot(last[0]-mix(axis[nativeEnd-1][0],axis[nativeEnd+1][0],.5),
   last[1]-mix(axis[nativeEnd-1][1],axis[nativeEnd+1][1],.5))>1e-7||!(first[0]<bikeStart&&coreEnd<last[0]-70))
   throw Error('Sweetwater native bank cut no longer matches straight segment');
 const west=transition(first,[coreStart,plan.river.centerZ],slope(first,axis[1]),0),
   east=transition([coreEnd,plan.river.centerZ],last,0,slope(axis[nativeEnd-1],last));
 const profile=(side,index)=>{
   const wide=plan.river.halfWidth,trailOffset=Math.abs(plan.bike.z[index]-plan.river.centerZ);
   if(trailOffset-wide<plan.bike.width/2+3)throw Error('Reference cycleway too close to water');
   return {west:profileAt(native,side,0),east:profileAt(native,side,nativeEnd),
     core:[[18,-5.25],[wide-4,-.6],[wide,.2],[trailOffset-3,.82],[trailOffset+5,.82],[trailOffset+12,-1.1]]};
 };
 const profiles=native.sides.map(profile);
 const knots=[first[0],bikeStart,coreStart,coreEnd,last[0]-70,last[0]].sort((a,b)=>a-b);
 const xs=knots.slice(1).flatMap((b,i)=>{
   const a=knots[i],n=Math.ceil((b-a)/1.0);
   return Array.from({length:n+(i===0?1:0)},(_,j)=>mix(a,b,(j+(i===0?0:1))/n));
 });
 let station=0;
 const samples=[];
 for(const x of xs){
   const k=x<coreStart?west(x):x>coreEnd?east(x):{z:plan.river.centerZ,dz:0,curvature:0};
   const center=f.toWorld([x,0,k.z]),len=Math.hypot(1,k.dz),n=f.normal([-k.dz/len,1/len]);
   if(samples.length)station+=run(samples.at(-1).center,center);
   const blend=x<coreStart?ease((x-first[0])/(coreStart-first[0])):ease((x-(last[0]-70))/70);
   const sides=profiles.map((p,i)=>{
     const sign=native.sides[i].sign,
       sections=p.core.map((c,j)=>x<coreStart?c.map((v,h)=>mix(p.west[j][h],v,blend)):
         c.map((v,h)=>mix(v,p.east[j][h],blend)));
     const outward=sections.map(([d,h])=>[center[0]+sign*d*n[0],h,center[2]+sign*d*n[1]]);
     return {sign,sections,row:sign<0?outward:outward.reverse()};
   });
   samples.push({x,center,normal:n,curvature:k.curvature,station,sides});
 }
 // The replacement bank cuts match actual original vertices, not an
 // approximated shore. Keep the original continuation after the second cut.
 for(const [s,index] of [[samples[0],0],[samples.at(-1),nativeEnd]]){
   s.center=[native.axis[index][0],0,native.axis[index][1]];
   for(let i=0;i<2;i++)s.sides[i].row=native.sides[i].rows[index].map(p=>p.slice());
 }
 return {samples,knots,first,last};
}

// Multi-column bank fitter: its vertex tests cover all transverse profile
// breaks, not just the channel center. Pin every physical transition knot.
// Both sides AND the channel bed reuse the same stations, so their edges
// cannot independently chord across curves and open submerged cracks.
function fitRows(samples,knots,rowOf,{plan=.20,height=.025,maxSpan=24}={}){
 const rows=samples.map(rowOf),kept=[0];
 function fit(i,j){
   if(j===i+1){kept.push(j);return}
   const a=samples[i],b=samples[j],ds=b.station-a.station;
   let score=ds/maxSpan,split=Math.floor((i+j)/2);
   for(let k=i+1;k<j;k++){
     const t=(samples[k].station-a.station)/ds;
     for(let col=0;col<rows[k].length;col++){
       const p=rows[k][col],q=rows[i][col].map((v,h)=>mix(v,rows[j][col][h],t));
       const error=Math.max(run(p,q)/plan,Math.abs(p[1]-q[1])/height);
       if(error>score){score=error;split=k}
     }
   }
   if(score>1){fit(i,split);fit(split,j)}else kept.push(j);
 }
 const pins=[...new Set([0,...knots.map(x=>samples.findIndex(s=>Math.abs(s.x-x)<1e-8)).filter(i=>i>0),samples.length-1])].sort((a,b)=>a-b);
 for(let i=1;i<pins.length;i++)fit(pins[i-1],pins[i]);
 let maxPlanError=0,maxHeightError=0;
 for(let i=1;i<kept.length;i++){
   const a=kept[i-1],b=kept[i];
   for(let k=a+1;k<b;k++){
     const t=(samples[k].station-samples[a].station)/(samples[b].station-samples[a].station);
     for(let col=0;col<rows[k].length;col++){
       const p=rows[k][col],q=rows[a][col].map((v,h)=>mix(v,rows[b][col][h],t));
       maxPlanError=Math.max(maxPlanError,run(p,q));maxHeightError=Math.max(maxHeightError,Math.abs(p[1]-q[1]));
     }
   }
 }
 return {indices:kept,rows:kept.map(i=>rows[i]),maxPlanError,maxHeightError};
}

function patches(id,name,rows,color,surface){
 const objects=[];
 // Budget/extent bounds, and one shared cross-section at each chunk cut.
 for(let i=0;i<rows.length-1;){
   let j=i+1;
   while(j<rows.length-1&&j-i<120){
     const points=rows.slice(i,j+2).flat();
     if([0,2].some(k=>Math.max(...points.map(p=>p[k]))-Math.min(...points.map(p=>p[k]))>440))break;
     j++;
   }
   const section=rows.slice(i,j+1),o=terrainPatch(id+'-'+i,name,section,color,'terrain-grid',surface);
   // Use the exact common vertex at both ends of independently packed
   // native patches. Avoid normalized coordinate rounding seams.
   o.terrain.points=section.flat().map(p=>p.map((v,k)=>(v-o.position[k])/o.size[k]));
   objects.push(o);i=j;
 }
 return objects;
}

function bikeSamples(samples,index,plan){
 const sign=samples[0].sides[index].sign,half=plan.bike.width/2;
 const selected=samples.filter(s=>s.x>=bikeStart-1e-8);
 const positions=selected.map(s=>{
   const lip=s.sides[index].sections[2][0];
   // Exact reference offset across the core; narrow smoothly towards the
   // real native bank shelf, never narrow the riding ribbon itself.
   const d=lip+Math.abs(plan.bike.z[index]-plan.river.centerZ)-plan.river.halfWidth;
   return [s.center[0]+sign*d*s.normal[0],plan.bike.elevation,s.center[2]+sign*d*s.normal[1]];
 });
 let station=0;
 return positions.map((point,i)=>{
   const a=positions[Math.max(i-1,0)],b=positions[Math.min(i+1,positions.length-1)],
     len=run(a,b),normal=i===positions.length-1?[selected[i].normal[0],0,selected[i].normal[1]]:[-(b[2]-a[2])/len,0,(b[0]-a[0])/len];
   if(i)station+=run(positions[i-1],point);
   return {point,normal,station,x:selected[i].x,row:[half,-half].map(d=>[point[0]+d*normal[0],point[1],point[2]+d*normal[2]])};
 });
}

const asRibbon=(samples,width)=>samples.map(s=>[...s.point,s.normal[0],s.normal[2],s.station,width/2,width/2]);
const waterRibbon=samples=>samples.map(s=>[...s.center,...s.normal,s.station,s.sides[0].sections[2][0],s.sides[1].sections[2][0]]);
function crossingScreen(plan,water,paths){
 const result=[];
 for(const road of projectSweetwaterReferencePlan(plan))for(const span of road.structure){
   const rows=road.rows.filter(r=>r[5]>=span.from-1e-6&&r[5]<=span.to+1e-6);
   if(rows.length<2)continue;
   const hit=portRibbonOverlap(rows,water,Infinity),bikes=paths.map(p=>portRibbonOverlap(rows,p,4-1e-6));
   if(hit.area>1e-3||bikes.some(b=>b.area>1e-3))result.push({road:road.id,kind:span.kind,from:span.from,to:span.to,
     waterArea:hit.area,trailAreas:bikes.map(b=>b.area),trailDeckGaps:bikes.map(b=>b.minGap),
     insufficientTrailClearance:bikes.reduce((n,b)=>n+b.conflictArea,0)});
 }
 return result;
}

export function buildSweetwaterRegionalWaterway(plan=buildSweetwaterReferencePlan()){
 const native=nativeSweetwaterBankGeometry(),{samples,knots,first,last}=centerRows(native,plan);
 const shared=fitRows(samples,knots,s=>[...s.sides[1].row,...s.sides[0].row]);
 const banks=native.sides.map(({suffix},i)=>{
   const fit={indices:shared.indices,rows:shared.indices.map(j=>samples[j].sides[i].row)};
   return {suffix,fit,retainedRows:native.sides[i].rows.slice(nativeEnd).map(row=>row.map(p=>p.slice())),
     objects:patches('swr-regional-bank-'+suffix,'Sweetwater tidal bank',fit.rows,'#858467','grass')};
 });
 const bed={indices:shared.indices,rows:shared.indices.map(j=>[samples[j].sides[1].row.at(-1),samples[j].sides[0].row[0]])};
 const bedObjects=patches('swr-regional-bed','Sweetwater channel bed',bed.rows,'#77796a','sand');
 const groundObjects=[...banks.flatMap(b=>b.objects),...bedObjects],bankGround=landSurvey(groundObjects);
 const paths=native.sides.map(({suffix},i)=>{
   const raw=bikeSamples(samples,i,plan),packed=packBikeSamples(raw),objects=patches('swr-regional-bike-'+suffix,
     'Sweetwater low '+(i===0?'north':'south')+' bank cycleway',packed.map(s=>s.row),'#bbb9ac','firm');
   // Only dry-side benches. The mouth ends are low decks requiring a
   // separately fitted Bayside junction and foundations; no inlet fill.
   const benchSamples=packBikeSamples(raw.filter(s=>s.x>=coreStart),{plan:.12,height:.025,maxSpan:15,maxTurn:.14});
   const benchRows=benchSamples.map(s=>{
     return [1,-1].flatMap((sign,j)=>{
       const [x,y,z]=s.row[j],nx=s.normal[0]*sign,nz=s.normal[2]*sign;
       const toe=[x+nx*1.1,bankGround(x+nx*1.1,z+nz*1.1)??NaN,z+nz*1.1];
       const crest=[x+nx*.15,y-.095,z+nz*.15];
       if(!Number.isFinite(toe[1]))throw Error('Missing dry bank bench '+suffix+' at '+s.x+' '+toe);
       toe[1]=Math.min(toe[1],crest[1]-.08);
       return sign>0?[toe,crest]:[crest,toe];
     });
   });
   const benches=patches('swr-regional-bike-bench-'+suffix,'Cycleway low gravel bench',benchRows,'#a49b80','dirt');
   return {suffix,raw,packed,objects,benchSamples,benches,start:raw[0].row,end:raw.at(-1).row};
 });
 const water=waterRibbon(samples),crossings=crossingScreen(plan,water,paths.map(p=>asRibbon(p.raw,plan.bike.width)));
 const fittedWater=shared.indices.map(i=>water[i]);
 const fittedCrossings=crossingScreen(plan,fittedWater,paths.map(p=>asRibbon(p.packed,plan.bike.width)));
 // A single packed height field is used for both the rendered mesh and
 // physical terrain cut. A terrain tile owner can call this cap instead of
 // using a second hand-authored channel axis. No unrelated terrain raised.
 const capTerrain=(x,z,height)=>{
   const h=bankGround(x,z);return h===undefined?height:Math.min(height,h-.025);
 };
 const objects=[...groundObjects,...paths.flatMap(p=>[...p.objects,...p.benches])];
 const bikeContact=paths.map(p=>{
   const riding=landSurvey(p.objects),bench=landSurvey(p.benches);
   let samples=0,missing=0,maximumHeightError=0,benchSamples=0,missingBench=0,minimumBenchGap=Infinity;
   for(const s of p.raw)for(const offset of [-1.75,-.9,0,.9,1.75]){
     // 10 cm inside pavement edge: source row vs fitted collision surface.
     const [x,y,z]=s.point.map((v,i)=>v+s.normal[i]*offset),h=riding(x,z);
     samples++;
     if(h===undefined)missing++;else maximumHeightError=Math.max(maximumHeightError,Math.abs(h-y));
     if(s.x>=coreStart){
       const b=bench(x,z);benchSamples++;
       if(b===undefined)missingBench++;else minimumBenchGap=Math.min(minimumBenchGap,y-b);
     }
   }
   return {suffix:p.suffix,samples,missing,maximumHeightError,benchSamples,missingBench,minimumBenchGap};
 });
 const triangleCount=objects=>objects.reduce((s,o)=>s+validateTerrain(o.terrain),0);
 const maxCurvature=Math.max(...samples.map(s=>Math.abs(s.curvature)));
 const minOffsetFactor=Math.min(...samples.flatMap(s=>s.sides.flatMap(p=>p.sections.map(([d])=>1-d*Math.abs(s.curvature)))));
 return {activation:false,nativeCut:{start:0,end:nativeEnd,first,last},samples,knots,banks,bed,paths,objects,water,
   retainedAxis:native.axis.slice(nativeEnd).map(p=>p.slice()),capTerrain,crossings,fittedCrossings,fittedWater,
   receipt:{maxCurvature,minOffsetFactor,triangles:triangleCount(objects),
     terrainTriangles:triangleCount(groundObjects),bikeTriangles:triangleCount(paths.flatMap(p=>p.objects)),
     benchTriangles:triangleCount(paths.flatMap(p=>p.benches)),bikeContact,
     waterLength:samples.at(-1).station,bankPlanError:shared.maxPlanError,bankHeightError:shared.maxHeightError,bankRows:banks.map(b=>b.fit.rows.length),bikeRows:paths.map(p=>p.packed.length),
     unresolvedCrossings:crossings.filter(c=>c.kind!=='bridge'&&(c.waterArea>1e-3||c.trailAreas.some(a=>a>1e-3))),
     regionInstalled:false,bikeJunctionsConnected:false}};
}

// Report overlap with the roads that must keep their independent regional
// geometry. This screen doesn't declare the piers or earthworks clear;
// the actual retained structure owners must pass the same footprint tests.
export function screenSweetwaterWaterwayProtectedRoads(candidate,nativeRoads){
 const source=nativeSweetwaterBankGeometry(),points=source.axis.slice(0,nativeEnd+1);
 let station=0;
 const before=points.map(([x,z],i)=>{
   const a=source.axis[Math.max(0,i-1)],b=source.axis[i+1];
   const len=Math.hypot(b[0]-a[0],b[1]-a[1]);
   if(i)station+=Math.hypot(x-points[i-1][0],z-points[i-1][1]);
   return [x,0,z,-(b[1]-a[1])/len,(b[0]-a[0])/len,station,...source.sides.map(side=>profileAt(source,side,i)[2][0])];
 });
 const roadIsProtected=id=>/^(?:i805-|ramp-i805-|ramp-sweetwater-|street-|[ejh]-street-(?:west|east|bridge|north-approach)|ramp-[hj]-i5-)/.test(id);
 return nativeRoads.filter(r=>roadIsProtected(r.id)).flatMap(r=>{
   const old=portRibbonOverlap(r.rows,before,Infinity),next=portRibbonOverlap(r.rows,candidate.fittedWater,Infinity);
   if(old.area<1e-3&&next.area<1e-3)return [];
   return [{roadId:r.id,oldArea:old.area,newArea:next.area,areaDelta:next.area-old.area,
     previousDeckGap:old.minGap,newDeckGap:next.minGap}];
 });
}
