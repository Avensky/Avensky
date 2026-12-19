import {terrainPatch} from '../document/terrainGrid.ts';
import {strandPathLayout} from './strandPathLayout.mjs';

// Preserve corresponding rows across the pavement, bikeway and shoulders.
// Distance is measured separately along each edge to allow for corner miters.
function keepRows(rows,pins){
 const keep=new Set(pins);
 function visit(a,b){
  if(b<=a+1)return;
  let worst=1,index=-1;
  for(let k=0;k<rows[a].length;k++){
   const p=rows[a][k],v=rows[b][k].map((x,i)=>x-p[i]);
   const len=v[0]**2+v[2]**2;
   if(len<1e-8||len>320**2){index=(a+b)>>1;break}
   for(let j=a+1;j<b;j++){
    const [x,y,z]=rows[j][k].map((x,i)=>x-p[i]);
    const t=Math.max(0,Math.min(1,(x*v[0]+z*v[2])/len));
    const err=Math.max(Math.hypot(x-t*v[0],z-t*v[2])/.145,Math.abs(y-t*v[1])/.015);
    if(err>worst){worst=err;index=j}
   }
  }
  if(index>0){keep.add(index);visit(a,index);visit(index,b)}
 }
 const sorted=[...keep].sort((a,b)=>a-b);
 for(let i=1;i<sorted.length;i++)visit(sorted[i-1],sorted[i]);
 return [...keep].sort((a,b)=>a-b);
}

export function compactPath(data){
 const layout=strandPathLayout(data),objects=[];
 const sections=new Map();
 for(const o of layout.objects){
  const t=o.terrain;
  const rows=t.points.map(p=>p.map((v,k)=>v*o.size[k]+o.position[k]));
  const a=sections.get(o.name)??[];
  if(o.solid){
   if(!a.length||Math.hypot(...a.at(-1)[0].map((x,k)=>x-rows[0][k]))>.001)a.push(rows.slice(0,2));
   for(let j=2;j<rows.length;j+=2)a.push(rows.slice(j,j+2));
   sections.set(o.name,a);
  }
 }
 function push(name,rows,mode='drive',color='#455359'){
  let start=0;
  while(start<rows.length-1){
   let stop=start+1;
   while(stop+1<rows.length&&stop-start<78&&Math.hypot(...rows[stop+1][0].map((x,k)=>x-rows[start][0][k]))<470)stop++;
   const o=terrainPatch('strand-budget-'+objects.length,name,rows.slice(start,stop+1),color,
     mode==='wall'?'tunnel-lining':'terrain-grid',mode==='bank'?'sand':'firm');
   if(mode==='drive')o.terrain.traffic='two-way';
   objects.push(o);start=stop;
  }
 }
 const {link}=data;
 const highway='Silver Strand · highway',bike='Silver Strand · bike path';
 const h=sections.get(highway),b=sections.get(bike),j=link.index;
 const keep=keepRows(h.map((r,i)=>[...r,...b[i]]),[0,j-2,j-1,j,j+1,j+2,h.length-1]);
 push(highway,keep.map(i=>h[i]));
 push(bike,keep.map(i=>b[i]),'cycle','#467568');
 const buffer=keep.map(i=>[-.015,1.015].map(t=>h[i][1].map((x,k)=>x+t*(b[i][0][k]-x))));
 const k=keep.indexOf(j);
 push('Path buffer',buffer.slice(0,k-1),'bank','#b5ac7a');
 push('Bicycle crossing',buffer.slice(k-2,k+3),'cycle');
 push('Path buffer',buffer.slice(k+2),'bank','#b5ac7a');
 const tunnel='Bay Link · two-way tunnel',floor=sections.get(tunnel);
 const [lo,hi]=link.covered;
 const indices=keepRows(floor,[0,1,lo,hi,floor.length-9,floor.length-1]);
 push(tunnel,indices.map(i=>floor[i]),'drive','#344657');
 for(const side of [0,1]){
  for(const [a,z,closed] of [[0,lo,false],[lo,hi,true],[hi,floor.length-1,false]]){
   const rows=indices.filter(i=>i>=a&&i<=z).map(i=>{
    const [x,y,z]=floor[i][side];
    const top=closed?y+5.2:Math.max(y+.7,i<=lo?1.5:Math.max(1.6,link.height.at(-1)+.65-(floor.length-1-i)*.085));
    return [[x,y,z],[x,top,z]];
   });
   push('Bay Link · wall',rows,'wall','#6f8c9f');
  }
 }
 push('Bay Link · ceiling',indices.filter(i=>i>=lo&&i<=hi).map(i=>floor[i].map(([x,y,z])=>[x,y+5.2,z])),'wall','#25384a');
 for(const o of layout.objects){
  if(o.name==='Imperial Beach · apron'||o.name==='Horton · landing'||(o.name==='Tunnel edge'&&o.size[1]<.021&&Math.max(o.size[0],o.size[2])<10&&o.position[1]<-22)){
   objects.push({...o,id:'strand-budget-'+objects.length});
  }
 }
 return {...layout,objects};
}

// Regional crossing grades only. The isolated time trial stays unchanged.
export function regionalProfile(data){
 const result=structuredClone(data);
 const {road,link}=result;
 const ease=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t)};
 let s=0;
 for(let i=0;i<road.length;i++){
  const p=road[i],q=road[i-1];
  if(i)s+=Math.hypot(p[0]-q[0],p[2]-q[2]);
  p[1]+=(6.7-p[1])*(1-ease((s-90)/180));
  p[1]+=(2.43-p[1])*ease((i-478)/24);
 }
 // Recompute the entrance descent with eased vertical curves through the
 // unused tangent before the second drop. Match both existing flat ends.
 const y0=road[link.index][1],run=205,e=20;
 link.height=link.height.map((y,i)=>{
  const t=link.station[i];
  if(t>=run)return y;
  const f=t<e?t*t/(2*e):t>run-e?run-e-(run-t)**2/(2*e):t-e/2;
  return y0-(y0+12.5)*f/(run-e);
 });
 return result;
}
