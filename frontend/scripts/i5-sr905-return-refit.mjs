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

export function laneRectangle(lane,halfWidthM) {
  const u=direction(lane);
  const corner=(point,side)=>[point.x-side*u.z*halfWidthM,point.z+side*u.x*halfWidthM];
  const a=corner(lane.start,-1), b=corner(lane.start,1);
  const c=corner(lane.end,-1), d=corner(lane.end,1);
  return [[a,b,c],[b,c,d]];
}

function gradeAtExtension({extensionM,fromStation,halfWidthM,ramp,fromLane,arcRows,outwardRows}) {
  const arcLengths=[edgeLengths(arcRows,0),edgeLengths(arcRows,1)];
  const entryRow=laneRow(fromLane,fromStation-extensionM,halfWidthM,ramp);
  const stripGrades=entryRow.map((entry,side)=>100*Math.abs(
    arcRows.at(-1)[side][1]-entry[1])/(extensionM+arcLengths[side].at(-1)));
  const sectionGrades=outwardRows.map(({row,section})=>100*Math.abs(
    section.boundaryY-entryRow[1][1])/
    (extensionM+arcLengths[1][row]+section.runM));
  return {extensionM,entryRow,stripGrades,sectionGrades,
    gradePct:Math.max(...stripGrades,...sectionGrades)};
}

function solveUpstreamExtension({fromStation,halfWidthM,ramp,fromLane,arcRows,outwardRows,limitPct}) {
  const gradeAt=extensionM=>gradeAtExtension({extensionM,fromStation,halfWidthM,
    ramp,fromLane,arcRows,outwardRows});
  assert.ok(gradeAt(0).gradePct>limitPct,'existing approach unexpectedly meets limit');
  assert.ok(gradeAt(fromStation).gradePct<limitPct,'available ramp cannot meet grade limit');
  let lo=0,hi=fromStation;
  for (let i=0;i<80;i++) {
    const mid=(lo+hi)/2;
    if (gradeAt(mid).gradePct<=limitPct) hi=mid;
    else lo=mid;
  }
  return gradeAt(hi);
}

function refitContext() {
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
  return {source,arc,fromLane,toLane,neighborLane,ramp,receiverObject,halfWidthM,rows,outwardRows};
}

function buildRefit(context,solution) {
  const {source,arc,fromLane,neighborLane,ramp,receiverObject,halfWidthM,rows,outwardRows}=context;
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

function stripRows(refit) {
  const faces=refit.triangles.slice(0,refit.stripTriangleCount);
  const rows=[[faces[0][0],faces[0][2]]];
  for (let i=1;i<faces.length;i+=2) rows.push(faces[i].slice(1));
  return rows;
}

function gradeFitAt(context,extensionM,wingStartRow,wingEndRow=41) {
  const {arc,fromLane,halfWidthM,ramp,rows,outwardRows,receiverObject,neighborLane}=context;
  const solution=gradeAtExtension({extensionM,fromStation:arc.fromStation,halfWidthM,
    ramp,fromLane,arcRows:rows,outwardRows});
  const refit=buildRefit(context,solution);
  const fittedRows=stripRows(refit);
  const receiver=supportSampler(receiverObject);
  const outerDistance=[0];
  for (let row=wingStartRow+1;row<=wingEndRow;row++) {
    const a=fittedRows[row],b=fittedRows[row+1];
    outerDistance.push(outerDistance.at(-1)+Math.hypot(b[1][0]-a[1][0],b[1][2]-a[1][2]));
  }
  const wingLengthM=outerDistance.at(-1);
  assert.ok(wingLengthM>0,'lateral wing has no longitudinal run');
  const wingRows=[];
  for (let row=wingStartRow;row<=wingEndRow;row++) {
    const [inner,outer]=fittedRows[row+1];
    const section=outwardSection(receiverObject,outer,inner);
    assert.ok(section.runM>0 && Number.isFinite(section.boundaryY),'lateral wing left receiver');
    const t=outerDistance[row-wingStartRow]/wingLengthM;
    const blend=t*t*(3-2*t);
    const x=outer[0]+t*(section.boundaryPoint[0]-outer[0]);
    const z=outer[2]+t*(section.boundaryPoint[2]-outer[2]);
    const supportY=receiver([x,z]);
    assert.ok(Number.isFinite(supportY),'lateral wing sample left receiver support');
    wingRows.push({row,outer,edge:[x,outer[1]*(1-blend)+supportY*blend,z],
      widthM:t*section.runM,supportY,section});
  }
  const wingTriangles=[];
  for (let i=1;i<wingRows.length;i++) {
    const a=wingRows[i-1],b=wingRows[i];
    const candidates=[[a.outer,b.edge,a.edge],[a.outer,b.outer,b.edge]];
    wingTriangles.push(...candidates.filter(face=>area(plan(face))>1e-9));
  }
  const stripTriangles=refit.triangles.slice(0,refit.stripTriangleCount);
  const triangles=[...stripTriangles,...wingTriangles];
  const grades=triangles.map(faceGradePct);
  const stripGrades=grades.slice(0,stripTriangles.length);
  const wingGrades=grades.slice(stripTriangles.length);
  const neighborFaces=laneRectangle(neighborLane,halfWidthM);
  const neighborOverlapM2=triangles.reduce((sum,face)=>sum+neighborFaces.reduce(
    (faceSum,neighbor)=>faceSum+area(intersection(plan(face),neighbor)),0),0);
  const receiverPlanes=pavementFaces(receiverObject);
  const wingAreaM2=wingTriangles.reduce((sum,face)=>sum+area(plan(face)),0);
  let wingCoveredM2=0;
  for (const wing of wingTriangles) for (const face of receiverPlanes)
    wingCoveredM2+=area(intersection(plan(wing),face.plan));
  const supportOffsets=wingRows.flatMap(({outer,edge,supportY})=>[
    outer[1]-receiver([outer[0],outer[2]]),edge[1]-supportY]);
  const startSeamErrorM=Math.hypot(...wingRows[0].edge.map((value,index)=>value-wingRows[0].outer[index]));
  const endBoundaryErrorM=Math.hypot(...wingRows.at(-1).edge.map(
    (value,index)=>value-wingRows.at(-1).section.boundaryPoint[index]));
  const maxGradePct=Math.max(...grades);
  return {extensionM,entryStationM:arc.fromStation-extensionM,wingStartRow,wingEndRow,
    wingLengthM,wingMaxWidthM:Math.max(...wingRows.map(row=>row.widthM)),
    wingTriangleCount:wingTriangles.length,wingAreaM2,wingCoveredM2,
    maxStripGradePct:Math.max(...stripGrades),maxWingGradePct:Math.max(...wingGrades),
    maxGradePct,maxGradeFaceIndex:grades.indexOf(maxGradePct),
    neighborOverlapM2,minSupportOffsetM:Math.min(...supportOffsets),
    maxSupportOffsetM:Math.max(...supportOffsets),startSeamErrorM,endBoundaryErrorM,
    triangles};
}

export function returnGradeFit() {
  const context=refitContext(),limitPct=3;
  let fitted=null;
  const attempts=[];
  // Row 21 is the first source row whose outward ray reaches the I-5 receiver.
  // The entry surface is not monotone as it moves along the rising ramp, so a
  // binary feasibility search would miss the best whole-face fit. Bracket the
  // minimum for each possible wing length, then refine that local interval.
  for (let wingStartRow=33;wingStartRow>=21;wingStartRow--) {
    const steps=64,minExtensionM=1e-4,samples=[];
    for (let i=0;i<=steps;i++) {
      const extensionM=minExtensionM+(context.arc.fromStation-minExtensionM)*i/steps;
      samples.push(gradeFitAt(context,extensionM,wingStartRow));
    }
    let index=0;
    for (let i=1;i<samples.length;i++)
      if (samples[i].maxGradePct<samples[index].maxGradePct) index=i;
    let best=samples[index];
    if (index>0 && index<steps) {
      let lo=minExtensionM+(context.arc.fromStation-minExtensionM)*(index-1)/steps;
      let hi=minExtensionM+(context.arc.fromStation-minExtensionM)*(index+1)/steps;
      const ratio=(Math.sqrt(5)-1)/2;
      let a=hi-ratio*(hi-lo),b=lo+ratio*(hi-lo);
      let atA=gradeFitAt(context,a,wingStartRow),atB=gradeFitAt(context,b,wingStartRow);
      for (let i=0;i<48;i++) {
        if (atA.maxGradePct<=atB.maxGradePct) {
          hi=b;b=a;atB=atA;a=hi-ratio*(hi-lo);atA=gradeFitAt(context,a,wingStartRow);
        } else {
          lo=a;a=b;atA=atB;b=lo+ratio*(hi-lo);atB=gradeFitAt(context,b,wingStartRow);
        }
      }
      best=atA.maxGradePct<=atB.maxGradePct?atA:atB;
    }
    attempts.push({wingStartRow,wingLengthM:best.wingLengthM,
      extensionM:best.extensionM,maxGradePct:best.maxGradePct,
      maxStripGradePct:best.maxStripGradePct,maxWingGradePct:best.maxWingGradePct});
    if (!fitted || best.maxGradePct<fitted.maxGradePct-1e-10 ||
      (Math.abs(best.maxGradePct-fitted.maxGradePct)<=1e-10 &&
        best.wingLengthM<fitted.wingLengthM)) fitted=best;
  }
  // Row reconstruction uses the original strip order internally. Orient only
  // the final contact mesh, preserving each face index and fitted vertex.
  const triangles=fitted.triangles.map(([a,b,c])=>{
    const normalY=(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]);
    assert.ok(Number.isFinite(normalY) && normalY!==0,'degenerate return contact face');
    return normalY>0 ? [a,b,c] : [a,c,b];
  });
  const geometrySha256=createHash('sha256').update(JSON.stringify(triangles)).digest('hex');
  const coveredErrorM2=Math.abs(fitted.wingAreaM2-fitted.wingCoveredM2);
  const status=fitted.maxGradePct>limitPct+1e-8 ? 'blocked-whole-width-face-grade' :
    fitted.neighborOverlapM2>=1e-8 ? 'blocked-adjacent-lane-intrusion' :
      coveredErrorM2>=1e-7 ? 'blocked-incomplete-receiver-support' :
        fitted.minSupportOffsetM < -1e-8 ? 'blocked-receiver-cut' :
          'inactive-pending-independent-native-contact';
  return {fixtureId:'south-bay-i5-return-3d-grade-fit-v1',worldRevision,
    worldId:context.source.worldId,sourceAdjacency:context.source.sourceAdjacency,
    collisionSha256:context.source.collisionSha256,navigationSha256:context.source.navigationSha256,
    parentGeometrySha256:context.source.geometrySha256,gradeLimitPct:limitPct,
    ...fitted,triangles,geometrySha256,wingCoveredErrorM2:coveredErrorM2,solveAttempts:attempts,status,
    evidence:'offline source geometry; no installed object, navigation replacement or native contact'};
}

export function returnRefit() {
  const context=refitContext();
  const {arc,fromLane,halfWidthM,ramp,rows,outwardRows}=context;
  const solution=solveUpstreamExtension({fromStation:arc.fromStation,halfWidthM,ramp,
    fromLane,arcRows:rows,outwardRows,limitPct:3});
  return buildRefit(context,solution);
}

if (import.meta.main) console.log(JSON.stringify(
  process.argv.includes('--grade-fit')?returnGradeFit():returnRefit(),null,2));
