// Stationary stock BRZ cross-section of the isolated west receiver draft.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {addExteriorCollider, loadProbeInputs, probeArcChord} from './brz-receiver-support.mjs';

const trials = new Map([
  ['ef60a4690848f6e0b9041ec31489757343777958dc1e22086a90f0c3b80ae33e',
    '9605fa81cab2ca7af567cf6d1e80abd79659839b'],
  ['a5b69d41e39624accc8c923c919451c168ba804ca7acae9e4a492522f7e448a4',
    '7d852298aa31a602306d8678bca4a293001820ce'],
]);
// Same horizontal poses and ray origin across both generated surfaces.
const edge = [1080.6343219700807, 4.718793864931426, 2084.548556155402];
const entry = [1078.6669084711923, 5.247024985505861, 2085.529244794073];

export async function sampleWestTie(fixture, sourceRoot) {
  const fixtureSha256 = createHash('sha256').update(JSON.stringify(fixture)).digest('hex');
  const generatorRevision = trials.get(fixtureSha256);
  assert.ok(generatorRevision, 'unexpected west tie geometry, ownership or source revision');
  const source = sourceRoot && await loadProbeInputs(sourceRoot);
  const R = source?.R ?? createRequire(new URL('../../frontend/package.json', import.meta.url))('@dimforge/rapier3d-compat');
  if (!source) await R.init();
  assert.equal(R.version(), '0.12.0');
  function sample(world, replaceReceiver) {
    try {
      if (replaceReceiver) {
        addExteriorCollider(world, R, {fixtureId:fixture.fixtureId, exterior:fixture.surface});
        addExteriorCollider(world, R, {fixtureId:fixture.receiverId, exterior:fixture.retainedWest});
      }
      // First triangle spans the width (a -> b) and first metre of travel (a -> c).
      const [a,b,c] = fixture.surface[0];
      const unit = p => {
        const length = Math.hypot(p[0]-a[0], p[2]-a[2]);
        return {x:(p[0]-a[0])/length, z:(p[2]-a[2])/length};
      };
      const across = unit(b), forward = unit(c);
      function pose([baseX,y,baseZ], insetM, stationOffsetM = 0) {
        const x = baseX + insetM*across.x + stationOffsetM*forward.x;
        const z = baseZ + insetM*across.z + stationOffsetM*forward.z;
        const chord = [{x,y,z}, {x:x+forward.x, y, z:z+forward.z}];
        return probeArcChord(world, R, chord, 0, 0).witness;
      }
      const poses = {centered:pose(edge, Math.hypot(b[0]-a[0], b[2]-a[2])/2), inset035:pose(edge,.35)};
      if (fixture.fixtureId === 'south-bay-i5-sr905-ramp-protected-west-v1') {
        poses.entry = pose(entry,0);
        poses.entryForward = pose(entry,0,.05);
        poses.entryBackward = pose(entry,0,-.05);
        poses.entryAcrossPlus = pose(entry,.05);
        poses.entryAcrossMinus = pose(entry,-.05);
      }
      return poses;
    } finally {
      world.free();
    }
  }
  const receipt = {generatorRevision, fixtureSha256, sourceRevision:fixture.revision,
    fixtureId:fixture.fixtureId, stationM:1.9500283293636471};
  if (!source) return {...receipt, ...sample(new R.World({x:0, y:0, z:0}), true)};
  const surroundings = source.objects.filter(object => object.id !== fixture.receiverId);
  assert.equal(surroundings.length, source.objects.length - 1);
  return {...receipt, installed:sample(source.makeWorld({objects:source.objects}), false),
    replacement:sample(source.makeWorld({objects:surroundings}), true)};
}

if (import.meta.main) {
  console.log(JSON.stringify(await sampleWestTie(JSON.parse(readFileSync(process.argv[2], 'utf8')), process.argv[3]), null, 2));
}
