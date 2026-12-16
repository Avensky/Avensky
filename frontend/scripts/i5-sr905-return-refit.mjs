// Disposable upstream elevation refit for the main-source 4291 -> 3608 return.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {faceGradePct} from './i5-sr905-protected-cut-blend.mjs';
import {faces as pavementFaces, supportSampler} from './i5-sr905-receiver-fit.mjs';
import {returnArc} from './i5-sr905-return-arc.mjs';
import {receiverLaneSpacing, returnSurface} from './i5-sr905-return-surface.mjs';
import {outwardSection, worldRevision} from './i5-sr905-return-taper.mjs';
import {area, intersection} from './i5-sr905-support-footprint.mjs';

const plan = face => face.map(([x,,z]) => [x,z]);
const direction = lane => {
  const x=lane.end.x-lane.start.x, z=lane.end.z-lane.start.z;
  const length=Math.hypot(x,z);
  assert.ok(length>0);
  return {x:x/length,z:z/length,length};
};

const sourceRows = triangles => {
  const rows=[[triangles[0][0],triangles[0][2]]];
  for (let i=1;i<triangles.length;i+=2) rows.push(triangles[i].slice(1));
  return rows;
};

function laneRow(lane,station,halfWidthM,sample) {
  const u=direction(lane);
  const center={x:lane.start.x+u.x*station,z:lane.start.z+u.z*station};
  return [-1,1].map(side => {
    const x=center.x-side*u.z*halfWidthM, z=center.z+side*u.x*halfWidthM;
    const y=sample([x,z]);
    assert.ok(Number.isFinite(y),'upstream entry left ramp pavement');
    return [x,y,z];
  });
}

function edgeLengths(rows,side) {
  const lengths=[0];
  for (let i=1;i<rows.length;i++) {
    const a=rows[i-1][side], b=rows[i][side];
    lengths.push(lengths.at(-1)+Math.hypot(b[0]-a[0],b[2]-a[2]));
  }
  return lengths;
}

function laneRectangle(lane,halfWidthM) {
  const u=direction(lane);
  const corner=(point,side)=>[point.x-side*u.z*halfWidthM,point.z+side*u.x*halfWidthM];
  const a=corner(lane.start,-1), b=corner(lane.start,1);
  const c=corner(lane.end,-1), d=corner(lane.end,1);
  return [[a,b,c],[b,c,d]];
}

function solveUpstreamExtension({fromStation,halfWidthM,ramp,fromLane,arcRows,outwardRows,limitPct}) {
  const arcLengths=[edgeLengths(arcRows,0),edgeLengths(arcRows,1)];
  const gradeAt=extensionM => {
    const entryRow=laneRow(fromLane,fromStation-extensionM,halfWidthM,ramp);
    const stripGrades=entryRow.map((entry,side)=>100*Math.abs(
      arcRows.at(-1)[side][1]-entry[1])/(extensionM+arcLengths[side].at(-1)));
    const sectionGrades=outwardRows.map(({row,section})=>100*Math.abs(
      section.boundaryY-entryRow[1][1])/
      (extensionM+arcLengths[1][row]+section.runM));
    return {entryRow,stripGrades,sectionGrades,
      gradePct:Math.max(...stripGrades,...sectionGrades)};
  };
  assert.ok(gradeAt(0).gradePct>limitPct,'existing approach unexpectedly meets limit');
  assert.ok(gradeAt(fromStation).gradePct<limitPct,'available ramp cannot meet grade limit');
  let lo=0,hi=fromStation;
  for (let i=0;i<80;i++) {
    const mid=(lo+hi)/2;
    if (gradeAt(mid).gradePct<=limitPct) hi=mid;
    else lo=mid;
  }
  return {extensionM:hi,...gradeAt(hi)};
}

export function returnRefit() {
  const source=returnSurface(worldRevision), arc=returnArc(worldRevision);
  assert.equal(source.geometrySha256,'890081039bcb6ce0c56379962871c0aafcf9740b68713e357a770c48b6a22f86');
  const asset=path=>JSON.parse(execFileSync('git',['show',
    worldRevision+':avenlab-server/src/assets/'+path],{maxBuffer:64*1024*1024}));
  const {lanes}=asset('navigation/binational_practice.json');
  const objects=asset('blocks/binational_practice_colliders.json').authored_layout.objects;
  const fromLane=lanes[4291],toLane=lanes[3608],neighborLane=lanes[3607];
  const rampObject=objects.find(object=>object.id===fromLane.road);
  const receiverObject=objects.find(object=>object.id===toLane.road);
  assert.ok(rampObject && receiverObject);
  const ramp=supportSampler(rampObject);
  const halfWidthM=receiverLaneSpacing(neighborLane,toLane)/2;
  const rows=sourceRows(source.triangles);
  const outwardRows=Array.from({length:9},(_,offset)=>{
    const row=33+offset;
    return {row,section:outwardSection(receiverObject,rows[row][1],rows[row][0])};
  });
  const solution=solveUpstreamExtension({fromStation:arc.fromStation,halfWidthM,ramp,
    fromLane,arcRows:rows,outwardRows,limitPct:3});
  const entry=laneRow(fromLane,arc.fromStation-solution.extensionM,halfWidthM,ramp);
  const planRows=[entry,...rows];
  const distances=[edgeLengths(planRows,0),edgeLengths(planRows,1)];
  const targets=rows.at(-1).map(point=>point[1]);
  const profileGrades=[
    (targets[0]-entry[0][1])/distances[0].at(-1),
    (targets[1]-entry[1][1])/distances[1].at(-1)
  ];
  const fittedRows=planRows.map((row,rowIndex)=>row.map(([x,,z],side)=>
    [x,entry[side][1]+profileGrades[side]*distances[side][rowIndex],z]));
  const triangles=[];
  for (let i=1;i<fittedRows.length;i++) {
    const [a,b]=fittedRows[i-1], [c,d]=fittedRows[i];
    triangles.push([a,c,b],[b,c,d]);
  }
  const wingRows=outwardRows.map(({row,section})=>({outer:fittedRows[row+1][1],
    boundary:section.boundaryPoint}));
  const wingTriangles=[];
  for (let i=1;i<wingRows.length;i++) {
    const a=wingRows[i-1],b=wingRows[i];
    wingTriangles.push([a.outer,b.boundary,a.boundary],[a.outer,b.outer,b.boundary]);
  }
  triangles.push(...wingTriangles);
  const neighborFaces=laneRectangle(neighborLane,halfWidthM);
  const neighborOverlapM2=triangles.reduce((sum,face)=>sum+neighborFaces.reduce(
    (faceSum,neighbor)=>faceSum+area(intersection(plan(face),neighbor)),0),0);
  const crossSlopes=fittedRows.map(row=>100*Math.abs(row[1][1]-row[0][1])/
    Math.hypot(row[1][0]-row[0][0],row[1][2]-row[0][2]));
  const grades=triangles.map(faceGradePct);
  const stripTriangleCount=(fittedRows.length-1)*2;
  const maxStripGradePct=Math.max(...grades.slice(0,stripTriangleCount));
  const maxWingGradePct=Math.max(...grades.slice(stripTriangleCount));
  const maxGradePct=Math.max(...grades),maxGradeFaceIndex=grades.indexOf(maxGradePct);
  const maxCrossSlopePct=Math.max(...crossSlopes);
  const receiverPlanes=pavementFaces(receiverObject);
  const lateralWingAreaM2=wingTriangles.reduce((sum,face)=>sum+area(plan(face)),0);
  let lateralWingCoveredM2=0;
  for (const wing of wingTriangles) for (const face of receiverPlanes) {
    lateralWingCoveredM2+=area(intersection(plan(wing),face.plan));
  }
  assert.ok(Math.abs(lateralWingCoveredM2-lateralWingAreaM2)<1e-7,
    'lateral wing left receiver pavement');
  const entrySeamErrorM=Math.max(...entry.map((point,side)=>Math.abs(point[1]-fittedRows[0][side][1])));
  const innerTerminalErrorM=Math.abs(fittedRows.at(-1)[0][1]-targets[0]);
  const boundaryErrorM=Math.max(...outwardRows.map(({section})=>
    Math.abs(section.boundaryPoint[1]-section.boundaryY)));
  return {fixtureId:'south-bay-i5-return-upstream-refit-v1',worldRevision,
    worldId:source.worldId,sourceAdjacency:source.sourceAdjacency,
    collisionSha256:source.collisionSha256,navigationSha256:source.navigationSha256,
    parentGeometrySha256:source.geometrySha256,gradeLimitPct:3,
    upstreamExtensionM:solution.extensionM,entryStationM:arc.fromStation-solution.extensionM,
    solvedLowerBoundPct:solution.gradePct,profileGradesPct:profileGrades.map(value=>100*Math.abs(value)),triangles,
    geometrySha256:createHash('sha256').update(JSON.stringify(triangles)).digest('hex'),
    stripTriangleCount,maxStripGradePct,maxWingGradePct,maxGradePct,maxGradeFaceIndex,
    maxCrossSlopePct,neighborLane:3607,neighborOverlapM2,
    lateralWingAreaM2,lateralWingCoveredM2,entrySeamErrorM,innerTerminalErrorM,boundaryErrorM,
    status:neighborOverlapM2>=1e-8 ? 'blocked-adjacent-lane-intrusion' :
      maxGradePct>3+1e-8 ? 'blocked-whole-width-face-grade' :
        'inactive-pending-independent-native-contact',
    evidence:'offline source geometry; no installed object, navigation replacement or native contact'};
}

if (import.meta.main) console.log(JSON.stringify(returnRefit(),null,2));
