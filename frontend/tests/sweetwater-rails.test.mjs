import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {freewaySurfaceParts} from '../src/worldBuilder/generation/freewayPaint.ts';
import {sweetwaterRails} from '../src/worldBuilder/generation/sweetwaterRails.mjs';
import {landSurvey} from '../src/worldBuilder/generation/landSurvey.ts';

const map=new URL('../../avenlab-server/src/assets/blocks/binational_practice_colliders.json',import.meta.url);
const {authored_layout:{objects}}=JSON.parse(readFileSync(map,'utf8'));
const installed=objects.filter(o=>o.piece==='trolley-track'
  &&o.position[0]>300&&o.position[0]<580&&o.position[2]>370&&o.position[2]<1310)
  .sort((a,b)=>a.position[2]-b.position[2]);
const parts=sweetwaterRails();
const mix=(a,b,t=.5)=>a.map((v,i)=>v+(b[i]-v)*t);
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
function strips(group,part){
  const faces=parts.filter(p=>p.group===group&&p.part===part);
  const out=[];
  for(let i=0;i<faces.length;i+=2){
    const [a,b,c]=faces[i].points,d=faces[i+1].points[2];
    out.push({a,b,c,d,start:mix(a,d),end:mix(b,c)});
  }
  return out;
}
const groups=['tracks-north','tracks-south'];

test('each Blue Line span renders its original sleepers with no extra collider or duplicate',()=>{
  const rendered=installed.map(span=>{
    const expanded=freewaySurfaceParts(span);
    const solid=p=>p.solid!==false;
    assert.deepEqual(expanded.filter(solid),span.parts.filter(solid));
    assert.equal(expanded.length-span.parts.length,16);
    assert.equal(expanded.filter(p=>p.color==='#665e52'&&!solid(p)).length,16);
    assert.equal(freewaySurfaceParts({...span,parts:expanded}),expanded);
    assert.equal(freewaySurfaceParts({...span,id:'other-track'}),span.parts);
    return expanded;
  });
  // The installed document rounds the span lengths to 10 micrometres.
  // Compare every rendered part with the pre-compaction viaduct at the
  // same seven-decimal precision as the normalised geometry in the map.
  const bytes=JSON.stringify(rendered,(_,v)=>typeof v==='number'?Number(v.toFixed(7)):v);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),
    '0a7f9f181bfc8e205361c06aa08eab18515f5bebf0af50dcd46e9f812117c51b');
});

test('two visual Blue Line approaches meet the existing bridge at gauge, tangent and railhead',()=>{
  assert.ok(installed.length>1&&installed.every(o=>o.id.startsWith('south-bay-river-trolley-')));
  assert.ok(parts.length<14000);
  for(const p of parts){
    assert.ok(groups.includes(p.group)&&[0,1,2].includes(p.detail));
    if(p.shape==='triangle')assert.ok(p.points.flat().every(Number.isFinite));
    else assert.ok(p.position.every(Number.isFinite)&&p.size.every(n=>n>0)&&Number.isFinite(p.yaw));
  }
  for(const group of groups){
    const north=group==='tracks-north',bridge=north?installed[0]:installed.at(-1);
    const sign=north?1:-1,yaw=bridge.yaw*Math.PI/180;
    const rails=strips(group,'rail'),slabs=strips(group,'deck');
    assert.ok(slabs.length>30);
    assert.equal(rails.length,4*slabs.length);
    assert.ok(Math.abs(slabs[0].start[2]-(north?375:1070))<.001);
    assert.ok(Math.abs(slabs.at(-1).end[2]-(north?840:1305))<.001);
    for(const [i,slab] of slabs.entries()){
      const {a,d,start,end}=slab;
      assert.ok(end[2]>start[2]&&Math.abs(distance(a,d)-8.9)<1e-6);
      assert.ok(Math.abs(start[1]-end[1])<=.06*distance(start,end));
      const row=rails.slice(i*4,i*4+4);
      for(const track of [0,2])assert.ok(Math.abs(distance(row[track].start,row[track+1].start)-1.435)<1e-6);
      if(i)for(let k=0;k<4;k++)assert.deepEqual(row[k].start,rails[(i-1)*4+k].end);
    }
    // Recover the endpoints from the installed mesh itself, including
    // its pitched parts and lateral offsets. All four rails must meet.
    const seam=north?rails.slice(-4).map(p=>p.end):rails.slice(0,4).map(p=>p.start);
    const stripsOnBridge=bridge.parts.filter(p=>p.size[2]===.011);
    assert.equal(stripsOnBridge.length,4);
    for(const p of stripsOnBridge){
      const dx=sign*bridge.size[0]/2,dz=p.position[2]*bridge.size[2];
      const x=bridge.position[0]+dx*Math.cos(yaw)+dz*Math.sin(yaw);
      const z=bridge.position[2]-dx*Math.sin(yaw)+dz*Math.cos(yaw);
      const y=bridge.position[1]+(p.position[1]+p.size[1]/2+sign*(p.rise??0)/2)*bridge.size[1];
      assert.ok(seam.some(q=>Math.hypot(x-q[0],y-q[1],z-q[2])<.0001));
    }
  }
});

test('both extensions clear installed traffic, ground and the westbound flyover pier',t=>{
  const road=landSurvey(objects.filter(o=>o.terrain?.surface==='firm'));
  const ground=landSurvey(objects.filter(o=>o.terrain?.surface!=='firm'));
  const pier=objects.find(o=>o.id==='south-bay-pier-ramp-i5-sr54-4-36');
  const angle=pier.yaw*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
  let below=Infinity,above=Infinity,side=Infinity;
  for(const group of groups){
    const slabs=strips(group,'deck'),bottom=strips(group,'underside');
    const [ex,ey,ez]=group==='tracks-north'?slabs[0].start:slabs.at(-1).end;
    assert.ok(Math.abs(ey-ground(ex,ez))<.75);
    for(const [i,{a,b,c:far,d}] of slabs.entries()){
      const underside=bottom[i];
      for(let j=0;j<=24;j++){
        const u=j/24,left=mix(a,b,u),right=mix(d,far,u);
        const base=mix(underside.start,underside.end,u)[1];
        for(let k=0;k<=40;k++){
          const [x,y,z]=mix(left,right,k/40),h=road(x,z),g=ground(x,z);
          assert.ok(g===undefined||g<y,'Ground clips the track bed at '+[x,z]);
          const dx=x-pier.position[0],dz=z-pier.position[2];
          side=Math.min(side,Math.max(Math.abs(c*dx-s*dz)-pier.size[0]/2,Math.abs(s*dx+c*dz)-pier.size[2]/2));
          if(h===undefined)continue;
          if(h<y)below=Math.min(below,base-h);
          else above=Math.min(above,h-y-.064);
        }
      }
    }
  }
  assert.ok(Number.isFinite(below)&&below>=4.6,'Road clearance below tracks '+below);
  assert.ok(Number.isFinite(above)&&above>8,'Road clearance above tracks '+above);
  assert.ok(side>.15,'North track clips highway pier');
  for(const p of parts.filter(p=>p.shape==='box')){
    const [x,y,z]=p.position,angle=p.yaw,c=Math.cos(angle),s=Math.sin(angle);
    for(const u of [-.5,0,.5])for(const v of [-.5,0,.5]){
      const h=road(x+c*u*p.size[0]+s*v*p.size[2],z-s*u*p.size[0]+c*v*p.size[2]);
      assert.ok(h===undefined||y+p.size[1]/2<h-1.8||y-p.size[1]/2>h+4.6,'Rail detail in traffic envelope');
    }
  }
  t.diagnostic(JSON.stringify({parts:parts.length,roadBelow:below,roadAbove:above,pierMargin:side}));
});
