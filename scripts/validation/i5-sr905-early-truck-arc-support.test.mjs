import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';

const road='fd26bd6dccb8b77a9d4be8bab6e96edddf403da4';
const world='f786ff72879b2acc134aae3755ae703cfd0e4f34';
const collisionSha='afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9';
const digest=data=>createHash('sha256').update(data).digest('hex');
const git=(...args)=>execFileSync('git',args,{maxBuffer:64*1024*1024});
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);

function materialize(t) {
  const input=mkdtempSync(join(tmpdir(),'i5-early-truck-arc-'));
  t.after(()=>rmSync(input,{recursive:true,force:true}));
  execFileSync('tar',['-xf','-','-C',input],{input:git('archive',road,'--',
    'frontend/scripts','frontend/src/worldBuilder/document',
    'frontend/tests/fixtures/i5-sr905-road-release.json')});
  return JSON.parse(execFileSync(process.execPath,
    [join(input,'frontend/scripts/i5-sr905-receiver-turn.mjs'),world,'--early-truck-arc'],
    {maxBuffer:64*1024*1024}));
}

function polygonArea(points) {
  return Math.abs(points.reduce((sum,point,index)=>{
    const next=points[(index+1)%points.length];
    return sum+point[0]*next[1]-point[1]*next[0];
  },0))/2;
}

// Convex Sutherland-Hodgman clipping in plan. This implementation is local to
// Independent Validation and does not import Road Integration's area helpers.
function intersection(subject,clipper) {
  const orientation=Math.sign(cross(clipper[0],clipper[1],clipper[2]));
  assert.notEqual(orientation,0,'support triangle must have plan area');
  let output=subject;
  for (let i=0;i<clipper.length;i++) {
    const a=clipper[i],b=clipper[(i+1)%clipper.length],input=output;
    output=[];
    const side=p=>orientation*cross(a,b,p);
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

function terrainVertices(object) {
  assert.equal(object.yaw,0);
  assert.equal(object.terrain.columns,2);
  return object.terrain.points.map(point=>[
    object.position[0]+point[0]*object.size[0],
    object.position[1]+point[1]*object.size[1],
    object.position[2]+point[2]*object.size[2],
  ]);
}

function supportFaces(object) {
  const points=terrainVertices(object).map(([x,,z])=>[x,z]);
  const faces=[];
  for (let i=0;i+3<points.length;i+=2) {
    const [a,b,c,d]=points.slice(i,i+4);
    faces.push([a,c,b],[b,c,d]);
  }
  return faces;
}

function supportHeight(object,point) {
  const points=terrainVertices(object),heights=[];
  for (let i=0;i+3<points.length;i+=2) {
    const [a,b,c,d]=points.slice(i,i+4);
    for (const face of [[a,c,b],[b,c,d]]) {
      const plan=face.map(([x,,z])=>[x,z]),denominator=cross(...plan);
      const weights=[cross(point,plan[1],plan[2]),cross(plan[0],point,plan[2]),
        cross(plan[0],plan[1],point)].map(value=>value/denominator);
      if (weights.every(value=>value>=-1e-8 && value<=1+1e-8))
        heights.push(weights.reduce((sum,value,index)=>sum+value*face[index][1],0));
    }
  }
  assert.ok(heights.length,'point is outside support '+object.id);
  assert.ok(Math.max(...heights)-Math.min(...heights)<1e-7,'ambiguous support height '+object.id);
  return heights.reduce((sum,value)=>sum+value,0)/heights.length;
}

function arcSegments(rows) {
  return rows.slice(1).map((row,index)=>{
    const previous=rows[index];
    return [[previous[0],row[0],previous[1]],[previous[1],row[0],row[1]]];
  });
}

function clippedArea(subject,faces) {
  return faces.reduce((sum,face)=>{
    const polygon=intersection(subject,face);
    return sum+(polygon.length>=3 ? polygonArea(polygon) : 0);
  },0);
}

test('early heavy-truck arc still has a contiguous unsupported plan footprint',t=>{
  const arc=materialize(t);
  assert.equal(digest(JSON.stringify(arc)),'d7fcb6e692739e41a82d04df202137c91ea52ca31292b660acd4fcb599779f21');
  assert.deepEqual([arc.fixtureId,arc.revision,arc.sourceAdjacency,arc.rows.length],
    ['south-bay-i5-sr905-early-truck-arc-v1',world,[3602,4290],33]);

  const collision=git('show',world+':avenlab-server/src/assets/blocks/binational_practice_colliders.json');
  assert.equal(digest(collision),collisionSha);
  const objects=JSON.parse(collision).authored_layout.objects;
  const object=id=>objects.find(candidate=>candidate.id===id);
  const west=object('bi-sr905-west-0'),freeway=object('bi-i5-0-1'),ramp=object('bi-i5-905-ramp-0');
  assert.ok(west?.solid && freeway?.solid && ramp?.solid);
  const westFaces=supportFaces(west),freewayFaces=supportFaces(freeway);
  const segments=arcSegments(arc.rows).map((faces,index)=>{
    const result={index,areaM2:0,westM2:0,freewayM2:0,sharedM2:0,outsideM2:0};
    for (const face of faces) {
      const areaM2=polygonArea(face);
      const westM2=clippedArea(face,westFaces);
      const freewayM2=clippedArea(face,freewayFaces);
      let sharedM2=0;
      for (const westFace of westFaces) {
        const onWest=intersection(face,westFace);
        if (onWest.length<3) continue;
        sharedM2+=clippedArea(onWest,freewayFaces);
      }
      Object.assign(result,{areaM2:result.areaM2+areaM2,westM2:result.westM2+westM2,
        freewayM2:result.freewayM2+freewayM2,sharedM2:result.sharedM2+sharedM2});
    }
    result.outsideM2=Math.max(0,result.areaM2-result.westM2-result.freewayM2+result.sharedM2);
    return result;
  });
  const sum=field=>segments.reduce((total,segment)=>total+segment[field],0);
  const unsupported=segments.filter(segment=>segment.outsideM2>1e-7);
  const unsupportedIndices=unsupported.map(segment=>segment.index);
  const fullyUnsupportedIndices=segments.filter(segment=>
    segment.westM2+segment.freewayM2-segment.sharedM2<=1e-7).map(segment=>segment.index);
  const maximum=unsupported.reduce((a,b)=>a.outsideM2>b.outsideM2?a:b);
  const measured={areaM2:sum('areaM2'),westM2:sum('westM2'),freewayM2:sum('freewayM2'),
    sharedM2:sum('sharedM2'),outsideM2:sum('outsideM2'),unsupportedIndices,
    fullyUnsupportedIndices,maxUnsupportedSegment:maximum,
    receiverMinusRampM:supportHeight(west,arc.join)-supportHeight(ramp,arc.join)};
  t.diagnostic(JSON.stringify({road,world,...measured}));

  const near=(actual,expected,tolerance=1e-6)=>assert.ok(Math.abs(actual-expected)<tolerance,
    actual+' versus '+expected);
  near(measured.areaM2,111.450891);
  near(measured.outsideM2,27.852727);
  near(measured.sharedM2,0);
  near(measured.receiverMinusRampM,.030533);
  assert.deepEqual(unsupportedIndices,Array.from({length:16},(_,index)=>index),
    'unsupported footprint occupies the first contiguous half of the arc');
  assert.deepEqual(fullyUnsupportedIndices,[11,12]);
  assert.equal(maximum.index,11);
  near(maximum.outsideM2,3.482840);
  assert.ok(arc.wheelScreen.overshootM<0,'wheel-center lower bound clears only in plan');
  assert.ok(measured.outsideM2>0,'clearing the wheel bound cannot imply pavement support');
});
