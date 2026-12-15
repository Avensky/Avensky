// Stationary stock BRZ cross-section of the isolated west receiver draft.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {addExteriorCollider, probeArcChord} from './brz-receiver-support.mjs';

const generatorRevision = '9605fa81cab2ca7af567cf6d1e80abd79659839b';
const fixtureSha256 = 'ef60a4690848f6e0b9041ec31489757343777958dc1e22086a90f0c3b80ae33e';

export async function sampleWestTie(fixture) {
  assert.equal(createHash('sha256').update(JSON.stringify(fixture)).digest('hex'),
    fixtureSha256, 'unexpected west tie geometry, ownership or source revision');
  const R = createRequire(new URL('../../frontend/package.json', import.meta.url))('@dimforge/rapier3d-compat');
  await R.init();
  assert.equal(R.version(), '0.12.0');
  const world = new R.World({x:0, y:0, z:0});
  try {
    addExteriorCollider(world, R, {fixtureId:fixture.fixtureId, exterior:fixture.surface});
    addExteriorCollider(world, R, {fixtureId:fixture.receiverId, exterior:fixture.retainedWest});
    // First triangle spans the width (a -> b) and first metre of travel (a -> c).
    const [a,b,c] = fixture.surface[0];
    const unit = p => {
      const length = Math.hypot(p[0]-a[0], p[2]-a[2]);
      return {x:(p[0]-a[0])/length, z:(p[2]-a[2])/length};
    };
    const across = unit(b), forward = unit(c);
    const [edgeX,y,edgeZ] = fixture.sideStep.xyz;
    function pose(insetM) {
      const x = edgeX + insetM*across.x, z = edgeZ + insetM*across.z;
      const chord = [{x,y,z}, {x:x+forward.x, y, z:z+forward.z}];
      return probeArcChord(world, R, chord, 0, 0).witness;
    }
    return {generatorRevision, fixtureSha256, sourceRevision:fixture.revision,
      fixtureId:fixture.fixtureId, stationM:fixture.sideStep.stationM,
      centered:pose(Math.hypot(b[0]-a[0], b[2]-a[2])/2), inset035:pose(.35)};
  } finally {
    world.free();
  }
}

if (import.meta.main) {
  console.log(JSON.stringify(await sampleWestTie(JSON.parse(readFileSync(process.argv[2], 'utf8'))), null, 2));
}
