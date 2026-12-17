import {installSweetwater} from './sweetwaterBanks.mjs';
import source from './southBayCorridors.json' with { type: 'json' };
import { raiseSweetwaterRoadSource } from './southBayRiverCrossings.mjs';
import { applyEStreetBraid } from './southBayEStreet.mjs';
import { applyJStreetCrossing, jStreetFoundations } from './southBayJStreet.mjs';
import { applyHStreetCrossing } from './southBayHStreet.mjs';
import terrainHeights from './southBayNativeTerrain.json' with { type: 'json' };
import type { LayoutObject, V3, WorldLayout } from '../document/layoutDocument.ts';
import { terrainPatch } from '../document/terrainGrid.ts';
import { landSurvey } from './landSurvey.ts';
import { conformSouthBayJunctions } from './southBayJunctions.ts';
import { conformSouthBayNativeContacts } from './southBayNativeContacts.ts';
import type { BinationalRoadPath } from '../roads/binationalRoads.ts';

export type SouthBayRow = [number, number, number, number, number, number, number, number];
export type SouthBayRoad = {
  id:string; name:string; kind:string; points:V3[]; rows:SouthBayRow[]; width:number;
  lanes:{forward:number;backward:number}; oneWay:boolean; from:string; to:string; length:number;
  corridor?:string; direction?:string; interchange?:string;
};
export type SouthBaySection = {
  roadId:string; name:string; kind:string; lanes:{forward:number;backward:number}; oneWay:boolean;
  first:boolean; last:boolean; fromNode:string; toNode:string; startStation:number; endStation:number;
  sourceStartRow:number; sourceEndRow:number; retainedSourceRows:number[];
  navStart:V3; navEnd:V3; sourceTransform:{position:V3;size:V3;yaw:number};
  allowedNextRoads:string[]; externalRoadPrefixes?:string[];
  guideRows?:V3[]; nativeStartNode?:V3; nativeEndNode?:V3;
};
type Source = Omit<typeof source,'roads'> & {roads:SouthBayRoad[]};
export const southBaySource = source as unknown as Source;
export function nativeSouthBaySource() {
  return installSweetwater(raiseSweetwaterRoadSource(applyJStreetCrossing(applyEStreetBraid(applyHStreetCrossing(southBaySource)))));
}
const clamp=(n:number,a:number,b:number)=>Math.max(a,Math.min(b,n));
const mix=(a:number,b:number,t:number)=>a+(b-a)*t;
const point=(row:SouthBayRow):V3=>[row[0],row[1],row[2]];

/** Native-only reconciliation with the retained world. The sealed regional
 * study remains immutable and this same reference is used by fitting and QA. */
export function adaptSouthBayRoads(geometry = nativeSouthBaySource()){
  const junctions=conformSouthBayJunctions(geometry.roads);
  const clearanceCorrections:{roadId:string;kind:string;changedRows:number[];maximumCenterShift:number;maximumShoulderReduction:number;reason:string}[]=[];
  const roads=junctions.roads.map(road=>{
    if(road.id!=='i5-south-1')return road;
    const changedRows:number[]=[],rows=road.rows.map((row,i)=>{
      const t=clamp(1-Math.abs(row[5]-122.5)/50,0,1),w=t*t*(3-2*t);
      if(!w)return row;
      changedRows.push(i);
      const copy=[...row] as SouthBayRow;
      copy[0]-=row[3]*w;copy[2]-=row[4]*w;copy[7]-=1.4*w;
      return copy;
    });
    clearanceCorrections.push({roadId:road.id,kind:'retained-coronado-approach-clearance',changedRows,
      maximumCenterShift:1,maximumShoulderReduction:1.4,
      reason:'Keep all four full-width lanes and at least 0.25 m outside shoulder while clearing the unchanged Coronado approach and its parapet.'});
    return {...road,rows,points:road.points.map((p,i)=>[rows[i+1][0],p[1],rows[i+1][2]] as V3)};
  });
  return {roads,corrections:{junctions:junctions.corrections,clearances:clearanceCorrections,hStreetProfile:geometry.hStreetProfile}};
}
export const southBayEdges=(row:SouthBayRow):[V3,V3]=>[
  [row[0]-row[3]*row[6],row[1],row[2]-row[4]*row[6]],
  [row[0]+row[3]*row[7],row[1],row[2]+row[4]*row[7]],
];
type Triangle=[V3,V3,V3];
type XZ=[number,number];
const cross=(a:XZ,b:XZ,c:XZ)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
function clip(subject:XZ[],triangle:XZ[]) {
  let result=subject;const sign=Math.sign(cross(triangle[0],triangle[1],triangle[2]))||1;
  for(let i=0;i<3;i++){
    const a=triangle[i],b=triangle[(i+1)%3],input=result;result=[];
    for(let j=0;j<input.length;j++){
      const p=input[j],q=input[(j+1)%input.length],dp=sign*cross(a,b,p),dq=sign*cross(a,b,q),pin=dp>=-1e-9,qin=dq>=-1e-9;
      if(pin)result.push(p);
      if(pin!==qin){const t=dp/(dp-dq);result.push([mix(p[0],q[0],t),mix(p[1],q[1],t)])}
    }
    if(!result.length)break;
  }
  return result;
}
function plane(triangle:Triangle,p:XZ) {
  const [a,b,c]=triangle,den=(b[2]-c[2])*(a[0]-c[0])+(c[0]-b[0])*(a[2]-c[2]);
  if(Math.abs(den)<1e-10)return NaN;
  const u=((b[2]-c[2])*(p[0]-c[0])+(c[0]-b[0])*(p[1]-c[2]))/den,
    v=((c[2]-a[2])*(p[0]-c[0])+(a[0]-c[0])*(p[1]-c[2]))/den;
  return a[1]*u+b[1]*v+c[1]*(1-u-v);
}
function pairTriangles(a:[V3,V3],b:[V3,V3]):Triangle[] {return [[a[0],b[0],a[1]],[a[1],b[0],b[1]]]}
function surfaceDifference(oldTriangles:Triangle[],newTriangles:Triangle[]) {
  let error=0;
  for(const a of oldTriangles)for(const b of newTriangles){
    const poly=clip(a.map(p=>[p[0],p[2]]),b.map(p=>[p[0],p[2]]));
    for(const p of poly)error=Math.max(error,Math.abs(plane(a,p)-plane(b,p)));
  }
  return error;
}

// Fitting happens once in the source build. It never changes the source rows,
// endpoint poses, or route graph. Both rendered and physical native meshes use
// these same retained rows, including both cap rows and true junction rows.
export function fitSouthBayRoad(road:SouthBayRoad,{plan=.35,height=.005,surface=.01}={}) {
  const rows=road.rows,edges=rows.map(southBayEdges),kept=[0];
  let maximumSurfaceError=0,maximumPlanError=0;
  function segment(a:number,b:number){
    if(b<=a+1){kept.push(b);return}
    const length=rows[b][5]-rows[a][5];let worst=0,split=a+1,planError=0;
    for(let i=a+1;i<b;i++){
      const t=(rows[i][5]-rows[a][5])/length;
      for(let k=0;k<2;k++){
        const delta=edges[i][k].map((v,c)=>v-mix(edges[a][k][c],edges[b][k][c],t));
        const horizontal=Math.hypot(delta[0],delta[2]);planError=Math.max(planError,horizontal);
        const error=Math.max(horizontal/plan,Math.abs(delta[1])/height);
        if(error>worst){worst=error;split=i}
      }
    }
    let faceError=0;
    if(worst<=1 && length<=320){
      const candidate=pairTriangles(edges[a],edges[b]);
      for(let i=a;i<b;i++){
        const error=surfaceDifference(pairTriangles(edges[i],edges[i+1]),candidate);
        if(error>faceError){faceError=error;if(i>a)split=i}
      }
      if(faceError<=surface){
        maximumSurfaceError=Math.max(maximumSurfaceError,faceError);maximumPlanError=Math.max(maximumPlanError,planError);kept.push(b);return;
      }
    }else if(worst<=1)split=Math.floor((a+b)/2);
    segment(a,split);segment(split,b);
  }
  // Retain logical junctions independently of the 1.25 m physical overlap caps.
  // The E Street auxiliary lanes open over three steering intervals.
  // Chord fitting alone can remove the lane-change windows on flat ground.
  if(road.id==='i5-south-e-approach')return {indices:rows.map((_,i)=>i),maximumSurfaceError,maximumPlanError};
  segment(0,1);segment(1,rows.length-2);segment(rows.length-2,rows.length-1);
  return {indices:kept,maximumSurfaceError,maximumPlanError};
}

function chunks(indices:number[],rows:SouthBayRow[]) {
  const result:number[][]=[];let first=0;
  while(first<indices.length-1){
    let last=first+1;
    while(last+1<indices.length){
      const pairs=indices.slice(first,last+2).flatMap(i=>southBayEdges(rows[i]));
      const extent=Math.max(...[0,2].map(k=>Math.max(...pairs.map(p=>p[k]))-Math.min(...pairs.map(p=>p[k]))));
      if(extent>440||last-first>=30)break;last++;
    }
    result.push(indices.slice(first,last+1));first=last;
  }
  return result;
}

/** Reduce the installed triangle count while preserving the editor's stable section IDs.
 * Only the offline world build calls this pass. It checks every omitted source row and
 * both original pavement triangles against the same bounds as the original fitter.
 */
function fitInstalledSouthBayRoad(road:SouthBayRoad, baseline:ReturnType<typeof fitSouthBayRoad>) {
  const rows=road.rows, edges=rows.map(southBayEdges);
  const surfaces=edges.slice(1).map((end,i)=>pairTriangles(edges[i],end));
  let maximumPlanError=baseline.maximumPlanError, maximumSurfaceError=baseline.maximumSurfaceError;

  function measure(start:number,end:number) {
    let plan=0,surface=0;
    if(end===start+1)return {plan,surface};
    const length=rows[end][5]-rows[start][5];
    if(length<=0 || length>320)return;
    for(let i=start+1;i<end;i++){
      const t=(rows[i][5]-rows[start][5])/length;
      for(let side=0;side<2;side++){
        const a=edges[start][side],b=edges[end][side],p=edges[i][side];
        const distance=Math.hypot(p[0]-mix(a[0],b[0],t),p[2]-mix(a[2],b[2],t));
        const tolerance=road.id.startsWith('ramp-i805-sr54-')?.15:.35;
        if(distance>tolerance || Math.abs(p[1]-mix(a[1],b[1],t))>.005)return;
        plan=Math.max(plan,distance);
      }
    }
    const candidate=pairTriangles(edges[start],edges[end]);
    for(let i=start;i<end;i++){
      const error=surfaceDifference(surfaces[i],candidate);
      if(!Number.isFinite(error) || error>.01)return;
      surface=Math.max(surface,error);
    }
    return {plan,surface};
  }

  function optimizeSection(original:number[]) {
    const start=original[0],end=original[original.length-1],size=end-start+1;
    if(original.length<=2)return original;
    const cost=Array<number>(size).fill(Infinity),previous=Array<number>(size).fill(-1);
    cost[0]=0;
    for(let j=1;j<size;j++){
      const last=start+j;
      for(let i=j-1;i>=0;i--){
        const first=start+i;
        if(last>first+1 && rows[last][5]-rows[first][5]>320)break;
        // Keep both cap rows and their true junction rows as physical stations.
        if((first===0 && last>1) || (last===rows.length-1 && first<last-1))continue;
        if(cost[i]+1<cost[j] && measure(first,last)){
          cost[j]=cost[i]+1;
          previous[j]=i;
        }
      }
    }
    if(cost[size-1]>=original.length-1)return original;
    const result=[end];
    for(let i=size-1;i>0;){
      i=previous[i];
      result.push(start+i);
    }
    result.reverse();
    const points=result.flatMap(index=>edges[index]);
    if([0,2].some(axis=>Math.max(...points.map(p=>p[axis]))-Math.min(...points.map(p=>p[axis]))>440))return original;
    for(let i=1;i<result.length;i++){
      const error=measure(result[i-1],result[i])!;
      maximumPlanError=Math.max(maximumPlanError,error.plan);
      maximumSurfaceError=Math.max(maximumSurfaceError,error.surface);
    }
    return result;
  }

  const sections=chunks(baseline.indices,rows).map(optimizeSection);
  return {sections,indices:sections.flatMap((section,i)=>i?section.slice(1):section),maximumPlanError,maximumSurfaceError};
}


let cachedRoads:ReturnType<typeof makeRoads>|undefined;
function makeRoads(roads:SouthBayRoad[]=southBaySource.roads, geometry:Source=southBaySource, compact=false){
  const objects:LayoutObject[]=[],sectionCatalog:Record<string,SouthBaySection>={},fitting=[];
  // The two one-lane feeders have a common edge for their final taper.
  // Use the union of retained stations so neither side cuts across a bend
  // in that edge when the rest of each deck is simplified independently.
  const pair=['ramp-i5-sr54-1','e-street-to-sr54-east'].map(id=>roads.find(r=>r.id===id));
  // Horizontal error in metres. Tighten fitting around the small radii
  // of the stacked approaches without subdividing straight merge lanes.
  const bendTolerance:Record<string,number>={
    'ramp-e-street-signal':.013,
    'ramp-i5-sr54-1-after-e-merge':.032,
    'e-street-to-i5-north':.041,
    'ramp-i5-sr54-3':.060,
  };
  const shared=new Map<SouthBayRoad,ReturnType<typeof fitSouthBayRoad>>();
  const [left,right]=pair;
  if(left&&right&&left.to===right.to){
    const a=fitSouthBayRoad(left,{plan:.07}),b=fitSouthBayRoad(right,{plan:.072});
    for(let i=2;i<=Math.min(left.rows.length,right.rows.length);i++){
      const p=southBayEdges(left.rows.at(-i)!)[1],q=southBayEdges(right.rows.at(-i)!)[0];
      if(p.some((v,k)=>Math.abs(v-q[k])>.001))break;
      const j=left.rows.length-i,k=right.rows.length-i;
      if(a.indices.includes(j)&&!b.indices.includes(k))b.indices.push(k);
      if(b.indices.includes(k)&&!a.indices.includes(j))a.indices.push(j);
    }
    a.indices.sort((u,v)=>u-v);b.indices.sort((u,v)=>u-v);
    shared.set(left,a);shared.set(right,b);
  }
  for(const road of roads){
    const interwoven=/^(?:ramp-(?:i5-sr54-|i5-e-street|sr54-|e-street-signal|h-i5-off-s)|i5-south-(?:braid|3|taper)$|e-street-to-|sr54-(?:east-1|west-8|west-taper)$)/.test(road.id);
    const plan=bendTolerance[road.id]??(interwoven ? .07 : road.id.startsWith('ramp-i805-sr54-') ? .15 : .35);
    const baseline=shared.get(road)??fitSouthBayRoad(road,{plan});
    // Refit South Bay freeway decks without changing their section boundaries.
    // The seventh I-805 / SR-54 connector retains its original rows at the shared junction.
    const corridor = !interwoven && !shared.has(road) && road.id !== 'ramp-i805-sr54-7' && road.id !== 'i5-south-e-approach' && (
      /^(?:i5|i805|sr54|sr125)-(?:north|south|east|west)-/.test(road.id) ||
      /^ramp-(?:i5-sr54-|i805-sr54-|sr54-sr125-|h-i5-|center-sr54-)/.test(road.id) ||
      /^e-street-/.test(road.id)
    );
    const fit=compact && corridor ? fitInstalledSouthBayRoad(road,baseline) : {...baseline,sections:chunks(baseline.indices,road.rows)};
    fitting.push({roadId:road.id,sourceRows:road.rows.length,retainedRows:fit.indices.length,
      maximumSurfaceError:fit.maximumSurfaceError,maximumPlanError:fit.maximumPlanError});
    for(const indices of fit.sections){
      const start=indices[0],end=indices.at(-1)!,id=`south-bay-${road.id}-${start}-${end}`,
        item=terrainPatch(id,road.name,indices.map(i=>southBayEdges(road.rows[i])),'#515961','terrain-grid','firm');
      item.terrain!.traffic=road.oneWay?'one-way':'two-way';objects.push(item);
      const first=start===0,last=end===road.rows.length-1,edge=geometry.edges.find(e=>e.id===road.id);
      sectionCatalog[id]={roadId:road.id,name:road.name,kind:road.kind,lanes:road.lanes,oneWay:road.oneWay,first,last,
        fromNode:road.from,toNode:road.to,startStation:road.rows[start][5],endStation:road.rows[end][5],
        sourceStartRow:start,sourceEndRow:end,retainedSourceRows:indices,
        navStart:first&&edge?edge.points[0] as V3:point(road.rows[first?1:start]),
        navEnd:last&&edge?edge.points.at(-1)! as V3:point(road.rows[last?end-1:end]),
        sourceTransform:{position:item.position,size:item.size,yaw:item.yaw},
        allowedNextRoads:[...new Set(geometry.connections.filter(c=>c.from===road.id).map(c=>c.to))]};
    }
  }
  for(const apron of geometry.aprons){
    const rows=apron.rows as V3[][],p=rows.flat();
    if(p.length<4||Math.abs(cross([p[0][0],p[0][2]],[p[1][0],p[1][2]],[p[2][0],p[2][2]]))<1e-6)continue;
    const object=terrainPatch('south-bay-'+apron.id,'South Bay · pavement join',rows,'#515961','terrain-grid','firm');
    object.terrain!.traffic='apron';objects.push(object);
  }
  for(const support of geometry.supports){
    objects.push({id:'south-bay-'+support.id,name:'South Bay · road support',piece:'bridge-support',
      position:support.position as V3,size:support.size as V3,yaw:support.yaw||0,color:'#b9af98',solid:true,locked:false,
      parts:[{shape:'box',position:[0,.5,0],size:[1,1,1],solid:true}]});
  }
  return {objects,sectionCatalog,fitting,roads};
}
export function buildSouthBayRoads(){return cachedRoads??=makeRoads()}
export function southBayRoadSection(id:string){return buildSouthBayRoads().sectionCatalog[id]}

export function sampleSouthBayTerrain(x:number,z:number) {
  const terrain=southBaySource.terrain,{bounds:b,columns:c,rows:r,heights:y}=terrain,
    u=clamp((x-b.west)/(b.east-b.west)*(c-1),0,c-1-1e-9),v=clamp((z-b.north)/(b.south-b.north)*(r-1),0,r-1-1e-9),
    i=Math.floor(u),j=Math.floor(v),a=j*c+i,fu=u-i,fv=v-j;
  return fu+fv<=1?y[a]*(1-fu-fv)+y[a+1]*fu+y[a+c]*fv:
    y[a+c+1]*(fu+fv-1)+y[a+1]*(1-fv)+y[a+c]*(1-fu);
}
/** Source-owned plants bind to the final native terrain/earthwork object. */
export function isSouthBayLandOwner(item:Pick<LayoutObject,'id'|'terrain'|'position'|'size'>){
  if(!item.terrain)return false;
  if(item.id.startsWith('south-bay-land-')||item.id.startsWith('south-bay-bank-'))return true;
  const b=southBaySource.bounds,[x,,z]=item.position,[w,,d]=item.size;
  return item.id.startsWith('binational-land-')&&x+w/2>b.west&&x-w/2<b.east&&z+d/2>b.north&&z-d/2<b.south;
}

type Network={objects:LayoutObject[];paths:BinationalRoadPath[]};
type Port={p:V3;normal:[number,number];tangent:[number,number];grade:number;left:number;right:number;node:V3};
function roadPort(road:SouthBayRoad,last:boolean):Port{
  const row=road.rows.at(last?-2:1)!,p=point(row),adjacent=road.rows.at(last?-3:2)!,
    direction=last?[p[0]-adjacent[0],p[2]-adjacent[2]]:[adjacent[0]-p[0],adjacent[2]-p[2]],
    distance=Math.hypot(...direction),grade=(last?p[1]-adjacent[1]:adjacent[1]-p[1])/distance,
    // Three native lanes join the outer three reviewed lanes; the inner lane
    // is added on the reviewed carriageway rather than crossing a ramp lane.
    shift=1.825;
  return {p:[p[0]+row[3]*shift,p[1],p[2]+row[4]*shift],normal:[row[3],row[4]],
    tangent:[direction[0]/distance,direction[1]/distance],grade,left:row[6]+shift,right:row[7]-shift,
    node:[p[0]+row[3]*5.475,p[1],p[2]+row[4]*5.475]};
}
function nativePort(network:Network,north:boolean,southbound:boolean):Port{
  const prefix=north?'bi-i5-3-':'bi-i5-1-',parts=network.objects.filter(o=>o.id.startsWith(prefix)),
    item=north?parts[0]:parts.at(-1)!,grid=item.terrain!,index=north?0:grid.points.length-2,
    world=(i:number)=>grid.points[i].map((n,k)=>item.position[k]+n*item.size[k]) as V3,
    a=world(index),b=world(index+1),node=a.map((n,k)=>(n+b[k])/2) as V3,
    n:[number,number]=[(a[0]-b[0])/30.2,(a[2]-b[2])/30.2],sign=southbound?-1:1,
    route=network.paths.find(p=>p.id===(north?'i5-3':'i5-1'))!,points=north?route.points.slice(0,2):route.points.slice(-2),
    length=Math.hypot(points[1][0]-points[0][0],points[1][2]-points[0][2]),
    tangent:[number,number]=[(points[1][0]-points[0][0])/length*sign,(points[1][2]-points[0][2])/length*sign];
  return {p:[node[0]+n[0]*6.275*sign,node[1],node[2]+n[1]*6.275*sign],normal:[n[0]*sign,n[1]*sign],tangent,
    grade:(points[1][1]-points[0][1])/length*sign,left:5.475,right:8.825,node};
}
function transition(id:string,name:string,a:Port,b:Port,from:string,to:string):SouthBayRoad{
  const distance=Math.hypot(b.p[0]-a.p[0],b.p[2]-a.p[2]),handle=distance*.3,
    controls=[a.p,[a.p[0]+a.tangent[0]*handle,0,a.p[2]+a.tangent[1]*handle],
      [b.p[0]-b.tangent[0]*handle,0,b.p[2]-b.tangent[1]*handle],b.p] as V3[],count=Math.ceil(distance/4),points:V3[]=[];
  for(let i=0;i<=count;i++){
    const t=i/count,u=1-t,h=t*t*(3-2*t),
      p:V3=[0,0,0];
    for(const k of [0,2])p[k]=controls[0][k]*u*u*u+3*controls[1][k]*u*u*t+3*controls[2][k]*u*t*t+controls[3][k]*t*t*t;
    // Endpoint derivatives agree with the existing/source contact planes.
    p[1]=a.p[1]*(1-h)+b.p[1]*h+a.grade*distance*(t*t*t-2*t*t+t)+b.grade*distance*(t*t*t-t*t);
    points.push(p);
  }
  const rows:SouthBayRow[]=[],stations=[0];
  for(let i=1;i<points.length;i++)stations.push(stations.at(-1)!+Math.hypot(points[i][0]-points[i-1][0],points[i][2]-points[i-1][2]));
  for(let i=0;i<points.length;i++){
    const p=points[i],before=points[Math.max(0,i-1)],after=points[Math.min(points.length-1,i+1)],length=Math.hypot(after[0]-before[0],after[2]-before[2]),
      normal=i===0?a.normal:i===points.length-1?b.normal:[-(after[2]-before[2])/length,(after[0]-before[0])/length],t=i/count;
    rows.push([p[0],p[1],p[2],normal[0],normal[1],stations[i],mix(a.left,b.left,t),mix(a.right,b.right,t)]);
  }
  const cap=(r:SouthBayRow,port:Port,sign:number):SouthBayRow=>[r[0]+port.tangent[0]*1.25*sign,r[1]+port.grade*1.25*sign,
    r[2]+port.tangent[1]*1.25*sign,r[3],r[4],r[5]+1.25*sign,r[6],r[7]];
  rows.unshift(cap(rows[0],a,-1));rows.push(cap(rows.at(-1)!,b,1));
  return {id,name,kind:'freeway',corridor:'i5',direction:id.endsWith('south')?'south':'north',points,rows,
    width:Math.max(a.left+a.right,b.left+b.right),lanes:{forward:3,backward:0},oneWay:true,from,to,length:stations.at(-1)!};
}
function transitions(network:Network,sourceRoads:SouthBayRoad[]){
  const find=(id:string)=>sourceRoads.find(r=>r.id===id)!,
    northSouth=nativePort(network,true,true),northNorth=nativePort(network,true,false),
    southSouth=nativePort(network,false,true),southNorth=nativePort(network,false,false),
    northSB=find('i5-south-1'),northNB=find('i5-north-5'),southSB=find('i5-south-5'),southNB=find('i5-north-1');
  const roads=[
    transition('i5-link-north-south','I-5 southbound · Downtown connection',northSouth,roadPort(northSB,false),'native:i5:downtown:south',northSB.from),
    transition('i5-link-north-north','I-5 northbound · Downtown connection',roadPort(northNB,true),northNorth,northNB.to,'native:i5:downtown:north'),
    transition('i5-link-south-south','I-5 southbound · Palm Avenue connection',roadPort(southSB,true),southSouth,southSB.to,'native:i5:palm:south'),
    transition('i5-link-south-north','I-5 northbound · Palm Avenue connection',southNorth,roadPort(southNB,false),'native:i5:palm:north',southNB.from),
  ];
  return {roads,nativeNodes:{'i5-link-north-south':{start:northSouth.node},'i5-link-north-north':{end:northNorth.node},
    'i5-link-south-south':{end:southSouth.node},'i5-link-south-north':{start:southNorth.node}} as Record<string,{start?:V3;end?:V3}>};
}

function worldRows(object:LayoutObject):V3[][]{
  const grid=object.terrain!,rows:V3[][]=[];
  for(let j=0;j<grid.points.length;j+=grid.columns)rows.push(grid.points.slice(j,j+grid.columns).map(p=>p.map((n,k)=>object.position[k]+n*object.size[k]) as V3));
  return rows;
}
function gridHeight(rows:V3[][],x:number,z:number){
  const c=rows[0].length,r=rows.length,u=clamp((x-rows[0][0][0])/(rows[0].at(-1)![0]-rows[0][0][0])*(c-1),0,c-1-1e-9),
    v=clamp((z-rows[0][0][2])/(rows.at(-1)![0][2]-rows[0][0][2])*(r-1),0,r-1-1e-9),i=Math.floor(u),j=Math.floor(v),fu=u-i,fv=v-j;
  return fu+fv<=1?rows[j][i][1]*(1-fu-fv)+rows[j][i+1][1]*fu+rows[j+1][i][1]*fv:
    rows[j+1][i+1][1]*(fu+fv-1)+rows[j][i+1][1]*(1-fv)+rows[j+1][i][1]*(1-fu);
}
function nativeLand(objects:LayoutObject[],pavement:LayoutObject[]){
  const b=southBaySource.bounds,changed=new Map<string,{object:LayoutObject;rows:V3[][]}>(),smooth=(t:number)=>{t=clamp(t,0,1);return t*t*(3-2*t)};
  // These three northern off-road tiles retain their existing coarse mesh.
  // They contain no reviewed road or canopy. Spend detail on the road district.
  const coarseIds=new Set(['binational-land-18-28','binational-land-20-28','binational-land-22-28']),
    coarse=objects.filter(o=>coarseIds.has(o.id)).map(o=>({object:o,rows:worldRows(o)}));
  for(const object of objects){
    if(!isSouthBayLandOwner(object)||!object.id.startsWith('binational-land-'))continue;
    const original=worldRows(object),west=object.position[0]-object.size[0]/2,east=west+object.size[0],north=object.position[2]-object.size[2]/2,south=north+object.size[2],
      refine=!coarseIds.has(object.id)&&object.terrain!.columns<=3&&object.position[1]+object.size[1]>.1&&east>450,
      rows=refine?Array.from({length:5},(_,j)=>Array.from({length:5},(_,i)=>{
        const x=mix(west,east,i/4),z=mix(north,south,j/4),old=gridHeight(original,x,z),
          weight=smooth(Math.min(x-b.west,b.east-x,z-b.north,b.south-z)/120)*smooth((x-450)/260);
        let y=mix(old,sampleSouthBayTerrain(x,z),weight);
        const diagonal=Math.hypot(object.size[0]/4,object.size[2]/4);
        for(const area of southBaySource.landscape.protectedAreas){
          const distance=Math.hypot(Math.max(area.min[0]-x,0,x-area.max[0]),Math.max(area.min[1]-z,0,z-area.max[1]));
          if(distance<=diagonal+.01)y=Math.min(y,area.maximumTerrainY);
        }
        // A refined tile meeting an unchanged neighbor uses that neighbor's
        // exact edge plane, including its intermediate new boundary points.
        for(const neighbor of coarse){
          const o=neighbor.object,x0=o.position[0]-o.size[0]/2,x1=x0+o.size[0],z0=o.position[2]-o.size[2]/2,z1=z0+o.size[2];
          if(x>=x0-1e-4&&x<=x1+1e-4&&z>=z0-1e-4&&z<=z1+1e-4&&
            Math.min(Math.abs(x-x0),Math.abs(x-x1),Math.abs(z-z0),Math.abs(z-z1))<1e-4)y=gridHeight(neighbor.rows,x,z);
        }
        return [x,y,z] as V3;
      })):original;
    changed.set(object.id,{object,rows});
  }
  // Share matching boundary vertices before cuts, so carving one native tile
  // cannot leave a crack in its adjoining owner. The coastline remains fixed.
  const shared=new Map<string,V3[]>();
  for(const {rows} of changed.values())for(const p of rows.flat()){
    const key=p[0].toFixed(4)+','+p[2].toFixed(4),list=shared.get(key)??[];list.push(p);shared.set(key,list);
  }
  function lower(p:V3,amount:number){
    const refs=shared.get(p[0].toFixed(4)+','+p[2].toFixed(4))??[p],height=p[1]-amount;
    for(const q of refs)q[1]=Math.min(q[1],height);
  }
  const triangles=pavement.filter(o=>o.terrain?.traffic||o.id.startsWith('south-bay-bank-')).flatMap(o=>{
    const rows=worldRows(o);return rows.slice(1).flatMap((r,i)=>pairTriangles(rows[i] as [V3,V3],r as [V3,V3]));
  });
  let cuts=0;
  for(const {rows} of changed.values()){
    const west=rows[0][0][0],east=rows[0].at(-1)![0],north=rows[0][0][2],south=rows.at(-1)![0][2];
    for(const tri of triangles){
      const poly=tri.map(p=>[p[0],p[2]] as XZ),xs=poly.map(p=>p[0]),zs=poly.map(p=>p[1]);
      if(Math.max(...xs)<west||Math.min(...xs)>east||Math.max(...zs)<north||Math.min(...zs)>south)continue;
      for(let j=1;j<rows.length;j++)for(let i=1;i<rows[0].length;i++){
        const cells:Triangle[]=[[rows[j-1][i-1],rows[j][i-1],rows[j-1][i]],[rows[j-1][i],rows[j][i-1],rows[j][i]]];
        for(const land of cells){
          const overlap=clip(poly,land.map(p=>[p[0],p[2]]));if(overlap.length<3)continue;
          const violation=Math.max(...overlap.map(p=>plane(land,p)-plane(tri,p)+.12));
          if(violation>1e-6){for(const p of land)lower(p,violation);cuts++}
        }
      }
    }
  }
  if(terrainHeights.sourceSha256!==southBaySource.source.sha256)
    throw Error('The native terrain recipe belongs to a different reviewed district');
  const recipes=terrainHeights.tiles as Record<string,{position:number[];size:number[];columns:number;points:number;heights:number[];planXZ:number[][]}>;
  if(changed.size!==Object.keys(recipes).length)throw Error('The native terrain owner plan has changed');
  const replacements=new Map<string,LayoutObject>();
  for(const [id,{object,rows}] of changed){
    const item=terrainPatch(id,object.name,rows,'#718a57','terrain-grid',object.terrain!.surface),recipe=recipes[id],grid=item.terrain!;
    if(!recipe||grid.columns!==recipe.columns||grid.points.length!==recipe.points||recipe.heights.length!==grid.points.length||
      [0,2].some((axis,i)=>Math.abs(item.position[axis]-recipe.position[i])>.0002||Math.abs(item.size[axis]-recipe.size[i])>.0002)||
      grid.points.some((p,i)=>[0,2].some((axis,k)=>Math.abs(item.position[axis]+p[axis]*item.size[axis]-recipe.planXZ[i][k])>.0002)))
      throw Error('The native terrain recipe plan has changed: '+id);
    const low=Math.min(...recipe.heights),span=Math.max(.02,Math.max(...recipe.heights)-low);
    item.position[1]=low;item.size[1]=span;
    grid.points=grid.points.map((p,i)=>[p[0],Number(((recipe.heights[i]-low)/span).toFixed(9)),p[2]]);
    replacements.set(id,{...item,locked:object.locked});
  }
  return {objects:objects.map(o=>replacements.get(o.id)??o),changed:[...replacements.keys()],cuts,recipe:terrainHeights.provenance};
}

/** Reconcile the reviewed district into the existing native regional world. */
// The northbound connector is carried by a grassy embankment. Cut the
// ends into the existing ground and leave the road surface in charge of
// tire contact. The high southbound return stays on its own piers.
function northboundEmbankment(road:SouthBayRoad){
  // The grassy fill spans the same footprint as the 13.3 m carriageway.
  // Its broad crown only needs a new section every ~10 m.
  const profile=road.rows.slice(1,-1).filter((_,i,rows)=>i%4===0||i===rows.length-1).map(([x,y,z,nx,nz,s])=>{
    const room=Math.min(s,road.length-s);
    const crest=Math.min(1,room/40);
    const top=-3+(y+2.48)*crest;
    const reach=9+Math.min(13,room*.35);
    const point=(d:number,h:number):V3=>[x+d*nx,h,z+d*nz];
    // Symmetric engineered shoulders: round the outer toes and crown,
    // keeping the existing footprint and never lifting the road surface.
    const slope=(sign:number)=>[0,1/3,2/3,1].map(t=>{
      const f=t*t*(3-2*t);
      return point(sign*(reach+(8-reach)*t),-3+(top+3)*f);
    });
    return [...slope(-1),...slope(1).reverse()];
  });
  return terrainPatch('south-bay-sweetwater-north-bank','Sweetwater · I-5 north grassy approach',
    profile,'#7e8b54','terrain-grid','grass');
}

export function integrateSouthBayCorridors(base:WorldLayout,network:Network){
  const geometry=nativeSouthBaySource(),adapted=adaptSouthBayRoads(geometry),links=transitions(network,adapted.roads),
    roads=[...adapted.roads,...links.roads],native=makeRoads(roads,geometry,true),contact=conformSouthBayNativeContacts(base.objects,native.objects),
    byRoad=new Map(roads.map(r=>[r.id,r])),sourceConnections=[...geometry.connections,
      {from:'i5-link-north-south',to:'i5-south-1',fromEdge:'i5-link-north-south',toEdge:'i5-south-1',via:byRoad.get('i5-south-1')!.from,kind:'continuation'},
      {from:'i5-north-5',to:'i5-link-north-north',fromEdge:'i5-north-5',toEdge:'i5-link-north-north',via:byRoad.get('i5-north-5')!.to,kind:'continuation'},
      {from:'i5-south-5',to:'i5-link-south-south',fromEdge:'i5-south-5',toEdge:'i5-link-south-south',via:byRoad.get('i5-south-5')!.to,kind:'continuation'},
      {from:'i5-link-south-north',to:'i5-north-1',fromEdge:'i5-link-south-north',toEdge:'i5-north-1',via:byRoad.get('i5-north-1')!.from,kind:'continuation'}];
  native.objects=contact.objects;
  const nativeObjects=new Map(native.objects.map(o=>[o.id,o]));
  for(const [id,section] of Object.entries(native.sectionCatalog)){
    const road=byRoad.get(section.roadId)!;
    const item=nativeObjects.get(id)!;
    section.sourceTransform={position:item.position,size:item.size,yaw:item.yaw};
    section.allowedNextRoads=[...new Set(sourceConnections.filter(c=>c.from===road.id).map(c=>c.to))];
    // Logical junctions identify a movement even when a pair of traffic
    // lanes leaves the mainline several metres from its outside guide.
    if (road.id==='i5-south-approach'||road.id==='i5-south-e-approach'||road.id==='ramp-i5-e-street'||
        road.id==='sr54-west-taper'||road.id==='sr54-east-1'||road.id==='e-street-to-sr54-east'||road.id.startsWith('i5-north-5-')||
        /^(?:ramp-sr54-|ramp-e-street-signal|i5-south-(?:3|4|taper|braid)$|ramp-h-i5-off-s)/.test(road.id)||road.id.startsWith('ramp-i5-sr54-')) {
      if(section.first)section.nativeStartNode=geometry.nodes.find(n=>n.id===road.from)?.position as V3;
      if(section.last)section.nativeEndNode=geometry.nodes.find(n=>n.id===road.to)?.position as V3;
    }
    const nodes=links.nativeNodes[road.id];if(!nodes)continue;
    section.guideRows=section.retainedSourceRows.map(i=>{const r=road.rows[i];return [r[0]+r[3]*3.65,r[1],r[2]+r[4]*3.65] as V3});
    if(section.first){const r=road.rows[1];section.navStart=[r[0]+r[3]*3.65,r[1],r[2]+r[4]*3.65];section.guideRows[0]=section.navStart;if(nodes.start)section.nativeStartNode=nodes.start}
    if(section.last){const r=road.rows.at(-2)!;section.navEnd=[r[0]+r[3]*3.65,r[1],r[2]+r[4]*3.65];section.guideRows[section.guideRows.length-1]=section.navEnd;if(nodes.end)section.nativeEndNode=nodes.end}
    section.externalRoadPrefixes=road.id.includes('link-north')?['bi-i5-3-','bin-downtown-feeder-']:['bi-i5-1-','bin-ib-palm-'];
  }
  const removed=contact.base.filter(o=>o.id.startsWith('bi-i5-2-')).map(o=>o.id),
    retained=contact.base.filter(o=>!removed.includes(o.id));
  const bankIds=new Set(['bank-street-4--1-0','bank-street-4-1-0','bank-street-37--1-0','bank-street-37-1-0','bank-street-38--1-0','bank-street-38-1-0']);
  for(const bank of southBaySource.earthworks.filter(b=>bankIds.has(b.id))){
    const rows:V3[][]=[];for(let i=0;i<bank.points.length;i+=2)rows.push(bank.points.slice(i,i+2) as V3[]);
    native.objects.push(terrainPatch('south-bay-'+bank.id,'South Bay · retained canopy bank',rows,bank.color,'terrain-grid','grass'));
  }
  const land=nativeLand(retained,native.objects);
  const ground=landSurvey(land.objects.filter(o=>o.id.startsWith('binational-land-')));
  native.objects.push(...jStreetFoundations(geometry,ground),northboundEmbankment(byRoad.get('ramp-i5-sr54-3')!));
  for(const object of native.objects.filter(o=>o.piece==='bridge-support')){
    const [x,y,z]=object.position,top=y+object.size[1],bounds=ground.footprint(x,z,object.size[0],object.size[2],object.yaw),
      bottom=Math.min(top-.1,(bounds?.low??ground(x,z)??y)-.08);
    object.position=[x,bottom,z];object.size=[object.size[0],top-bottom,object.size[2]];
  }
  const objects=[...land.objects,...native.objects],spawns=base.spawns?.map(spawn=>{
    if(spawn.id!=='spawn-i5-2')return spawn;
    const road=byRoad.get('i5-north-4')!,i=Math.floor(road.points.length*.5),a=road.rows[i+1],b=road.rows[i+2];
    return {...spawn,position:[a[0]+a[3]*5.475,a[1]+.12,a[2]+a[4]*5.475] as V3,
      yaw:Math.atan2(b[0]-a[0],b[2]-a[2])*180/Math.PI};
  }),layout:WorldLayout={...base,objects,...(spawns&&{spawns})};
  return {...native,source:geometry,objects,layout,roads,referenceRoads:roads,approaches:contact.approaches,connections:sourceConnections,landOwnerIds:land.changed,
    receipt:{sourceSha256:southBaySource.source.sha256,removedObjectIds:removed,retainedBaselineObjects:retained.length,
      terrainOwners:land.changed,terrainCuts:land.cuts,terrainFit:land.recipe,retainedCanopyBanks:[...bankIds],
      fitting:native.fitting,northernSocket:links.nativeNodes['i5-link-north-south'].start,southernSocket:links.nativeNodes['i5-link-south-south'].end,
      hStreetProfile:adapted.corrections.hStreetProfile,jStreetProfile:geometry.jStreetProfile,jStreetLocalTie:geometry.jStreetLocalTie,junctionCorrections:adapted.corrections.junctions,clearanceCorrections:adapted.corrections.clearances,nativeContactCorrections:contact.corrections,
      sharedPhysicalSurfaces:[{roads:['i5-link-north-south','i5-link-north-north'],kind:'inner-shoulder-median-asphalt',
        maximumAcceptedMismatch:.03,navigation:'Opposing one-way guides remain separate; no cross-carriageway turn is created.'}],
      roadFit:{maximumPlanChordError:.35,maximumTrianglePlaneError:.01},nativeTerrain:'Local 125 m terrain adaptation; three northern off-road tiles retain their original detail. Reviewed canopy-bank tops remain exact, with outer fringes embedded in the native ground. Fine/coarse boundary profiles are continuous within 0.1 mm before transform quantization.',
      spawnsMoved:spawns?.filter(s=>s.id==='spawn-i5-2').map(s=>s.id)??[]}};
}

