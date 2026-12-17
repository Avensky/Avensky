// Held alternative to the eastern pair's late fork. Move only the inland
// dry ends: four full-width lanes share a carriageway earlier so BOTH I-5
// approach groups can reach the existing SR-54 E -> I-805 NB movement.
// No installed regional geometry is changed by this source generator.
import {buildSweetwaterReferencePlan,projectSweetwaterReferencePlan} from './sweetwaterReferencePlan.mjs';
import {buildSweetwaterRegionalWaterway} from './sweetwaterRegionalWaterway.mjs';
import {buildSweetwaterEasternAdapters,groupPort,fitPavement,retainedGuides,joinCore,completeWaterway,bikeRibbon} from './sweetwaterEasternAdapters.mjs';
import {ribbonPort,fitSweetwaterPort,portRibbonOverlap} from './sweetwaterRegionalPorts.mjs';
import {buildRoadEarthworkProfiles,clipEarthworkHeight} from './roadEarthworkProfiles.mjs';
import {landSurvey} from './landSurvey.ts';
import {validateTerrain} from '../document/terrainGrid.ts';

const w=3.65,h=w/2,common='swr-east-carriageway',exitId='ramp-i805-sr54-6',width=4*w/2;
const p=(r,d=0)=>[r[0]+r[3]*d,r[1],r[2]+r[4]*d];
const norm=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const gap=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const ease=t=>(t=Math.max(0,Math.min(1,t)),t*t*t*(10+t*(-15+6*t)));
const lane=(i,count=4)=>(i-(count-1)/2)*w;
const laneNode=(id,index,i)=>id+':lane-'+i+'@'+index;
const assertFit=(f,id)=>{if(!f.accepted)throw Error('Held eastbound fit invalid: '+id+' '+f.reason);return f};
const cuts=[603,266],commonIndex=10,exitIndex=85,rampCut=30,openingLength=75,shoulderLength=55;

// Derive a shared seam from the center of the previous paired dry-tail
// candidate, rather than moving the real native carriageway. Refit both
// branches to it; two 2-lane groups then share one 4-lane pavement.
function midpointSource(east){
 const [left,right]=east.tails.map(t=>t.fit.rows);
 if(left.length!==right.length)throw Error('Parent eastern paired sample count changed; re-review common seam');
 const rows=left.map((r,i)=>{
   const s=right[i],nx=(r[3]+s[3])/2,nz=(r[4]+s[4])/2,d=Math.hypot(nx,nz);
   return [(r[0]+s[0])/2,(r[1]+s[1])/2,(r[2]+s[2])/2,nx/d,nz/d,0,10.3,10.3];
 });
 for(let i=1;i<rows.length;i++)rows[i][5]=rows[i-1][5]+norm(rows[i],rows[i-1]);
 return {id:common+'-datum',lanes:{forward:4,backward:0},rows};
}
function exitPort(port){
 const d=width+h,f=1-port.curvature*d,n=[-port.tangent[1],port.tangent[0]];
 if(f<=0)throw Error('Exit auxiliary offset folds');
 return {...port,point:[port.point[0]+n[0]*d,port.point[1],port.point[2]+n[1]*d],
   curvature:port.curvature/f,grade:port.grade/f,lanes:1,left:h,right:h+3};
}
export function section(roadId,part,rows,tolerances){
 return {id:roadId+'-'+part,roadId,rows,pavement:fitPavement(roadId+'-'+part,rows,tolerances)};
}

// Per-lane source edges, including adjacent-lane transitions. The
// transition starts and ends at named, exact lane-centre nodes. A change
// never leaps over a lane; the two-lane approaches offer an earlier
// change so even the leftmost entering lane has a path to the exit.
export function guide(id,from,to,rows,a,b,kind='travel'){
 const start=rows[0][5],length=rows.at(-1)[5]-start;
 return {id,from,to,kind,width:w,points:rows.map(r=>{
   const d=a+(b-a)*ease((r[5]-start)/length);
   if(d-h < -r[6]-1e-8||d+h > r[7]+1e-8)throw Error('Guide outside source pavement '+id);
   return {station:r[5],point:p(r,d),normal:r.slice(3,5),offset:d};
 })};
}
export function pathReceipt(g){
 let curvature=0,grade=0;
 for(let i=1;i<g.points.length;i++){
   const a=g.points[i-1].point,b=g.points[i].point,d=norm(a,b);
   grade=Math.max(grade,Math.abs(b[1]-a[1])/d);
   if(i<g.points.length-1){
     const c=g.points[i+1].point,e=norm(b,c),chord=norm(a,c);
     const cross=Math.abs((b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0]));
     curvature=Math.max(curvature,2*cross/(d*e*chord));
   }
 }
 return {minRadius:curvature?1/curvature:null,maxGrade:grade,length:g.points.at(-1).station-g.points[0].station};
}
export function probeGuides(guides,objects){
 const sample=landSurvey(objects);let probes=0,missing=0,maxHeightError=0;
 for(const g of guides)for(const v of g.points)for(const d of [-h+.05,0,h-.05]){
   const x=v.point[0]+d*v.normal[0],z=v.point[2]+d*v.normal[1],y=sample(x,z);
   probes++;if(y===undefined)missing++;else maxHeightError=Math.max(maxHeightError,Math.abs(y-v.point[1]));
 }
 return {probes,missing,maxHeightError};
}
export function fitReceipt(f){
 return {length:f.length,minRadius:1/f.maxCurvature,maxGrade:f.maxGrade,minForward:f.minForward};
}
export function sourceScreen(parts,retained,core,waterway,packed){
 const rows=s=>packed?s.pavement.rows:s.rows,water=completeWaterway(waterway,packed),
   paths=waterway.paths.map(b=>bikeRibbon(packed?b.packed:b.raw,3.2));
 const seams=[],protectedHits=[],coreHits=[],dry=[];
 for(let i=0;i<parts.length;i++){
   const s=parts[i],r=rows(s),crest=r.map(v=>[...v.slice(0,6),v[6]+.65,v[7]+.65]);
   dry.push({part:s.id,waterArea:portRibbonOverlap(r,water,Infinity).area,
     crestTrailAreas:paths.map(q=>portRibbonOverlap(crest,q,Infinity).area)});
   for(const b of parts.slice(i+1)){
     const hit=portRibbonOverlap(r,rows(b),5.95);
     if(hit.area>1e-5)seams.push({a:s.id,b:b.id,...hit});
   }
   for(const b of retained){
     const hit=portRibbonOverlap(r,b.rows,5.95);
     if(hit.area>.001)protectedHits.push({part:s.id,road:b.id,...hit});
   }
   for(const b of core){
     const hit=portRibbonOverlap(r,b.rows,5.95);
     if(hit.area>.001)coreHits.push({part:s.id,road:b.id,...hit});
   }
 }
 return {dry,seams,protectedHits,coreHits};
}

export function buildSweetwaterEastboundExit(nativeRoads,plan=buildSweetwaterReferencePlan(),waterway=buildSweetwaterRegionalWaterway(plan),parent=buildSweetwaterEasternAdapters(nativeRoads,plan,waterway)){
 const projected=projectSweetwaterReferencePlan(plan),ref=new Map(projected.map(r=>[r.id,r])),east=parent.pairs.find(r=>r.direction==='east'),
   west=parent.pairs.find(r=>r.direction==='west'),ramp=nativeRoads.find(r=>r.id===exitId),
   seam=ribbonPort(midpointSource(east),commonIndex),carrier=assertFit(fitSweetwaterPort(seam,east.port),common),
   carrierRoad={id:common,lanes:{forward:4,backward:0},rows:carrier.rows};
 const incoming=east.tails.map((t,i)=>{
   const original=ref.get(t.road.id),cut=cuts[i],local=ribbonPort(original,cut),
     fit=assertFit(fitSweetwaterPort(local,groupPort(seam,t.side)),t.road.id),
     road={...joinCore(original,cut,fit,false),to:common+':start'},first=i*2,
     surface=section(road.id,'common-entry',fit.rows),guides=[];
   for(let from=0;from<2;from++)for(let to=0;to<2;to++)
     guides.push(guide(road.id+'-entry-'+from+'-'+to,laneNode(road.id,cut,from),laneNode(common,0,first+to),
       fit.rows,lane(from,2),lane(to,2),from===to?'travel':'lane-change'));
   return {road,cut,fit,surface,guides,coreGuides:retainedGuides(original,0,cut)};
 });
 const dispatch=ribbonPort(carrierRoad,exitIndex),port=exitPort(dispatch);
 if(dispatch.station<openingLength)throw Error('Insufficient exit opening length');
 const exitFit=assertFit(fitSweetwaterPort(port,ribbonPort(ramp,rampCut),{minRadius:45,maxGrade:.08}),exitId),
   approach=carrier.rows.slice(0,exitIndex+1).map(r=>[...r.slice(0,7),r[7]+w*ease((r[5]-dispatch.station+openingLength)/openingLength)]),
   through=carrier.rows.slice(exitIndex).map(r=>[...r.slice(0,7),width+3*ease((r[5]-dispatch.station)/shoulderLength)]),
   approachSurface=section(common,'aux-approach',approach),exitSurface=section(exitId,'rejoin',exitFit.rows),
   retainedRampRows=ramp.rows.slice(rampCut),retainedRampGuides=retainedGuides(ramp,rampCut,ramp.rows.length-2),
   retained=nativeRoads.flatMap(r=>r.id===east.native.id?[{...r,rows:east.retainedRows}]:
     r.id===west.native.id?[{...r,rows:west.retainedRows}]:r.id===exitId?[{...r,rows:retainedRampRows}]:
     parent.supersededRoads.includes(r.id)?[]:[r]),
   core=projected.filter(r=>!['sr54-west-approach','sr54-east-receiver'].includes(r.id)).map(r=>{
     const t=incoming.find(v=>v.road.id===r.id),other=west.tails.find(v=>v.road.id===r.id);
     return t?{...r,rows:r.rows.slice(0,t.cut+1)}:other?other.road:r;
   });

 // I-805 remains unchanged. Reserve open space under ALL overlap,
 // including the unresolved old NB->54 E ramp. Only a provisional
 // no-fill reservation, not a design claim about the final supports.
 const crossingRows=[];
 for(let i=0;i<through.length-1;i++)if(retained.some(r=>portRibbonOverlap(through.slice(i,i+2),r.rows,Infinity).area>.00001))
   crossingRows.push(i);
 if(!crossingRows.length)throw Error('Expected protected I-805 crossings not found');
 const first=through[crossingRows[0]][5],last=through[crossingRows.at(-1)+1][5],
   openIndex=through.findLastIndex(r=>r[5]<=first-12);
 if(openIndex<2)throw Error('Open crossing conflicts with exit split');
 // At the real elevated native seam no false end abutment is emitted.
 // Pending design must continue this opening into the retained structure.
 const reservation={from:through[openIndex][5],to:through.at(-1)[5],firstOverlap:first,lastOverlap:last,
   continuesAtNative:east.native.id,rows:through.slice(openIndex)};
 const throughDry=section(common,'through-dry',through.slice(0,openIndex+1)),
   throughOpen=section(common,'through-open-reserve',reservation.rows),
   parts=[...incoming.map(t=>t.surface),approachSurface,throughDry,throughOpen,exitSurface];
 const raw=sourceScreen(parts,retained,core,waterway,false),fitted=sourceScreen(parts,retained,core,waterway,true);

 // Source guide intervals use successive 1-lane changes. The fourth
 // through lane is never narrowed to provide the fifth exit lane.
 const split=[0,28,56,exitIndex],guides=incoming.flatMap(t=>t.guides);
 for(let k=0;k<split.length-1;k++){
   const [a,b]=split.slice(k,k+2),rows=approach.slice(a,b+1);
   for(let from=0;from<4;from++)for(let to=Math.max(0,from-1);to<=Math.min(3,from+1);to++)
     guides.push(guide(common+'-'+k+'-'+from+'-'+to,laneNode(common,a,from),laneNode(common,b,to),
       rows,lane(from),lane(to),from===to?'travel':'lane-change'));
 }
 const splitStart=split.at(-2),exitNode=laneNode(common,exitIndex,4);
 guides.push(guide(common+'-exit-taper',laneNode(common,splitStart,3),exitNode,approach.slice(splitStart),
   lane(3),width+h,'exit-taper'));
 for(let i=0;i<4;i++)guides.push(guide(common+'-native-'+i,laneNode(common,exitIndex,i),
   laneNode(east.native.id,east.cut,i),through,lane(i),lane(i)));
 guides.push(guide(exitId+'-rejoin',exitNode,laneNode(ramp.id,rampCut,0),exitFit.rows,0,0));
 const receipt=probeGuides(guides,parts.map(v=>v.pavement.object)),transitions=guides.filter(g=>g.kind!=='travel').map(g=>({id:g.id,...pathReceipt(g)})),
   allGuides=[...incoming.flatMap(t=>t.coreGuides),...guides,...east.retainedGuides,...retainedRampGuides];
 const reservations=waterway.paths.map(b=>({id:'sweetwater-bike-'+b.suffix,points:b.packed.map(s=>[s.point[0],s.point[2]]),halfWidth:3.2,feather:5.5,maxHeight:.82}));
 const fillParts=parts.filter(p=>p!==throughOpen);
 const fill=buildRoadEarthworkProfiles(fillParts.map(s=>({id:s.id,rows:s.rows,structure:[{kind:'embankment',from:s.rows[0][5],to:s.rows.at(-1)[5]}]})),
   {reservations,sectionStep:2.5});
 // The eventual terrain raster must restore its natural base under
 // the opening, even where a neighbouring dry fill toe reaches it.
 // Do not place an abutment at an unreviewed native structural seam.
 fill.openSpans.push({roadId:common,range:{kind:'bridge',from:reservation.from,to:reservation.to},rows:reservation.rows});
 const clipFillHeight=(x,z,y)=>waterway.capTerrain(x,z,clipEarthworkHeight(x,z,y,reservations));
 const boundary=(part,side)=>({part:part.id,side,points:part.pavement.rows.map(r=>p(r,side<0?-r[6]:r[7]))});
 // Only unbroken exterior edge guides are published. The four shared
 // internal joins and the exit gore need adjacent-road ownership first.
 const exteriorEdges=[boundary(incoming[0].surface,-1),boundary(incoming[1].surface,1),
   boundary(approachSurface,-1),boundary(approachSurface,1),
   boundary(throughDry,-1),boundary(throughOpen,-1),boundary(exitSurface,1)];
 const fork=approach.at(-1),main=through[0],branch=exitFit.rows[0],left=incoming[0].fit.rows.at(-1),right=incoming[1].fit.rows.at(-1);
 const seams={
   commonInner:gap(p(left,left[7]),p(right,-right[6])),
   commonLeft:gap(p(left,-left[6]),p(approach[0],-approach[0][6])),
   commonRight:gap(p(right,right[7]),p(approach[0],approach[0][7])),
   forkInner:gap(p(main,main[7]),p(branch,-branch[6])),
   forkLeft:gap(p(main,-main[6]),p(fork,-fork[6])),
   forkRight:gap(p(branch,branch[7]),p(fork,fork[7])),
   nativeLeft:gap(p(through.at(-1),-through.at(-1)[6]),p(east.native.rows[east.cut],-east.port.left)),
   nativeRight:gap(p(through.at(-1),through.at(-1)[7]),p(east.native.rows[east.cut],east.port.right)),
   exitLeft:gap(p(exitFit.rows.at(-1),-exitFit.rows.at(-1)[6]),p(ramp.rows[rampCut],-ramp.rows[rampCut][6])),
   exitRight:gap(p(exitFit.rows.at(-1),exitFit.rows.at(-1)[7]),p(ramp.rows[rampCut],ramp.rows[rampCut][7])),
 };
 return {activation:false,west,incoming,carrier,approach,through,parts,exit:{id:ramp.id,from:common+':exit',to:ramp.to,cut:rampCut,fit:exitFit,retainedRows:retainedRampRows,retainedGuides:retainedRampGuides},
   native:east.native,nativeCut:east.cut,retainedRows:east.retainedRows,dispatch:exitIndex,seamIndex:commonIndex,openingLength,shoulderLength,
   guideWindows:split,allGuides,guides,transitions,seams,exteriorEdges,fill,clipFillHeight,reservation,raw,fitted,
   missingMovements:parent.missingMovements.filter(m=>m.roadId!==exitId),
   receipt:{carrier:fitReceipt(carrier),incoming:incoming.map(t=>({id:t.road.id,...fitReceipt(t.fit)})),exit:fitReceipt(exitFit),
     dispatchStation:dispatch.station,contact:receipt,triangles:parts.reduce((n,s)=>n+validateTerrain(s.pavement.object.terrain),0)}};
}
