#!/usr/bin/env node
/** Prepare private 1024px inputs before Blender imports the jacket and native jeans.
 * Usage: node budget_jacket_textures.mjs JACKET_PBR NATIVE_TEXTURES OUTPUT FRONTEND/package.json
 * Original source maps remain untouched. The output must be a new directory.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const [jacket, native, destination, packagePath] = process.argv.slice(2);
assert(jacket && native && destination && packagePath,
  'JACKET_PBR NATIVE_TEXTURES OUTPUT FRONTEND/package.json');
const sharp = createRequire(resolve(packagePath))('sharp');
sharp.concurrency(2);
const output = resolve(destination);
await mkdir(output); // Avoid overwriting either a source or an earlier fit.
const digest = data => createHash('sha256').update(data).digest('hex');
const rows = [];
for (const [source, folder] of [[jacket, 'jacket'], [native, 'native']]) {
  const target = resolve(output, folder);
  await mkdir(target);
  const names = (await readdir(source)).filter(name => name.endsWith('.png')).sort();
  assert(names.length, `No PNG maps in ${source}`);
  for (const name of names) {
    const bytes = await readFile(resolve(source, name));
    const before = await sharp(bytes).metadata();
    const resized = await sharp(bytes)
      .resize({ width: 1024, height: 1024, fit: 'inside', withoutEnlargement: true })
      .png({ compressionLevel: 9, palette: false }).toBuffer();
    const after = await sharp(resized).metadata();
    assert.equal(Boolean(before.hasAlpha), Boolean(after.hasAlpha));
    await writeFile(resolve(target, name), resized, { flag: 'wx' });
    rows.push({ family: folder, name,
      source: { sha256: digest(bytes), size: bytes.length, width: before.width, height: before.height },
      output: { sha256: digest(resized), size: resized.length, width: after.width, height: after.height } });
  }
}
await writeFile(resolve(output, 'texture-budget.json'),
  JSON.stringify({ textureBudget: 1024, originalsUnchanged: true, images: rows }, null, 2) + '\n');
console.log(`Prepared ${rows.length} private PNG inputs at the 1024px wardrobe budget.`);
