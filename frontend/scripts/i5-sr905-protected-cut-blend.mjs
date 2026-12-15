// Disposable 3D blend across the lane-protected I-5/SR-905 entry cut.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {entryOwnership} from './i5-sr905-entry-ownership.mjs';
import {supportSampler} from './i5-sr905-receiver-fit.mjs';
import {area,intersection,triangles as sourceTriangles} from './i5-sr905-support-footprint.mjs';

export function faceGradePct([[ax,ay,az],[bx,by,bz],[cx,cy,cz]]) {
  const abx=bx-ax, abz=bz-az, aby=by-ay;
  const acx=cx-ax, acz=cz-az, acy=cy-ay;
  const determinant=abx*acz-abz*acx;
  assert.ok(Math.abs(determinant)>1e-10,'collapsed protected-cut triangle');
  const dx=(aby*acz-abz*acy)/determinant;
  const dz=(abx*acy-aby*acx)/determinant;
  return Math.hypot(dx,dz)*100;
}

export function protectedCutBlend(revision) {
  const control=entryOwnership(revision,{protectWestLane:true});
  const bytes=execFileSync('git',['show',revision+
    ':avenlab-server/src/assets/blocks/binational_practice_colliders.json'],{maxBuffer:32*1024*1024});
  const world=JSON.parse(bytes), object=id=>world.authored_layout.objects.find(row=>row.id===id);
  const west=object('bi-sr905-west-0'), freeway=object('bi-i5-0-1');
  const ramp=object('bi-i5-905-ramp-0');
  assert.ok(west&&freeway&&ramp,'missing protected-cut source support');
  const westY=supportSampler(west), freewayY=supportSampler(freeway);
  const [start,end]=control.edge, dx=end[0]-start[0], dz=end[1]-start[1];
  const edgeLength=Math.hypot(dx,dz);
  const edgeDistance=([x,z])=>Math.abs((dx*(z-start[1])-dz*(x-start[0]))/edgeLength);
  const faces=[];
  let protectedEdgeErrorM=0, freewayBoundaryErrorM=0;
  for(const polygon of control.cut) for(let i=1;i+1<polygon.length;i++) {
    const face=[polygon[0],polygon[i],polygon[i+1]].map(point=>{
      const westHeight=westY(point), freewayHeight=freewayY(point);
      assert.ok(Number.isFinite(westHeight)&&Number.isFinite(freewayHeight),
        'protected cut left its source support');
      const onProtectedEdge=edgeDistance(point)<1e-7;
      const y=onProtectedEdge?westHeight:freewayHeight;
      if(onProtectedEdge) protectedEdgeErrorM=Math.max(protectedEdgeErrorM,Math.abs(y-westHeight));
      else freewayBoundaryErrorM=Math.max(freewayBoundaryErrorM,Math.abs(y-freewayHeight));
      return [point[0],y,point[1]];
    });
    if(area(face.map(([x,,z])=>[x,z]))>1e-9) faces.push(face);
  }
  const grades=faces.map((face,index)=>({index,gradePct:faceGradePct(face)}));
  const worstGrade=grades.reduce((worst,row)=>row.gradePct>worst.gradePct?row:worst);
  let rampOverlapM2=0;
  for(const face of faces) for(const rampFace of sourceTriangles(ramp))
    rampOverlapM2+=area(intersection(face.map(([x,,z])=>[x,z]),rampFace));
  return {fixtureId:'south-bay-i5-sr905-lane-protected-blend-v1',revision,
    worldId:world.map_id,collisionSha256:createHash('sha256').update(bytes).digest('hex'),
    sourceFixture:control.fixtureId,sourceAdjacency:control.sourceAdjacency,
    protectedLaneId:control.laneId,protectedHalfWidthM:control.halfWidthM,
    areaM2:faces.reduce((sum,face)=>sum+area(face.map(([x,,z])=>[x,z])),0),
    triangleCount:faces.length,triangles:faces,
    geometrySha256:createHash('sha256').update(JSON.stringify(faces)).digest('hex'),
    protectedEdgeErrorM,freewayBoundaryErrorM,rampOverlapM2,worstGrade,
    trialGradeLimitPct:10,gradePass:worstGrade.gradePct<=10,
    status:'inactive-pending-grade-and-native-review',
    evidence:'source-only fitted triangle fixture; no installed geometry or native contact'};
}

if(import.meta.main) console.log(JSON.stringify(protectedCutBlend(process.argv[2]),null,2));
