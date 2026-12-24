import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import test from 'node:test';
import {edgeSplit} from './i5-sr905-edge-split.mjs';
import {terminalPartition} from './i5-sr905-terminal-partition.mjs';
import {supportSampler} from './i5-sr905-receiver-fit.mjs';
import {area, intersectionArea, triangles} from './i5-sr905-support-footprint.mjs';

const revision = 'f786ff72879b2acc134aae3755ae703cfd0e4f34';
const near = (actual,expected) => assert.ok(Math.abs(actual-expected)<1e-6, actual+' versus '+expected);

test('terminal handoff partitions the full widening and exposes the residual steep faces', () => {
  const study = terminalPartition(revision);
  assert.deepEqual(study.sourceAdjacency,[3602,4290]);
  assert.equal(study.parentExteriorSha256,'5e9082f6d8277e9558a68c5892934f3da1e7d36d37427f56a81e4cf3b798146b');
  assert.equal(study.status,'inactive-pending-receiver-boundary-fit');
  const bytes = execFileSync('git',['show',revision+
    ':avenlab-server/src/assets/blocks/binational_practice_colliders.json'],{maxBuffer:32*1024*1024});
  const objects = JSON.parse(bytes).authored_layout.objects;
  const support = id => triangles(objects.find(o => o.id===id));
  const ramp = support('bi-i5-905-ramp-0'), west = support('bi-sr905-west-0');
  const freeway = support('bi-i5-0-1');
  const parent = edgeSplit(revision,{gradeTransition:true}).exterior.map(face => face.map(([x,,z])=>[x,z]));
  const overlap = (face,mesh) => mesh.reduce((sum,f) => sum+intersectionArea(face,f),0);
  const areas = new Map(), steepest = new Map(), heights = new Map(), earlier = [];
  for (const {vertices,owner} of study.faces) {
    const plan = vertices.map(([x,,z])=>[x,z]), size = area(plan);
    assert.ok(size>0);
    near(overlap(plan,parent),size);
    near(overlap(plan,earlier),0);
    earlier.push(plan);
    near(overlap(plan,freeway),0);
    near(overlap(plan,ramp),owner==='bi-i5-905-ramp-0' ? size : 0);
    if (owner!=='bi-i5-905-ramp-0') near(overlap(plan,west),owner==='bi-sr905-west-0' ? size : 0);
    for (const [x,y,z] of vertices) {
      const key = [x.toFixed(7),z.toFixed(7)].join(',');
      if (heights.has(key)) near(y,heights.get(key));
      heights.set(key,y);
    }
    const [a,b,c] = vertices;
    const [dx,dy,dz] = b.map((v,i)=>v-a[i]), [ex,ey,ez] = c.map((v,i)=>v-a[i]);
    const slope = Math.hypot(dy*ez-ey*dz,dx*ey-ex*dy)/(2*size);
    steepest.set(owner,Math.max(steepest.get(owner)??0,slope));
    areas.set(owner,(areas.get(owner)??0)+size);
  }
  near([...areas.values()].reduce((a,b)=>a+b,0),91.513416);
  near(areas.get('bi-i5-905-ramp-0'),36.531143);
  near(areas.get('bi-sr905-west-0'),24.136627);
  near(areas.get('widening'),30.845646);
  near(steepest.get('bi-sr905-west-0'),1.710405);
  near(steepest.get('widening'),1.232132);
});

test('approach fit spreads rise across the gap and preserves the fixed ramp and freeway edges', t => {
  const control=terminalPartition(revision), fitted=terminalPartition(revision,{fitApproach:true});
  assert.equal(fitted.fixtureId,'south-bay-i5-sr905-terminal-approach-fit-v1');
  assert.deepEqual(fitted.sourceAdjacency,[3602,4290]);
  assert.equal(fitted.faces.length,control.faces.length);
  const objects=JSON.parse(execFileSync('git',['show',revision+
    ':avenlab-server/src/assets/blocks/binational_practice_colliders.json'],{maxBuffer:32*1024*1024})).authored_layout.objects;
  const sampler=id=>supportSampler(objects.find(o=>o.id===id));
  const west=sampler('bi-sr905-west-0'), ramp=sampler('bi-i5-905-ramp-0'), freeway=sampler('bi-i5-0-1');
  const slopes=new Map(), heights=new Map();
  let westResidual=0, freewayContacts=0;
  for (const [i,{owner,vertices}] of fitted.faces.entries()) {
    const original=control.faces[i];
    assert.equal(owner,original.owner);
    const plan=vertices.map(([x,,z])=>[x,z]);
    assert.deepEqual(plan,original.vertices.map(([x,,z])=>[x,z]));
    for (const [j,p] of plan.entries()) {
      const y=vertices[j][1], key=p.map(n=>n.toFixed(7)).join(',');
      if (heights.has(key)) near(y,heights.get(key));
      heights.set(key,y);
      if (owner==='bi-i5-905-ramp-0') near(y,ramp(p));
      if (freeway(p)!==undefined) { near(y,freeway(p)); freewayContacts++; }
      if (owner==='bi-sr905-west-0') westResidual=Math.max(westResidual,Math.abs(y-west(p)));
    }
    const [a,b,c]=vertices;
    const [dx,dy,dz]=b.map((n,k)=>n-a[k]), [ex,ey,ez]=c.map((n,k)=>n-a[k]);
    const slope=Math.hypot(dy*ez-ey*dz,dx*ey-ex*dy)/(2*area(plan));
    slopes.set(owner,Math.max(slopes.get(owner)??0,slope));
  }
  assert.ok(freewayContacts>0);
  near(slopes.get('widening'),0.094505);
  near(slopes.get('bi-sr905-west-0'),0.087766);
  near(slopes.get('bi-i5-905-ramp-0'),0.025874);
  near(westResidual,0.496738);
  t.diagnostic(JSON.stringify({westResidual,freewayContacts}));
});
