import assert from 'node:assert/strict';
import test from 'node:test';
import {candidateColliderRevision,movementRevision,returnColliderId,returnConnectionId,
  returnHandoff,returnResidencyId,triangleGeometrySha256}
  from '../../scripts/i5-sr905-return-handoff.mjs';

test('inactive I-5 return binds stable route, collider and reader identities',t=>{
  const result=returnHandoff();
  assert.equal(result.worldId,'binational_practice');
  assert.equal(result.revision,'8936913b77ce71f693213561c2d261402719a2d1');
  assert.equal(result.activation,'inactive');
  assert.equal(result.connection.connectionId,returnConnectionId);
  assert.equal(result.connection.colliderId,returnColliderId);
  assert.equal(result.collider.id,returnColliderId);
  assert.equal(result.residency.id,returnResidencyId);
  assert.deepEqual(result.connection.sourceAdjacency,[4291,3608]);
  assert.equal(result.connection.junctionNode,1163);
  assert.deepEqual(result.residency.ownerCell,[2,4]);
  assert.deepEqual(result.residency.readerCells,[[2,4]]);
  assert.deepEqual(result.residency.dependencyReaders.map(record=>record.sourceIndex),[214,208,192,193]);
  assert.deepEqual(result.residency.dependencyReaders.find(record=>record.sourceIndex===193).ownerCell,[1,3]);
  assert.ok(result.residency.dependencyReaders.every(record=>
    record.readerCells.some(cell=>cell[0]===2&&cell[1]===4)));
  assert.equal(result.collider.geometrySha256,'8a56bd242a752c4e47b23edeba8fa4028e5e348f7a463d9081d1d6f75a8a0556');
  assert.equal(result.collider.triangleCount,82);
  assert.equal(result.connection.movementRevisionSha256,
    '29e585d43fdc7b14c5a3852b545a59106db94d57c564855ff0652b9786659d5a');
  assert.equal(result.collider.revisionSha256,
    '9e8f3bc1170674ca6b632f2d1e5f517024e2f73e418a11f04bbcae2ea4affe48');
  assert.equal(result.pairedReleaseSha256,
    'df339ff7058cc3a71b32a09ea08d1bc87b7c573e36820a9d63a89acad1a08500');
  assert.equal(result.connection.verticalReference.datum,'unreconciled');
  assert.equal(result.connection.verticalReference.relativeLevelStatus,'unverified');
  assert.deepEqual([result.connection.verticalReference.fromLevel,
    result.connection.verticalReference.toLevel],[null,null]);
  assert.ok(result.connection.verticalReference.terrainSeparationM[0]>2.61);
  assert.ok(result.connection.verticalReference.terrainSeparationM[1]<2.96);
  assert.equal(result.acceptance.status,'inactive-native-held');
  t.diagnostic(JSON.stringify({revision:result.revision,connectionId:returnConnectionId,
    movementRevisionSha256:result.connection.movementRevisionSha256,
    colliderRevisionSha256:result.collider.revisionSha256,
    pairedReleaseSha256:result.pairedReleaseSha256,
    terrainSeparationM:result.connection.verticalReference.terrainSeparationM,
    supportSourceIndices:result.residency.dependencyReaders.map(record=>record.sourceIndex)}));
});

test('geometry changes revision identities without changing stable IDs',()=>{
  const result=returnHandoff();
  const triangles=[[[0,0,0],[1,0,0],[0,0,1]]];
  const fixture={geometrySha256:triangleGeometrySha256(triangles),triangles,
    bounds:{min:[0,0,0],max:[1,0,1],cells:[[0,0]]},sourceCollisionSha256:'1'.repeat(64)};
  const first=candidateColliderRevision(fixture);
  const changedTriangles=[[[0,.01,0],[1,0,0],[0,0,1]]];
  const changed=candidateColliderRevision({...fixture,triangles:changedTriangles,
    geometrySha256:triangleGeometrySha256(changedTriangles)});
  assert.notEqual(first,changed);
  assert.throws(()=>candidateColliderRevision({...fixture,geometrySha256:'0'.repeat(64)}),
    /digest does not match/);
  assert.equal(returnConnectionId,'south-bay-i5-return-surface-v1:ramp-4291-to-i5-3608');
  assert.equal(returnColliderId,'south-bay-i5-return-surface-v1:firm-collider');
  const contract={...result.connection};
  delete contract.movementRevisionSha256;
  assert.equal(movementRevision(contract),result.connection.movementRevisionSha256);
  contract.to=[...contract.to]; contract.to[1]+=.01;
  assert.notEqual(movementRevision(contract),result.connection.movementRevisionSha256);
});
