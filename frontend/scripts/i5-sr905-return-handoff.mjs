// Stable navigation/collision handoff for the inactive 4291 -> 3608 return.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {returnArc} from './i5-sr905-return-arc.mjs';
import {returnSurface} from './i5-sr905-return-surface.mjs';
import {returnTerrain} from './i5-sr905-return-terrain.mjs';

export const returnConnectionId='south-bay-i5-return-surface-v1:ramp-4291-to-i5-3608';
export const returnColliderId='south-bay-i5-return-surface-v1:firm-collider';
export const returnResidencyId='south-bay-i5-return-surface-v1:collision-readers';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const xyz=point=>[point.x,point.y,point.z];
export const triangleGeometrySha256=triangles=>hash(triangles);

export function candidateColliderRevision({geometrySha256,triangles,bounds,sourceCollisionSha256}) {
  assert.match(geometrySha256,/^[0-9a-f]{64}$/);
  assert.match(sourceCollisionSha256,/^[0-9a-f]{64}$/);
  assert.ok(triangles.length&&triangles.every(face=>face.length===3&&
    face.every(point=>point.length===3&&point.every(Number.isFinite))));
  assert.equal(triangleGeometrySha256(triangles),geometrySha256,
    'candidate collider geometry digest does not match its triangles');
  return hash({version:1,id:returnColliderId,solid:true,surface:'firm',shape:'triangle-mesh',
    geometrySha256,triangles,bounds,sourceCollisionSha256});
}

export function movementRevision(contract) {
  assert.equal(contract.connectionId,returnConnectionId);
  assert.deepEqual(contract.sourceAdjacency,[4291,3608]);
  assert.equal(contract.verticalReference.datum,'unreconciled');
  assert.equal(contract.verticalReference.relativeLevelStatus,'unverified');
  return hash({version:1,...contract});
}

export function returnHandoff(revision='8936913b77ce71f693213561c2d261402719a2d1') {
  const surface=returnSurface(revision), arc=returnArc(revision), terrain=returnTerrain();
  assert.equal(terrain.revision,revision,'terrain receipt and return surface use different revisions');
  assert.equal(surface.geometrySha256,terrain.surfaceSha256);
  assert.equal(surface.collisionSha256,terrain.collisionSha256);
  assert.deepEqual(surface.sourceAdjacency,[4291,3608]);
  assert.deepEqual(arc.sourceAdjacency,surface.sourceAdjacency);
  const bounds=surface.sectorHandoff.surfaceBounds;
  assert.deepEqual(bounds.cells,[[2,4]],'return candidate must remain in its pinned owner cell');
  const dependencyReaders=surface.sectorHandoff.edgeSupportReaders.map(record=>({
    placementId:record.placementId,sourceIndex:record.sourceIndex,ownerCell:record.ownerCell,
    readerCells:record.readerCells,sourceRecordSha256:record.sourceRecordSha256,
  }));
  assert.equal(new Set(dependencyReaders.map(record=>record.placementId)).size,dependencyReaders.length);
  assert.equal(new Set(dependencyReaders.map(record=>record.sourceIndex)).size,dependencyReaders.length);
  assert.ok(dependencyReaders.every(record=>record.readerCells.some(cell=>cell[0]===2&&cell[1]===4)),
    'every support owner must be retained by the candidate reader');
  const receiver=dependencyReaders.find(record=>record.placementId==='bi-i5-1-0');
  assert.deepEqual(receiver?.ownerCell,[1,3]);

  const ground=terrain.offsets.find(row=>row.id==='binational-land-16-38');
  assert.ok(ground&&ground.highest.deltaM<0&&ground.lowest.deltaM<0);
  const verticalReference={coordinateSpace:'game-local-y-metres',datum:'unreconciled',
    relativeLevelStatus:'unverified',fromLevel:null,toLevel:null,
    surfaceRangeM:[bounds.min[1],bounds.max[1]],
    terrainSeparationM:[-ground.highest.deltaM,-ground.lowest.deltaM],
    terrainEvidence:'authored-game terrain separation; not surveyed deck or datum evidence'};
  const colliderRevisionSha256=candidateColliderRevision({geometrySha256:surface.geometrySha256,
    triangles:surface.triangles,bounds,sourceCollisionSha256:surface.collisionSha256});
  const movement={connectionId:returnConnectionId,sourceAdjacency:[4291,3608],junctionNode:1163,
    from:xyz(arc.points[0]),to:xyz(arc.points.at(-1)),navigationSha256:surface.navigationSha256,
    colliderId:returnColliderId,colliderRevisionSha256,verticalReference};
  const movementRevisionSha256=movementRevision(movement);
  return {fixtureId:surface.fixtureId,revision,worldId:surface.worldId,activation:'inactive',
    connection:{...movement,movementRevisionSha256},
    collider:{id:returnColliderId,revisionSha256:colliderRevisionSha256,solid:true,
      surface:'firm',shape:'triangle-mesh',geometrySha256:surface.geometrySha256,
      triangleCount:surface.triangleCount,bounds},
    residency:{id:returnResidencyId,cellSizeM:512,ownerCell:[2,4],readerCells:[[2,4]],
      dependencyReaders},
    pairedReleaseSha256:hash({movementRevisionSha256,colliderRevisionSha256,
      navigationSha256:surface.navigationSha256,sourceCollisionSha256:surface.collisionSha256}),
    acceptance:{status:'inactive-native-held',established:['stable-connection-id',
      'candidate-collider-id','navigation-collision-revision-pair','support-reader-dependencies',
      'authored-game-terrain-separation'],open:['legal-turn-permission','explicit-level-identity',
      'surveyed-deck-height-and-vertical-datum','pier-or-fill-support-design',
      'native-wheel-and-chassis-contact','two-player-reconnect','effective-staged-room']}};
}

if(import.meta.main)console.log(JSON.stringify(returnHandoff(process.argv[2]),null,2));
