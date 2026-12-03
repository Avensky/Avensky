import test from 'node:test';
import assert from 'node:assert/strict';
import harbor from '../../avenlab-server/src/assets/blocks/harbor_loop_colliders.json' with { type: 'json' };
import { mapExport, parseMapText } from '../src/worldBuilder/document/mapDocument.ts';
import { layoutJSON, parseLayout, removePiece, updatePiece } from '../src/worldBuilder/document/layoutDocument.ts';
import { deleteScope } from '../src/worldBuilder/document/layoutScopes.ts';
import { routeConflict, stripTrack } from '../src/worldBuilder/document/tornadoRoute.ts';

const sand = harbor.authored_layout.objects.find(o => o.id === 'south-terrain-sand');
const route = { objectId: sand.id, reverse: false };
const layout = { ...harbor.authored_layout, tornadoRoute: route };
const emit = doc => mapExport({ ...harbor, authored_layout: doc });

test('both Harbor surfaces pass independently and only the authoring choice travels in the map', () => {
  for (const objectId of ['south-terrain-sand', 'south-terrain-mud']) {
    const tornadoRoute = { objectId, reverse: true };
    const saved = parseMapText(emit({ ...layout, tornadoRoute }));
    assert.deepEqual(saved.authored_layout.tornadoRoute, tornadoRoute);
    assert.equal(saved.land_tornado, undefined);
    assert.equal(saved.tornado_route, undefined);
    assert.equal(routeConflict(saved.authored_layout, saved, tornadoRoute), null);
  }
  assert.equal(parseMapText(emit(harbor.authored_layout)).authored_layout.tornadoRoute, undefined);
});

test('moving, resizing and reversing a strip recomputes the endpoints at surface height', () => {
  const strip = { ...sand, yaw: 90, position: [10, 7, 12], size: [90, .25, 20] };
  const f = stripTrack(strip, false), r = stripTrack(strip, true);
  assert.deepEqual(f.from.map(Math.round), [10, 47]);
  assert.deepEqual(f.to.map(Math.round), [10, -23]);
  assert.equal(f.y, 7.25);
  assert.deepEqual(f.to, r.from);
  assert.deepEqual(f.from, r.to);
  const long = stripTrack({ ...strip, size: [20, .25, 400] }, false);
  assert.equal(long.length, 160);
  assert.deepEqual(long.to.map(Math.round), [90, 12]);
});

test('draft stays repairable after an edit, while live testing and world export block unsafe paths', () => {
  const moved = updatePiece(layout, sand.id, { position: [-289, -.25, -270] });
  assert.doesNotThrow(() => layoutJSON(moved));
  assert.throws(() => emit(moved), /Storm route blocked/);
  assert.throws(() => emit({ ...layout, repeat: true }), /standalone/);
  assert.throws(() => emit(updatePiece(layout, sand.id, { size: [59, .25, 20] })), /60 × 20/);
  assert.throws(() => emit(updatePiece(layout, sand.id, { solid: false })), /solid/);
  const spawns = structuredClone(layout.spawns);
  spawns[0].position = [-340, 0, sand.position[2]];
  assert.throws(() => emit({ ...layout, spawns }), /30 m/);
  assert.throws(() => parseLayout({ ...layout, tornadoRoute: { ...route, radius: 100 } }), /direction/);
  assert.throws(() => parseLayout({ ...layout, tornadoRoute: { ...route, objectId: 'missing' } }), /direction/);
  const removed = removePiece(layout, sand.id);
  assert.equal(removed.tornadoRoute, undefined);
  const group = { kind: 'district', id: 'coast', name: 'Coast', parentId: null, objectIds: [sand.id] };
  assert.equal(deleteScope({ ...layout, groups: [group] }, group.id, { deleteObjects: true }).tornadoRoute, undefined);
  assert.equal(layout.tornadoRoute, route);
});

test('crossing structures, overhanging roofs and team starts count even on a rotated strip', () => {
  const strip = { ...sand, position: [0, -.25, 0], yaw: 45 };
  const map = { ...harbor, team_spawns: {} };
  const check = (...others) => routeConflict({ ...layout, objects: [strip, ...others], spawns: [] }, map, route);
  const roof = { ...sand, id: 'roof', piece: 'roof', name: 'Canopy', solid: false,
    position: [25, 8, -25], size: [5, .3, 5] };
  assert.equal(check(), null);
  assert.match(check(roof), /Canopy/);
  assert.equal(check({ ...roof, position: [25, 8, 25] }), null);
  assert.match(check({ ...roof, position: [17, 8, 0], size: [5, .3, 1],
    parts: [{ ...roof.parts[0], position: [-2, .5, 0] }] }), /Canopy/);
  map.team_spawns = { blue: [{ chunk: [0, 0], local: [40, -40] }] };
  assert.match(check(), /30 m/);
});
