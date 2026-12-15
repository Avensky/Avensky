import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import test from 'node:test';
import {supportSampler} from './i5-sr905-receiver-fit.mjs';
import {terminalPartition} from './i5-sr905-terminal-partition.mjs';
import {westTie} from './i5-sr905-west-tie.mjs';

const revision = 'f786ff72879b2acc134aae3755ae703cfd0e4f34';
const near = (a,b) => assert.ok(Math.abs(a-b)<1e-6, a+' versus '+b);
const edgeKey = (a,b) => [a,b].map(p => p.map(n => n.toFixed(7)).join(',')).sort().join('|');

test('west tie preserves the directed approach and proves a lower bound on the remaining step', () => {
  const control = terminalPartition(revision,{fitApproach:true}), study = westTie(revision);
  assert.equal(study.collisionSha256,'afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9');
  assert.deepEqual(study.sourceAdjacency,[3602,4290]);
  assert.equal(study.worldId,'binational_practice');
  assert.equal(study.faces.length,170);
  const bytes = execFileSync('git',['show',revision+
    ':avenlab-server/src/assets/blocks/binational_practice_colliders.json'],{maxBuffer:32*1024*1024});
  const objects = JSON.parse(bytes).authored_layout.objects;
  const sample = id => supportSampler(objects.find(o => o.id===id));
  const west=sample('bi-sr905-west-0'), freeway=sample('bi-i5-0-1'), ramp=sample('bi-i5-905-ramp-0');
  const edges = new Set(), heights = new Map();
  let worstResidual = 0, worstGrade = 0;
  for (const [i,{owner,vertices}] of study.faces.entries()) {
    const plan = vertices.map(([x,,z]) => [x,z]);
    assert.equal(owner,control.faces[i].owner);
    assert.deepEqual(plan,control.faces[i].vertices.map(([x,,z]) => [x,z]));
    for (const [j,p] of plan.entries()) {
      edges.add(edgeKey(p,plan[(j+1)%3]));
      const y = vertices[j][1], key = p.map(n=>n.toFixed(7)).join(',');
      if (heights.has(key)) near(y,heights.get(key));
      heights.set(key,y);
      const fixed = freeway(p) ?? ramp(p);
      if (fixed !== undefined) near(y,fixed);
      if (owner==='bi-sr905-west-0') worstResidual=Math.max(worstResidual,Math.abs(y-west(p)));
    }
    const [a,b,c]=vertices;
    const [dx,dy,dz]=b.map((n,j)=>n-a[j]), [ex,ey,ez]=c.map((n,j)=>n-a[j]);
    worstGrade=Math.max(worstGrade,Math.hypot(dy*ez-ey*dz,dx*ey-ex*dy)/Math.abs(dx*ez-dz*ex));
  }
  assert.ok(worstGrade <= 0.1+1e-7);
  near(worstResidual,study.maxWestVertexResidualM);
  near(worstResidual,0.317763);
  const w=study.fixedEdgeWitness, path=w.pathXZ;
  near(freeway(path[0]),w.fixedXYZ[1]);
  near(west(path.at(-1)),w.westSourceXYZ[1]);
  let length=0;
  for (let i=1; i<path.length; i++) {
    const a=path[i-1], b=path[i];
    assert.ok(edges.has(edgeKey(a,b)));
    length+=Math.hypot(b[0]-a[0],b[1]-a[1]);
  }
  near(length,w.pathLengthM);
  near(Math.abs(freeway(path[0])-west(path.at(-1)))-length*0.1,w.minimumResidualM);
  near(w.minimumResidualM,0.316797);
  assert.ok(worstResidual >= w.minimumResidualM && worstResidual-w.minimumResidualM < 0.001);
});
