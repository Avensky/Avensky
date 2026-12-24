#!/usr/bin/env node
/** One offline intake run. It writes review artifacts; it never installs a world. */
import {createHash} from 'node:crypto';
import {existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync} from 'node:fs';
import {dirname, isAbsolute, join, relative, resolve, sep} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {normalizeGeoJSON, buildBackbone, compareBackbones} from './protected-transport.mjs';
import {screenDesignedTunnel} from './screen-designed-tunnel.mjs';

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const insist = (value, message) => { if (!value) throw Error(message); };
const scriptDirectory = dirname(fileURLToPath(import.meta.url));

function prospectiveRealPath(path) {
  if (existsSync(path)) return realpathSync(path);
  const parent = dirname(path);
  insist(parent !== path, 'Cannot resolve output directory');
  return join(prospectiveRealPath(parent), relative(parent, path));
}
function inside(file, directory) {
  const path = relative(directory, file);
  return path === '' || path !== '..' && !path.startsWith('..' + sep) && !isAbsolute(path);
}
function parseJson(bytes, path) {
  try { return JSON.parse(bytes.toString('utf8')); }
  catch (error) { throw Error(`Invalid JSON in ${path}: ${error.message}`); }
}

export function runPipeline(manifestPath, outputPath, {requireReviewed = false, python = process.env.PYTHON || 'python3'} = {}) {
  insist(typeof manifestPath === 'string' && typeof outputPath === 'string', 'Provide manifest and output paths');
  const manifestFile = realpathSync(resolve(manifestPath));
  const base = dirname(manifestFile), output = resolve(outputPath);
  if (existsSync(output)) {
    insist(!lstatSync(output).isSymbolicLink() && statSync(output).isDirectory(), 'Output must be a new or empty directory, not a file or symlink');
    insist(readdirSync(output).length === 0, 'Output directory must be empty; existing runs are never overwritten');
  }
  const realOutput = prospectiveRealPath(output);
  const inputs = [];
  const readInput = (path, role, suppliedPath = path) => {
    const real = realpathSync(path);
    insist(statSync(real).isFile(), `Input is not a file: ${suppliedPath}`);
    insist(!inside(real, realOutput), `Input/output alias: ${suppliedPath}`);
    const raw = readFileSync(real);
    const record = {role, path: suppliedPath, resolved_path: real, bytes: raw.length, sha256: sha256(raw)};
    inputs.push(record);
    return {real, raw, record};
  };
  const relativeInput = (path, role) => {
    insist(typeof path === 'string' && path.length > 0 && !isAbsolute(path), `${role} path must be relative to the manifest`);
    return readInput(resolve(base, path), role, path);
  };
  const manifestInput = readInput(manifestFile, 'manifest', manifestFile);
  const manifest = parseJson(manifestInput.raw, manifestFile);
  insist(manifest.schema_version === 1, 'Expected manifest schema_version:1');
  insist(manifest.service_window && typeof manifest.service_window.start === 'string' && typeof manifest.service_window.end === 'string', 'Provide an explicit service_window start and end');
  insist(Array.isArray(manifest.feeds) && manifest.feeds.length > 0, 'Provide at least one GTFS feed');
  insist(Array.isArray(manifest.networks) && manifest.networks.length > 0, 'Provide at least one road or rail network');
  const feedKeys = new Set();
  const feeds = manifest.feeds.map(feed => {
    insist(feed && typeof feed.agency === 'string' && feed.agency && feed.agency.trim() === feed.agency && !feedKeys.has(feed.agency), 'Feed agency keys must be non-empty and unique');
    feedKeys.add(feed.agency);
    return {agency: feed.agency, input: relativeInput(feed.path, `feed:${feed.agency}`)};
  });
  const networks = manifest.networks.map((network, index) => {
    insist(network && typeof network === 'object', 'Malformed network entry');
    const input = relativeInput(network.path, `network:${index + 1}`);
    const metadata = relativeInput(network.source, `network-source:${index + 1}`);
    const source = parseJson(metadata.raw, metadata.real);
    insist(!source.sha256 || source.sha256 === input.record.sha256, `Network ${index + 1} file does not match its declared SHA-256`);
    return {input, source};
  });
  const matchesInput = relativeInput(manifest.reviewed_matches, 'reviewed-matches');
  const matches = parseJson(matchesInput.raw, matchesInput.real);
  insist(Array.isArray(matches), 'reviewed_matches must refer to a JSON array');
  const baselineInput = manifest.baseline === undefined ? null : relativeInput(manifest.baseline, 'trusted-baseline');
  const tunnelInput = manifest.tunnel === undefined ? null : relativeInput(manifest.tunnel, 'designed-tunnel');
  const baseline = baselineInput ? parseJson(baselineInput.raw, baselineInput.real) : null;
  const tunnel = tunnelInput ? parseJson(tunnelInput.raw, tunnelInput.real) : null;

  mkdirSync(output, {recursive: true});
  // Exclusive creates protect all input files even if another process races this run.
  const write = (name, value) => writeFileSync(join(output, name), JSON.stringify(value, null, 2) + '\n', {flag: 'wx'});
  write('inputs.json', {schema_version: 1, kind: 'transport-pipeline-inputs', inputs});
  let summaryWritten = false;
  try {
    const intakePath = join(output, 'transit-intake.json');
    const importer = join(scriptDirectory, 'transit_intake.py');
    const args = [importer, '--start', manifest.service_window.start, '--end', manifest.service_window.end, '--output', intakePath];
    for (const feed of feeds) args.push('--feed', `${feed.agency}=${feed.input.real}`);
    const process = spawnSync(python, args, {encoding: 'utf8', shell: false, maxBuffer: 1024 * 1024});
    insist(!process.error && process.status === 0, `GTFS importer failed: ${process.error?.message || process.stderr.trim() || `exit ${process.status}`}`);
    const intake = parseJson(readFileSync(intakePath), intakePath);
    for (const feed of feeds) {
      const parsed = intake.feeds.find(row => row.agency === feed.agency);
      insist(parsed?.source_feed_sha256 === feed.input.record.sha256, `Feed ${feed.agency} changed while the pipeline was reading it; start a fresh run`);
    }
    const normalized = networks.map(({input, source}, index) => {
      const result = normalizeGeoJSON(parseJson(input.raw, input.real), {...source, sha256: input.record.sha256}, {mode: source.mode ?? 'road'});
      write(`normalized-${String(index + 1).padStart(3, '0')}.json`, result);
      return result;
    });
    const backbone = buildBackbone({networks: normalized, transit: intake, matches});
    insist(backbone.runtime_ready === false && backbone.coverage.production_coverage_verified === false, 'Offline pipeline cannot declare runtime or production readiness');
    write('backbone.json', backbone);
    const diff = baseline ? compareBackbones(baseline, backbone) : {status: 'not-provided', ok: null, violations: [], note: 'No trusted baseline was supplied; no existing-world comparison was performed.'};
    write('baseline-diff.json', diff);
    const tunnelReport = tunnel ? screenDesignedTunnel(tunnel) : {schemaVersion: 1, status: 'not-requested', runtimeReady: false, constructionReady: false};
    write('tunnel-report.json', tunnelReport);
    const requirements = [];
    if (backbone.gaps.length) requirements.push({code: 'transport-gaps', count: backbone.gaps.length});
    if (backbone.coverage.reviewed_bus_patterns !== backbone.coverage.bus_patterns)
      requirements.push({code: 'bus-matches-incomplete', reviewed: backbone.coverage.reviewed_bus_patterns, total: backbone.coverage.bus_patterns});
    if (baseline && !diff.ok) requirements.push({code: 'protected-baseline-violations', count: diff.violations.length});
    if (tunnel && tunnelReport.status !== 'screened') requirements.push({code: 'tunnel-not-screened', status: tunnelReport.status});
    const exitCode = requireReviewed && requirements.length ? 2 : 0;
    const summary = {schema_version: 1, kind: 'transport-pipeline-summary',
      status: requirements.length ? 'needs-review' : 'offline-review-gates-passed',
      runtime_ready: false, production_coverage_verified: false,
      manifest_sha256: manifestInput.record.sha256, input_count: inputs.length,
      service_window: intake.service_window, coverage: backbone.coverage,
      backbone_sha256: backbone.contract_sha256,
      baseline: {provided: Boolean(baseline), ok: diff.ok, violations: diff.violations.length},
      tunnel: {provided: Boolean(tunnel), status: tunnelReport.status},
      review_requirements: requirements,
      enforcement: {require_reviewed: requireReviewed, exit_code: exitCode},
      artifacts: {inputs: 'inputs.json', intake: 'transit-intake.json',
        networks: normalized.map((_, index) => `normalized-${String(index + 1).padStart(3, '0')}.json`),
        backbone: 'backbone.json', baseline_diff: 'baseline-diff.json', tunnel_report: 'tunnel-report.json'},
      scope: 'Supplied offline snapshots only. No network download, installation, publication or regional completeness verification. Tunnel inventories are screened separately from this geographic backbone.'};
    write('summary.json', summary);
    summaryWritten = true;
    return {exitCode, summary};
  } catch (error) {
    if (!summaryWritten && !existsSync(join(output, 'summary.json'))) {
      write('summary.json', {schema_version: 1, kind: 'transport-pipeline-summary', status: 'failed',
        runtime_ready: false, production_coverage_verified: false, manifest_sha256: manifestInput.record.sha256,
        error: error.message, enforcement: {require_reviewed: requireReviewed, exit_code: 1}});
    }
    throw error;
  }
}

function main(args) {
  if (args.includes('--help')) {
    console.log('Usage: node transport-pipeline.mjs MANIFEST.json --output NEW_OR_EMPTY_DIRECTORY [--require-reviewed]');
    return;
  }
  const manifest = args.shift();
  insist(manifest && !manifest.startsWith('--'), 'Place the manifest JSON path first');
  let output, requireReviewed = false;
  for (let index = 0; index < args.length; index++) {
    if (args[index] === '--output' && !output && args[index + 1] && !args[index + 1].startsWith('--')) output = args[++index];
    else if (args[index] === '--require-reviewed' && !requireReviewed) requireReviewed = true;
    else throw Error('Use MANIFEST.json --output NEW_OR_EMPTY_DIRECTORY [--require-reviewed]');
  }
  insist(output, 'An explicit --output directory is required');
  const result = runPipeline(manifest, output, {requireReviewed});
  console.log(JSON.stringify(result.summary, null, 2));
  process.exitCode = result.exitCode;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { main(process.argv.slice(2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
