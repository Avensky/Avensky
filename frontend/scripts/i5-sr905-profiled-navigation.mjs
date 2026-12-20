// Disposable source overlay. Apply replacements by index, then append in array order.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { receiverFit, supportedChord } from './i5-sr905-receiver-fit.mjs';

export function profiledNavigation(revision) {
  const fit=receiverFit(revision);
  const bytes=execFileSync('git',['show',revision+':avenlab-server/src/assets/navigation/binational_practice.json'],
    {maxBuffer:32*1024*1024});
  const navigation=JSON.parse(bytes);
  const result = profileSupportedLanes(navigation,fit.navigationReplacements,fit.replacements);
  return {...result,candidateId:'south-bay-i5-sr905-profiled-navigation-v2',releaseId:fit.releaseId,revision,
    navigationSha256:fit.navigationSha256, collisionSha256:fit.collisionSha256,
    collisionReplacementsSha256:fit.candidateSha256};
}

export function profileSupportedLanes(navigation, laneEntries, supports) {
  const appendLanes=[], appendJunctions=[], replaceLanes=[], chains=[];
  for (const {laneIndex,lane} of laneEntries) {
    const support=supports.find(o=>o.id===lane.road);
    if (!support) continue; // Keep the unmodified west receiver and its original GPS lanes.
    const points=supportedChord(support,lane);
    const laneIndices=[laneIndex], nodes=[lane.from];
    for (const point of points.slice(1,-1)) {
      nodes.push(navigation.junctions.length+appendJunctions.length);
      appendJunctions.push(point);
      laneIndices.push(navigation.lanes.length+appendLanes.length+laneIndices.length-1);
    }
    nodes.push(lane.to);
    for (let i=0;i<laneIndices.length;i++) {
      const start=points[i], end=points[i+1];
      const segment={...lane,start,end,from:nodes[i],to:nodes[i+1],
        length:Math.hypot(end.x-start.x,end.y-start.y,end.z-start.z),
        next:i+1<laneIndices.length ? [laneIndices[i+1]] : lane.next};
      assert.ok(segment.length>0);
      if (i===0) replaceLanes.push({laneIndex,lane:segment});
      else appendLanes.push(segment);
    }
    chains.push({sourceLane:laneIndex,road:lane.road,laneIndices});
  }
  const overlay={replaceLanes,appendLanes,appendJunctions};
  const lanes=[...navigation.lanes,...appendLanes];
  for (const {laneIndex,lane} of replaceLanes) lanes[laneIndex]=lane;
  const exits=new Map(chains.map(chain=>[chain.sourceLane,chain.laneIndices.at(-1)]));
  const handoffs=[];
  for (const [from,lane] of navigation.lanes.entries()) {
    for (const to of lane.next) {
      if (!exits.has(from) && !exits.has(to)) continue;
      const end=lanes[exits.get(from) ?? from].end, start=lanes[to].start;
      const controlM=Math.abs(lane.end.y-navigation.lanes[to].start.y);
      const candidateM=Math.abs(end.y-start.y);
      handoffs.push({from,to,planDistanceM:Math.hypot(end.x-start.x,end.z-start.z),
        controlM,candidateM,increaseM:candidateM-controlM});
    }
  }
  const status=handoffs.some(row=>row.increaseM>1e-8)
    ? 'blocked-successor-height-review' : 'offline-successor-envelope-pass';
  return {status,handoffs,chains,overlay,
    navigationOverlaySha256:createHash('sha256').update(JSON.stringify(overlay)).digest('hex')};
}

if (import.meta.main) console.log(JSON.stringify(profiledNavigation(process.argv[2]),null,2));
