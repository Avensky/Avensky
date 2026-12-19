import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';

const worldSha = 'f786ff72879b2acc134aae3755ae703cfd0e4f34';
const roadSha = 'fe37e968a01e4c5c00332b9d6a662388882fcf66';
const collisionSha = 'afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9';
const navigationSha = '361d9424ddedd0cefd751174e4da857a7dc44049a6857aa694e585ee6a32c99f';
const candidateSha = '09c56630774320a0aaeaee809fdc0ecb1e0ecf05619e0a7b4fc32d20e071c7aa';
const navigationOverlaySha = 'bfdf291f13e739fc34660d3c0f8d4f81560fac94b408ee4b7bb1d32c4ca167e0';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const git = (...args) => execFileSync('git',args,{maxBuffer:64*1024*1024});
const cross = (a,b,c) => (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);

function vertices(object) {
  assert.equal(object.yaw,0);
  assert.equal(object.terrain.columns,2);
  return object.terrain.points.map(point => point.map((value,axis) =>
    object.position[axis]+value*object.size[axis]));
}

function faces(object) {
  const points=vertices(object), result=[];
  for (let i=0;i+3<points.length;i+=2) {
    const [a,b,c,d]=points.slice(i,i+4);
    result.push([a,c,b],[b,c,d]);
  }
  return result;
}

function height(face,[x,z]) {
  const plan=face.map(([px,,pz])=>[px,pz]);
  const denominator=cross(plan[0],plan[1],plan[2]);
  assert.ok(Math.abs(denominator)>1e-10);
  const weights=[
    cross([x,z],plan[1],plan[2])/denominator,
    cross(plan[0],[x,z],plan[2])/denominator,
    cross(plan[0],plan[1],[x,z])/denominator,
  ];
  return weights.reduce((sum,weight,index)=>sum+weight*face[index][1],0);
}

function clip(subject,clipper) {
  const orientation=Math.sign(cross(clipper[0],clipper[1],clipper[2]));
  let output=subject;
  for (let i=0;i<clipper.length;i++) {
    const edgeA=clipper[i], edgeB=clipper[(i+1)%clipper.length], input=output;
    output=[];
    const side=point=>orientation*cross(edgeA,edgeB,point);
    for (let j=0;j<input.length;j++) {
      const current=input[j], previous=input[(j+input.length-1)%input.length];
      const currentSide=side(current), previousSide=side(previous);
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

function polygonArea(polygon) {
  return Math.abs(polygon.reduce((sum,point,index)=>{
    const next=polygon[(index+1)%polygon.length];
    return sum+point[0]*next[1]-point[1]*next[0];
  },0))/2;
}

function overlap(left,right) {
  let areaM2=0,minimumM=Infinity,maximumM=-Infinity;
  for (const leftFace of faces(left)) for (const rightFace of faces(right)) {
    const leftPlan=leftFace.map(([x,,z])=>[x,z]);
    const rightPlan=rightFace.map(([x,,z])=>[x,z]);
    const polygon=clip(leftPlan,rightPlan);
    const area=polygon.length<3 ? 0 : polygonArea(polygon);
    if (area<=1e-9) continue;
    areaM2+=area;
    for (const point of polygon) {
      const delta=height(leftFace,point)-height(rightFace,point);
      minimumM=Math.min(minimumM,delta);
      maximumM=Math.max(maximumM,delta);
    }
  }
  assert.ok(areaM2>0,'expected overlapping pavement');
  return {areaM2,minimumM,maximumM,crossesHeight:minimumM<=0 && maximumM>=0};
}

test('independently bound the fitted I-5 exit pavement overlap', t=>{
  const scratch=mkdtempSync(join(tmpdir(),'i5-exit-overlap-'));
  t.after(()=>rmSync(scratch,{recursive:true,force:true}));
  const generator='frontend/scripts/i5-sr905-receiver-fit.mjs';
  const profileGenerator='frontend/scripts/i5-sr905-profiled-navigation.mjs';
  execFileSync('tar',['-xf','-','-C',scratch],{input:git('archive',roadSha,'--',generator,profileGenerator,
    'frontend/scripts/i5-sr905-support-footprint.mjs','frontend/src/worldBuilder/document',
    'frontend/tests/fixtures/i5-sr905-road-release.json')});
  const fit=JSON.parse(execFileSync(process.execPath,[join(scratch,generator),worldSha]));
  const profile=JSON.parse(execFileSync(process.execPath,[join(scratch,profileGenerator),worldSha]));
  const collision=git('show',worldSha+':avenlab-server/src/assets/blocks/binational_practice_colliders.json');
  const navigation=git('show',worldSha+':avenlab-server/src/assets/navigation/binational_practice.json');
  assert.equal(hash(collision),collisionSha);
  assert.equal(hash(navigation),navigationSha);
  assert.equal(hash(JSON.stringify(fit.replacements)),candidateSha);
  assert.equal(hash(JSON.stringify(profile.overlay)),navigationOverlaySha);
  const objects=JSON.parse(collision).authored_layout.objects;
  const lanes=JSON.parse(navigation).lanes;
  const source=id=>objects.find(object=>object.id===id);
  const replacement=id=>fit.replacements.find(object=>object.id===id);
  const freeway=source('bi-i5-0-1'), controlRamp=source('bi-i5-905-ramp-0');
  const fittedRamp=replacement('bi-i5-905-ramp-0');
  const control=overlap(controlRamp,freeway), candidate=overlap(fittedRamp,freeway);
  const from=lanes[3600];
  const to=profile.overlay.replaceLanes.find(replacement=>replacement.laneIndex===4290).lane;
  assert.ok(from.next.includes(4290));
  assert.equal(from.to,to.from);
  assert.equal(from.road,freeway.id);
  assert.equal(to.road,fittedRamp.id);
  const runM=Math.hypot(to.start.x-from.end.x,to.start.z-from.end.z);
  const gpsChordGradePct=100*(to.start.y-from.end.y)/runM;
  t.diagnostic(JSON.stringify({worldSha,roadSha,movement:[3600,4290],runM,gpsChordGradePct,
    control,candidate}));
  const near=(actual,expected,tolerance=1e-6)=>assert.ok(Math.abs(actual-expected)<tolerance,
    actual+' versus '+expected);
  near(control.areaM2,164.874913);
  near(control.minimumM,-.008165);
  near(control.maximumM,.491774);
  assert.equal(control.crossesHeight,true);
  near(candidate.areaM2,164.874913);
  near(candidate.minimumM,.104803);
  near(candidate.maximumM,.581968);
  assert.equal(candidate.crossesHeight,false);
  near(runM,2.875509);
  near(gpsChordGradePct,9.464216);
});
