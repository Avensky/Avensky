import { createHash, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, linkSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { approvedPrivateAssets, fleetSourcePins, publicRoot } from './staging-release.mjs';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const vehiclePath = /^\/models\/vehicles\/[a-z0-9-]+\/[a-z0-9-]+\/[a-z0-9-]+\/[a-z0-9-]+\.glb$/;
const pointerPattern = /^version https:\/\/git-lfs.github.com\/spec\/v1\r?\noid sha256:([a-f0-9]{64})\r?\nsize ([0-9]+)\r?\n?$/;
const pathsOf = asset => [asset.model, ...Object.values(asset.lods), ...Object.values(asset.variants)];
const absent = path => {
  try { return lstatSync(path); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
};

export function fleetHydrationPlan(catalog, approved, cloudOnly) {
  if (!catalog?.assets || !Array.isArray(cloudOnly) || new Set(cloudOnly).size !== cloudOnly.length)
    throw Error('Invalid vehicle hydration policy');
  const entries = new Map();
  for (const [vehicle, asset] of Object.entries(catalog.assets)) {
    for (const url of pathsOf(asset)) {
      const meta = approved[url];
      if (!vehiclePath.test(url) || !url.startsWith('/models/vehicles/' + asset.group + '/' + asset.subgroup + '/' + vehicle + '/')
          || entries.has(url) || !/^[a-f0-9]{64}$/.test(meta?.sha256) || !Number.isSafeInteger(meta.size) || meta.size < 20)
        throw Error('Vehicle must have unique approved private metadata: ' + url);
      entries.set(url, { url, vehicle, sha256: meta.sha256, size: meta.size, cloudOnly: cloudOnly.includes(url) });
    }
  }
  for (const url of cloudOnly) if (!entries.has(url)) throw Error('Unregistered cloud-only vehicle URL: ' + url);
  return entries;
}

export function loadFleetHydrationPlan() {
  const catalog = JSON.parse(readFileSync(new URL('../public/models/vehicles/catalog.json', import.meta.url), 'utf8'));
  const approved = approvedPrivateAssets();
  return fleetHydrationPlan(catalog, approved, Object.keys(fleetSourcePins(approved)));
}

// Never descend through a symlink or materialize data outside the known public root.
function assetFile(root, url, createParents = false) {
  if (!vehiclePath.test(url)) throw Error('Unsafe vehicle URL: ' + url);
  let parent = resolve(root);
  const rootStat = absent(parent);
  if (!rootStat?.isDirectory() || rootStat.isSymbolicLink()) throw Error('Unsafe public root');
  const parts = url.slice(1).split('/');
  for (const part of parts.slice(0, -1)) {
    parent = join(parent, part);
    let stat = absent(parent);
    if (!stat && createParents) {
      try { mkdirSync(parent); } catch (error) { if (error.code !== 'EEXIST') throw error; }
      stat = absent(parent);
    }
    if (stat && (!stat.isDirectory() || stat.isSymbolicLink())) throw Error('Unsafe vehicle parent: ' + parent);
  }
  return join(parent, parts.at(-1));
}

function exactGlb(bytes, entry) {
  return bytes.length === entry.size && bytes.length >= 20
    && bytes.toString('ascii', 0, 4) === 'glTF' && bytes.readUInt32LE(4) === 2
    && bytes.readUInt32LE(8) === bytes.length && digest(bytes) === entry.sha256;
}

export function inspectFleetAsset(root, entry) {
  const file = assetFile(root, entry.url);
  const stat = absent(file);
  if (!stat) return 'missing';
  if (!stat.isFile() || stat.isSymbolicLink()) throw Error('Unsafe vehicle file: ' + entry.url);
  // Avoid reading unexpected large local data. A valid LFS pointer is tiny.
  if (stat.size !== entry.size && stat.size > 1024) throw Error('Unrecognized local vehicle file: ' + entry.url);
  const bytes = readFileSync(file);
  if (exactGlb(bytes, entry)) return 'verified';
  const pointer = stat.size <= 1024 ? pointerPattern.exec(bytes.toString('utf8')) : null;
  if (pointer?.[1] === entry.sha256 && Number(pointer[2]) === entry.size) return 'pointer';
  throw Error('Refusing to overwrite nonmatching vehicle data: ' + entry.url);
}

export function hydrateFleetAsset(root, entry, download) {
  const before = inspectFleetAsset(root, entry);
  if (before === 'verified') return 'cached';
  const file = assetFile(root, entry.url, true);
  // Unique staging directory beside the destination gives an atomic same-volume install.
  const directory = mkdtempSync(join(dirname(file), '.fleet-hydration-' + randomUUID() + '-'));
  const temporary = join(directory, 'payload');
  try {
    download(entry, temporary);
    const stat = lstatSync(temporary);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size !== entry.size || !exactGlb(readFileSync(temporary), entry))
      throw Error('Downloaded vehicle failed GLB/length/SHA-256 verification: ' + entry.url);
    const now = inspectFleetAsset(root, entry);
    if (now === 'verified') return 'cached';
    if (now !== before) throw Error('Vehicle destination changed during download: ' + entry.url);
    if (before === 'missing') linkSync(temporary, file); // no accidental overwrite
    else renameSync(temporary, file); // only an exact matching LFS pointer
    return 'hydrated';
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

export function requireLocalCloudOnlyFleet(plan = loadFleetHydrationPlan(), root = fileURLToPath(publicRoot), mode = 'local') {
  const missing = [...plan.values()].filter(entry => entry.cloudOnly && inspectFleetAsset(root, entry) !== 'verified');
  if (!missing.length) return;
  const message = 'Cloud-only fleet assets need local hydration for their previews. Run npm --prefix frontend run assets:fleet -- --cloud-only using your authorized AWS profile and AVENSKY_FLEET_ASSET_BUCKET. Missing: ' + missing.map(entry => entry.url).join(', ');
  // Unrelated work needs no credentials or external fetch. Local package builds
  // still fail for missing bytes. Unsafe paths and corrupted data always fail.
  if (mode === 'dev') return console.warn(message);
  throw Error(message);
}

export function fleetObjectKey(entry, store = 'production') {
  if (!/^[a-f0-9]{64}$/.test(entry?.sha256)) throw Error('Invalid approved fleet digest');
  if (store === 'production') return 'production/sha256/' + entry.sha256 + '/asset';
  if (store === 'staging') return 'staging/objects/' + entry.sha256;
  throw Error('Unknown fleet store: ' + store);
}

function runCli(args) {
  const buckets = [], ids = [], explicitUrls = [];
  let all = false, cloudOnly = false, check = false, region = 'us-west-2', store = 'production';
  for (let i = 0; i < args.length; i++) {
    const value = () => {
      if (!args[i+1] || args[i+1].startsWith('--')) throw Error('Missing value for ' + args[i]);
      return args[++i];
    };
    switch (args[i]) {
      case '--all': all = true; break;
      case '--cloud-only': cloudOnly = true; break;
      case '--check': check = true; break;
      case '--vehicle': ids.push(value()); break;
      case '--url': explicitUrls.push(value()); break;
      case '--bucket': buckets.push(value()); break;
      case '--region': region = value(); break;
      case '--store': store = value(); break;
      default: throw Error('Unknown argument: ' + args[i]);
    }
  }
  if (!(all || cloudOnly || ids.length || explicitUrls.length))
    throw Error('Choose --vehicle <id>, --url <model-url>, --cloud-only or --all. Add --check for offline verification.');
  if (buckets.length > 1) throw Error('Provide at most one --bucket');
  if (!['production','staging'].includes(store)) throw Error('Unknown fleet store: ' + store);
  if (store === 'staging' && !check && !buckets.length) throw Error('Staging hydration requires an explicit authorized --bucket');
  const plan = loadFleetHydrationPlan();
  for (const id of ids) if (![...plan.values()].some(entry => entry.vehicle === id)) throw Error('Unknown vehicle: ' + id);
  for (const url of explicitUrls) if (!plan.has(url)) throw Error('Unknown vehicle URL: ' + url);
  const selected = [...plan.values()].filter(entry => all || cloudOnly && entry.cloudOnly || ids.includes(entry.vehicle) || explicitUrls.includes(entry.url));
  const root = fileURLToPath(publicRoot);
  const bucket = buckets[0] ?? process.env.AVENSKY_FLEET_ASSET_BUCKET;
  const download = (entry, destination) => {
    if (!bucket || !/^[a-z0-9][a-z0-9.-]{0,61}[a-z0-9]$/.test(bucket)) throw Error('An authorized private S3 bucket is required (--bucket or AVENSKY_FLEET_ASSET_BUCKET)');
    if (!/^[a-z]{2}(?:-[a-z]+)+-\d+$/.test(region)) throw Error('Invalid AWS region');
    // AWS CLI uses the operator's existing credentials; no credentials, links or bytes are logged.
    execFileSync('aws', ['s3api', 'get-object', '--bucket', bucket, '--key',
      fleetObjectKey(entry, store), '--region', region, '--no-cli-pager', destination], { stdio: ['ignore', 'ignore', 'inherit'] });
  };
  let unresolved = 0;
  for (const entry of selected) {
    const status = check ? inspectFleetAsset(root, entry) : hydrateFleetAsset(root, entry, download);
    if (check && status !== 'verified') unresolved++;
    console.log(status + ' ' + entry.url);
  }
  console.log('Selected ' + selected.length + ' vehicle asset(s); unresolved: ' + unresolved);
  if (unresolved) process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) runCli(process.argv.slice(2));
