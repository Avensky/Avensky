// Matched upright pose queries along the inner side of the inactive SR-905 strip.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {addExteriorCollider, loadProbeInputs, probeArcChord} from './brz-receiver-support.mjs';

const roadRevision='bad30b752ee072382b24732858bad52857d22eb7';
const fixtureHash='1900337839874fc7558b8a165da6e0f96aee85edf504d4f79ba9704db2814fba';

export async function measureTrimmedSeam(fixture,sourceRoot) {
  assert.equal(createHash('sha256').update(JSON.stringify(fixture)).digest('hex'),fixtureHash,
    'unexpected trimmed road fixture');
  const {R,objects,makeWorld}=await loadProbeInputs(sourceRoot);
  const [a,d]=fixture.stripFaces[0];
  // Shift 10 cm along the start edge toward the strip interior to avoid casting the center ray exactly
  // on two mesh edges. The wheels still straddle the retained-parent boundary.
  const lateral=Math.hypot(a[0]-d[0],a[2]-d[2]);
  const offset=p=>({x:p.x+.1*(a[0]-d[0])/lateral,y:p.y,z:p.z+.1*(a[2]-d[2])/lateral});
  const path=[offset({x:d[0],y:d[1],z:d[2]}),
    offset({x:fixture.maxSeam.x,y:fixture.maxSeam.stripY,z:fixture.maxSeam.z})];
  const results={};
  for(const scenario of ['installed','trimmed']) {
    const world=scenario==='installed' ? makeWorld({objects}) : new R.World({x:0,y:-9.81,z:0});
    try {
      if(scenario==='trimmed') {
        addExteriorCollider(world,R,{fixtureId:fixture.fixtureId,exterior:fixture.retained.map(row=>row.triangle)});
        addExteriorCollider(world,R,{fixtureId:'south-bay-i5-sr905-inboard-strip-v1',exterior:fixture.stripFaces});
      }
      results[scenario]={
        towardFreeway:probeArcChord(world,R,path,0),
        towardWestbound:probeArcChord(world,R,[...path].reverse(),0),
      };
    } finally {world.free();}
  }
  return {roadRevision,worldRevision:fixture.revision,fixtureHash,rapierVersion:R.version(),path,results};
}

if(import.meta.main) console.log(JSON.stringify(await measureTrimmedSeam(
  JSON.parse(readFileSync(process.argv[2],'utf8')),process.argv[3]),null,2));
