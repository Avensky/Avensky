import assert from 'node:assert/strict';
import test from 'node:test';
import { BufferGeometry, Float32BufferAttribute } from 'three';
import { flyoverStructure, palmBridge } from '../src/world/palmStructure.ts';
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
  for (const edge of [14647.5,14675.3]) {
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

function road(t,x0,x1,y) {
  const geometry = new BufferGeometry();
  const points = [x0,x1].flatMap(x=>[x,y,14657.7,x,y,14661.3]);
  geometry.setAttribute('position',new Float32BufferAttribute(points,3));
  geometry.setIndex([0,1,2,2,1,3]);
  t.after(()=>geometry.dispose());
  return {layer:2,geometry};
}

test('The upper belly follows the loaded road and preserves the seam through a median pier', t => {
  const left = road(t,7031,7035.34,20.41), right = road(t,7035.34,7040,20.41);
  const palm = road(t,7031,7040,11.65);
  const original = left.geometry.getAttribute('position').array.slice();
  assert.deepEqual(flyoverStructure([[palm]],14659.5),[]);
  const points = inspect(t,flyoverStructure([[left],[right,palm]],14659.5));
  assert.deepEqual(left.geometry.getAttribute('position').array,original);
  assert.ok(points.some(([,y])=>Math.abs(y-19.21)<.001));
  assert.ok(points.some(([,y,,layer])=>layer===8 && y>21.1));
  const foot = points.filter(([,y])=>y<12);
  assert.ok(foot.length>=24);
  for (const [x,,z] of foot) assert.ok(Math.abs(Math.hypot(x-7035.34,z-14659.5)-1.18)<.003);
  assert.ok(!points.some(([x,y,z])=>y>20.41 && Math.abs(x-7035.34)>.06 &&
    Math.abs(x-7035.34)<.35 && Math.abs(z-14659.5)<1.79));
  assert.deepEqual(flyoverStructure([],14659.5),[]);
});

test('A non-indexed upper approach carries a full-width underside without a second driving surface', t => {
  if (!plan.flyover) return;
  const [x,y,z,w] = plan.flyover[0];
  const geometry = new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute([x,y,z-w,x,y,z+w,x+1,y,z+w],3));
  t.after(()=>geometry.dispose());
  const points = inspect(t,flyoverStructure([[{layer:2,geometry}]],14659.5));
  for (const [u,h,v,width] of plan.flyover) for (const s of [-1,1]) {
    assert.ok(points.some(([px,py,pz])=>Math.abs(px-u)<.002 && Math.abs(py-(h-1.2))<.002 && Math.abs(pz-(v+s*width))<.002));
  }
});
