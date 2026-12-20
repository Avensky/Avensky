// Held pairwise SR-54 bank fit. Retain the reviewed central flyovers,
// railway bridge intervals and E Street premerge; replace only their
// inland dry tails. The native 4-lane carriageway is never compressed.
import {buildSweetwaterReferencePlan,projectSweetwaterReferencePlan} from './sweetwaterReferencePlan.mjs';
import {ribbonPort,fitSweetwaterPort,portRibbonOverlap} from './sweetwaterRegionalPorts.mjs';
import {buildSweetwaterRegionalWaterway} from './sweetwaterRegionalWaterway.mjs';
import {nativeSweetwaterBankGeometry} from './sweetwaterBankGeometry.mjs';
import {fitSouthBayRoad} from './southBayCorridors.ts';
import {terrainPatch,validateTerrain} from '../document/terrainGrid.ts';
import {landSurvey} from './landSurvey.ts';
import {buildRoadEarthworkProfiles,clipEarthworkHeight} from './roadEarthworkProfiles.mjs';

const width=3.65,half=width/2,run=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const point=(r,d=0)=>[r[0]+r[3]*d,r[1],r[2]+r[4]*d];
const edges=r=>[point(r,-r[6]),point(r,r[7])];
const gap=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));

// The chosen cuts lie in the source, not at guessed coordinates. The
// westbound source retains the entire I-805 SB exit junction and 66 m
// of its downstream carriageway. The eastbound source retains the I-805
// NB exit junction; its two upstream I-805 movements need reattachment.
const specs=[
 {direction:'west',native:'sr54-west-6',cut:5,roads:[
   {id:'ramp-i5-sr54-4',cut:272,side:-1},{id:'ramp-i5-sr54-3',cut:284,side:1}]},
 {direction:'east',native:'sr54-east-4',cut:7,roads:[
   {id:'ramp-i5-sr54-2',cut:648,side:-1},{id:'ramp-i5-sr54-1-after-e-merge',cut:320,side:1}]},
];
const superseded=new Set([
 'sr54-west-7','sr54-west-8','sr54-west-taper','sr54-east-1','sr54-east-2','sr54-east-3',
 'ramp-i5-sr54-1-after-e-merge','ramp-i5-sr54-2','ramp-i5-sr54-3','ramp-i5-sr54-4',
]);
const reattach=['ramp-i805-sr54-3','ramp-i805-sr54-4','ramp-i805-sr54-6'];

// Split the native 4-lane port into two adjacent 2-lane ports. Position
// and tangent are offset on the actual cross section; parallel-curve
// curvature/grade account for the change in differential arc length.
export function groupPort(port,side){
 const d=width*side,n=[-port.tangent[1],port.tangent[0]],factor=1-port.curvature*d;
 if(port.lanes!==4||factor<=0)throw Error('Invalid 4-lane SR-54 port');
 return {...port,point:[port.point[0]+n[0]*d,port.point[1],port.point[2]+n[1]*d],
   curvature:port.curvature/factor,grade:port.grade/factor,lanes:2,
   left:side<0?port.left-width:width,right:side>0?port.right-width:width};
}

export function fitPavement(id,rows,{plan=.035,height=.005,surface=.01,preserveTail=0,preserveHead=0}={}){
 // A converging or diverging shared gore can require exact source rows.
 // Compact the remote body with the same fitter; pin only the requested end.
 const index=preserveTail>0?rows.findIndex(r=>r[5]>=rows.at(-1)[5]-preserveTail):rows.length-1;
 const start=preserveHead>0?rows.findLastIndex(r=>r[5]<=rows[0][5]+preserveHead):0;
 if((preserveTail>0||preserveHead>0)&&index-start<3)throw Error('Gore reservation leaves insufficient fitting rows '+id);
 const fit=fitSouthBayRoad({id,rows:rows.slice(start,index+1)},{plan,height,surface});
 const indices=[...Array.from({length:start},(_,i)=>i),...fit.indices.map(i=>i+start),...Array.from({length:rows.length-index-1},(_,i)=>index+1+i)];
 const fittedRows=indices.map(i=>rows[i]),sections=fittedRows.map(edges);
 const object=terrainPatch(id,'Sweetwater · SR-54 dry-bank connector',sections,'#515961','terrain-grid','firm');
 object.terrain.traffic='one-way';
 // Both group edges at the native fork use the identical double-precision
 // source section. Do not independently round a shared lane boundary.
 object.terrain.points=sections.flat().map(p=>p.map((v,i)=>(v-object.position[i])/object.size[i]));
 return {object,indices,rows:fittedRows,maxPlanError:fit.maximumPlanError,maxSurfaceError:fit.maximumSurfaceError};
}

function laneGuides(rows,roadId,localCut,nativeId,nativeCut,side,west){
 const firstNativeLane=side<0?0:2;
 return [0,1].map(lane=>{
   const local=roadId+':lane-'+lane+'@'+localCut,
     native=nativeId+':lane-'+(firstNativeLane+lane)+'@'+nativeCut;
   return {id:roadId+'-dry-tail-lane-'+lane,from:west?native:local,to:west?local:native,width,
     points:rows.map(r=>({station:r[5],point:point(r,(lane-.5)*width),normal:r.slice(3,5),offset:(lane-.5)*width}))};
 });
}

// Lane runs on retained source rows. Native cap rows are not navigation
// stations. The reference core has no artificial cap rows.
export function retainedGuides(road,first,last){
 return Array.from({length:road.lanes.forward},(_,lane)=>({
   id:road.id+'-retained-lane-'+lane,from:road.id+':lane-'+lane+'@'+first,
   to:road.id+':lane-'+lane+'@'+last,width,
   points:road.rows.slice(first,last+1).map(r=>({station:r[5],point:point(r,(lane-(road.lanes.forward-1)/2)*width),normal:r.slice(3,5),offset:(lane-(road.lanes.forward-1)/2)*width}))
 }));
}

// Preserve all points/heights/widths of the reviewed core; only its
// cumulative station origin changes. All original bridge boundaries
// remain tied to their original source vertices.
export function joinCore(road,cut,fit,west){
 const end=road.rows[cut][5],length=fit.length;
 if(west){
   const delta=length-end,tail=road.rows.slice(cut+1).map(r=>[...r.slice(0,5),r[5]+delta,...r.slice(6)]);
   const spans=road.structure.filter(s=>s.to>end).map(s=>({...s,from:Math.max(end,s.from)+delta,to:s.to+delta}));
   if(spans[0]?.kind!=='embankment')throw Error('Westbound tail cut enters a bridge: '+road.id);
   spans[0].from=0;
   return {...road,rows:[...fit.rows,...tail],structure:spans,length:road.length+delta};
 }
 const prefix=road.rows.slice(0,cut),adapter=fit.rows.map(r=>[...r.slice(0,5),r[5]+end,...r.slice(6)]);
 const spans=road.structure.filter(s=>s.from<end).map(s=>({...s,to:Math.min(end,s.to)}));
 if(spans.at(-1)?.kind!=='embankment')throw Error('Eastbound tail cut enters a bridge: '+road.id);
 spans.at(-1).to=end+length;
 return {...road,rows:[...prefix,...adapter],structure:spans,length:end+length};
}

function buildTail(spec,ref,native,port,west){
 const source=ref.get(spec.id),local=ribbonPort(source,spec.cut),group=groupPort(port,spec.side);
 const fit=west?fitSweetwaterPort(group,local):fitSweetwaterPort(local,group);
 if(!fit.accepted)throw Error('Dry bank adapter no longer fits '+spec.id+': '+fit.reason);
 const id='swr-regional-eastern-'+spec.id,pavement=fitPavement(id,fit.rows),
   guides=laneGuides(fit.rows,spec.id,spec.cut,native.id,port.index,spec.side,west),
   coreGuides=retainedGuides(source,west?spec.cut:0,west?source.rows.length-1:spec.cut),
   road={...joinCore(source,spec.cut,fit,west),[west?'from':'to']:native.id+':row-'+port.index};
 const ground=landSurvey([pavement.object]);let contactSamples=0,missingContact=0,maxContactError=0;
 for(const guide of guides)for(const [i,g] of guide.points.entries())for(const offset of [-half+.05,0,half-.05]){
   const q=[g.point[0]+fit.rows[i][3]*offset,g.point[1],g.point[2]+fit.rows[i][4]*offset];
   const h=ground(q[0],q[2]);contactSamples++;
   if(h===undefined)missingContact++;else maxContactError=Math.max(maxContactError,Math.abs(h-q[1]));
 }
 return {id,side:spec.side,localCut:spec.cut,localPort:local,group,fit,pavement,guides,coreGuides,road,
   // Edge guide only, not an installed guardrail: inner shoulder opens
   // into a gore and must be ruled by adjacent pavement ownership.
   outerBarrier:pavement.rows.map(r=>point(r,spec.side<0?-r[6]:r[7])),
   receipt:{length:fit.length,minRadius:1/fit.maxCurvature,maxGrade:fit.maxGrade,minForward:fit.minForward,
     rawRows:fit.rows.length,fittedRows:pavement.rows.length,triangles:validateTerrain(pavement.object.terrain),
     maxPlanError:pavement.maxPlanError,maxSurfaceError:pavement.maxSurfaceError,contactSamples,missingContact,maxContactError}};
}

function sharedSeam(pair,west){
 const rows=pair.tails.map(t=>t.fit.rows.at(west?0:-1)),outer=[edges(rows[0])[0],edges(rows[1])[1]],
   a=edges(rows[0])[1],b=edges(rows[1])[0],expected=edges(pair.native.rows[pair.cut]);
 return {innerGap:gap(a,b),leftGap:gap(outer[0],expected[0]),rightGap:gap(outer[1],expected[1])};
}

// The native downstream waterway still exists beyond candidate row 11.
// Include it in the dry screen; an adapter may extend past the new cut.
export function completeWaterway(waterway,packed){
 const rows=(packed?waterway.fittedWater:waterway.water).map(r=>r.slice()),native=nativeSweetwaterBankGeometry();
 for(let i=waterway.nativeCut.end+1;i<native.axis.length;i++){
   const [x,z]=native.axis[i],a=native.axis[i-1],b=native.axis[Math.min(i+1,native.axis.length-1)],
     len=Math.hypot(b[0]-a[0],b[1]-a[1]),p=[x,0,z,-(b[1]-a[1])/len,(b[0]-a[0])/len,0];
   p[5]=rows.at(-1)[5]+run(rows.at(-1),p);
   for(const side of native.sides){const r=side.rows[i][side.sign<0?2:3];p.push(Math.hypot(r[0]-x,r[2]-z));}
   rows.push(p);
 }
 return rows;
}
export const bikeRibbon=(samples,halfWidth)=>samples.map(s=>[...s.point,s.normal[0],s.normal[2],s.station,halfWidth,halfWidth]);

function screen(tails,pairs,retained,ref,waterway,packed){
 const get=t=>packed?t.pavement.rows:t.fit.rows,water=completeWaterway(waterway,packed),
   paths=waterway.paths.map(p=>bikeRibbon(packed?p.packed:p.raw,3.2));
 const dry=tails.map(t=>{
   const rows=get(t),crest=rows.map(r=>[...r.slice(0,6),r[6]+.65,r[7]+.65]);
   return {road:t.road.id,waterArea:portRibbonOverlap(rows,water,Infinity).area,
     crestTrailAreas:paths.map(p=>portRibbonOverlap(crest,p,Infinity).area)};
 });
 const overlaps=[],protectedHits=[],referenceHits=[];
 for(let i=0;i<tails.length;i++){
   const t=tails[i],rows=get(t);
   for(let j=i+1;j<tails.length;j++){
     const other=tails[j],hit=portRibbonOverlap(rows,get(other),5.95);
     overlaps.push({a:t.road.id,b:other.road.id,...hit});
   }
   for(const r of retained){
     const hit=portRibbonOverlap(rows,r.rows,5.95);
     if(hit.area>1e-3)protectedHits.push({road:t.road.id,retainedRoad:r.id,...hit});
   }
   // Check the preserved portions of the other three core ramps, as well
   // as unchanged reference roads. The obsolete straight receivers are
   // replaced, not overlaid with the fitted groups.
   for(const r of ref){
     if(r.id===t.road.id||['sr54-west-approach','sr54-east-receiver'].includes(r.id))continue;
     const other=tails.find(a=>a.road.id===r.id);
     const core=other?(pairs.find(p=>p.tails.includes(other)).direction==='west'?r.rows.slice(other.localCut):r.rows.slice(0,other.localCut+1)):r.rows;
     const hit=portRibbonOverlap(rows,core,5.95);
     if(hit.area>1e-3)referenceHits.push({road:t.road.id,referenceRoad:r.id,...hit});
   }
 }
 return {dry,overlaps,protectedHits,referenceHits};
}

export function buildSweetwaterEasternAdapters(nativeRoads,plan=buildSweetwaterReferencePlan(),waterway=buildSweetwaterRegionalWaterway(plan)){
 const projected=projectSweetwaterReferencePlan(plan),ref=new Map(projected.map(r=>[r.id,r])),
   native=new Map(nativeRoads.map(r=>[r.id,r]));
 const pairs=specs.map(spec=>{
   const source=native.get(spec.native),west=spec.direction==='west',port=ribbonPort(source,spec.cut);
   const pair={direction:spec.direction,native:source,cut:spec.cut,port,
     retainedRows:west?source.rows.slice(0,spec.cut+1):source.rows.slice(spec.cut),
     retainedGuides:retainedGuides(source,west?1:spec.cut,west?spec.cut:source.rows.length-2),
     tails:spec.roads.map(t=>buildTail(t,ref,source,port,west))};
   pair.seam=sharedSeam(pair,west);
   return pair;
 });
 const tails=pairs.flatMap(p=>p.tails);
 const retained=nativeRoads.flatMap(r=>{
   const pair=pairs.find(p=>p.native.id===r.id);
   return pair?[{...r,rows:pair.retainedRows}]:superseded.has(r.id)?[]:[r];
 });
 // Source fill profiles are generated only along the four dry adapters.
 // The real river/bike cuts are retained as part of the tile-owner recipe.
 // It is not sufficient to paste uncut fill ribbons/colliders onto banks.
 const reservations=waterway.paths.map(p=>({id:'sweetwater-bike-'+p.suffix,points:p.packed.map(s=>[s.point[0],s.point[2]]),
   halfWidth:3.2,feather:5.5,maxHeight:.82}));
 const fill=buildRoadEarthworkProfiles(tails.map(t=>({...t.road,rows:t.fit.rows,length:t.fit.length,
   structure:[{kind:'embankment',from:0,to:t.fit.length}]})),{reservations,sectionStep:2.5});
 const clipFillHeight=(x,z,h)=>waterway.capTerrain(x,z,clipEarthworkHeight(x,z,h,reservations));
 const raw=screen(tails,pairs,retained,projected,waterway,false),fitted=screen(tails,pairs,retained,projected,waterway,true);
 const missingMovements=reattach.map(id=>{
   const r=native.get(id);
   if(!r)throw Error('Missing retained regional movement '+id);
   return {roadId:id,from:r.from,to:r.to,reason:'Old SR-54 junction lies inside candidate replacement; must reattach before activation'};
 });
 return {activation:false,pairs,tails,fill,clipFillHeight,raw,fitted,
   supersededRoads:[...superseded],missingMovements};
}
