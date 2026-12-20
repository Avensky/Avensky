// Offline stock BRZ wheel locations at the entry and both receiver stops.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {landSurvey} from '../../frontend/src/worldBuilder/generation/landSurvey.ts';
import {nominalWheelSupport} from './brz-shared-exit.mjs';
import {pinnedExitReplay} from './verify-brz-exit-native-report.mjs';

const main = '7cc96f12bbcbbef8f4d61c4bbb5265a48b96c1dd';
const pins = new Map([
  [main,'fbe6c1571be0c335754c82bbf87f5abab309a982'],
  [pinnedExitReplay.roadRevision,pinnedExitReplay.vehicleSetupBlob],
]);

export function sampleStation(lane,index,objects) {
  const named = objects.filter(o=>o.id===lane.road);
  assert.equal(named.length,1);
  const survey = landSurvey(named);
  const at = (x,z) => {
    const y = survey(x,z);
    assert.ok(Number.isFinite(y),'missing pavement at lane '+index);
    return {id:lane.road,y};
  };
  const center = Object.fromEntries(['x','y','z'].map(k=>[k,(lane.start[k]+lane.end[k])/2]));
  const yaw = Math.atan2(lane.end.x-lane.start.x,lane.end.z-lane.start.z);
  const centerHit = at(center.x,center.z);
  const wheels = nominalWheelSupport(center,yaw,centerHit,at);
  return {index,center,yaw,centerHit,wheels};
}

function measure(revision) {
  const git = (...args) => execFileSync('git',args,{encoding:'utf8',maxBuffer:64*1024*1024});
  const file = path => JSON.parse(git('show',revision+':avenlab-server/src/assets/'+path));
  const nav = file('navigation/binational_practice.json');
  const {authored_layout:layout} = file('blocks/binational_practice_colliders.json');
  assert.equal(nav.map_id,'binational_practice');
  assert.equal(layout.map_id,nav.map_id);
  const setup = git('rev-parse',revision+':avenlab-server/src/vehicle_setup.rs').trim();
  assert.equal(setup,pins.get(revision));
  const stations = [4291,...pinnedExitReplay.targets].map(index => {
    const lane = nav.lanes[index];
    assert.equal(lane.road,index===4291 ? 'bi-i5-905-ramp-0' : pinnedExitReplay.receiverOwner);
    if (index!==4291) assert.ok(nav.lanes[4291].next.includes(index));
    return sampleStation(lane,index,layout.objects);
  });
  return {revision,setup,stations};
}

// Run with the exact main and historical-control commits available locally.
export function compareStations() {
  const current = measure(main);
  const prior = measure(pinnedExitReplay.roadRevision);
  const deltas = current.stations.map((station,i) => {
    const before = prior.stations[i];
    const wheelHeightDeltaM = station.wheels.map((w,j) => {
      const old = before.wheels[j];
      assert.equal(old.wheel,w.wheel);
      assert.ok(Math.hypot(w.x-old.x,w.z-old.z)<1e-6,'wheel plan stations differ');
      return w.hit.y-old.hit.y;
    });
    return {lane:station.index,wheelHeightDeltaM, gpsHeightDeltaM:station.center.y-before.center.y};
  });
  return {world:'binational_practice',current,prior,deltas};
}
if (import.meta.main) console.log(JSON.stringify(compareStations(),null,2));
