import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { terrainPatch, validateTerrain } from '../src/worldBuilder/document/terrainGrid.ts';
import { objectHeight, overlapHeights, supportConflictWithin, supportSampler } from './i5-sr905-receiver-fit.mjs';
import { receiverTurn } from './i5-sr905-receiver-turn.mjs';

// Disposable widening ending at the earlier arc's first transverse edge.
function fitEdges(rows, supports) {
  const samplers = supports.map(supportSampler);
  for (const side of [0, 1]) {
    let last = 0, distance = 0;
    const stations = [0];
    for (let i = 1; i < rows.length; i++) {
      const [x,,z] = rows[i][side], prev = rows[i-1][side];
      distance += Math.hypot(x-prev[0], z-prev[2]);
      stations.push(distance);
      const hits = samplers.map(sample => sample([x,z])).filter(Number.isFinite);
      // The terminal row must still meet the directed ramp at both edges.
      if (i !== rows.length-1) {
        if (!hits.length) continue;
        rows[i][side][1] = Math.max(...hits);
      }
      const startY = rows[last][side][1], endY = rows[i][side][1];
      for (let j = last+1; j < i; j++) {
        const t = (stations[j]-stations[last]) / (distance-stations[last]);
        rows[j][side][1] = startY + t*(endY-startY);
      }
      last = i;
    }
  }
}

function gradeExtrema(rows) {
  const grade = (a,b) => (b[1]-a[1])/Math.hypot(b[0]-a[0],b[2]-a[2]);
  let along = {grade:0}, across = {grade:0};
  for (const [row, section] of rows.entries()) {
    const crossfall = grade(section[0],section[1]);
    if (Math.abs(crossfall) > Math.abs(across.grade)) across = {row,grade:crossfall};
    if (row === 0) continue;
    for (const side of [0,1]) {
      const slope = grade(rows[row-1][side],section[side]);
      if (Math.abs(slope) > Math.abs(along.grade)) along = {fromRow:row-1,toRow:row,side,grade:slope};
    }
  }
  return {along,across};
}

export function earlyTaper(revision, {fitSupport = false} = {}) {
  const arc = receiverTurn(revision, {earlierTruckArc:true});
  const read = path => JSON.parse(execFileSync('git',['show',revision+':avenlab-server/src/assets/'+path],{maxBuffer:32*1024*1024}));
  const lane = read('navigation/binational_practice.json').lanes[arc.sourceAdjacency[0]];
  const objects = read('blocks/binational_practice_colliders.json').authored_layout.objects;
  const freeway = objects.find(o=>o.id===lane.road);
  const [west,ramp] = arc.supportIds.map(id=>objects.find(o=>o.id===id));
  const dx = lane.end.x-lane.start.x, dz = lane.end.z-lane.start.z;
  const length = Math.hypot(dx,dz), ux = dx/length, uz = dz/length;
  const sx = arc.start[0]-lane.start.x, sz = arc.start[1]-lane.start.z;
  const endStation = sx*ux+sz*uz, endOffset = -sx*uz+sz*ux;
  const width = Math.hypot(...arc.rows[0][0].map((x,i)=>x-arc.rows[0][1][i]));
  assert.ok(width < endStation && endStation < length);
  const rows = Array.from({length:17}, (_,i) => {
    const t=i/16, station=width+(endStation-width)*t;
    const center=endOffset*t*t*(3-2*t);
    const point = offset => [lane.start.x+station*ux-offset*uz,lane.start.z+station*uz+offset*ux];
    // Sample the installed lane crossfall on this station and extend it across the widening.
    const innerY=objectHeight(freeway,point(-width/2)), outerY=objectHeight(freeway,point(width/2));
    return [center+width/2,center-width/2].map(offset=>{
      const [x,z]=point(offset);
      return [x,innerY+(outerY-innerY)*(offset/width+0.5),z];
    });
  });
  const approachEnd=rows.at(-1);
  const joinHeights=arc.rows.at(-1).map(p=>objectHeight(ramp,p));
  // Each edge follows a linear elevation profile in arc station. Preserve
  // the actual entry row once so both sections share the same mesh vertices.
  for (const [i,section] of arc.rows.slice(1).entries()) {
    rows.push(section.map(([x,z],side)=>[x,approachEnd[side][1]+
      (joinHeights[side]-approachEnd[side][1])*(i+1)/arc.segments,z]));
  }
  if (fitSupport) fitEdges(rows, [freeway, west, ramp]);
  const id = fitSupport ? 'south-bay-i5-sr905-support-fit-v1' : 'south-bay-i5-sr905-early-taper-arc-v1';
  const patch=terrainPatch(id,'Early truck arc approach and receiver study',rows,freeway.color,'terrain-grid','firm');
  patch.terrain.points=rows.flat().map(p=>p.map((v,i)=>(v-patch.position[i])/patch.size[i]));
  validateTerrain(patch.terrain);
  const joins=approachEnd.map(([x,y,z],i)=>({edge:i,y,planGapM:Math.hypot(x-arc.rows[0][i][0],z-arc.rows[0][i][1])}));
  assert.ok(joins.every(j=>j.planGapM<1e-8));
  return {fixtureId:patch.id, revision, sourceAdjacency:arc.sourceAdjacency, sourceRoad:freeway.id,
    arcId:arc.fixtureId, startStationM:width, endStationM:endStation, joins,
    ...(fitSupport && {grades:gradeExtrema(rows), supportConflict:supportConflictWithin(patch,[freeway,west,ramp])}),
    overlaps:Object.fromEntries([freeway,west,ramp].map(o=>[o.id,overlapHeights(patch,o)])),
    patch, patchSha256:createHash('sha256').update(JSON.stringify(patch)).digest('hex'),
    status:'inactive-pending-overlap-and-clearance-review'};
}

if (import.meta.main) console.log(JSON.stringify(earlyTaper(process.argv[2], {fitSupport:process.argv[3] === "--fit-support"}),null,2));
