import assert from 'node:assert/strict';
import test from 'node:test';
import { bajaCorridors, bajaDistricts, bajaPortApproaches, bajaSources } from '../src/worldBuilder/roads/bajaCaliforniaCorridors.ts';
import { roadProfile } from '../src/worldBuilder/roads/roadProfiles.ts';
import federal from '../src/worldBuilder/roads/bajaCaliforniaCenterlines.json' with { type: 'json' };
import california from '../src/worldBuilder/roads/sanDiegoFreeways.json' with { type: 'json' };

const sections = bajaCorridors.flatMap(road => road.sections);
const byId = new Map(sections.map(section => [section.id, section]));

// Comparisons use authored junction IDs. Similar coordinates on different structures never weld.
test('Baja road network preserves named junctions, destinations and public port approaches', () => {
  const positions = new Map(), neighbors = new Map();
  for (const road of bajaCorridors) {
    for (const [index, section] of road.sections.entries()) {
      const {from, to, points} = section;
      assert.ok(points.length >= 2 && from !== to, section.name);
      if (index) assert.equal(road.sections[index - 1].to, from, road.name);
      for (const [node, point, next] of [[from, points[0], to], [to, points.at(-1), from]]) {
        if (positions.has(node)) assert.deepEqual(positions.get(node), point, node);
        positions.set(node, point);
        if (!neighbors.has(node)) neighbors.set(node, new Set());
        neighbors.get(node).add(next);
      }
    }
  }
  assert.equal(byId.size, sections.length);
  const visited = new Set(['i5-san-ysidro']);
  for (const node of visited) for (const next of neighbors.get(node)) visited.add(next);
  assert.equal(visited.size, positions.size, 'All named joints are reachable from San Ysidro');
  assert.ok(['ensenada', 'tecate-libre', 'playas-road', 'sr905-otay', 'zona-rio'].every(node => visited.has(node)));
  assert.deepEqual(positions.get('i5-san-ysidro'), bajaPortApproaches.sanYsidro);
  assert.deepEqual(positions.get('sr905-otay'), bajaPortApproaches.otayMesa);
  for (const [route, point] of [['5', bajaPortApproaches.sanYsidro], ['905', bajaPortApproaches.otayMesa]]) {
    assert.ok(california.routes[route].some(line => [line[0], line.at(-1)].some(p => p.every((v, i) => v === point[i]))));
  }
});

test('viaduct proceeds west to east over Matadero, through El Soler and above Internacional', () => {
  const viaduct = bajaCorridors.find(road => road.id === 'tijuana-viaduct');
  assert.deepEqual(viaduct.sections.map(s => s.structure), ['bridge', 'surface', 'tunnel', 'surface', 'viaduct', 'viaduct', 'surface']);
  assert.deepEqual(viaduct.sections.filter(s => s.laneBasis === 'as-built').map(s => [s.id, s.lanes]), [
    ['matadero-bridge', 4], ['soler-tunnel', 4],
  ]);
  assert.equal(viaduct.sections[0].from, 'matadero');
  assert.equal(viaduct.sections.at(-1).to, 'airport-road');
  assert.ok(viaduct.sections.every(s => s.alignment === 'illustrative' && s.points[0][0] < s.points.at(-1)[0]));
  assert.deepEqual(byId.get('1d-internacional').to, viaduct.sections[0].from);
  assert.ok(!viaduct.sections.some(s => [s.from, s.to].includes('internacional-westbound')));
  assert.deepEqual(byId.get('2000-popotla').from, byId.get('2d-industrial').to);
  assert.deepEqual(byId.get('2000-popotla').to, byId.get('1d-rosarito').to);
});

test('survey parts preserve their federal centerline and identify illustrated city connections', () => {
  for (const [line, ids] of [
    ['mex1d', ['1d-internacional', '1d-playas', '1d-rosarito', '1d-ensenada']],
    ['mex2d', ['2d-industrial', '2d-tecate']], ['mex3', ['3-valle']],
    ['mex1-rosarito', ['1-tijuana']], ['mex1-libre', ['1-libre']],
    ['mex1-ensenada', ['1-sauzal', '1-port']],
  ]) {
    const parts = ids.map(id => byId.get(id));
    assert.ok(parts.every(s => s.alignment === 'federal-centerline' && s.source === 'federal'));
    const merged = parts.flatMap((s, i) => i ? s.points.slice(1) : s.points);
    if (line === 'mex1-ensenada') merged.splice(3, 1); // Interpolated point on the original segment for the El Sauzal junction
    assert.deepEqual(merged, federal.corridors[line].points, line);
  }
  for (const section of sections) {
    assert.equal(roadProfile(section.profile)?.lanes, section.lanes, section.id);
    assert.ok(bajaSources[section.source]?.url.startsWith('https://'));
    if (section.alignment === 'illustrative') assert.notEqual(section.source, 'federal');
    for (const [lon, lat] of section.points) assert.ok(lon > -117.2 && lon < -116.48 && lat > 31.8 && lat < 32.6, section.id);
  }
  assert.equal(new Set(bajaDistricts.map(d => d.id)).size, bajaDistricts.length);
});
