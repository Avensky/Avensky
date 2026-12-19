// Server-native matched replay input for the inactive 4291 -> 3608 return.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempDisposableSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {returnHandoff, triangleGeometrySha256} from './i5-sr905-return-handoff.mjs';
import {returnSurface} from './i5-sr905-return-surface.mjs';

export const nativeReturnSource = '8936913b77ce71f693213561c2d261402719a2d1';
const removedPavement = new Set([
  'bi-i5-905-ramp-0',
  'bi-sr905-west-0',
  'bi-i5-0-1',
  'bi-i5-1-0',
]);
const hash = value => createHash('sha256').update(value).digest('hex');

function meshFromTriangles(triangles) {
  const vertices = [];
  const byPoint = new Map();
  const index = point => {
    const key = JSON.stringify(point);
    if (!byPoint.has(key)) {
      byPoint.set(key, vertices.length / 3);
      vertices.push(...point.map(Math.fround));
    }
    return byPoint.get(key);
  };
  const control = triangles.map(face => face.map(index));
  return {verticesF32:vertices, control, reversed:control.map(([a,b,c]) => [a,c,b])};
}

function terrainPlanBounds(object) {
  if (!object.terrain?.points?.length) return null;
  const yaw = object.yaw * Math.PI / 180;
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  const points = object.terrain.points.map(([x,,z]) => {
    const sx = x * object.size[0], sz = z * object.size[2];
    return [object.position[0] + sx*cos + sz*sin, object.position[2] - sx*sin + sz*cos];
  });
  return {minX:Math.min(...points.map(p => p[0])), maxX:Math.max(...points.map(p => p[0])),
    minZ:Math.min(...points.map(p => p[1])), maxZ:Math.max(...points.map(p => p[1]))};
}

function nearbyObject(object, bounds, marginM) {
  const terrain = terrainPlanBounds(object);
  if (terrain) return terrain.maxX >= bounds.min[0]-marginM && terrain.minX <= bounds.max[0]+marginM &&
    terrain.maxZ >= bounds.min[2]-marginM && terrain.minZ <= bounds.max[2]+marginM;
  const radius = Math.hypot(object.size?.[0] ?? 0, object.size?.[2] ?? 0) / 2;
  return object.position[0]+radius >= bounds.min[0]-marginM &&
    object.position[0]-radius <= bounds.max[0]+marginM &&
    object.position[2]+radius >= bounds.min[2]-marginM &&
    object.position[2]-radius <= bounds.max[2]+marginM;
}

function centerRows(triangles) {
  assert.equal(triangles.length % 2, 0);
  const first = triangles[0];
  const rows = [[first[0],first[2]]];
  for (let i=0;i<triangles.length;i+=2) rows.push([triangles[i][1],triangles[i+1][2]]);
  return rows.map(([left,right]) => left.map((value,axis) => (value+right[axis])/2));
}

function replayPoses(triangles) {
  const rows = centerRows(triangles);
  // This winding comparison requires all four chassis rays to hit this mesh.
  // Rows 3 and 37 straddle its ends and belong in a separate transition trial.
  const endMarginRows = 5;
  return rows.slice(endMarginRows,-endMarginRows).filter((_,i) => i%2===0).map((position,i,selected) => {
    const rowIndex = endMarginRows+i*2;
    const before = rows[Math.max(0,rowIndex-1)], after = rows[Math.min(rows.length-1,rowIndex+1)];
    const yaw = Math.atan2(after[0]-before[0],after[2]-before[2]);
    assert.ok(position.every(Number.isFinite) && Number.isFinite(yaw));
    return {rowIndex,position:position.map(Math.fround),yaw,sequenceIndex:i,
      final:i===selected.length-1};
  });
}

export async function nativeReturnTrial(revision=nativeReturnSource) {
  assert.match(revision,/^[0-9a-f]{40}$/);
  const surface = returnSurface(revision), handoff = returnHandoff(revision);
  assert.equal(surface.geometrySha256,handoff.collider.geometrySha256);
  const mapBytes = execFileSync('git',['show',`${revision}:avenlab-server/src/assets/blocks/binational_practice_colliders.json`],
    {maxBuffer:64*1024*1024});
  assert.equal(hash(mapBytes),surface.collisionSha256);
  const map = JSON.parse(mapBytes);
  const bounds = handoff.collider.bounds;
  const surrounding = map.authored_layout.objects.filter(object =>
    object.solid && !removedPavement.has(object.id) && nearbyObject(object,bounds,30));
  assert.ok(surrounding.length,'native replay lost all surrounding collision');
  assert.ok(surrounding.every(object => !removedPavement.has(object.id)));
  map.regional_manifest = undefined;
  map.quickplay = undefined;
  map.visuals = [];
  map.roads = [];
  map.buildings = [];
  map.cell = [1000,1000];
  map.layout = {kind:'fixed_grid',origin:[0,0],size:[1,1]};
  map.authored_layout = {...map.authored_layout,base:'replace',ground:false,repeat:false,
    groups:undefined,objects:surrounding};
  const mesh = meshFromTriangles(surface.triangles);
  const poses = replayPoses(surface.triangles);
  assert.ok(poses.length>=12);
  const [spawnX,spawnY,spawnZ] = poses[0].position;
  map.team_spawns = {red:[{chunk:[0,0],local:[spawnX,spawnZ],yaw:poses[0].yaw,surface_y:spawnY}],blue:[]};
  const reversedTriangles = surface.triangles.map(([a,b,c]) => [a,c,b]);
  const variants = [
    {name:'control',geometrySha256:surface.geometrySha256,indices:mesh.control},
    {name:'reversed',geometrySha256:triangleGeometrySha256(reversedTriangles),indices:mesh.reversed},
  ];
  const trial = {schema:'avensky-i5-return-native-v1',sourceRevision:revision,
    fixtureId:surface.fixtureId,connectionId:handoff.connection.connectionId,
    colliderId:handoff.collider.id,colliderRevisionSha256:handoff.collider.revisionSha256,
    pairedReleaseSha256:handoff.pairedReleaseSha256,sourceCollisionSha256:surface.collisionSha256,
    navigationSha256:surface.navigationSha256,verticesF32:mesh.verticesF32,variants,poses,map,
    surrounding:{marginM:30,objectIds:surrounding.map(object => object.id).sort(),
      removedPavementIds:[...removedPavement].sort()}};
  return {...trial,inputSha256:hash(JSON.stringify(trial))};
}

// The map input comes from a pinned Git object. Cargo builds the server and
// Rust probe from the working tree, which can be on a different commit.
export function nativeReturnCodeRevision(root) {
  const git = args => execFileSync('git', args, {cwd:root, encoding:'utf8'}).trim();
  const revision = git(['rev-parse', '--verify', 'HEAD^{commit}']);
  const changes = git(['status', '--porcelain=v1', '--untracked-files=normal', '--',
    'avenlab-server', 'frontend/scripts/i5-sr905-return-native.rs',
    'frontend/scripts/i5-sr905-return-native.mjs']);
  assert.equal(changes, '', 'native return server or probe differs from commit ' + revision);
  return revision;
}

// Cargo succeeds when an exact-name filter selects zero tests. Require both
// the test result and the source-bound receipt before forwarding measurements.
export function readNativeReturnReceipt(log, trial, codeRevision) {
  assert.match(log, /^test result: ok\. 1 passed; 0 failed;/m,
    'expected one passing native return test');
  const receipts = [...log.matchAll(/^(?:test return_native::matched_windings \.\.\. )?I5_RETURN_NATIVE (.+)$/gm)];
  assert.equal(receipts.length, 1, 'expected one native return receipt');
  const report = JSON.parse(receipts[0][1]);
  assert.match(codeRevision, /^[0-9a-f]{40}$/, 'expected a native code revision');
  assert.equal(report.codeRevision, codeRevision, 'native receipt differs from tested code revision');
  assert.equal(report.wheelContactSource, 'server-suspension', 'expected server suspension wheel contact source');
  for (const key of ['schema', 'inputSha256', 'sourceRevision', 'fixtureId', 'connectionId',
    'colliderId', 'colliderRevisionSha256', 'pairedReleaseSha256', 'sourceCollisionSha256', 'navigationSha256']) {
    assert.equal(report[key], trial[key], 'native receipt differs from trial: ' + key);
  }
  assert.deepEqual(report.reports.map(variant => [variant.variant, variant.geometrySha256]),
    trial.variants.map(variant => [variant.name, variant.geometrySha256]));
  for (const variant of report.reports) {
    assert.deepEqual(variant.samples.map(sample => sample.rowIndex), trial.poses.map(pose => pose.rowIndex));
    assert.ok(Array.isArray(variant.candidateCollider) && variant.candidateCollider.length === 2 &&
      variant.candidateCollider.every(part => Number.isSafeInteger(part) && part >= 0 && part <= 0xffffffff));
    for (const sample of variant.samples) {
      assert.deepEqual(sample.wheelContacts.map(wheel => wheel.id).sort(), ['FL','FR','RL','RR']);
      for (const wheel of sample.wheelContacts) {
        assert.deepEqual(wheel.collider, variant.candidateCollider);
        assert.ok(Array.isArray(wheel.normal) && wheel.normal.length === 3 && wheel.normal.every(Number.isFinite));
        assert.ok(Number.isFinite(wheel.compressionM) && Number.isFinite(wheel.compressionRatio));
      }
      assert.equal(sample.chassisColliderIds.length, 4);
      for (const handle of sample.chassisColliderIds) assert.deepEqual(handle, variant.candidateCollider);
      assert.ok(Number.isFinite(sample.minimumChassisClearanceM) && sample.minimumChassisClearanceM >= 0);
    }
  }
  return report;
}

export function runNativeReturn(trial) {
  const root=fileURLToPath(new URL('../../',import.meta.url));
  const codeRevision = nativeReturnCodeRevision(root);
  const server=join(root,'avenlab-server');
  using temp=mkdtempDisposableSync(join(tmpdir(),'i5-return-native-'));
  const crate=join(temp.path,'avenlab-server');
  mkdirSync(crate);
  for (const dir of ['frontend','docs','packages']) symlinkSync(join(root,dir),join(temp.path,dir),'dir');
  symlinkSync(join(server,'tests'),join(crate,'tests'),'dir');
  symlinkSync(join(server,'src'),join(crate,'src'),'dir');
  copyFileSync(join(server,'Cargo.lock'),join(crate,'Cargo.lock'));
  copyFileSync(new URL('./i5-sr905-return-native.rs',import.meta.url),join(crate,'i5-return-native.rs'));
  const manifest=join(crate,'Cargo.toml');
  writeFileSync(manifest,readFileSync(join(server,'Cargo.toml'),'utf8')+
    '\n[[bin]]\nname="i5-return-native"\npath="i5-return-native.rs"\n');
  const input=join(crate,'input.json');
  writeFileSync(input,JSON.stringify(trial));
  const log=execFileSync('cargo',['test','--locked','--offline','--manifest-path',manifest,
    '--bin','i5-return-native','--','--exact','return_native::matched_windings','--nocapture'],{
    cwd:root,encoding:'utf8',maxBuffer:8*1024*1024,stdio:['ignore','pipe','inherit'],
    env:{...process.env,I5_RETURN_NATIVE_INPUT:input, I5_RETURN_CODE_REVISION:codeRevision},
  });
  return readNativeReturnReceipt(log, trial, nativeReturnCodeRevision(root));
}

if (import.meta.main) {
  const trial = await nativeReturnTrial();
  if (process.argv.includes('--run')) console.log(JSON.stringify(runNativeReturn(trial),null,2));
  else console.log(JSON.stringify({schema:trial.schema,sourceRevision:trial.sourceRevision,
    fixtureId:trial.fixtureId,connectionId:trial.connectionId,colliderId:trial.colliderId,
    pairedReleaseSha256:trial.pairedReleaseSha256,inputSha256:trial.inputSha256,
    variants:trial.variants.map(({name,geometrySha256,indices}) => ({name,geometrySha256,faces:indices.length})),
    poses:trial.poses.length,surrounding:trial.surrounding},null,2));
}
