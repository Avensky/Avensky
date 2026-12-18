import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const script = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'transport-pipeline.mjs');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const read = path => JSON.parse(readFileSync(path, 'utf8'));

function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'transport pipeline-'));
  t.after(() => rmSync(directory, {recursive: true, force: true}));
  // Actual stdlib ZIP creation and the actual importer CLI are both exercised.
  const python = String.raw`
import sys, zipfile
tables = {
 'agency.txt': 'agency_id,agency_name,agency_url,agency_timezone\nfixture,Fixture,https://example.invalid,America/Los_Angeles\n',
 'routes.txt': 'route_id,route_type\nbus,3\n',
 'trips.txt': 'route_id,service_id,trip_id,direction_id,shape_id\nbus,weekly,trip,0,shape\n',
 'calendar.txt': 'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nweekly,1,1,1,1,1,1,1,20261201,20261231\n',
 'stop_times.txt': 'trip_id,stop_id,stop_sequence\ntrip,a,1\ntrip,b,2\n',
 'stops.txt': 'stop_id,stop_name,stop_lon,stop_lat\na,West,-117.16,32.71\nb,East,-117.15,32.71\n',
 'shapes.txt': 'shape_id,shape_pt_sequence,shape_pt_lon,shape_pt_lat\nshape,1,-117.16,32.71\nshape,2,-117.15,32.71\n'
}
with zipfile.ZipFile(sys.argv[1], 'w', compression=zipfile.ZIP_DEFLATED) as z:
 for name, text in tables.items(): z.writestr(name, text)
`;
  const zip = join(directory, 'feed.zip');
  const created = spawnSync(process.env.PYTHON || 'python3', ['-c', python, zip], {encoding: 'utf8', shell: false});
  assert.equal(created.status, 0, created.stderr);
  writeFileSync(join(directory, 'roads.geojson'), JSON.stringify({type: 'FeatureCollection', features: [{type: 'Feature',
    properties: {roadsegid: 'state-highway', segclass: 2, segstat: 'C', oneway: 'B', fnode: 1, tnode: 2, f_level: 0, t_level: 0},
    geometry: {type: 'LineString', coordinates: [[-117.16, 32.71], [-117.15, 32.71]]}}]}));
  const metadata = {id: 'fixture-roads', url: 'https://example.invalid/synthetic-roads', retrieved_on: '2026-12-12', crs: 'EPSG:4326', coordinate_order: 'longitude,latitude', mode: 'road'};
  writeFileSync(join(directory, 'roads-source.json'), JSON.stringify(metadata, null, 2) + '\n');
  writeFileSync(join(directory, 'matches.json'), '[]\n');
  const manifest = {schema_version: 1, service_window: {start: '2026-12-11', end: '2026-12-13'},
    feeds: [{agency: 'fixture', path: 'feed.zip'}],
    networks: [{path: 'roads.geojson', source: 'roads-source.json'}], reviewed_matches: 'matches.json'};
  const path = join(directory, 'manifest.json');
  writeFileSync(path, JSON.stringify(manifest, null, 2) + '\n');
  const run = (output, ...extra) => spawnSync(process.execPath, [script, path, '--output', output, ...extra], {encoding: 'utf8', shell: false});
  return {directory, zip, path, manifest, run};
}

test('actual offline CLI emits hashed intake, highway protection and unresolved bus review', t => {
  const f = fixture(t), output = join(f.directory, 'review-output');
  const sourceBefore = readFileSync(join(f.directory, 'roads-source.json'));
  const result = f.run(output);
  assert.equal(result.status, 0, result.stderr);
  const intake = read(join(output, 'transit-intake.json'));
  assert.equal(intake.kind, 'transit-intake');
  assert.equal(intake.patterns.length, 1);
  assert.equal(intake.patterns[0].mode, 'bus');
  assert.equal(intake.feeds[0].source_feed_sha256, hash(readFileSync(f.zip)));
  const network = read(join(output, 'normalized-001.json'));
  assert.equal(network.edges[0].kind, 'highway');
  assert.equal(network.source.sha256, hash(readFileSync(join(f.directory, 'roads.geojson'))));
  const backbone = read(join(output, 'backbone.json'));
  assert.equal(backbone.edges.length, 1);
  assert.equal(backbone.edges[0].protected, true);
  assert.equal(backbone.coverage.bus_patterns, 1);
  assert.equal(backbone.coverage.reviewed_bus_patterns, 0);
  assert.ok(backbone.gaps.some(gap => gap.code === 'bus_pattern_unresolved'));
  assert.equal(backbone.runtime_ready, false);
  assert.equal(backbone.coverage.production_coverage_verified, false);
  const inputs = read(join(output, 'inputs.json')).inputs;
  assert.equal(inputs.length, 5);
  for (const input of inputs) assert.equal(input.sha256, hash(readFileSync(input.resolved_path)));
  const summary = read(join(output, 'summary.json'));
  assert.equal(summary.status, 'needs-review');
  assert.equal(summary.production_coverage_verified, false);
  assert.equal(summary.runtime_ready, false);
  assert.ok(summary.review_requirements.some(row => row.code === 'bus-matches-incomplete'));
  assert.equal(read(join(output, 'baseline-diff.json')).status, 'not-provided');
  assert.equal(read(join(output, 'tunnel-report.json')).status, 'not-requested');
  assert.deepEqual(readFileSync(join(f.directory, 'roads-source.json')), sourceBefore);
});

test('require-reviewed returns exit 2 while retaining the complete review artifact', t => {
  const f = fixture(t), output = join(f.directory, 'strict-output');
  const result = f.run(output, '--require-reviewed');
  assert.equal(result.status, 2, result.stderr);
  const summary = read(join(output, 'summary.json'));
  assert.equal(summary.enforcement.exit_code, 2);
  assert.equal(summary.enforcement.require_reviewed, true);
  assert.equal(read(join(output, 'backbone.json')).coverage.reviewed_bus_patterns, 0);
});

test('existing run and input files cannot be overwritten', t => {
  const f = fixture(t), output = join(f.directory, 'once-only');
  assert.equal(f.run(output).status, 0);
  const original = readFileSync(join(output, 'summary.json'));
  const repeated = f.run(output);
  assert.equal(repeated.status, 1);
  assert.match(repeated.stderr, /must be empty/);
  assert.deepEqual(readFileSync(join(output, 'summary.json')), original);
  const inputBefore = readFileSync(f.zip);
  const alias = f.run(f.zip);
  assert.equal(alias.status, 1);
  assert.deepEqual(readFileSync(f.zip), inputBefore);
});
