import assert from 'node:assert/strict';
import test from 'node:test';
import north from '../../avenlab-server/src/world/palmNorth.json' with { type: 'json' };
import { buildPalmFlyover, flyoverSpan, palmReturn } from '../src/worldBuilder/roads/flyover.ts';
import { avenueGrade, samplePalm } from '../src/world/palmAvenue.ts';
import { palmNorth } from '../src/world/palmNorth.ts';
import { elevation } from '../src/world/palmNorthGarden.ts';
import { northBridge, palmBridge } from '../src/world/palmStructure.ts';
import plan from '../../avenlab-server/src/world/palmCrossing.json' with { type: 'json' };

function inspect(t, layers) {
  t.after(() => layers.forEach(l => l.geometry.dispose()));
  assert.equal(new Set(layers.map(l=>l.layer)).size, layers.length);
  return layers.flatMap(({layer,geometry}) => {
    assert.ok([7,8,20].includes(layer), 'structure must not provide pavement or paint');
    assert.ok(Number.isFinite(geometry.boundingSphere.radius));
    const p = geometry.getAttribute('position'), n = geometry.getAttribute('normal');
    return Array.from({ length:p.count }, (_,i) => {
      assert.ok(Math.hypot(n.getX(i),n.getY(i),n.getZ(i)) > .99);
      return [p.getX(i),p.getY(i),p.getZ(i),layer];
    });
  });
}

test('Palm slab covers the bicycle path and leaves both I-5 envelopes clear', t => {
  const points = inspect(t, palmBridge(14647.5,14671.5));
  const at = points.filter(([x])=>Math.abs(x-7075)<.001);
  assert.ok(at.some(([,y,z])=>Math.abs(z-14675.3)<.002 && Math.abs(y-11.61)<.001));
  for (const edge of [14645.35,14675.3]) {
    assert.ok(points.some(([,y,z,layer])=>Math.abs(z-edge)<.25 && y>12.8 && layer===8));
    assert.ok(points.some(([,y,z])=>Math.abs(z-edge)<.25 && y>10 && y<10.5));
  }
  for (const [x,y,z] of points) {
    if (y > 8.4) continue;
    for (const rows of [plan.south,plan.north]) {
      const i = rows.findIndex(row=>row[0]>=z);
      const [a,u] = rows[i-1], [b,v] = rows[i];
      assert.ok(Math.abs(x-(u+(v-u)*(z-a)/(b-a)))>8.95);
    }
  }
});

test('Palm flyover mesh and both lane guides regenerate from the same graded controls',()=>{
  const {span,flyoverLeft,flyoverRight}=buildPalmFlyover(plan,north);
  assert.deepEqual(span,north.span);
  assert.deepEqual(flyoverLeft,north.routes.flyoverLeft);
  assert.deepEqual(flyoverRight,north.routes.flyoverRight);
  for(const route of [north.routes.straight,north.routes.westRight]) {
    assert.deepEqual(palmReturn(route,north),route);
  }
  assert.throws(()=>flyoverSpan([[0,1,0,0],[0,1,0,0]],2,3.5,1));
  const [x,y,z,w]=plan.flyover.at(-1);
  assert.deepEqual(span[0],[x,y,z,0,w]);
  const [v,l,r,a,b]=north.upper.at(-1);
  const [u,h,k,dx,dz]=span.at(-1);
  assert.deepEqual([k,u-dx,u+dx,h,h].map(Math.fround),[v,l,r,a,b].map(Math.fround));
  assert.equal(dz,0);
  const width=north.laneWidth;
  assert.equal(width,3.5);
  for(const row of plan.flyover) {
    assert.ok(row[3]>=width);
    if(row[0]>=6840) assert.ok(row[3]-width>=1.69);
  }
  for(let i=0;i<span.length;i++) {
    const [x,y,z,dx,dz]=span[i];
    const half=Math.hypot(dx,dz);
    assert.ok(Math.abs(half-width-north.shoulder)<.05);
    if(!i) continue;
    const [u,h,v]=span[i-1];
    const len=Math.hypot(x-u,z-v);
    assert.ok(Math.abs(y-h)<.105*len);
    // Tangent-normal projection includes the oblique cut on the last seam.
    assert.ok(Math.abs((x-u)*dz-(z-v)*dx)/len>width+1.4);
  }
  const crest=Math.max(...span.map(row=>row[1]));
  assert.ok(crest>span[0][1] && crest>span.at(-1)[1]);
  for(const [z,l,r] of north.upper) if(z>=14460) assert.ok(r-l>=10.39);
  for(const [z,l,r] of north.upper) if(z>=14440) assert.ok(r<=samplePalm(north.entry,z)[1]+.001);
});

test('The complete concrete underside, both rails and each pier appear with the road',t=>{
  const points=inspect(t,northBridge());
  const rows=[...plan.flyover.map(([x,y,z,w])=>[x,y,z,0,w]),...north.span.slice(1)];
  for(const [x,y,z,dx,dz] of rows) for(const s of [-1,1]) {
    const near=points.filter(([u,,v])=>Math.hypot(u-x-s*dx,v-z-s*dz)<.34);
    assert.ok(near.some(([,h])=>Math.abs(h-y+1.2)<.002));
    if(x>=6820) assert.ok(near.some(([,h,,layer])=>h>y+.8 && layer===8));
  }
  const pavement=palmNorth();
  t.after(()=>pavement.forEach(p=>p.geometry.dispose()));
  const road=pavement.find(p=>p.layer===7).geometry.getAttribute('position');
  const pt=i=>[road.getX(i),road.getY(i),road.getZ(i)];
  const faces=[];
  for(let i=0;i<road.count;i+=3) faces.push([pt(i),pt(i+1),pt(i+2)]);
  for(const [x,z,r,top] of [...plan.piers,...north.piers]) {
    assert.ok(Math.abs(elevation(faces,x,z)-1.2-top)<.04);
    assert.ok(points.some(([u,y,v])=>Math.abs(Math.hypot(u-x,v-z)-r)<.003 && y<top-1));
  }
  let samples=0;
  for(let x=7016;x<=7065;x+=.5) for(let z=14647.5;z<=14675.3;z+=.5) {
    const y=elevation(faces,x,z);
    if(!Number.isFinite(y)) continue;
    assert.ok(y-1.2-avenueGrade(x,z)>5.5);
    samples++;
  }
  assert.ok(samples>1000);
});
