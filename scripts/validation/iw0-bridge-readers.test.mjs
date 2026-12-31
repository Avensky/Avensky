import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const target = resolve(process.env.IW0_CHECKOUT ?? '.');
const revision = '95e47faf931b7be80dd8211f93064083bdef700f';
const sourcePath = 'avenlab-server/src/assets/blocks/binational_practice_colliders.json';
const bridgeId = 'bay-bridge-1';

test('IW0 source selection retains the installed Coronado deck for its last remote reader', async t => {
  const git = (...args) => execFileSync('git', ['-C', target, ...args], { encoding:'utf8' }).trim();
  assert.equal(git('rev-parse','HEAD'), revision);
  assert.equal(git('status','--porcelain','--','scripts','frontend/src','avenlab-server/src'), '');
  const source = readFileSync(resolve(target, sourcePath), 'utf8');
  const hash = createHash('sha256').update(source).digest('hex');
  assert.equal(hash, 'afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9');
  const { auditWorldResidency } = await import(pathToFileURL(resolve(target,'scripts/report-world-residency.mjs')));
  const doc = JSON.parse(source);
  const deck = doc.authored_layout.objects.find(o => o.id === bridgeId);
  assert.equal(deck.terrain.columns,2);
  assert.equal(deck.yaw,0);
  // Probe the midpoints of the two authored end edges, in world metres.
  function station(row) {
    const midpoint = axis => deck.position[axis] + (row[0][axis]+row[1][axis])*deck.size[axis]/2;
    return {x:midpoint(0), z:midpoint(2), radius:0};
  }
  const east = station(deck.terrain.points.slice(0,2)), west = station(deck.terrain.points.slice(-2));
  const plaza = doc.authored_layout.objects.find(o => o.id==='south-bay-plaza-bonita-mall');
  const far = {x:plaza.position[0], z:plaza.position[2], radius:0};
  const a = location => ({id:'driver-A', ...location}), b = location => ({id:'driver-B', ...location});
  const select = (...viewers) => {
    const r = auditWorldResidency(source,{viewers});
    assert.equal(r.source.sha256,hash);
    assert.equal(r.runtime_ready,false);
    for (const key of ['colliders','collision_triangles','resident_bytes','rigid_bodies','server_tick_ms'])
      assert.equal(r.native_runtime[key],null);
    return r.active_union;
  };
  const cell = p => [Math.floor(p.x/512),Math.floor(p.z/512)];
  assert.deepEqual(cell(east),[0,0]);
  assert.deepEqual(cell(west),[-1,0]);
  assert.equal(Math.floor(deck.position[0]/512),-1);
  const borrowed = select(b(east)), home = select(a(west)), remote = select(a(far));
  assert.ok(borrowed.owner_sectors.includes('s_-1_0'));
  for (const u of [borrowed, home]) assert.equal(u.object_ids.filter(id=>id===bridgeId).length,1);
  assert.ok(!remote.object_ids.includes(bridgeId));
  const separated = select(a(far), b(east)), crossing = select(a(west), b(east));
  function checkUnion(actual, first, second) {
    const ids = new Set([...first.object_ids,...second.object_ids]);
    assert.equal(actual.authored_objects,ids.size);
    assert.deepEqual(new Set(actual.object_ids),ids);
    assert.equal(actual.duplicate_object_references_avoided,
      first.object_ids.length + second.object_ids.length - ids.size);
  }
  checkUnion(separated,remote,borrowed);
  checkUnion(crossing,home,borrowed);
  const together = select(a(east), b(east));
  assert.deepEqual(together.object_ids, borrowed.object_ids);
  assert.equal(together.duplicate_object_references_avoided,borrowed.authored_objects);
  assert.deepEqual(select(b(east),a(west)),crossing);
  // Put an explicitly synthetic shop fixture in the occupied mall cell. This
  // changes the separated readers' union while both bridge-end windows stay fixed.
  const added = {id:'validation-only-plaza-marker',name:'Synthetic validation marker',piece:'building',
    position:[far.x,0,far.z],size:[1,1,1],yaw:0,solid:true,locked:false,color:'#888888',
    parts:[{shape:'box',position:[0,0.5,0],size:[1,1,1]}]};
  doc.authored_layout.objects.push(added);
  const expanded = JSON.stringify(doc);
  const localAfter = auditWorldResidency(expanded,{viewers:[a(west),b(east)]});
  const splitAfter = auditWorldResidency(expanded,{viewers:[a(far),b(east)]});
  assert.deepEqual(localAfter.active_union,crossing);
  assert.notEqual(localAfter.source.sha256,hash);
  assert.deepEqual(splitAfter.active_union.object_ids,[...separated.object_ids,added.id]);
  assert.equal(splitAfter.active_union.authored_budget_units,separated.authored_budget_units+1);
  t.diagnostic(JSON.stringify({revision,hash,east,west,borrowed:borrowed.authored_objects,
    home:home.authored_objects,remote:remote.authored_objects,separated:separated.authored_objects,
    crossing:crossing.authored_objects,sharedOnCrossing:crossing.duplicate_object_references_avoided}));
});
