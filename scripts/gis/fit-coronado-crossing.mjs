// Build a private geometry candidate. No write to installed assets or saves.
import {terrainPatch,validateTerrain} from '../../frontend/src/worldBuilder/document/terrainGrid.ts';
import {excavationRun} from '../../frontend/src/worldBuilder/generation/excavationProfile.ts';
import {parseLayout,layoutShapeCount} from '../../frontend/src/worldBuilder/document/layoutDocument.ts';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';

const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const delta=(a,b)=>a.map((v,i)=>v-b[i]);
const length=a=>Math.hypot(...a);
const unit=a=>a.map(v=>v/length(a));
const normal=([x,z])=>[z,-x];
const shift=(p,n,k)=>p.map((v,i)=>v+k*n[i]);
const point=([x,z],y)=>[x,y,z];
const xz=([x,,z])=>[x,z];
const midpoint=([a,b])=>mix(a,b,.5);
const smooth=t=>t*t*(3-2*t);
// Solve the surface on the exact triangular diagonal used by both clients.
function heightAt(o,x,z){
 const pts=o.terrain.points.map(p=>world(o,p));
 for(let i=0;i<pts.length-2;i+=2){
  for(const [a,b,c] of [[pts[i],pts[i+2],pts[i+1]],[pts[i+1],pts[i+2],pts[i+3]]]){
   const u=delta(b,a),v=delta(c,a),det=u[0]*v[2]-u[2]*v[0];
   const m=((x-a[0])*v[2]-(z-a[2])*v[0])/det;
   const n=((z-a[2])*u[0]-(x-a[0])*u[2])/det;
   if(m>=-1e-6&&n>=-1e-6&&m+n<=1.000001)return a[1]+m*u[1]+n*v[1];
  }
 }
}
const world=(o,p)=>p.map((v,i)=>o.position[i]+o.size[i]*v);
const row=(o,i)=>o.terrain.points.slice(i*2,i*2+2).map(p=>world(o,p));
const cubic=(a,b,c,d,t)=>mix(mix(mix(a,b,t),mix(b,c,t),t),mix(mix(b,c,t),mix(c,d,t),t),t);
function stations(path){
 const s=[0];
 for(let i=1;i<path.length;i++)s.push(s.at(-1)+length(delta(path[i],path[i-1])));
 return s;
}
function taper(t){ // constant grade with eased end slopes
 const k=.105;
 return t<k?t*t/(2*k*(1-k)):t>1-k?1-taper(1-t):(t-k/2)/(1-k);
}
function approach(a,b,c,d,y0,y1,w0,w1,count){
 const path=Array.from({length:count+1},(_,i)=>cubic(a,b,c,d,i/count));
 const s=stations(path);
 return path.map((p,i)=>{
  const t=s[i]/s.at(-1),u=i/count;
  const n=normal(unit(mix(mix(delta(b,a),delta(c,b),u),mix(delta(c,b),delta(d,c),u),u)));
  return [1,-1].map(side=>point(shift(p,n,side*(w0+(w1-w0)*smooth(t))/2),y0+(y1-y0)*taper(t)));
 });
}
export function surface(coast,[x,z]){
 const tile=coast.tiles.find(({bounds:[a,b,c,d]})=>x>=a&&x<c&&z>=b&&z<d);
 assert(tile,'outside coast');
 if(tile.uniformSurface)return tile.uniformSurface;
 const band=tile.bands.find(b=>z>=b.z0&&z<b.z1);
 const t=(z-band.z0)/(band.z1-band.z0);
 return band.spans.find(([a,b,c,d])=>x>=a+t*(c-a)&&x<b+t*(d-b))?.[4];
}
// Bound both road edges against the unsimplified ribbon, including height.
function compact(rows,horizontal=.04,vertical=.012){
 const keep=[rows[0]];
 function visit(lo,hi){
  let worst=1,index;
  const a=midpoint(rows[lo]),b=midpoint(rows[hi]),dir=delta(xz(b),xz(a));
  for(let j=lo+1;j<hi;j++){
   const v=delta(xz(midpoint(rows[j])),xz(a));
   const t=(v[0]*dir[0]+v[1]*dir[1])/(dir[0]**2+dir[1]**2);
   for(let k=0;k<2;k++){
    const err=delta(rows[j][k],mix(rows[lo][k],rows[hi][k],t));
    const score=Math.max(length(xz(err))/horizontal,Math.abs(err[1])/vertical);
    if(score>worst){worst=score;index=j}
   }
  }
  if(index){visit(lo,index);visit(index,hi)}else keep.push(rows[hi]);
 }
 visit(0,rows.length-1);return keep;
}
export function fit(input,plan,coast){
 assert.equal(input.map_id,'binational_practice');
 assert.equal(plan.activation,'inactive');
 assert.equal(coast.kind,'coastal-sector-bands');
 assert.deepEqual(coast.frame,plan.frame);
 assert.equal(plan.frame.horizontalScale,.125);
 assert.equal(plan.widthM,19);
 assert.equal(plan.lanes.length,5);
 const layout=structuredClone(input.authored_layout);
 const byId=new Map(layout.objects.map(o=>[o.id,o]));
 assert.equal(byId.size,layout.objects.length);
 const old=id=>{const o=byId.get(id);assert(o&&!o.locked,'missing or locked '+id);return o};
 const replacements=new Map();
 const emit=(id,rows,traffic,rail=false)=>{
  const o=terrainPatch(id,byId.get(id)?.name??'Coronado approach',rows,rail?'#648399':'#474c4d','terrain-grid','firm');
  if(traffic)o.terrain.traffic=traffic;
  validateTerrain(o.terrain);
  if(byId.has(id))old(id);
  assert(!replacements.has(id));replacements.set(id,o);
 };
 const centers=plan.centerlineXZ,s=stations(centers),L=s.at(-1);
 assert(Math.abs(L-plan.metrics.sharedPlanLengthM)<1e-5);
 assert.equal(centers.length,plan.deckRowsXZ.length);
 const start=centers[0],end=centers.at(-1);
 const island=midpoint(row(old('bay-park-0'),0));
 const road=excavationRun(old('bin-barrio-approach-1'));
 const forward=unit(delta(centers[1],start)),east=unit(delta(end,centers.at(-2)));
 const side=normal(east);
 const westY=4.55,eastY=10.95,crest=16.1;
 const profile=t=>t<.54?westY+(crest-westY)*taper(t/.54):eastY+(crest-eastY)*taper((1-t)/.46);
 const deck=plan.deckRowsXZ.map((r,i)=>{
  assert(length(delta(midpoint(r),centers[i]))<1e-5);
  assert(r.flat().every(Number.isFinite));
  assert(length(delta(...r))>=18.999);
  return r.map(p=>point(p,profile(s[i]/L)));
 });
 const split=s.findIndex(v=>v>=L/2);
 for(const [part,rows] of [[1,deck.slice(0,split+1)],[0,deck.slice(split)]]){
  emit('bay-bridge-'+part,compact(rows,.06,.017),'two-way');
  for(const sign of [-1,1]){
   const rail=rows.map(r=>{
    const a=r[sign===1?0:1],b=midpoint(r);
    return [shift(a,[0,1,0],-.35),shift(shift(a,unit(delta(b,a)),.18),[0,1,0],1.04)];
   });
   emit('bay-bridge-parapet-'+sign+'-'+part,compact(rail,.12,.045),undefined,true);
  }
 }
 const west=approach(xz(island),shift(xz(island),[1,0],26),shift(start,forward,-26),start,island[1],westY,9,19,22);
 west[0]=row(old('bay-park-0'),0);
 west[west.length-1]=deck[0];
 emit('coronado-village-apron',compact(west,.08,.02),'two-way');
 // The local road meets the island-bound edge of a level landing at a right angle.
 const corner=xz(deck.at(-1)[0]),mouth=shift(corner,east,4.5);
 const direction=unit(delta(xz(road.b),xz(road.a)));
 const barrio=approach(xz(road.b),shift(xz(road.b),direction,32),shift(mouth,side,30),mouth,road.b[1],eastY,9,9,32);
 const cap=[deck.at(-1),deck.at(-1).map(p=>point(shift(xz(p),east,9),eastY))];
 barrio[barrio.length-1]=[cap[1][0],cap[0][0]];
 for(let i=0;i<4;i++)emit('bin-barrio-approach-'+(i+2),compact(barrio.slice(i*8,i*8+9),.08,.02),'two-way');
 emit('bay-logan-landing',cap,'apron');
 // Reuse the deck parapet section and leave the road mouths clear.
 function guard(id,rows,k){
  const rail=rows.map(r=>{
   const a=r[k],b=midpoint(r);
   return [shift(a,[0,1,0],-.35),shift(shift(a,unit(delta(b,a)),.18),[0,1,0],1.04)];
  });
  emit('bay-guard-'+id,compact(rail,.13,.08),undefined,true);
 }
 for(const k of [0,1]){
  guard('barrio-'+k,barrio,k);
  guard('island-'+k,west,k);
 }
 guard('landing-end',cap,1);
 guard('landing-side',[[cap[0][0],cap[1][0]],[cap[0][1],cap[1][1]]],1);
 const piers=layout.objects.filter(o=>/^bay-pier-\d+$/.test(o.id)).sort((a,b)=>parseInt(b.id.slice(9))-parseInt(a.id.slice(9)));
 // Keep the center shipping opening and trolley corridor clear.
 const fractions=[.055,.14,.23,.32,.41,.61,.69,.76,.82];
 assert.equal(piers.length,fractions.length);
 piers.forEach((o,i)=>{
  const j=s.findIndex(v=>v>=L*fractions[i]),[x,y,z]=midpoint(deck[j]);
  const pier=structuredClone(old(o.id));
  pier.position=[x,o.position[1],z];const top=heightAt(replacements.get('bay-bridge-0'),x,z)??heightAt(replacements.get('bay-bridge-1'),x,z);
  assert(Number.isFinite(top)&&Math.abs(top-y)<.05);
  pier.size[1]=top-o.position[1];
  replacements.set(o.id,pier);
 });
 const chain=[...west.slice(0,-1),...deck],runs=[chain,barrio];
 let maxGrade=0;
 for(const rows of runs)for(let i=1;i<rows.length;i++){
  const a=rows[i-1],b=rows[i];
  for(const k of [0,1]){
   const d=delta(b[k],a[k]);
   maxGrade=Math.max(maxGrade,Math.abs(d[1])/length(xz(d)));
   const cross=delta(b[k],a[k]), across=delta((k?b:a)[1],(k?b:a)[0]);
   assert(cross[0]*across[2]-cross[2]*across[0]>0,'inverted road triangle '+i);
  }
 }
 assert(maxGrade<=.10);
 const classes=deck.map(r=>surface(coast,xz(midpoint(r))));
 assert(classes.includes('water')&&classes[0]==='land'&&classes.at(-1)==='land','shoreline mismatch');
 const lanes=plan.lanes.map(l=>({...l,points:l.pointsXZ.map((p,i)=>point(p,profile(s[l.direction==='NB'?i:s.length-1-i]/L)))}));
 // Provide explicit 3-D route guides for the local connection in both
 // directions. Keep freeway routing separate until its branches are fitted.
 const routes=lanes.map(lane=>{
  const nb=lane.direction==='NB',f=nb?.23:.77;
  const entry=barrio.map(r=>mix(...r,f));
  const near=lane.points.at(nb?-1:0);
  const pivot=shift(near,[east[0],0,east[1]],9*(1-f));
  const arc=Array.from({length:17},(_,i)=>{
   const t=i/16;return mix(mix(entry.at(-1),pivot,t),mix(pivot,near,t),t);
  });
  const outer=lane.points.at(nb?0:-1);
  const k=length(delta(outer,deck[0][0]))/length(delta(...deck[0]));
  const park=west.map((r,i)=>mix(...r,(nb?.75:.25)+(k-(nb?.75:.25))*smooth(i/(west.length-1))));
  const points=nb?[...park.slice(0,-1),...lane.points,...arc.reverse().slice(1),...entry.reverse().slice(1)]
                 :[...entry,...arc.slice(1),...lane.points.slice(1),...park.reverse().slice(1)];
  return {id:lane.id,direction:lane.direction,points};
 });
 const count=o=>o.terrain?2*(o.terrain.columns-1)*(o.terrain.points.length/o.terrain.columns-1):o.parts.length;
 let shapeDelta=0;
 for(const [id,o] of replacements)shapeDelta+=count(o)-(byId.has(id)?count(byId.get(id)):0);
 layout.objects=layout.objects.map(o=>replacements.get(o.id)??o).concat([...replacements.values()].filter(o=>!byId.has(o.id)));
 parseLayout(layout);
 const shapes=layoutShapeCount(layout.objects)+3;
 assert(shapes<=30720);
 return {activation:'inactive',authored_layout:layout,changed:[...replacements.keys()],lanes,routes,
  checks:{shapes,maxGrade,shapeDelta,waterRows:classes.filter(v=>v==='water').length,deckLength:L},
  paths:{west,deck,barrio,cap},holds:['navigation and ramp integration','full terrain migration','foundation depths and design elevations','native multiplayer driving']};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const [map,bridge,coast,output]=process.argv.slice(2);
 const data=[map,bridge,coast].map(p=>readFileSync(p));
 const [world,plan,bands]=data.map(b=>JSON.parse(b));
 const blob=createHash('sha1').update('blob '+data[0].length+'\0').update(data[0]).digest('hex');
 assert.equal(blob,plan.oldCompiledMapGitBlobSHA);
 assert.equal(blob,'abe8db4a346bf45e5b47aed60a2024f8ae227f08','Recheck sockets on a changed shared draft');
 assert.equal(bands.frameRevision,'8936913b77ce71f693213561c2d261402719a2d1');
 assert.equal(bands.activation,'inactive');
 assert.deepEqual(plan.bridgeOwnerIds,['bay-bridge-0','bay-bridge-1']);
 const result=fit(world,plan,bands);
 result.sourceHashes=data.map(b=>createHash('sha256').update(b).digest('hex'));
 assert(relative(fileURLToPath(new URL('../../',import.meta.url)),resolve(output)).startsWith('../'));
 writeFileSync(output,JSON.stringify(result),{flag:'wx'});
 console.log(result.checks);
}
