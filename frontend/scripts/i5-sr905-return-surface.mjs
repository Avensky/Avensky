// Disposable lane-width pavement study for the supported 4291 -> 3608 arc.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {faceGradePct} from './i5-sr905-protected-cut-blend.mjs';
import {supportSampler} from './i5-sr905-receiver-fit.mjs';
import {roadPointBounds, supportRecord} from './i5-sr905-road-release.mjs';
import {returnArc} from './i5-sr905-return-arc.mjs';

const direction = lane => {
  const x = lane.end.x - lane.start.x, z = lane.end.z - lane.start.z;
  const length = Math.hypot(x, z);
  assert.ok(length > 0);
  return {x: x / length, z: z / length};
};

const planArea = ([[ax,,az],[bx,,bz],[cx,,cz]]) =>
  Math.abs((bx-ax)*(cz-az)-(bz-az)*(cx-ax))/2;

function pointSegmentDistance(point, lane) {
  const x = lane.end.x-lane.start.x, z = lane.end.z-lane.start.z;
  const t = Math.max(0,Math.min(1,
    ((point.x-lane.start.x)*x+(point.z-lane.start.z)*z)/(x*x+z*z)));
  return Math.hypot(point.x-lane.start.x-t*x,point.z-lane.start.z-t*z);
}

export function receiverLaneSpacing(a,b) {
  assert.equal(a.road,b.road);
  assert.deepEqual([a.from,a.to],[b.from,b.to]);
  const u=direction(a), v=direction(b), dx=b.start.x-a.start.x, dz=b.start.z-a.start.z;
  assert.ok(u.x*v.x+u.z*v.z>1-1e-10,'receiver lanes are not parallel');
  assert.ok(Math.abs(dx*u.x+dz*u.z)<1e-8,'receiver lanes do not share a cross-section');
  return Math.hypot(dx,dz);
}

export function surfaceRows(points,from,to,halfWidthM,samplers) {
  assert.ok(points.length>=3 && halfWidthM>0 && samplers.length);
  const fromDirection=direction(from), toDirection=direction(to);
  return points.map((point,index) => {
    let tangent;
    if(index===0) tangent=fromDirection;
    else if(index===points.length-1) tangent=toDirection;
    else {
      const a=points[index-1], b=points[index+1], x=b.x-a.x, z=b.z-a.z;
      const length=Math.hypot(x,z);
      assert.ok(length>0);
      tangent={x:x/length,z:z/length};
    }
    return [-1,1].map(side => {
      const x=point.x-side*tangent.z*halfWidthM;
      const z=point.z+side*tangent.x*halfWidthM;
      const supported=samplers.flatMap(({id,sample}) => {
        const y=sample([x,z]);
        return Number.isFinite(y)?[{id,y}]:[];
      });
      assert.ok(supported.length,'return surface edge left named pavement');
      const y=Math.max(...supported.map(row=>row.y));
      const owners=supported.filter(row=>Math.abs(row.y-y)<1e-7).map(row=>row.id);
      return {point:[x,y,z],owners,supportCount:supported.length};
    });
  });
}

export function returnSurface(revision) {
  const arc=returnArc(revision);
  const asset=path=>JSON.parse(execFileSync('git',['show',revision+':avenlab-server/src/assets/'+path],
    {maxBuffer:64*1024*1024}));
  const navigation=asset('navigation/binational_practice.json');
  const world=asset('blocks/binational_practice_colliders.json');
  const from=navigation.lanes[4291], to=navigation.lanes[3608];
  const spacingM=receiverLaneSpacing(navigation.lanes[3607],to);
  const halfWidthM=spacingM/2;
  const objects=world.authored_layout.objects;
  const samplers=arc.supports.map(({id})=>{
    const object=objects.find(row=>row.id===id);
    assert.ok(object,'missing return-surface support '+id);
    return {id,sample:supportSampler(object)};
  });
  const rows=surfaceRows(arc.points,from,to,halfWidthM,samplers);
  const centerlineDeviations=rows.map((row,index)=>
    Math.abs((row[0].point[1]+row[1].point[1])/2-arc.points[index].y));
  const triangles=[];
  for(let index=1;index<rows.length;index++) {
    const [a,b]=rows[index-1].map(row=>row.point), [c,d]=rows[index].map(row=>row.point);
    triangles.push([a,c,b],[b,c,d]);
  }
  assert.ok(triangles.every(face=>planArea(face)>1e-8));
  const grades=triangles.map((face,index)=>({index,gradePct:faceGradePct(face)}));
  const worstGrade=grades.reduce((worst,row)=>row.gradePct>worst.gradePct?row:worst);
  const clearanceToLane=id=>Math.min(...arc.points.map(point=>
    pointSegmentDistance(point,navigation.lanes[id])))-halfWidthM;
  const supportOwners = [...new Set(rows.flat().flatMap(row => row.owners))];
  const edgeSupportReaders = supportOwners.map(id => {
    const support = supportRecord(world.authored_layout, id);
    return {placementId:id, sourceIndex:objects.findIndex(object => object.id === id),
      sourceRecordSha256:support.recordSha256, ownerCell:support.homeCell,
      readerCells:support.bounds.cells};
  });
  const maxCenterlineDeviationM=Math.max(...centerlineDeviations);
  const worstRow=centerlineDeviations.indexOf(maxCenterlineDeviationM);
  // Preserve the source-fit envelope exercised by the pinned fixture.
  const withinSourceFit=worstGrade.gradePct<3 && maxCenterlineDeviationM<1e-6;
  return {fixtureId:'south-bay-i5-return-surface-v1',revision,worldId:world.map_id,
    collisionSha256:arc.collisionSha256,navigationSha256:arc.navigationSha256,
    sourceFixture:arc.fixtureId,sourceAdjacency:arc.sourceAdjacency,
    sourceLaneSpacingM:spacingM,halfWidthM,rowCount:rows.length,
    triangleCount:triangles.length,areaM2:triangles.reduce((sum,face)=>sum+planArea(face),0),
    triangles,geometrySha256:createHash('sha256').update(JSON.stringify(triangles)).digest('hex'),
    minSupportCount:Math.min(...rows.flat().map(row=>row.supportCount)),
    supportOwners, worstGrade,
    sectorHandoff:{cellSizeM:512, surfaceBounds:roadPointBounds(triangles.flat()), edgeSupportReaders},
    maxCenterlineDeviationM,
    centerlineWitness:{rowIndex:worstRow,arcY:arc.points[worstRow].y,
      edges:rows[worstRow].map(({point,owners})=>({point,owners}))},
    receiverNeighborClearanceM:clearanceToLane(3607),
    oppositeRampCenterClearanceM:clearanceToLane(4290),
    status:withinSourceFit?'inactive-pending-independent-swept-width-and-barrier-clearance':
      'blocked-return-surface-source-fit',
    evidence:'source-only lane-width triangle fixture; no navigation replacement or native contact'};
}

if(import.meta.main) console.log(JSON.stringify(returnSurface(process.argv[2]),null,2));
