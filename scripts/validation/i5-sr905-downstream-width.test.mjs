import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync, mkdirSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import test from 'node:test';

const candidate = 'da5f8723e8651a16d749e8a0c894afd70464ec32';
const world = 'f786ff72879b2acc134aae3755ae703cfd0e4f34';
const git = (...args) => execFileSync('git', args, {maxBuffer:64 * 1024 * 1024});
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

test('SR-905 downstream trial grade across a 1.6 m diagnostic strip', async t => {
  const temp = mkdtempSync(join(tmpdir(),'downstream-width-'));
  t.after(() => rmSync(temp, {recursive:true, force:true}));
  function extract(revision, paths) {
    const dir = join(temp, revision);
    mkdirSync(dir);
    execFileSync('tar',['-xf','-','-C',dir],{input:git('archive',revision,...paths)});
    return dir;
  }
  const builder = extract(candidate,['frontend/scripts/i5-sr905-*.mjs',
    'frontend/src/worldBuilder/document','frontend/tests/fixtures/i5-sr905-road-release.json']);
  const fixture = JSON.parse(execFileSync(process.execPath,
    [join(builder,'frontend/scripts/i5-sr905-upstream-return.mjs'),world]));
  assert.equal(fixture.status,'inactive-source-study');
  assert.equal(fixture.revision,world);
  assert.equal(fixture.worldId,'binational_practice');
  const bytes = git('show',world+':avenlab-server/src/assets/blocks/binational_practice_colliders.json');
  assert.equal(hash(bytes),'afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9');
  assert.equal(hash(bytes),fixture.collisionSha256);
  const navigation = git('show',world+':avenlab-server/src/assets/navigation/binational_practice.json');
  assert.equal(hash(navigation),fixture.navigationSha256);
  const {lanes} = JSON.parse(navigation);
  assert.deepEqual(fixture.sourceAdjacency,[3602,4290]);
  assert.ok(lanes[3602].next.includes(4290));
  assert.equal(lanes[3602].road,'bi-i5-0-1');
  assert.equal(lanes[4155].road,'bi-sr905-west-0');
  const source = extract(world,['frontend/src/worldBuilder/document',
    'frontend/src/worldBuilder/generation/landSurvey.ts','frontend/src/worldBuilder/generation/terrainCuts.ts']);
  const {landSurvey} = await import(pathToFileURL(join(source,'frontend/src/worldBuilder/generation/landSurvey.ts')));
  const {objects} = JSON.parse(bytes).authored_layout;
  const survey = id => {
    const matches = objects.filter(o=>o.id===id);
    assert.equal(matches.length,1);
    return landSurvey(matches);
  };
  const west = survey(lanes[4155].road), freeway = survey(lanes[3602].road);
  const {high,relocatedLow,limitPct} = fixture.downstreamTrial;
  const dx = relocatedLow[0]-high[0], dz = relocatedLow[2]-high[2];
  const run = Math.hypot(dx,dz);
  const shifted = (point, offsetM) => [point[0]-offsetM*dz/run, point[2]+offsetM*dx/run];
  const sections = [-0.8,0,0.8].map(offsetM => {
    const endXZ = shifted(relocatedLow,offsetM);
    const startY = west(...shifted(high,offsetM)), endY = freeway(...endXZ) ?? null;
    assert.ok(Number.isFinite(startY));
    return {offsetM,startY,endXZ,endY,gradePct:endY === null ? null : 100*(startY-endY)/run};
  });
  const firstMissMm = Array.from({length:801}, (_,mm)=>mm).find(mm =>
    freeway(...shifted(relocatedLow,-mm/1000)) === undefined);
  t.diagnostic(JSON.stringify({run,sections,firstMissMm}));
  assert.equal(sections[0].endY,null);
  assert.equal(firstMissMm,1);
  assert.ok(Math.abs(sections[2].gradePct-9.740438229)<1e-7);
  assert.equal(limitPct,10);
  assert.ok(Math.abs(sections[1].gradePct-limitPct)<1e-7);
  if (process.env.SR905_REQUIRE_STRIP_SUPPORT === '1') {
    for (const s of sections) assert.ok(s.endY !== null && s.gradePct <= limitPct+1e-7,
      `I-5 tie at offset ${s.offsetM} m, X/Z ${s.endXZ}, height ${s.endY}, grade ${s.gradePct}`);
  }
});
