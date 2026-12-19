import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {makeWorld} from '../../frontend/tests/fixtures/threeCityCollisionWorld.mjs';

const rapier = createRequire(new URL('../../frontend/package.json', import.meta.url))('@dimforge/rapier3d-compat');
const worldSha = 'f786ff72879b2acc134aae3755ae703cfd0e4f34';
const roadSha = 'e470fbbe46118f5bbfc899558c74e8a1a222f736';
const hash = data => createHash('sha256').update(data).digest('hex');
const git = (...args) => execFileSync('git', args, {maxBuffer:64*1024*1024});

// This straight segment between distinct lane endpoints is a diagnostic path.
// It is not an observed vehicle trajectory or a claim about steering.
function sampleConnector(objects, from, to) {
  const world = makeWorld({objects});
  const owners = {}, changes = [], endpoints = [];
  let previous, worst;
  try {
    for (let station = 0; station <= 100; station++) {
      const [x,y,z] = ['x','y','z'].map(k => from[k] + (to[k]-from[k])*station/100);
      const ray = new rapier.Ray({x,y:y+3,z}, {x:0,y:-1,z:0});
      const hit = world.castRay(ray,6,true);
      assert.ok(hit, 'missing named pavement at station '+station);
      const owner = hit.collider.parent().userData.id, surfaceY = ray.origin.y-hit.toi;
      const residualM = y-surfaceY;
      if (station === 0 || station === 100) {
        const layers = {};
        for (const object of objects) {
          const layer = world.castRay(ray,6,true,undefined,undefined,undefined,undefined,
            collider => collider.parent().userData.id === object.id);
          if (layer) layers[object.id] = ray.origin.y-layer.toi;
        }
        endpoints.push({station,gpsY:y,layers});
      }
      if (!worst || Math.abs(residualM)>Math.abs(worst.residualM)) worst={station,x,z,surfaceY,residualM,owner};
      if (previous && previous.owner !== owner) changes.push({station,from:previous.owner,to:owner,
        sampledHeightChangeM:surfaceY-previous.surfaceY});
      owners[owner]=(owners[owner]??0)+1;
      previous={owner,surfaceY};
    }
    return {owners,changes,worst,endpoints};
  } finally { world.free(); }
}

test('independently probe the profiled I-5 exit connector 3600 to 4290', async t => {
  const dir = mkdtempSync(join(tmpdir(),'sr905-successor-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const scripts = ['profiled-navigation','receiver-fit','support-footprint'].map(s=>'frontend/scripts/i5-sr905-'+s+'.mjs');
  const manifest='frontend/tests/fixtures/i5-sr905-road-release.json';
  execFileSync('tar',['-xf','-','-C',dir],{input:git('archive',roadSha,'--',...scripts,manifest,'frontend/src/worldBuilder/document')});
  const generate = script => JSON.parse(execFileSync(process.execPath,[join(dir,script),worldSha]));
  const profile=generate(scripts[0]), fit=generate(scripts[1]);
  const release=JSON.parse(readFileSync(join(dir,manifest)));
  const read = (path, expected) => {
    const bytes=git('show',worldSha+':avenlab-server/src/assets/'+path);
    assert.equal(hash(bytes),expected);
    return JSON.parse(bytes);
  };
  const nav=read('navigation/binational_practice.json',release.navigationSha256);
  const map=read('blocks/binational_practice_colliders.json',release.collisionSha256);
  assert.equal(hash(JSON.stringify(profile.overlay)),'bfdf291f13e739fc34660d3c0f8d4f81560fac94b408ee4b7bb1d32c4ca167e0');
  assert.equal(hash(JSON.stringify(fit.replacements)),'09c56630774320a0aaeaee809fdc0ecb1e0ecf05619e0a7b4fc32d20e071c7aa');
  const source=release.supports.map(({id,recordSha256})=>{
    const object=map.authored_layout.objects.find(o=>o.id===id);
    assert.equal(hash(JSON.stringify(object)),recordSha256);
    return object;
  });
  const fitted=source.map(o=>fit.replacements.find(r=>r.id===o.id)??o);
  const lane=nav.lanes[3600], target=nav.lanes[4290];
  assert.ok(lane.next.includes(4290));
  assert.ok(!profile.overlay.replaceLanes.some(r=>r.laneIndex===3600));
  const revised=profile.overlay.replaceLanes.find(r=>r.laneIndex===4290).lane;
  assert.equal(revised.from,lane.to);
  assert.equal(revised.start.x,target.start.x);
  assert.equal(revised.start.z,target.start.z);
  await rapier.init();
  const control=sampleConnector(source,lane.end,target.start);
  const candidate=sampleConnector(fitted,lane.end,revised.start);
  t.diagnostic(JSON.stringify({worldSha,roadSha,control,candidate}));
  assert.deepEqual(control.owners,{'bi-sr905-west-0':101});
  assert.deepEqual(candidate.owners,{[revised.road]:101});
  const [entry,exit]=candidate.endpoints;
  const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<.0001,actual+' versus '+expected);
  near(entry.gpsY,entry.layers[lane.road]);
  near(entry.layers[revised.road]-entry.layers[lane.road],.246089);
  near(exit.gpsY,exit.layers[revised.road]);
  near(exit.layers[revised.road]-exit.layers[lane.road],.274478);
  near(control.worst.residualM,-.244217);
  near(candidate.worst.residualM,-.246089);
});
