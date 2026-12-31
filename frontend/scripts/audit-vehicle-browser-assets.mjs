#!/usr/bin/env node
/**
 * Source asset budget + real VehiclePreview request-order audit with controlled
 * GLTF loader responses. Run from frontend:
 * node scripts/audit-vehicle-browser-assets.mjs [--baseline REF] [--output path.json]
 * Does not measure browser network timing, GLB decoding, GPU time, or FPS.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import { vehicleBrowserFixture, frontend, repository } from '../tests/helpers/vehicle-browser-fixture.mjs';

const arg = name => {
  const index = process.argv.indexOf(name);
  if (index < 0) return undefined;
  const value = process.argv[index + 1];
  if (!value || value.startsWith('--')) throw Error(`${name} requires a value`);
  return value;
};
const baseline = arg('--baseline'), output = arg('--output');
const revision = execFileSync('git', ['rev-parse', baseline ?? 'HEAD'], { cwd: repository, encoding: 'utf8' }).trim();
const sha256 = value => createHash('sha256').update(value).digest('hex');
const fixture = await vehicleBrowserFixture({ baseline: baseline && revision });
try {
  const src = resolve(fixture.sourceRoot, 'frontend/src');
  const catalogBuffer = await readFile(resolve(src, 'vehicles/generated/assetCatalog.json'));
  const catalog = JSON.parse(catalogBuffer).assets;
  const seedBuffer = await readFile(resolve(src, 'vehicles/fleetSeeds.json'));
  const seeds = JSON.parse(seedBuffer);
  const { HEROES } = await fixture.load('store/alpha/alphaStore.ts');
  const models = HEROES.map(hero => hero.vehicle);
  const tracked = ['game/preview/VehiclePreview.tsx', 'game/preview/StagedVehiclePreviewModel.tsx',
    'game/preview/VehiclePreviewModel.tsx', 'game/preview/FleetVehiclePreview.tsx',
    'game/preview/vehicleBrowsePolicy.ts', 'game/preview/vehicleBrowsePreviewStore.ts',
    'game/preview/VehicleReferencePreview.tsx', 'vehicles/fleetAssets.ts', 'vehicles/fleetSeeds.json',
    'vehicles/generated/assetCatalog.json'];
  const sourceSha256 = {};
  for (const path of tracked) {
    try { sourceSha256[`frontend/src/${path}`] = sha256(await readFile(resolve(src, path))); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  async function asset(path) {
    if (!path) return null;
    const buffer = await readFile(resolve(frontend, 'public', path.slice(1)));
    const pointer = /^version https:\/\/git-lfs\.github\.com\/spec\/v1\r?\noid sha256:([a-f0-9]+)\r?\nsize (\d+)/.exec(buffer.subarray(0, 512).toString());
    if (pointer) return { path, bytes: Number(pointer[2]), sha256: pointer[1], evidence: 'git-lfs-pointer', installed: false };
    const result = { path, bytes: buffer.length, sha256: sha256(buffer), evidence: 'installed-file', installed: true };
    if (buffer.subarray(0, 4).toString() === 'glTF' && buffer.readUInt32LE(16) === 0x4e4f534a) {
      const gltf = JSON.parse(buffer.subarray(20, 20 + buffer.readUInt32LE(12)).toString());
      const primitives = (gltf.meshes ?? []).flatMap(mesh => mesh.primitives);
      result.authoredGeometry = {
        meshes: gltf.meshes?.length ?? 0,
        primitives: primitives.length,
        trianglePrimitives: primitives.filter(p => (p.mode ?? 4) === 4).length,
        triangles: primitives.reduce((sum, p) => sum + ((p.mode ?? 4) === 4
          ? (gltf.accessors[p.indices ?? p.attributes.POSITION]?.count ?? 0) / 3 : 0), 0),
        materials: gltf.materials?.length ?? 0,
        images: gltf.images?.length ?? 0,
        extensionsUsed: gltf.extensionsUsed ?? [],
      };
    }
    return result;
  }
  const inventory = [];
  for (const model of models) {
    const parts = seeds[model] ?? [];
    const binaryBytes = parts.reduce((sum, part) => sum + Buffer.from(part.data, 'base64').length, 0);
    inventory.push({ model, hasSeed: Object.hasOwn(seeds, model),
      full: await asset(catalog[model].model), near: await asset(catalog[model].lods.near),
      seed: parts.length ? { parts: parts.length, vertices: parts.reduce((sum, part) => sum + part.vertices, 0),
        triangles: parts.reduce((sum, part) => sum + (Buffer.from(part.data, 'base64').length - 12 * part.vertices) / 6, 0),
        decodedBinaryBytes: binaryBytes } : null,
    });
  }
  const indexed = new Map(inventory.map(row => [row.model, row]));
  const rows = [];
  const routeModels = ['brz', 'mini', 'ae86', 'supra', 'sierra', 'camaro'];
  const record = (action, model, start) => {
    const fleet = fixture.scene().getObjectByName('fleet-vehicle-preview');
    rows.push({ action, model, addedRequests: fixture.trace.slice(start),
      visibleFleet: fleet ? { ...fleet.userData } : null,
      publishedCoherentVehicle: fixture.browse?.getState().visibleVehicle ?? null,
      visibleLoadedAsset: fixture.renderedAsset()?.name ?? null,
      availableVehicle: fixture.studio.getState().availableVehicle });
  };
  const fulfill = async () => {
    const pending = [...fixture.full.entries, ...fixture.lod.entries].filter(([, entry]) => !entry.settled);
    for (const [url] of pending) await fixture.settle(url);
  };
  for (const [index, model] of routeModels.entries()) {
    const start = fixture.trace.length;
    if (index === 0) await fixture.render();
    else await fixture.select(model);
    await fixture.ready(() => fixture.trace.length > start);
    record(index ? 'select-vehicle-before-response' : 'enter-vehicle-before-response', model, start);
    await fulfill();
  }
  const browseTrace = fixture.trace.slice();
  await fixture.select('brz');
  const customizeStart = fixture.trace.length;
  await fixture.customize();
  if (!baseline) await fixture.ready(() => fixture.full.entries.has(catalog.brz.model));
  record('customize-before-response', 'brz', customizeStart);
  await fulfill();
  const detailed = fixture.renderedAsset();
  const backStart = fixture.trace.length;
  await fixture.back();
  record('back-to-roster', 'brz', backStart);
  const invariants = {
    owner: fixture.loadouts.getState().ownerId,
    defaultHero: fixture.loadouts.getState().defaultHero,
    backRetainsDetailedObject: fixture.renderedAsset() === detailed,
    backAddedRequests: fixture.trace.length - backStart,
    browseFullRequests: browseTrace.filter(row => row.kind === 'full').length,
    browseLodRequests: browseTrace.filter(row => row.kind === 'lod').length,
    customizeAdditionalFullRequests: fixture.trace.slice(customizeStart).filter(row => row.kind === 'full').length,
  };
  assert.equal(invariants.owner, 'browser-audit-owner');
  assert.equal(invariants.defaultHero, 'brz');
  assert.equal(invariants.backRetainsDetailedObject, true);
  assert.equal(invariants.backAddedRequests, 0);
  const sum = (models, key) => models.reduce((total, model) => total + (indexed.get(model)[key]?.bytes ?? 0), 0);
  const lookup = new Map(inventory.flatMap(row => [row.full, row.near].filter(Boolean).map(asset => [asset.path, asset])));
  const requestedBrowseAssetBytes = browseTrace.reduce((total, request) => total + (lookup.get(request.url)?.bytes ?? 0), 0);
  const report = {
    provenance: { revision, baseline: Boolean(baseline), node: process.version,
      harnessSha256: sha256(await readFile(fileURLToPath(import.meta.url))),
      fixtureSha256: sha256(await readFile(new URL('../tests/helpers/vehicle-browser-fixture.mjs', import.meta.url))), sourceSha256 },
    method: 'Production VehiclePreview route and stores in R3F/JSDOM, no generated showroom mapping; sequential choices with controlled GLTF completion. Real fleet cache and quality policy; substituted returned GLTF geometry.',
    limits: [
      'These are loader request counts and file-byte budgets, not measured network transfers, load latency, decode duration, browser paint, GPU timing, or physical-device FPS.',
      'MainMenu/HeroWorkshop click, save, and ownership behavior is covered by the separate audit-vehicle-workshop.mjs route harness. This harness starts at its VehiclePreview scene boundary.',
      'GLTF responses contain fixture geometry. Seed counts are real but seed/far art is excluded from the chooser after separate visual inspection found damage. Authored full-model counts are read from installed GLB metadata only and are not runtime draw calls.',
      'Near-tier budgets assume the release includes each optional near LOD; if absent, a cached/factory portrait remains the reference and no full asset is requested.',
      'Compressed seed sizes describe that source payload alone, not incremental production bundle size or actual HTTP Content-Encoding.',
      'Baseline restores frontend/src from the named revision; dependencies, Vite configuration and public asset files use this checkout.',
    ],
    inventory,
    fleetSeedPayload: { models: Object.keys(seeds).length, jsonBytes: seedBuffer.length,
      gzipBytes: gzipSync(seedBuffer).length, brotliBytes: brotliCompressSync(seedBuffer).length,
      decodedBinaryBytes: inventory.reduce((sum, row) => sum + (row.seed?.decodedBinaryBytes ?? 0), 0) },
    budgets: { routeModels, routeFullBytes: sum(routeModels, 'full'), routeNearBytes: sum(routeModels, 'near'), requestedBrowseAssetBytes,
      allRosterFullBytes: sum(models, 'full'), supportedRosterNearBytes: sum(models, 'near'),
      unsupportedFullBytes: sum(models.filter(model => !Object.hasOwn(seeds, model)), 'full') },
    rows, invariants,
  };
  if (output) { await mkdir(dirname(resolve(output)), { recursive: true }); await writeFile(output, JSON.stringify(report, null, 2) + '\n'); }
  console.log(JSON.stringify({ provenance: { revision, baseline: Boolean(baseline) }, budgets: report.budgets, invariants, output }, null, 2));
} finally { await fixture.close(); }
