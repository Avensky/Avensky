import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {sweetwaterChannel} from '../src/worldBuilder/generation/southBayCoast.mjs';
import {riverRailReservation,applySouthBayRiverCrossings} from '../src/worldBuilder/generation/southBayRiverCrossings.mjs';

const map=new URL('../../avenlab-server/src/assets/blocks/binational_practice_colliders.json',import.meta.url);
const {authored_layout:layout}=JSON.parse(readFileSync(map,'utf8'));
const objects=layout.objects;
const cross=(a,b,p)=>(b[0]-a[0])*(p[2]-a[2])-(b[2]-a[2])*(p[0]-a[0]);
function fairways(points){
  return points.slice(1).map(([x,z],i)=>{
    const [ax,az]=points[i],length=Math.hypot(x-ax,z-az),dx=10*(z-az)/length,dz=-10*(x-ax)/length;
    return [[ax-dx,0,az-dz],[ax+dx,0,az+dz],[x+dx,0,z+dz],[x-dx,0,z-dz]];
  });
}
function clippedMinimum(subject,bounds){
  let poly=subject;const sign=Math.sign(cross(...bounds.slice(0,3)));
  for(let k=0;k<bounds.length&&poly.length;k++){
    const a=bounds[k],b=bounds[(k+1)%bounds.length],next=[];
    for(let i=0;i<poly.length;i++){
      const p=poly[i],q=poly[(i+1)%poly.length],dp=sign*cross(a,b,p),dq=sign*cross(a,b,q);
      if(dp>=0)next.push(p);
      if((dp>=0)!==(dq>=0))next.push(p.map((v,j)=>v+(q[j]-v)*dp/(dp-dq)));
    }
    poly=next;
  }
  return Math.min(...poly.map(p=>p[1]));
}
function* undersides(o){
  const c=Math.cos(o.yaw*Math.PI/180),s=Math.sin(o.yaw*Math.PI/180);
  const world=(x,y,z)=>[o.position[0]+x*c+z*s,o.position[1]+y,o.position[2]-x*s+z*c];
  if(o.terrain?.columns===2&&o.terrain.surface==='firm'){
    // Reserve a conservative 0.8 m below the authored driving surface.
    const pts=o.terrain.points.map(p=>world(p[0]*o.size[0],p[1]*o.size[1]-.8,p[2]*o.size[2]));
    for(let i=0;i+3<pts.length;i+=2){yield [pts[i],pts[i+1],pts[i+2]];yield [pts[i+1],pts[i+3],pts[i+2]];}
  }
  for(const p of o.parts){
    if(!o.solid||p.solid===false)continue;
    yield [[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]].map(([x,z])=>world(
      (p.position[0]+x*p.size[0])*o.size[0],(p.position[1]-p.size[1]/2+x*(p.rise||0))*o.size[1],
      (p.position[2]+z*p.size[2])*o.size[2]));
  }
}
test('five metres of boat air draft across the full twenty-metre fairway',t=>{
  const water=fairways(sweetwaterChannel);
  const hits=new Map(),observed=new Set();
  for(const o of objects){
    if(!o.id.startsWith('south-bay-'))continue;
    const road=/^south-bay-(?:i5-|i805-|sr54-|sr125-|street-\d|e-street-|ramp-|surface-|seam-)/.test(o.id);
    if(!(road&&o.terrain?.surface==='firm'&&o.terrain.traffic || o.piece==='bridge-support' || o.id.startsWith('south-bay-river-')))continue;
    for(const face of undersides(o)){
      const gap=Math.min(...water.map(segment=>clippedMinimum(face,segment)));
      if(!Number.isFinite(gap))continue;
      hits.set(o.id,Math.min(hits.get(o.id)??Infinity,gap));
      if(o.name==='I-5 northbound'||o.name==='I-5 southbound'||o.name==='I-5 northbound → SR-54 eastbound')observed.add(o.name);
    }
  }
  for(const name of ['I-5 northbound','I-5 southbound'])assert.ok(observed.has(name),name+' no longer crosses the water');
  // Eastbound now runs on the south bank, so the northbound ramp must
  // reach it without doubling back across the fairway.
  assert.ok(!observed.has('I-5 northbound → SR-54 eastbound'));
  for(const prefix of ['south-bay-river-trolley-','south-bay-river-retired-bridge','south-bay-river-cap-'])
    assert.ok([...hits.keys()].some(id=>id.startsWith(prefix)),prefix+' no longer crosses the water');
  let least=Infinity;for(const [id,gap] of hits){assert.ok(gap>=5,id+' intrudes on boat fairway at '+gap+' m');least=Math.min(least,gap);}
  t.diagnostic('Minimum across '+hits.size+' pavement/bridge owners: '+least.toFixed(2)+' m');
});
test('river structures are single-owned and rail elevation is shared with the editor',()=>{
  assert.equal(applySouthBayRiverCrossings(layout),layout);
  assert.equal(new Set(objects.map(o=>o.id)).size,objects.length);
  assert.ok(objects.find(o=>o.id==='south-bay-river-retired-bridge')?.solid);
  assert.ok(objects.find(o=>o.id==='south-bay-river-rock-art')?.parts.length>12);
  assert.deepEqual(riverRailReservation[0],[630,2,1420]);
  const spans=objects.filter(o=>o.piece==='trolley-track'&&o.id.startsWith('south-bay-river-'));
  assert.ok(spans.length>10);
  for(const span of spans)assert.equal(span.parts.filter(p=>p.color==='#aeb3b3').length,4);
});

test('every portal column and crosshead leaves the vehicle envelope open',()=>{
  const filter=o=>o.terrain?.traffic && o.terrain.surface==='firm' && o.terrain.columns===2;
  const decks=objects.filter(filter).flatMap(o=>[...undersides(o)].map(tri=>({
    tri:tri.map(([x,y,z])=>[x,y+.8,z]),clearance:4.6})));
  const trackRows=riverRailReservation.map(([x,y,z],i,all)=>{
    const a=all[Math.max(0,i-1)],b=all[Math.min(all.length-1,i+1)];
    const dx=b[0]-a[0],dz=b[2]-a[2],len=Math.hypot(dx,dz);
    return [-5,5].map(f=>[x+f*dz/len,y,z-f*dx/len]);});
  for(let i=1;i<trackRows.length;i++){
    const [a,b]=trackRows[i-1],[c,d]=trackRows[i];decks.push({tri:[a,c,b],clearance:6},{tri:[b,d,c],clearance:6});
  }
  const members=objects.filter(o=>/^south-bay-river-(?:cap-|pier-)/.test(o.id));
  // The two riverbank freeways no longer need piers in the navigation channel.
  // Check every remaining crosshead and insist on its own matching support.
  const caps=members.filter(o=>o.id.startsWith('south-bay-river-cap-'));
  assert.ok(caps.length>=2);
  for(const cap of caps)assert.ok(members.some(o=>o.id.startsWith(cap.id.replace('-cap-','-pier-')+'-')),cap.id);
  assert.equal(objects.filter(o=>o.id.startsWith('south-bay-river-i5-bent-')).length,4);
  for(const o of members){
    const [bounds]=undersides(o),xs=bounds.map(p=>p[0]),zs=bounds.map(p=>p[2]);
    const west=Math.min(...xs),east=Math.max(...xs),north=Math.min(...zs),south=Math.max(...zs);
    for(const {tri,clearance} of decks){
      if(tri.every(p=>p[0]<west)||tri.every(p=>p[0]>east)||tri.every(p=>p[2]<north)||tri.every(p=>p[2]>south))continue;
      const low=clippedMinimum(tri,bounds);if(!Number.isFinite(low))continue;
      const high=-clippedMinimum(tri.map(([x,y,z])=>[x,-y,z]),bounds);
      assert.ok(o.position[1]+o.size[1]<=low+.035||o.position[1]>=high+clearance,
        o.id+' intersects the traffic envelope');
    }
  }
});
