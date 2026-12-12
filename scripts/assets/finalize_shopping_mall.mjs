#!/usr/bin/env node
/** Bind prepared private art and collision to source-safe release metadata. */
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const prefix = '/models/world/shopping-mall/';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const keys = (value, fields) => Object.fromEntries(fields.map(key => [key, value[key]]));

export async function finalize(privateRoot, collisionFile) {
  const output = path.resolve(privateRoot);
  if (output.startsWith(root + path.sep)) throw Error('Commercial outputs must remain outside the public repository');
  const visual = JSON.parse(await fs.readFile(path.join(output, 'visual-preparation.json'), 'utf8'));
  const collision = JSON.parse(await fs.readFile(collisionFile, 'utf8'));
  if (visual.format !== 'avensky-shopping-mall-preparation' || collision.format !== 'avensky-shopping-mall-collision'
    || collision.assets.length !== 1) throw Error('Unexpected preparation format');
  const shell = visual.chunks.find(c => c.id === 'shell');
  if (!shell || !visual.textures.length) throw Error('Missing mandatory shell or shared images');
  const asset = collision.assets[0];
  if (asset.id !== 'shopping-mall-galleria' || asset.size.some((n, i) => Math.abs(n - visual.size[i]) > 0.0001))
    throw Error('Collision and visual placement coordinates differ');
  asset.size = visual.size;
  asset.bounds = visual.bounds;
  asset.lods = [{lod: 0, url: shell.url, sha256: shell.sha256}];
  const privateBytes = Buffer.from(JSON.stringify(collision));
  const privateUrl = prefix + 'shopping-mall-colliders.v1.bin';
  const collisionRecord = {url: privateUrl, sha256: digest(privateBytes), size: privateBytes.length};
  await fs.writeFile(path.join(output, privateUrl.slice(1)), privateBytes);
  const chunks = visual.chunks.map(chunk => keys(chunk, ['id', 'url', 'sha256', 'size', 'bounds', 'role']));
  const textures = visual.textures.map(texture => keys(texture, ['url', 'sha256', 'size']));
  const descriptor = {format: 'avensky-shopping-mall-catalog', version: 1, ready: false,
    collision: collisionRecord, assets: [{id: asset.id, label: 'Shopping mall', category: 'buildings',
      collection: 'Shopping mall', source: 'Owned Shops and Retail Pack — Shopping Mall',
      description: 'Two-level galleria with shops, food court, plazas and parking.',
      source_scale: 1, origin: [0, 0, 0], size: visual.size, bounds: visual.bounds,
      lods: asset.lods, chunks, textures}]};
  const rows = [...chunks, ...textures, collisionRecord].map(entry => ({...keys(entry, ['url', 'sha256', 'size']),
    family: 'Shopping mall', label: path.basename(entry.url)}));
  for (const row of rows) {
    const bytes = await fs.readFile(path.join(output, row.url.slice(1)));
    if (bytes.length !== row.size || digest(bytes) !== row.sha256) throw Error('Prepared object changed: ' + row.url);
  }
  await fs.writeFile(path.join(root, 'avenlab-server/src/assets/models/shopping-mall.json'), JSON.stringify(descriptor, null, 2) + '\n');
  await fs.writeFile(path.join(root, 'frontend/scripts/staging-shopping-mall.json'), JSON.stringify(rows, null, 2) + '\n');
  await fs.writeFile(path.join(output, 'shopping-mall-release.json'), JSON.stringify({descriptor, assets: rows}, null, 2) + '\n');
  console.log(`Bound ${chunks.length} visual sections, ${textures.length} shared images and ${privateBytes.length} collision bytes. Runtime activation remains off.`);
  return descriptor;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [privateRoot, collisionFile] = process.argv.slice(2);
  if (!privateRoot || !collisionFile) throw Error('Usage: node scripts/assets/finalize_shopping_mall.mjs PRIVATE_OUTPUT PRIVATE_COLLISION.json');
  await finalize(privateRoot, collisionFile);
}
