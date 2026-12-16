import assert from 'node:assert/strict';
import test from 'node:test';
import {execFileSync} from 'node:child_process';
import {mkdirSync, mkdtempDisposableSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {stock} from '../../scripts/i5-sr905-return-clearance.mjs';
import {nativeReturnCodeRevision,nativeReturnSource,nativeReturnTrial,readNativeReturnReceipt} from '../../scripts/i5-sr905-return-native.mjs';

test('native return replay stays source-bound and isolates only competing pavement', async () => {
  const trial=await nativeReturnTrial();
  assert.equal(trial.sourceRevision,nativeReturnSource);
  assert.equal(trial.schema,'avensky-i5-return-native-v1');
  assert.equal(trial.fixtureId,'south-bay-i5-return-surface-v1');
  assert.equal(trial.connectionId,'south-bay-i5-return-surface-v1:ramp-4291-to-i5-3608');
  assert.equal(trial.colliderId,'south-bay-i5-return-surface-v1:firm-collider');
  assert.equal(trial.colliderRevisionSha256,'9e8f3bc1170674ca6b632f2d1e5f517024e2f73e418a11f04bbcae2ea4affe48');
  assert.equal(trial.pairedReleaseSha256,'df339ff7058cc3a71b32a09ea08d1bc87b7c573e36820a9d63a89acad1a08500');
  assert.equal(trial.sourceCollisionSha256,'ec81d17908accd9ccf56df6a720e99a3bac859c644fee07b1b5e6701b4ef03a8');
  assert.equal(trial.navigationSha256,'50ec75570777a55dc2c741e97ef5d7fb1c8eaf2021fc26f313ef36e433b0fd32');
  assert.equal(trial.verticesF32.length,84*3);
  assert.deepEqual(trial.variants.map(({name,indices}) => [name,indices.length]),
    [['control',82],['reversed',82]]);
  assert.equal(trial.variants[0].geometrySha256,'8a56bd242a752c4e47b23edeba8fa4028e5e348f7a463d9081d1d6f75a8a0556');
  assert.equal(trial.variants[1].geometrySha256,'d9f2f7300759cbbbbba4450d7f4adccf0046eb128015bee666cce91927fe3f4c');
  trial.variants[0].indices.forEach(([a,b,c],i) =>
    assert.deepEqual(trial.variants[1].indices[i],[a,c,b]));
  assert.deepEqual(trial.poses.map(p => p.rowIndex), Array.from({length:16}, (_,i) => 5 + 2*i));
  const {halfWidth,halfLength} = stock.find(vehicle => vehicle.id === 'brz');
  for (const {indices,name} of trial.variants) {
    const faces = indices.map(face => face.map(i => [trial.verticesF32[3*i],trial.verticesF32[3*i+2]]));
    for (const {rowIndex,position,yaw} of trial.poses) {
      const c = Math.cos(Math.fround(yaw)), s = Math.sin(Math.fround(yaw));
      for (const x of [-halfWidth,halfWidth]) for (const z of [-halfLength,halfLength]) {
        const px = Math.fround(position[0] + c*x + s*z);
        const pz = Math.fround(position[2] - s*x + c*z);
        const covered = faces.some(face => {
          const signs = face.map(([ax,az],i) => {
            const [bx,bz] = face[(i+1)%3];
            return (bx-ax)*(pz-az) - (bz-az)*(px-ax);
          });
          return signs.every(v => v > 0) || signs.every(v => v < 0);
        });
        assert.ok(covered, `${name} row ${rowIndex}: uncovered chassis corner (${x}, ${z})`);
      }
    }
  }
  assert.ok(trial.poses.every((pose,i) => pose.sequenceIndex===i && pose.position.every(Number.isFinite) &&
    Number.isFinite(pose.yaw)));
  assert.deepEqual(trial.surrounding.removedPavementIds,
    ['bi-i5-0-1','bi-i5-1-0','bi-i5-905-ramp-0','bi-sr905-west-0']);
  assert.ok(trial.surrounding.objectIds.length>0);
  assert.ok(trial.surrounding.objectIds.every(id => !trial.surrounding.removedPavementIds.includes(id)));
  assert.deepEqual(trial.map.authored_layout.objects.map(object => object.id).sort(),trial.surrounding.objectIds);
  assert.equal(trial.map.authored_layout.ground,false);
  assert.deepEqual(trial.map.layout,{kind:'fixed_grid',origin:[0,0],size:[1,1]});
  assert.match(trial.inputSha256,/^[0-9a-f]{64}$/);
});

test('Cargo success requires one complete receipt bound to the requested trial', async () => {
  const trial = await nativeReturnTrial();
  const keys = ['schema', 'inputSha256', 'sourceRevision', 'fixtureId', 'connectionId',
    'colliderId', 'colliderRevisionSha256', 'pairedReleaseSha256', 'sourceCollisionSha256', 'navigationSha256'];
  const receipt = Object.fromEntries(keys.map(key => [key, trial[key]]));
  const codeRevision = '1'.repeat(40);
  receipt.codeRevision = codeRevision;
  receipt.wheelContactSource = 'server-suspension';
  receipt.reports = trial.variants.map(({name, geometrySha256}) => ({
    variant: name, geometrySha256, candidateCollider: [1,0],
    samples: trial.poses.map(({rowIndex}) => ({rowIndex, minimumChassisClearanceM: 0.1,
      chassisColliderIds: Array.from({length:4}, () => [1,0]),
      wheelContacts: ['FL','FR','RL','RR'].map(id => ({id, collider:[1,0], normal:[0,1,0],
        compressionM:0.02, compressionRatio:0.2})),
    })),
  }));
  const result = 'test result: ok. 1 passed; 0 failed; 0 ignored;';
  const record = () => 'I5_RETURN_NATIVE ' + JSON.stringify(receipt);
  const log = () => record() + '\n' + result;
  const parse = output => readNativeReturnReceipt(output, trial, codeRevision);
  assert.deepEqual(parse(log()), receipt);
  assert.deepEqual(parse('test return_native::matched_windings ... ' + log()), receipt);
  delete receipt.codeRevision;
  assert.throws(() => parse(log()), /tested code revision/);
  receipt.codeRevision = trial.sourceRevision;
  assert.throws(() => parse(log()), /tested code revision/);
  receipt.codeRevision = codeRevision;
  delete receipt.wheelContactSource;
  assert.throws(() => parse(log()), /wheel contact source/);
  receipt.wheelContactSource = 'wheel-center-ray';
  assert.throws(() => parse(log()), /wheel contact source/);
  receipt.wheelContactSource = 'server-suspension';
  assert.throws(() => parse('test result: ok. 0 passed; 0 failed;'), /passing native/);
  assert.throws(() => parse(result), /one native return receipt/);
  assert.throws(() => parse(record() + '\n' + log()), /one native return receipt/);
  receipt.inputSha256 = 'stale';
  assert.throws(() => parse(log()), /inputSha256/);
  receipt.inputSha256 = trial.inputSha256;
  const firstWheel = receipt.reports[0].samples[0].wheelContacts[0];
  firstWheel.collider = [2,0];
  assert.throws(() => parse(log()));
  firstWheel.collider = [1,0];
  receipt.reports[1].samples.pop();
  assert.throws(() => parse(log()));
});

test('native revision follows the committed server and rejects local source overrides', () => {
  using temp = mkdtempDisposableSync(join(tmpdir(), 'i5-return-revision-'));
  const git = (...args) => execFileSync('git', args, {cwd:temp.path, encoding:'utf8'}).trim();
  git('init', '--quiet');
  mkdirSync(join(temp.path, 'avenlab-server'));
  const server = join(temp.path, 'avenlab-server', 'Cargo.toml');
  writeFileSync(server, 'first');
  git('add', 'avenlab-server');
  const commit = () => git('-c','user.name=Test','-c','user.email=test@example.invalid',
    '-c','commit.gpgsign=false','commit','--quiet','-m','fixture');
  commit();
  const first = nativeReturnCodeRevision(temp.path);
  writeFileSync(join(temp.path, 'notes.txt'), 'unrelated');
  assert.equal(nativeReturnCodeRevision(temp.path), first);
  writeFileSync(server, 'second');
  assert.throws(() => nativeReturnCodeRevision(temp.path), /differs from commit/);
  git('add', 'avenlab-server');
  assert.throws(() => nativeReturnCodeRevision(temp.path), /differs from commit/);
  commit();
  assert.notEqual(nativeReturnCodeRevision(temp.path), first);
  assert.equal(nativeReturnCodeRevision(temp.path), git('rev-parse','HEAD'));
  writeFileSync(join(temp.path, 'avenlab-server', 'build.rs'), 'fn main() {}');
  assert.throws(() => nativeReturnCodeRevision(temp.path), /differs from commit/);
});
