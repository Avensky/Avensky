// Independent review of the disposable 4291 -> 3608 upstream refit.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';

export const roadRevision='25485360ae428568c84fa29c84d5a8aec66e3fdb';
export const worldRevision='e5538aceb9724de52be45b7444d93a65ec425bff';
const geometrySha='80b36baaa375affe845d00af8f9d17fb787108edddffe7f9e7172754a804000e';
const navigationSha='361d9424ddedd0cefd751174e4da857a7dc44049a6857aa694e585ee6a32c99f';
const collisionSha='afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9';
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');

export function faceMetrics(face) {
  assert.ok(Array.isArray(face) && face.length===3 && face.flat().every(Number.isFinite));
  const [a,b,c]=face;
  const u=b.map((value,axis)=>value-a[axis]);
  const v=c.map((value,axis)=>value-a[axis]);
  const normal=[
    u[1]*v[2]-u[2]*v[1],
    u[2]*v[0]-u[0]*v[2],
    u[0]*v[1]-u[1]*v[0],
  ];
  const planAreaM2=Math.abs(normal[1])/2;
  assert.ok(planAreaM2>1e-10,'refit face has no plan area');
  return {normal,planAreaM2,
    gradePct:100*Math.hypot(normal[0],normal[2])/Math.abs(normal[1]),
    upward:normal[1]>0};
}

const asset=(path,expected)=>{
  const bytes=execFileSync('git',['show',worldRevision+':avenlab-server/src/assets/'+path],
    {maxBuffer:64*1024*1024});
  assert.equal(digest(bytes),expected,'pinned source asset changed');
  return JSON.parse(bytes);
};

export function analyzeRefit(refit) {
  assert.deepEqual({fixtureId:refit.fixtureId,worldRevision:refit.worldRevision,
    worldId:refit.worldId,sourceAdjacency:refit.sourceAdjacency}, {
    fixtureId:'south-bay-i5-return-upstream-refit-v1',worldRevision,
    worldId:'binational_practice',sourceAdjacency:[4291,3608]});
  assert.equal(refit.navigationSha256,navigationSha);
  assert.equal(refit.collisionSha256,collisionSha);
  assert.equal(refit.gradeLimitPct,3);
  assert.equal(refit.stripTriangleCount,84);
  assert.ok(Array.isArray(refit.triangles) && refit.triangles.length===100);
  assert.equal(digest(JSON.stringify(refit.triangles)),geometrySha);

  const navigation=asset('navigation/binational_practice.json',navigationSha);
  const collision=asset('blocks/binational_practice_colliders.json',collisionSha);
  const from=navigation.lanes[4291],to=navigation.lanes[3608],neighbor=navigation.lanes[3607];
  assert.equal(from.road,'bi-i5-905-ramp-0');
  assert.equal(to.road,'bi-i5-1-0');
  assert.equal(neighbor.road,to.road);
  assert.ok(from.next.includes(3608),'pinned directed connection is absent');
  for (const id of [from.road,to.road]) {
    const object=collision.authored_layout.objects.find(candidate=>candidate.id===id);
    assert.ok(object?.solid && object.terrain?.surface==='firm','missing firm support '+id);
  }

  const faces=refit.triangles.map((face,index)=>({index,...faceMetrics(face)}));
  const strip=faces.slice(0,refit.stripTriangleCount);
  const wing=faces.slice(refit.stripTriangleCount);
  const worst=rows=>rows.reduce((a,b)=>a.gradePct>b.gradePct?a:b);
  const worstStrip=worst(strip),worstWing=worst(wing);
  const edgeUses=new Map();
  for (const face of refit.triangles) for (let i=0;i<3;i++) {
    const a=JSON.stringify(face[i]),b=JSON.stringify(face[(i+1)%3]);
    const key=a<b?a+'|'+b:b+'|'+a;
    edgeUses.set(key,(edgeUses.get(key)??0)+1);
  }
  const nonManifoldEdges=[...edgeUses.values()].filter(count=>count>2).length;
  const upwardFaces=faces.filter(face=>face.upward).length;
  const result={roadRevision,worldRevision,fixtureId:refit.fixtureId,geometrySha,
    sourceAdjacency:refit.sourceAdjacency,triangles:faces.length,
    upwardFaces,downwardFaces:faces.length-upwardFaces,nonManifoldEdges,
    worstStrip:{index:worstStrip.index,gradePct:worstStrip.gradePct},
    worstWing:{index:worstWing.index,gradePct:worstWing.gradePct},
    gradeLimitPct:refit.gradeLimitPct};
  return {...result,releaseFailures:[
    ...(result.downwardFaces ? [`${result.downwardFaces} faces have negative Y normals`] : []),
    ...(worstStrip.gradePct>refit.gradeLimitPct ?
      [`strip face ${worstStrip.index} is ${worstStrip.gradePct.toFixed(6)}%`] : []),
    ...(worstWing.gradePct>refit.gradeLimitPct ?
      [`wing face ${worstWing.index} is ${worstWing.gradePct.toFixed(6)}%`] : []),
    ...(nonManifoldEdges ? [`${nonManifoldEdges} edges are non-manifold`] : []),
  ]};
}

if (import.meta.main) {
  assert.ok(process.argv.length===3 ||
    (process.argv.length===4 && process.argv[3]==='--require-release'),
  'usage: i5-return-refit-review.mjs refit.json [--require-release]');
  const result=analyzeRefit(JSON.parse(readFileSync(process.argv[2])));
  console.log(JSON.stringify(result,null,2));
  if (process.argv[3]==='--require-release' && result.releaseFailures.length) {
    console.error(result.releaseFailures.join('; '));
    process.exitCode=1;
  }
}
