import assert from 'node:assert/strict';
import test from 'node:test';
import {stock} from '../../scripts/i5-sr905-return-clearance.mjs';
import {nativeReturnSource,nativeReturnTrial} from '../../scripts/i5-sr905-return-native.mjs';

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
