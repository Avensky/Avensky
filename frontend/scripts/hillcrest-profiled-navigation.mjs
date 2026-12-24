// Disposable navigation overlay for the two fitted Hillcrest supports.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {longTransition} from './hillcrest-long-transition.mjs';
import {profileSupportedLanes} from './i5-sr905-profiled-navigation.mjs';

export function hillcrestNavigation() {
  const revision = '7cc96f12bbcbbef8f4d61c4bbb5265a48b96c1dd';
  const fit = longTransition({fitOutlet:true});
  const navPath = 'avenlab-server/src/assets/navigation/binational_practice.json';
  const collisionPath = 'avenlab-server/src/assets/blocks/binational_practice_colliders.json';
  for (const path of [navPath,collisionPath]) {
    const blob = rev => execFileSync('git',['rev-parse',rev+':'+path],{encoding:'utf8'}).trim();
    assert.equal(blob(revision),blob(fit.revision), 'fitted geometry and navigation source must match');
  }
  const navigation = JSON.parse(execFileSync('git',['show',revision+':'+navPath],{maxBuffer:32e6}));
  const roads = new Set(fit.patches.map(patch => patch.id));
  const entries = navigation.lanes.flatMap((lane,laneIndex) => roads.has(lane.road) ? [{lane,laneIndex}] : []);
  assert.deepEqual(entries.map(entry => entry.laneIndex),[4878,4879,4880,4881]);
  return {candidateId:'hillcrest-fitted-navigation-v1',revision,collisionOverlaySha256:fit.overlaySha256,
    ...profileSupportedLanes(navigation,entries,fit.patches)};
}

if (import.meta.main) console.log(JSON.stringify(hillcrestNavigation(),null,2));
