// Source-only Road/GPS release receipt for the installed I-5/SR-905 control.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';

export const releaseId = 'south-bay-i5-sr905-control-v1';
const connectorId = 'bi-i5-905-ramp-0';
const i5Ids = new Set(['bi-i5-0-1', 'bi-i5-1-0']);
const sr905Ids = new Set(['bi-sr905-west-0', 'bi-sr905-0']);
const supportIds = [...i5Ids, connectorId, ...sr905Ids];
const hash = value => createHash('sha256').update(value).digest('hex');
const xyz = point => {
  const result = [point?.x, point?.y, point?.z];
  assert.ok(result.every(Number.isFinite), 'missing XYZ geometry');
  return result;
};
const cell = ([x, , z]) => [Math.floor(x / 512), Math.floor(z / 512)];

function terrainBounds(object) {
  assert.ok(object.solid && object.terrain?.surface === 'firm',
    `review support source: ${object.id}`);
  assert.ok(object.terrain.points.length >= 4, `missing terrain points: ${object.id}`);
  const yaw = object.yaw * Math.PI / 180;
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  const points = object.terrain.points.map(([x, y, z]) => {
    const sx = x * object.size[0], sz = z * object.size[2];
    return [object.position[0] + sx * cos + sz * sin,
      object.position[1] + y * object.size[1],
      object.position[2] - sx * sin + sz * cos];
  });
  return roadPointBounds(points);
}

export function roadPointBounds(points) {
  assert.ok(points.length && points.every(p => p.length === 3 && p.every(Number.isFinite)),
    "expected finite road geometry");
  const min = [0, 1, 2].map(axis => Math.min(...points.map(point => point[axis])));
  const max = [0, 1, 2].map(axis => Math.max(...points.map(point => point[axis])));
  const cells = [];
  for (let x = Math.floor(min[0] / 512); x <= Math.floor(max[0] / 512); x += 1) {
    for (let z = Math.floor(min[2] / 512); z <= Math.floor(max[2] / 512); z += 1)
      cells.push([x, z]);
  }
  return { min, max, cells };
}

export function supportRecord(layout, id) {
  const matches = layout.objects.filter(object => object.id === id);
  assert.equal(matches.length, 1, `ambiguous or absent authored owner: ${id}`);
  const object = matches[0];
  return { id, homeCell: cell(object.position), bounds: terrainBounds(object),
    recordSha256: hash(JSON.stringify(object)) };
}

function readerRecord(support) {
  return { id: support.id, ownerCell: support.homeCell,
    readerCells: support.bounds.cells };
}

function laneKey(lane) {
  return [lane.mode, lane.road, xyz(lane.start), xyz(lane.end)];
}

function roadSet(lanes) {
  return [...new Set(lanes.map(lane => lane.road))].sort();
}

export function resolveI5Sr905(nav, layout) {
  assert.equal(nav.map_id, 'binational_practice');
  assert.equal(layout.map_id, nav.map_id);
  const supports = supportIds.map(id => supportRecord(layout, id));
  const connectorLanes = nav.lanes.map((lane, index) => ({ lane, index }))
    .filter(({ lane }) => lane.mode === 'road' && lane.road === connectorId);
  assert.equal(connectorLanes.length, 2, 'review connector lane cardinality');

  const movements = connectorLanes.map(({ lane, index }) => {
    const incoming = nav.lanes.filter(candidate => candidate.next.includes(index));
    const outgoing = lane.next.map(next => nav.lanes[next]);
    assert.ok(outgoing.every(Boolean), 'missing connector successor');
    const incomingRoadIds = roadSet(incoming), outgoingRoadIds = roadSet(outgoing);
    const fromI5 = incomingRoadIds.length === 2 && incomingRoadIds.every(id => i5Ids.has(id));
    const toI5 = outgoingRoadIds.length === 2 && outgoingRoadIds.every(id => i5Ids.has(id));
    const fromSr905 = incomingRoadIds.length === 2 && incomingRoadIds.every(id => sr905Ids.has(id));
    const toSr905 = outgoingRoadIds.length === 2 && outgoingRoadIds.every(id => sr905Ids.has(id));
    assert.ok((fromI5 && toSr905) || (fromSr905 && toI5),
      'connector does not join the pinned I-5 and SR-905 approaches');
    const direction = fromI5 ? 'i5-to-sr905' : 'sr905-to-i5';
    const start = xyz(lane.start), end = xyz(lane.end);
    const horizontalM = Math.hypot(end[0] - start[0], end[2] - start[2]);
    assert.ok(horizontalM > 0, 'zero-length connector lane');
    const junctions = [xyz(nav.junctions[lane.from]), xyz(nav.junctions[lane.to])];
    const identity = [nav.map_id, releaseId, direction, laneKey(lane), junctions,
      incomingRoadIds, outgoingRoadIds];
    const connectionId = `${releaseId}:${direction}`;
    return { direction, connectionId, id: hash(JSON.stringify(identity)), laneIndex: index,
      fromNode: lane.from, toNode: lane.to, start, end, junctions,
      incomingRoadIds, outgoingRoadIds, horizontalM,
      elevationChangeM: end[1] - start[1],
      authoredGameGradePct: (end[1] - start[1]) / horizontalM * 100,
      verticalReference: { coordinateSpace: 'game-local-y-metres', datum: 'unreconciled',
        relativeLevelStatus: 'unverified', fromLevel: null, toLevel: null },
      supportIds: [...supportIds] };
  }).sort((a, b) => a.direction.localeCompare(b.direction));
  assert.deepEqual(movements.map(movement => movement.direction),
    ['i5-to-sr905', 'sr905-to-i5']);

  const supportReaders = supports.map(readerRecord);
  const readerReferences = supportReaders.reduce((total, support) =>
    total + support.readerCells.length, 0);
  return {
    releaseId,
    mapId: nav.map_id,
    evidence: 'offline-installed-source-control',
    supports,
    residency: { id: `${releaseId}:collision-readers`, cellSizeM: 512,
      uniqueSupportPlacements: supports.length,
      readerReferences, supportReaders },
    movements,
    routeSets: movements.map(movement => ({ id: movement.connectionId,
      movementId: movement.id, roadIds: [...movement.incomingRoadIds, connectorId,
        ...movement.outgoingRoadIds], supportIds: movement.supportIds,
      residencyContractId: `${releaseId}:collision-readers` })),
    acceptance: {
      status: 'blocked-pending-road-evidence',
      established: ['directed-navigation-adjacency', 'authored-game-xyz',
        'firm-collider-owner-identity', 'stable-connection-identity',
        'crossed-sector-reader-contract'],
      open: ['legal-turn-permission', 'explicit-level-identity',
        'surveyed-deck-height-and-vertical-datum', 'native-wheel-and-chassis-contact',
        'staged-driving-and-multiplayer-recovery'],
    },
  };
}

export function atRevision(revision) {
  assert.match(revision, /^[0-9a-f]{40}$/);
  const read = path => execFileSync('git', ['show', `${revision}:avenlab-server/src/assets/${path}`],
    { maxBuffer: 64 * 1024 * 1024 });
  const navBytes = read('navigation/binational_practice.json');
  const mapBytes = read('blocks/binational_practice_colliders.json');
  const nav = JSON.parse(navBytes), map = JSON.parse(mapBytes);
  return { sourceRevision: revision, navigationSha256: hash(navBytes),
    collisionSha256: hash(mapBytes), ...resolveI5Sr905(nav, map.authored_layout) };
}

if (import.meta.main) console.log(JSON.stringify(atRevision(process.argv[2]), null, 2));
