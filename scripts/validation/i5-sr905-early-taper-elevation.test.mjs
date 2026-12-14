import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';

const road='ec72060eeee2ffdf351d00ebe5df44f198293acd';
const world='f786ff72879b2acc134aae3755ae703cfd0e4f34';
const collisionSha='afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9';
const patchSha='e51e568d35dbcfffb39d1ac722975ceed29edb60006257b5ab8c7e1d5115fb95';
const digest=data=>createHash('sha256').update(data).digest('hex');
const git=(...args)=>execFileSync('git',args,{maxBuffer:64*1024*1024});
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);

function materialize(t) {
  const input=mkdtempSync(join(tmpdir(),'i5-early-taper-elevation-'));
  t.after(()=>rmSync(input,{recursive:true,force:true}));
  execFileSync('tar',['-xf','-','-C',input],{input:git('archive',road,'--',
    'frontend/scripts','frontend/src/worldBuilder/document',
    'frontend/tests/fixtures/i5-sr905-road-release.json')});
  return JSON.parse(execFileSync(process.execPath,
    [join(input,'frontend/scripts/i5-sr905-early-taper.mjs'),world],
    {maxBuffer:64*1024*1024}));
}

function terrainVertices(object) {
  assert.equal(object.yaw,0,'validation fixture expects unrotated terrain grids');
  assert.equal(object.terrain.columns,2);
  return object.terrain.points.map(point=>[
    object.position[0]+point[0]*object.size[0],
    object.position[1]+point[1]*object.size[1],
    object.position[2]+point[2]*object.size[2],
  ]);
}

function terrainFaces(object) {
  const points=terrainVertices(object),faces=[];
  for (let i=0;i+3<points.length;i+=2) {
    const [a,b,c,d]=points.slice(i,i+4);
    faces.push([a,c,b],[b,c,d]);
  }
  return faces;
}

function polygonArea(points) {
  return Math.abs(points.reduce((sum,point,index)=>{
    const next=points[(index+1)%points.length];
    return sum+point[0]*next[1]-point[1]*next[0];
  },0))/2;
}

// Local convex clipping. No Road Integration overlap or height helper is used.
function intersection(subject,clipper) {
  const orientation=Math.sign(cross(clipper[0],clipper[1],clipper[2]));
  assert.notEqual(orientation,0,'support triangle must have plan area');
  let output=subject;
  for (let i=0;i<clipper.length;i++) {
    const a=clipper[i],b=clipper[(i+1)%clipper.length],input=output;
    output=[];
    const side=point=>orientation*cross(a,b,point);
    for (let j=0;j<input.length;j++) {
      const current=input[j],previous=input[(j+input.length-1)%input.length];
      const currentSide=side(current),previousSide=side(previous);
      if (currentSide>=-1e-9) {
        if (previousSide<-1e-9) {
          const fraction=previousSide/(previousSide-currentSide);
          output.push(previous.map((value,axis)=>value+fraction*(current[axis]-value)));
        }
        output.push(current);
      } else if (previousSide>=-1e-9) {
        const fraction=previousSide/(previousSide-currentSide);
        output.push(previous.map((value,axis)=>value+fraction*(current[axis]-value)));
      }
    }
    if (!output.length) break;
  }
  return output;
}

function height(face,point) {
  const plan=face.map(([x,,z])=>[x,z]),denominator=cross(...plan);
  assert.ok(Math.abs(denominator)>1e-12,'terrain face has no plan area');
  const weights=[cross(point,plan[1],plan[2]),cross(plan[0],point,plan[2]),
    cross(plan[0],plan[1],point)].map(value=>value/denominator);
  return weights.reduce((sum,value,index)=>sum+value*face[index][1],0);
}

function compareSurfaces(patch,support) {
  let overlapM2=0,lowest={deltaM:Infinity},highest={deltaM:-Infinity};
  for (const patchFace of terrainFaces(patch)) {
    const patchPlan=patchFace.map(([x,,z])=>[x,z]);
    for (const supportFace of terrainFaces(support)) {
      const supportPlan=supportFace.map(([x,,z])=>[x,z]);
      const overlap=intersection(patchPlan,supportPlan);
      if (overlap.length<3) continue;
      const area=polygonArea(overlap);
      if (area<=1e-9) continue;
      overlapM2+=area;
      for (const plan of overlap) {
        const deltaM=height(patchFace,plan)-height(supportFace,plan);
        if (deltaM<lowest.deltaM) lowest={plan,deltaM};
        if (deltaM>highest.deltaM) highest={plan,deltaM};
      }
    }
  }
  assert.ok(overlapM2>0 && Number.isFinite(lowest.deltaM) && Number.isFinite(highest.deltaM));
  return {overlapM2,lowest,highest};
}

const near=(actual,expected,tolerance=1e-6)=>assert.ok(Math.abs(actual-expected)<tolerance,
  actual+' versus '+expected);

test('continuous early taper retains three material vertical conflicts',t=>{
  const emitted=materialize(t),patch=emitted.patch;
  assert.deepEqual([emitted.fixtureId,emitted.revision,emitted.sourceAdjacency,emitted.sourceRoad],
    ['south-bay-i5-sr905-early-taper-arc-v1',world,[3602,4290],'bi-i5-0-1']);
  assert.equal(emitted.status,'inactive-pending-overlap-and-clearance-review');
  assert.equal(digest(JSON.stringify(patch)),patchSha);
  assert.ok(patch.solid && patch.terrain.surface==='firm');
  assert.equal(patch.terrain.points.length,98);
  assert.equal(terrainFaces(patch).length,96);
  for (const face of terrainFaces(patch)) assert.ok(polygonArea(face.map(([x,,z])=>[x,z]))>1e-7,
    'every serialized taper triangle retains plan area');

  const collision=git('show',world+':avenlab-server/src/assets/blocks/binational_practice_colliders.json');
  assert.equal(digest(collision),collisionSha);
  const objects=JSON.parse(collision).authored_layout.objects;
  const support=id=>{
    const object=objects.find(candidate=>candidate.id===id);
    assert.ok(object?.solid && object.terrain?.surface==='firm','missing committed support '+id);
    return object;
  };
  const measured=Object.fromEntries(['bi-i5-0-1','bi-sr905-west-0','bi-i5-905-ramp-0']
    .map(id=>[id,compareSurfaces(patch,support(id))]));
  t.diagnostic(JSON.stringify({road,world,patchSha,...measured}));

  near(measured['bi-i5-0-1'].overlapM2,345.319125);
  near(measured['bi-i5-0-1'].highest.deltaM,0.331732);
  near(measured['bi-sr905-west-0'].overlapM2,60.667770);
  near(measured['bi-sr905-west-0'].lowest.deltaM,-0.300966);
  near(measured['bi-i5-905-ramp-0'].overlapM2,36.531143);
  near(measured['bi-i5-905-ramp-0'].lowest.deltaM,-0.089338);
  assert.ok(measured['bi-i5-0-1'].highest.deltaM>.3,
    'continuous triangles do not remove the freeway height conflict');
  assert.ok(measured['bi-sr905-west-0'].lowest.deltaM<-.3,
    'continuous triangles do not fit the west receiver');
  assert.ok(measured['bi-i5-905-ramp-0'].lowest.deltaM<-.08,
    'matching the final edge does not fit the upstream ramp overlap');
});
