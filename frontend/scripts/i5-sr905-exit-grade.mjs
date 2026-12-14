// Source-only review of the existing directed handoff, in game metres.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {profiledNavigation} from './i5-sr905-profiled-navigation.mjs';
import {firstPavementEntry, overlapHeights, receiverFit, supportedChord} from './i5-sr905-receiver-fit.mjs';

export function exitGrade(revision) {
  const fit=receiverFit(revision), profile=profiledNavigation(revision);
  const read=path=>JSON.parse(execFileSync('git',['show',revision+':avenlab-server/src/assets/'+path],{maxBuffer:32*1024*1024}));
  const objects=read('blocks/binational_practice_colliders.json').authored_layout.objects;
  const lanes=read('navigation/binational_practice.json').lanes;
  const from=lanes[3600], to=profile.overlay.replaceLanes.find(r=>r.laneIndex===4290).lane;
  assert.ok(from.next.includes(4290) && from.to===to.from);
  assert.ok(!profile.overlay.replaceLanes.some(r=>r.laneIndex===3600));
  const freeway=objects.find(o=>o.id===from.road), ramp=fit.replacements.find(o=>o.id===to.road);
  const west=objects.find(o=>o.id==='bi-sr905-west-0');
  const chord={start:from.end,end:to.start};
  function grade(a,b) {
    const run=Math.hypot(b.x-a.x,b.z-a.z);
    assert.ok(run>0);
    return 100*(b.y-a.y)/run;
  }
  function surface(object) {
    const stations=supportedChord(object,chord);
    return {id:object.id,stations,gradesPct:stations.slice(1).map((p,i)=>grade(stations[i],p))};
  }
  const rampMinusFreeway=overlapHeights(ramp,freeway);
  const approachEntries=[west,ramp].map(object=>{
    const entry=firstPavementEntry(object,from);
    assert.ok(entry,'expected the incoming I-5 lane to reach '+object.id);
    const end={x:entry.plan[0],z:entry.plan[1]};
    const freewayY=supportedChord(freeway,{start:from.start,end}).at(-1).y;
    return {road:object.id,...entry,freewayY,aboveFreewayM:entry.surfaceY-freewayY};
  });
  return {revision,releaseId:fit.releaseId,candidateId:profile.candidateId,
    status:rampMinusFreeway.crosses ? 'review-tie-width-and-clearance' : 'blocked-no-equal-height-tie',
    collisionOverlaySha256:fit.candidateSha256,navigationOverlaySha256:profile.navigationOverlaySha256,
    movement:[3600,4290],gpsChordGradePct:grade(chord.start,chord.end),
    freeway:surface(freeway),ramp:surface(ramp),west:surface(west),
    rampMinusFreeway,approachEntries,
    controlRampMinusFreeway:overlapHeights(objects.find(o=>o.id===to.road),freeway)};
}

if (import.meta.main) console.log(JSON.stringify(exitGrade(process.argv[2]),null,2));
