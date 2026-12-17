// Isolated native World Builder review; never registered as a replacement
// for the installed binational map. Road and terrain source are shared.
import {terrainPatch,validateTerrain} from '../document/terrainGrid.ts';
import {buildSweetwaterReferencePlan,buildSweetwaterSupportPass} from './sweetwaterReferencePlan.mjs';
import {applyRoadEarthworkGrid} from './roadEarthworkProfiles.mjs';
export const reviewMapId='sweetwater_reference_review';
const axis=(a,b,step,extras)=>[...new Set([...Array.from({length:Math.ceil((b-a)/step)+1},(_,i)=>Math.min(b,a+i*step)),...extras.filter(v=>a<=v&&v<=b)])].sort((a,b)=>a-b);
const pt=(r,d,dy=0)=>[r[0]+r[3]*d,r[1]+dy,r[2]+r[4]*d];
const box=(id,name,p,size,yaw,color,solid=true)=>({id,name,piece:'bridge-support',position:p,size,yaw,color,solid,locked:false,parts:[{shape:'box',position:[0,.5,0],size:[1,1,1],solid}]});
function splitRows(rows,n=88){const result=[];for(let i=0;i<rows.length-1;i+=n-1)result.push(rows.slice(i,i+n));return result}
function stations(road){
 // Keep all ends, the classified transitions and at most 3.5 m between
 // retained rows for vehicle-scale pavement and guide continuity.
 const boundaries=new Set(road.structure.flatMap(s=>[s.from,s.to]));
 let last=-Infinity;
 return road.rows.filter((p,i)=>{if(!i||i===road.rows.length-1||boundaries.has(p[5])||p[5]-last>=2.5){last=p[5];return true}return false});
}
function chunksGrid(x,z,h,objects){
 // The editor limits a patch to 64 columns and 512m dimension. Small
 // overlapping chunk boundaries share exact source vertices.
 for(let j=0;j<z.length-1;j+=24)for(let i=0;i<x.length-1;i+=24){
  const rows=z.slice(j,j+25).map((zz,jj)=>x.slice(i,i+25).map((xx,ii)=>[xx,h[(j+jj)*x.length+i+ii],zz]));
  objects.push(terrainPatch('swr-land-'+i+'-'+j,'Sweetwater terrain · review',rows,'#a9a889','terrain-grid','grass'));
 }
}
function interpolateGround(x,z,h,px,pz){
 const i=Math.max(0,Math.min(x.length-2,x.findIndex(v=>v>px)-1)),j=Math.max(0,Math.min(z.length-2,z.findIndex(v=>v>pz)-1));
 const u=Math.max(0,Math.min(1,(px-x[i])/(x[i+1]-x[i]))),v=Math.max(0,Math.min(1,(pz-z[j])/(z[j+1]-z[j]))),a=j*x.length+i;
 return u+v<=1?h[a]*(1-u-v)+h[a+1]*u+h[a+x.length]*v:h[a+x.length+1]*(u+v-1)+h[a+1]*(1-v)+h[a+x.length]*(1-u);
}
// A coarse editor grid can interpolate above narrow clearances. Conform
// actual triangle planes at the sampled full paved envelope before export.
// Lower only vertices of overlapping triangles, never raise them.
function conformCoarseTerrain(x,z,h,base,plan){
 let corrections=0,maxLower=0;
 const ix=(a,v)=>Math.max(0,Math.min(a.length-2,a.findIndex(q=>q>v)-1));
 const cap=(xx,zz,y)=>{
  if(xx<x[0]||xx>x.at(-1)||zz<z[0]||zz>z.at(-1))return;
  const i=ix(x,xx),j=ix(z,zz),u=(xx-x[i])/(x[i+1]-x[i]),v=(zz-z[j])/(z[j+1]-z[j]),a=j*x.length+i;
  const [ids,w]=u+v<=1?[[a,a+1,a+x.length],[1-u-v,u,v]]:[[a+x.length+1,a+1,a+x.length],[u+v-1,1-v,1-u]];
  const current=ids.reduce((s,k,l)=>s+h[k]*w[l],0),diff=current-y;
  if(diff<=1e-6)return;
  // Lower high fill only; when all three are already low, the weighted
  // adjustment can still restore a clearance inside the triangle.
  const floor=ids.reduce((s,k,l)=>s+Math.min(base[k],y-.02)*w[l],0);
  const t=Math.min(1,(diff+.008)/Math.max(1e-9,current-floor));
  for(const k of ids){const target=Math.min(base[k],y-.02),old=h[k];h[k]=Math.min(old,old+(target-old)*t);maxLower=Math.max(maxLower,old-h[k])}
  corrections++;
 };
 for(const r of plan.roads)for(const p of r.rows){
  const n=Math.ceil((p[6]+p[7])/.9);
  for(let j=0;j<=n;j++){const [xx,,zz]=pt(p,-p[6]+(p[6]+p[7])*j/n);cap(xx,zz,p[1]-.14)}
 }
 for(const zz of plan.bike.z)for(let xx=x[0];xx<=x.at(-1);xx+=1)for(const d of [-1.85,0,1.85])cap(xx,zz+d,.84);
 return {corrections,maxLower};
}
export function buildSweetwaterPlayableReview(){
 const plan=buildSweetwaterReferencePlan(),pass=buildSweetwaterSupportPass(plan),objects=[],sectionIds=new Map();
 const x=axis(-110,550,12,[...[-65,133].flatMap(v=>[v-9,v-3.2,v,v+3.2,v+9]),-82]);
 const z=axis(-366,520,12,[-32,48,...plan.bike.z.flatMap(v=>[v-8.7,v-3.2,v-1.85,v,v+1.85,v+3.2,v+8.7])]);
 const base=z.flatMap(zz=>x.map(xx=>Math.abs(zz-8)<40?-4.5:xx<-82?-.15:.75));
 const heights=applyRoadEarthworkGrid({x,z,base},plan.roads,pass);
 const terrainFit=conformCoarseTerrain(x,z,heights,base,plan);
 chunksGrid(x,z,heights,objects);
 const ground=(xx,zz)=>interpolateGround(x,z,heights,xx,zz);
 for(let xx=-110;xx<550;xx+=220){
  const end=Math.min(550,xx+220);
  objects.push({...box('swr-water-'+xx,'Sweetwater water surface',[(xx+end)/2,-.10,8],[end-xx,.1,80],0,'#427784',false),piece:'river-structure'});
 }
 for(const r of plan.roads){
  const ids=[];
  for(const [i,rows] of splitRows(stations(r)).entries()){
   const id='swr-road-'+r.id+'-'+i;ids.push(id);
   const section=rows.map(p=>[pt(p,-p[6]),pt(p,p[7])]);
   const item=terrainPatch(id,r.name,section,'#69716f','terrain-grid','firm');
   // Keep double-precision common edge coordinates. Rounding the
   // normalized vertices independently on each patch can open tiny seams.
   item.terrain.points=section.flat().map(p=>p.map((v,j)=>(v-item.position[j])/item.size[j]));
   item.terrain.traffic='one-way';objects.push(item);
  }
  sectionIds.set(r.id,ids);
 }
 for(const [j,bank] of plan.bike.z.entries()){
  const sections=splitRows(axis(-110,550,4,[]).map(xx=>[[xx,plan.bike.elevation,bank-1.85],[xx,plan.bike.elevation,bank+1.85]]));
  for(const [i,rows] of sections.entries()){
   const o=terrainPatch('swr-bike-'+j+'-'+i,'Riverbank bicycle trail',rows,'#45996b','terrain-grid','firm');
   objects.push(o);
  }
 }
 // Low bay approaches; no bridge connecting them across open water.
 for(const [j,[lo,hi]] of [[-366,-40],[56,520]].entries()){
  for(const [i,rows] of splitRows(axis(lo,hi,4,[]).map(zz=>[[-66.85,1.1,zz],[-63.15,1.1,zz]])).entries())
   objects.push(terrainPatch('swr-bay-bike-'+j+'-'+i,'Bay bicycle trail',rows,'#45996b','terrain-grid','firm'));
 }
 // Existing design rail axis in the isolated review frame. Rail deck is
 // not the installed Blue Line alignment and has no timetable/vehicle.
 const railY=z=>{let t=Math.max(0,Math.min(1,(92-Math.abs(z-8))/40));return 1.55+3.55*t*t*t*(10+t*(-15+6*t))};
 for(const [i,rows] of splitRows(axis(-366,520,4,[-32,48,-40,56]).map(zz=>[[129.5,railY(zz),zz],[136.5,railY(zz),zz]])).entries())
  objects.push(terrainPatch('swr-rail-'+i,'Railway deck · review',rows,'#8d9087','terrain-grid','firm'));
 for(const [i,a] of pass.abutments.entries()){
  const [xx,,zz]=a.position,[nx,nz]=a.normal;
  const p=[xx+nx*(a.right-a.left)/2+a.fillDirection*nz*a.depth/2,a.bottom,zz+nz*(a.right-a.left)/2-a.fillDirection*nx*a.depth/2];
  objects.push(box('swr-abutment-'+i,'Bridge end retaining wall',p,[a.left+a.right,a.top-a.bottom,a.depth],Math.atan2(-nz,nx)*180/Math.PI,'#cec8ba'));
 }
 // Piers only for open spans and only outside the low bike/rail reservations
 // or an underlying roadway. Candidate foundations require native checking.
 for(const span of pass.openSpans){
  const n=Math.max(1,Math.floor((span.range.to-span.range.from)/25));
  for(let k=0;k<n;k++){
   const s=span.range.from+(k+.5)*(span.range.to-span.range.from)/n;
   const p=span.rows.reduce((a,b)=>Math.abs(b[5]-s)<Math.abs(a[5]-s)?b:a),[xx,y,zz]=p;
   if(Math.min(...plan.bike.z.map(z=>Math.abs(zz-z)))<7||Math.abs(xx+65)<5||Math.abs(xx-133)<9)continue;
   if(plan.roads.some(r=>r.id!==span.roadId&&r.rows.some(q=>q[1]<y-.5&&Math.hypot(q[0]-xx,q[2]-zz)<Math.max(q[6],q[7])+2.5)))continue;
   const bottom=ground(xx,zz)-.25,top=y-.75;if(top-bottom<1)continue;
   objects.push(box('swr-pier-'+span.roadId+'-'+k,'Bridge pier',[xx,bottom,zz],[2.2,top-bottom,3.2],Math.atan2(-p[4],p[3])*180/Math.PI,'#aaa99b'));
  }
 }
 // Protect outside shoulders of open spans. Sloped boxes use local X
 // as the along-deck axis and retain the pitch of every sampled section.
 for(const span of pass.openSpans)for(const sign of [-1,1]){
  const rows=span.rows.filter((p,i)=>i===0||i===span.rows.length-1||i%5===0);
  for(let i=1;i<rows.length;i++){
   const a=pt(rows[i-1],sign*rows[i-1][sign<0?6:7]),b=pt(rows[i],sign*rows[i][sign<0?6:7]);
   const len=Math.hypot(b[0]-a[0],b[2]-a[2]);if(len<.05)continue;
   const mid=a.map((v,j)=>(v+b[j])/2),yaw=Math.atan2(a[2]-b[2],b[0]-a[0])*180/Math.PI;
   objects.push({id:'swr-guard-'+span.roadId+'-'+sign+'-'+i,name:'Bridge shoulder parapet',piece:'bridge-support',
    position:mid,size:[len,.75,.24],yaw,color:'#bfc1b8',locked:false,solid:true,parts:[{shape:'box',position:[0,.5,0],size:[1,1,1],rise:(b[1]-a[1])/.75,solid:true}]});
  }
 }
 const spawns=plan.roads.filter(r=>r.id.startsWith('ramp-')||r.id.startsWith('i5-')).map((r,i)=>{
  const p=r.rows[Math.min(r.rows.length-2,12)],q=r.rows[Math.min(r.rows.length-1,13)];
  return {id:'spawn-swr-'+i,team:i%2?'blue':'red',position:[p[0],p[1]+.16,p[2]],yaw:Math.atan2(q[0]-p[0],q[2]-p[2])*180/Math.PI};
 });
 const layout={format:'avenlab-world-layout',version:1,map_id:reviewMapId,title:'Sweetwater isolated driving review',base:'replace',ground:false,repeat:false,objects,spawns};
 const shapes=objects.reduce((n,o)=>n+(o.terrain?validateTerrain(o.terrain):o.parts.length),0);
 if(shapes>20480)throw Error('Review exceeds native shape budget: '+shapes);
 return {layout,plan,pass,sectionIds,ground,receipt:{shapes,objects:objects.length,spawns:spawns.length,renderSource:'native layout only',regionalInstalled:false,terrainFit}};
}
