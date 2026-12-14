// Resolve exactly the three deployed inputs, using the same key layouts as the gateway.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { storageKey, storageLayouts } from '../../deploy/staging-assets/object-store.mjs';

const bucket = 'caring-vegan';
const catalog = JSON.parse(await readFile(new URL('./staging-fitted-assets.json', import.meta.url), 'utf8'));
const names = ['wave-wedge-sandals.glb', 'vesper-tennis-fit-body.glb', 'vesper-tennis-dress-body.glb'];
export const inputs = names.map(name => {
  const path = '/models/characters/female/wardrobe/alpha/' + name;
  const { sha256, size } = catalog[path];
  if (!/^[a-f0-9]{64}$/.test(sha256) || !Number.isSafeInteger(size) || size < 20) throw Error('Invalid metadata for ' + name);
  return { name, size, sha256, keys: storageLayouts(path).map(layout => storageKey(path, sha256, layout)) };
});

export async function verifiedInput(directory, row) {
  const bytes = await readFile(join(directory, row.name));
  if (bytes.length !== row.size || createHash('sha256').update(bytes).digest('hex') !== row.sha256) {
    throw Error('Staging digest or size mismatch for ' + row.name);
  }
  return bytes;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [mode, directory] = process.argv.slice(2);
  if (mode === 'policy') {
    const resources = inputs.flatMap(row => row.keys.map(key => 'arn:aws:s3:::' + bucket + '/' + key));
    console.log(JSON.stringify({ Version: '2012-10-17', Statement: [
      { Effect: 'Allow', Action: 's3:GetObject', Resource: resources },
    ] }));
  } else if (mode === 'read' && directory) {
    await mkdir(directory, { mode: 0o700, recursive: true });
    for (const row of inputs) {
      const path = join(directory, row.name);
      let found = false;
      for (const key of row.keys) {
        try {
          execFileSync('aws', ['s3api', 'get-object', '--region', 'us-west-2', '--bucket', bucket, '--key', key, path], { stdio: 'pipe' });
        } catch {
          await rm(path, { force: true });
          continue;
        }
        await verifiedInput(directory, row);
        found = true;
        break;
      }
      if (!found) throw Error('No readable staged copy of ' + basename(path));
      console.log('Verified ' + row.name + ' (' + row.size + ' bytes)');
    }
  } else throw Error('Use policy or read <private-directory>');
}
