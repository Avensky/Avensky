// Held rail reconciliation: retain the photographed local rail axis at all
// four freeway crossings, but join the actual regional Blue Line ports.
// None of these candidate objects are installed into the active map.
import {buildSweetwaterReferencePlan,projectSweetwaterReferencePlan,buildSweetwaterSupportPass} from './sweetwaterReferencePlan.mjs';
import {sweetwaterRailApproachPort} from './sweetwaterRails.mjs';
import {riverRailReservation} from './southBayRiverCrossings.mjs';
import {fitSweetwaterPort,portRibbonClearance,portRibbonOverlap} from './sweetwaterRegionalPorts.mjs';
import {buildSweetwaterRegionalWaterway} from './sweetwaterRegionalWaterway.mjs';
import {buildSweetwaterEasternAdapters,bikeRibbon} from './sweetwaterEasternAdapters.mjs';
import {buildSweetwaterEastboundEntry} from './sweetwaterEastboundEntry.mjs';
import {buildSweetwaterNorthernAuxiliaries} from './sweetwaterNorthernAuxiliaries.mjs';
import {fitSouthBayRoad} from './southBayCorridors.ts';
import {terrainPatch,validateTerrain} from '../document/terrainGrid.ts';
import {landSurvey} from './landSurvey.ts';
import {clipEarthworkHeight} from './roadEarthworkProfiles.mjs';

export const SWEETWATER_RAIL={reservationWidth:10,deckWidth:8.9,trackSeparation:4,gauge:1.435,
 deckOffset:.064,soffitOffset:1.113,roadSoffit:.8,railClearHeight:6,roadClearHeight:4.6,trailClearHeight:2.5};
const R=SWEETWATER_RAIL,half=R.reservationWidth/2;
const run=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const ease=t=>t*t*t*(10+t*(-15+6*t));
const clamp=t=>Math.max(0,Math.min(1,t));
const nearPort=p=>({...p,lanes:1,left:half,right:half});
const point=(r,u=0,h=0)=>[r[0]+r[3]*u,r[1]+h,r[2]+r[4]*u];
const profile=z=>3.4+1.7*ease(clamp((z+103)/58));

function ribbon(plan){
 const {origin:[ox,oz],east:[ex,ez],south:[sx,sz]}=plan.localFrame;
 // Straight through all four road crossings and both low bank paths.
 // Raise the rail only after the lower north inner road passes overhead.
 const core=z=>nearPort({point:[ox+plan.rail.x*ex+z*sx,profile(z),oz+plan.rail.x*ez+z*sz],
   tangent:[sx,sz],curvature:0,grade:0});
 const northCut=519; // actual scenery tessellation row (375 + 24 * 6)
 const northPort=nearPort(sweetwaterRailApproachPort('north',northCut));
 const southIndex=riverRailReservation.findIndex(r=>r[2]===1300);
 const a=riverRailReservation[southIndex],b=riverRailReservation[southIndex-1],c=riverRailReservation[southIndex+1];
 if(!a||!b||!c||Math.abs((a[0]-c[0])*(b[2]-a[2])-(a[2]-c[2])*(b[0]-a[0]))>1e-8)
   throw Error('Sweetwater south rail port no longer inside a straight native segment');
 const d=run(a,b),southPort=nearPort({point:a.slice(),tangent:[(b[0]-a[0])/d,(b[2]-a[2])/d],
   curvature:0,grade:(b[1]-a[1])/d});
 const settings={minRadius:100,maxGrade:.06,step:1};
 const north=fitSweetwaterPort(northPort,core(-195),settings),south=fitSweetwaterPort(core(220),southPort,settings);
 if(!north.accepted||!south.accepted)throw Error('Sweetwater rail approach fit exceeds grade/radius limit');
 const coreRows=Array.from({length:416},(_,i)=>{
   const p=core(i-195);
   return [...p.point,-p.tangent[1],p.tangent[0],0,half,half];
 });
 const rows=[...north.rows,...coreRows.slice(1),...south.rows.slice(1)].map(r=>r.slice());
 for(let i=0;i<rows.length;i++)rows[i][5]=i?rows[i-1][5]+run(rows[i-1],rows[i]):0;
 const at=z=>north.rows.length-1+z+195;
 // Pin source seams, vertical transition ends and the two river bridge
 // end planes through every packing/physical surface operation.
 const pins=[0,at(-195),at(-103),at(-50),at(-45),at(66),at(220),rows.length-1];
 return {rows,pins,coreRows:rows.slice(at(-195),at(220)+1),openRange:[at(-50),at(66)],
   north:{cut:northCut,port:northPort,fit:north},
   south:{index:southIndex,port:southPort,fit:south,retainedRows:riverRailReservation.slice(0,southIndex+1).map(p=>p.slice()),
     // The old southern scenery stops at a different position/height.
     // Report it, never silently treat it as the authoritative rail port.
     oldSceneryPort:sweetwaterRailApproachPort('south',1300)}};
}

function pack(source){
 const {rows,pins}=source,indices=[0];
 let maxPlanError=0,maxSurfaceError=0;
 for(let i=1;i<pins.length;i++){
   const start=pins[i-1],end=pins[i],f=fitSouthBayRoad({id:'swr-rail',rows:rows.slice(start,end+1)},{plan:.035,height:.005,surface:.01});
   indices.push(...f.indices.slice(1).map(k=>k+start));
   maxPlanError=Math.max(maxPlanError,f.maximumPlanError);
   maxSurfaceError=Math.max(maxSurfaceError,f.maximumSurfaceError);
 }
 return {indices,rows:indices.map(i=>rows[i]),maxPlanError,maxSurfaceError};
}
function deckObjects(packed){
 const objects=[];
 for(let i=0;i<packed.length-1;){
   let j=i+1;
   while(j<packed.length-1&&packed[j+1][5]-packed[i][5]<180)j++;
   const section=packed.slice(i,j+1).map(r=>[-R.deckWidth/2,R.deckWidth/2].map(d=>point(r,d,-R.deckOffset)));
   const o=terrainPatch('swr-regional-rail-deck-'+i,'Sweetwater Blue Line · double-track deck',section,'#9a968c','terrain-grid','firm');
   o.terrain.points=section.flat().map(p=>p.map((v,k)=>(v-o.position[k])/o.size[k]));
   objects.push(o);i=j;
 }
 return objects;
}
function railDetail(rows){
 const rails=[-R.trackSeparation/2,R.trackSeparation/2].flatMap(center=>[-R.gauge/2,R.gauge/2].map(offset=>({center,offset:center+offset,
   points:rows.map(r=>point(r,center+offset))})));
 // These render surfaces and the contact deck share the same packed rows.
 // Full structural collision, sleepers, catenary and piers need the
 // regional install pass; do not conflate the thin top contact with them.
 const triangles=[];
 const panel=(a,b,c,d,part,color)=>{
   for(const points of [[a,b,c],[a,c,d]])triangles.push({shape:'triangle',group:'swr-regional-rail',part,points,color,detail:0});
 };
 for(let i=1;i<rows.length;i++){
   const a=rows[i-1],b=rows[i],w=R.deckWidth/2;
   panel(point(a,-4,-R.soffitOffset),point(b,-4,-R.soffitOffset),point(b,4,-R.soffitOffset),point(a,4,-R.soffitOffset),'underside','#716f67');
   for(const s of [-1,1]){
     panel(point(a,s*w,-R.deckOffset),point(b,s*w,-R.deckOffset),point(b,s*4,-R.soffitOffset),point(a,s*4,-R.soffitOffset),'fascia','#a6a399');
   }
   panel(point(a,-3.96,-.028),point(b,-3.96,-.028),point(b,3.96,-.028),point(a,3.96,-.028),'ballast','#746f65');
   for(const {offset:u} of rails)panel(point(a,u-.049),point(b,u-.049),point(b,u+.049),point(a,u+.049),'rail','#bec1be');
 }
 return {rails,triangles};
}
function packReference(road){
 // The same physical triangle fitter, with both ends of each structure
 // interval pinned. Not a claim that these road surfaces are installed.
 const pins=[...new Set([0,...road.structure.flatMap(s=>[s.from,s.to]).map(station=>road.rows.findIndex(r=>r[5]===station)),road.rows.length-1])].sort((a,b)=>a-b);
 if(pins[0]!==0)throw Error('Unpinned reference structure '+road.id);
 return {...road,rows:pack({rows:road.rows,pins}).rows};
}

function wallRows(row,left,right,back){
 const p=row.slice();
 p[6]=left;p[7]=right;
 const q=p.slice();q[0]+=p[4]*back;q[2]-=p[3]*back;
 return [p,q];
}

function roadWalls(plan,rail){
 const {origin:[ox,oz],east:[ex,ez],south:[sx,sz]}=plan.localFrame;
 return buildSweetwaterSupportPass(plan).abutments.map(a=>{
   const [x,y,z]=a.position,[nx,nz]=a.normal;
   const row=[ox+x*ex+z*sx,y,oz+x*ez+z*sz,nx*ex+nz*sx,nx*ez+nz*sz,a.station,a.left,a.right];
   const area=portRibbonOverlap(wallRows(row,a.left,a.right,a.fillDirection*a.depth),rail,Infinity).area;
   return {roadId:a.roadId,station:a.station,area};
 }).filter(w=>w.area>1e-3);
}

function screening(rail,reference,native,water,candidateParts){
 const road=(r,owner)=>({id:r.id,owner,...portRibbonClearance(r.rows,rail,{aOverB:R.railClearHeight+R.roadSoffit,bOverA:R.roadClearHeight+R.soffitOffset})});
 const ref=reference.map(r=>road(r,'reference core')).filter(h=>h.area>1e-3);
 const coreStructures=reference.flatMap(r=>r.structure.map(span=>{
   const rows=r.rows.filter(p=>p[5]>=span.from-1e-6&&p[5]<=span.to+1e-6);
   return {roadId:r.id,kind:span.kind,from:span.from,to:span.to,area:portRibbonOverlap(rows,rail,Infinity).area};
 })).filter(h=>h.area>1e-3);
 const retained=native.map(r=>road(r,'retained native')).filter(h=>h.area>1e-3);
 const transitions=candidateParts.map(r=>road(r,'candidate transition')).filter(h=>h.area>1e-3);
 const trails=water.paths.map(p=>({suffix:p.suffix,...portRibbonClearance(rail,bikeRibbon(p.packed,1.85),
   {aOverB:R.soffitOffset+R.trailClearHeight,bOverA:R.railClearHeight})}));
 return {reference:ref,coreStructures,retained,transitions,trails,
   waterArea:portRibbonOverlap(rail,water.fittedWater,Infinity).area};
}

export function buildSweetwaterRegionalRail(nativeRoads,plan=buildSweetwaterReferencePlan(),water=buildSweetwaterRegionalWaterway(plan),
 bank=buildSweetwaterEasternAdapters(nativeRoads,plan,water),entry=buildSweetwaterEastboundEntry(nativeRoads,plan,water,bank),
 northern=buildSweetwaterNorthernAuxiliaries(nativeRoads,plan)){
 const source=ribbon(plan),packed=pack(source),deck=deckObjects(packed.rows),detail=railDetail(packed.rows),
   reference=projectSweetwaterReferencePlan(plan),superseded=new Set(bank.supersededRoads);
 // The only omitted old rows are explicitly replaced by the latest held
 // candidates. Additional E Street and southern I-5 ownership is pending.
 const retained=nativeRoads.flatMap(r=>{
   const pair=bank.pairs.find(p=>p.native.id===r.id);
   if(pair)return [{...r,rows:pair.retainedRows}];
   if(r.id===entry.entry.id)return [{...r,rows:entry.entry.retainedRows}];
   if(r.id===entry.parent.exit.id)return [{...r,rows:entry.parent.exit.retainedRows}];
   return superseded.has(r.id)?[]:[r];
 });
 const tails=bank.pairs[0].tails.map(t=>({id:t.id,rows:t.fit.rows,packed:t.pavement.rows}));
 const transitions=[...tails,...entry.parts.map(p=>({id:p.id,rows:p.rows,packed:p.pavement.rows})),
   ...[northern.north,northern.south].map(p=>({id:p.id,rows:p.source.rows,packed:p.pavement.retainedRows.map(i=>p.source.rows[i])}))];
 const raw=screening(source.rows,reference,retained,water,transitions);
 const fitted=screening(packed.rows,reference.map(packReference),retained,water,transitions.map(p=>({...p,rows:p.packed})));
 const openRows=source.rows.slice(source.openRange[0],source.openRange[1]+1),
   openPacked=packed.rows.filter(r=>r[5]>=openRows[0][5]-1e-8&&r[5]<=openRows.at(-1)[5]+1e-8);
 const roadWallHits=roadWalls(plan,packed.rows);
 const railWallSites=[wallRows(openPacked[0],R.deckWidth/2+.25,R.deckWidth/2+.25,-1.4),
   wallRows(openPacked.at(-1),R.deckWidth/2+.25,R.deckWidth/2+.25,1.4)].map(rows=>({
   rows,waterArea:portRibbonOverlap(rows,water.fittedWater,Infinity).area,
   trailAreas:water.paths.map(p=>portRibbonOverlap(rows,bikeRibbon(p.packed,1.85),Infinity).area)
 }));
 const openArea=portRibbonOverlap(openPacked,water.fittedWater,Infinity).area,
   openTrailAreas=water.paths.map(p=>portRibbonOverlap(openPacked,bikeRibbon(p.packed,1.85),Infinity).area);
 // A reservation for *road* fill, not for cutting retained regional
 // grades or suppressing the separate future rail dry-end supports.
 const roadFillReservations=[{id:'swr-regional-rail-core',points:source.coreRows.map(r=>[r[0],r[2]]),
   halfWidth:8,feather:6,maxHeight:.75}];
 const capRoadFill=(x,z,h)=>clipEarthworkHeight(x,z,h,roadFillReservations);
 const survey=landSurvey(deck);
 let probes=0,missing=0,maxHeightError=0,maxGrade=0;
 for(const [i,r] of source.rows.entries()){
   if(i)maxGrade=Math.max(maxGrade,Math.abs(r[1]-source.rows[i-1][1])/run(source.rows[i-1],r));
   for(const u of [-4.2,-2-R.gauge/2,-2+R.gauge/2,0,2-R.gauge/2,2+R.gauge/2,4.2]){
     const [x,y,z]=point(r,u,-R.deckOffset),h=survey(x,z);
     probes++;if(h===undefined)missing++;else maxHeightError=Math.max(maxHeightError,Math.abs(h-y));
   }
 }
 return {activation:false,source,packed,deck,detail,raw,fitted,roadFillReservations,capRoadFill,
   openSpan:{rows:openRows,packed:openPacked,waterArea:openArea,trailAreas:openTrailAreas,fillAllowed:false,railWallSites},roadWallHits,
   receipt:{probes,missing,maxHeightError,maxGrade,deckTriangles:deck.reduce((n,o)=>n+validateTerrain(o.terrain),0),
     northRadius:1/source.north.fit.maxCurvature,southRadius:1/source.south.fit.maxCurvature,
     railLength:source.rows.at(-1)[5],geometryPending:['rail dry-end supports, piers and full-depth authoritative colliders','native scenery ownership/cut and southern rail tail installation','retained E Street crossing support and all regional terrain layers']},
   missingMovements:entry.missingMovements};
}
