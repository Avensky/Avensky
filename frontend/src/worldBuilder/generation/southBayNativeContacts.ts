import type {LayoutObject, V3} from '../document/layoutDocument.ts';
import {terrainPatch} from '../document/terrainGrid.ts';
import {excavationRun} from './excavationProfile.ts';

type XZ=[number,number];
type Triangle=[V3,V3,V3];
export type SouthBayNativeApproach={objectId:string;navStart:V3;navEnd:V3;width:number};
const mix=(a:number,b:number,t:number)=>a+(b-a)*t;
const cross=(a:XZ,b:XZ,c:XZ)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const xz=(p:V3):XZ=>[p[0],p[2]];
function clip(subject:XZ[],triangle:XZ[]){
  let result=subject;const sign=Math.sign(cross(triangle[0],triangle[1],triangle[2]))||1;
  for(let i=0;i<3;i++){
    const a=triangle[i],b=triangle[(i+1)%3],input=result;result=[];
    for(let j=0;j<input.length;j++){
      const p=input[j],q=input[(j+1)%input.length],dp=sign*cross(a,b,p),dq=sign*cross(a,b,q);
      if(dp>=-1e-9)result.push(p);
      if((dp>=-1e-9)!==(dq>=-1e-9)){const t=dp/(dp-dq);result.push([mix(p[0],q[0],t),mix(p[1],q[1],t)])}
    }
    if(!result.length)break;
  }
  return result;
}
function plane([a,b,c]:Triangle){
  const den=(b[2]-c[2])*(a[0]-c[0])+(c[0]-b[0])*(a[2]-c[2]);
  if(Math.abs(den)<1e-9)throw Error('Collapsed native I-5 contact plane');
  return (x:number,z:number)=>{
    const u=((b[2]-c[2])*(x-c[0])+(c[0]-b[0])*(z-c[2]))/den;
    const v=((c[2]-a[2])*(x-c[0])+(a[0]-c[0])*(z-c[2]))/den;
    return a[1]*u+b[1]*v+c[1]*(1-u-v);
  };
}
const center=(row:V3[]):V3=>row[0].map((n,i)=>(n+row[1][i])/2) as V3;
function worldRows(object:LayoutObject):[V3,V3][]{
  const grid=object.terrain!;
  if(grid.columns!==2||object.yaw!==0)throw Error('Unexpected native I-5 contact grid: '+object.id);
  const points=grid.points.map(p=>p.map((n,i)=>object.position[i]+n*object.size[i]) as V3);
  return Array.from({length:points.length/2},(_,i)=>[points[2*i],points[2*i+1]]);
}
const triangles=(rows:[V3,V3][])=>rows.slice(1).flatMap((row,i):Triangle[]=>[
  [rows[i][0],row[0],rows[i][1]],[rows[i][1],row[0],row[1]],
]);
function repave(object:LayoutObject,rows:[V3,V3][]){
  const result=terrainPatch(object.id,object.name,rows,object.color,'terrain-grid','firm');
  result.terrain!.traffic=object.terrain?.traffic??'two-way';
  result.locked=object.locked;
  return result;
}

/** Reconcile the two inherited T-junctions with the exact retained I-5 planes.
 * Their old sheared boxes and freeway already disagreed over the same footprint.
 * Keep all owner IDs, repair only those approaches, and leave source alignments
 * and the retained freeway untouched. No additional transition rows are added. */
export function conformSouthBayNativeContacts(base:LayoutObject[],native:LayoutObject[]){
  const replacements=new Map<string,LayoutObject>(),approaches:SouthBayNativeApproach[]=[],corrections=[];
  for(const config of [
    {street:'bin-downtown-feeder-1',prefix:'bi-i5-3-',links:'south-bay-i5-link-north-',north:true},
    {street:'bin-ib-palm-0',prefix:'bi-i5-1-',links:'south-bay-i5-link-south-',north:false},
  ]){
    const street=base.find(o=>o.id===config.street)!,run=street&&excavationRun(street);
    const retained=base.filter(o=>o.id.startsWith(config.prefix));
    const freeway=config.north?retained[0]:retained.at(-1);
    if(!street||!run||!freeway)throw Error('Missing retained South Bay contact: '+config.street);
    const freewayRows=worldRows(freeway),edge=config.north?freewayRows[0]:freewayRows.at(-1)!,
      adjacent=config.north?freewayRows[1]:freewayRows.at(-2)!,socket=center(edge),back=center(adjacent),
      length=Math.hypot(socket[0]-back[0],socket[2]-back[2]),
      inward:XZ=[(socket[0]-back[0])/length,(socket[2]-back[2])/length],
      target=plane([edge[0],edge[1],adjacent[0]]),
      depth=(p:V3)=>(p[0]-socket[0])*inward[0]+(p[2]-socket[2])*inward[1];
    const part=street.parts[0],angle=street.yaw*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle),
      span=part.size[0]*street.size[0],width=part.size[2]*street.size[2],
      cx=part.position[0]*street.size[0],cz=part.position[2]*street.size[2],
      world=(x:number,z:number):V3=>[street.position[0]+x*c+z*s,0,street.position[2]-x*s+z*c],
      localX=(p:V3)=>(p[0]-street.position[0])*c-(p[2]-street.position[2])*s,
      original=(p:V3)=>street.position[1]+(part.position[1]+part.size[1]/2)*street.size[1]+
        (localX(p)-cx)/span*(part.rise??0)*street.size[1],
      footprint=[world(cx-span/2,cz-width/2),world(cx+span/2,cz-width/2),
        world(cx+span/2,cz+width/2),world(cx-span/2,cz+width/2)].map(xz),
      nearSign=Math.hypot(run.a[0]-socket[0],run.a[2]-socket[2])<Math.hypot(run.b[0]-socket[0],run.b[2]-socket[2])?-1:1,
      along=(p:V3)=>span/2+nearSign*(localX(p)-cx);
    let forceDepth=1.5,firstContact=span;
    const links=native.filter(o=>o.id.startsWith(config.links));
    if(links.length!==2)throw Error('Unexpected I-5 transition chunk count at '+config.street);
    for(const object of [...links,freeway])for(const tri of triangles(worldRows(object))){
      const overlap=clip(footprint,tri.map(xz));
      if(overlap.length<3)continue;
      const area=Math.abs(overlap.reduce((sum,p,i)=>sum+p[0]*overlap[(i+1)%overlap.length][1]-p[1]*overlap[(i+1)%overlap.length][0],0))/2;
      if(area<1e-7)continue;
      firstContact=Math.min(firstContact,...overlap.map(p=>along([p[0],0,p[1]])));
      if(links.includes(object))forceDepth=Math.max(forceDepth,...tri.map(depth));
    }
    const transitionChanges=[];
    for(const object of links){
      const rows=worldRows(object),changes:number[]=[];
      const fitted=rows.map(row=>row.map(p=>{
        const t=Math.max(0,Math.min(1,(depth(p)-forceDepth)/32)),weight=1-t*t*(3-2*t);
        const y=mix(p[1],target(p[0],p[2]),weight);changes.push(Math.abs(y-p[1]));
        return [p[0],y,p[2]] as V3;
      }) as [V3,V3]);
      replacements.set(object.id,repave(object,fitted));
      transitionChanges.push({objectId:object.id,maximumHeightChange:Math.max(...changes)});
    }
    // Every overlapping face uses the retained freeway plane. A short preceding
    // blend keeps the approach's far socket on its original street surface.
    const flat=Math.max(0,firstContact-.05),blend=Math.max(0,flat-18),
      stations=[...new Set([0,blend,flat,span].map(n=>Math.round(n*1e8)/1e8))].sort((a,b)=>a-b),
      height=(p:V3)=>{
        const distance=along(p),weight=distance>=flat?1:distance<=blend?0:(distance-blend)/(flat-blend);
        return mix(original(p),target(p[0],p[2]),weight);
      },
      xs=stations.map(t=>cx+nearSign*(t-span/2)).sort((a,b)=>a-b),
      rows=xs.map(x=>[-1,1].map(sign=>{const p=world(x,cz+sign*width/2);p[1]=height(p);return p}) as [V3,V3]),
      approach=repave(street,rows);
    replacements.set(street.id,approach);
    approaches.push({objectId:street.id,navStart:[run.a[0],height(run.a),run.a[2]],
      navEnd:[run.b[0],height(run.b),run.b[2]],width:run.width});
    corrections.push({streetId:street.id,retainedFreeway:freeway.id,firstContactMetres:firstContact,
      planeLandingMetres:span-flat,blendMetres:flat-blend,transitionPlaneDepth:forceDepth,
      transitionBlendMetres:32,transitions:transitionChanges,
      reason:'Replace incompatible sheared-box contact with a shared retained-freeway plane; preserve both external street sockets and all owner IDs.'});
  }
  return {base:base.map(o=>replacements.get(o.id)??o),objects:native.map(o=>replacements.get(o.id)??o),
    approaches,corrections};
}
