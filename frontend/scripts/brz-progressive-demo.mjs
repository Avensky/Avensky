/**
 * Build a private BRZ inspection page. From frontend/ run
 * node scripts/brz-progressive-demo.mjs /private/brz/model.glb /private/brz-demo
 *
 * The new output directory contains a stand-alone local HTML file, and a
 * separate index.html for testing HTTP with three model requests. Serve
 * only on loopback, e.g. python3 -m http.server --bind 127.0.0.1 --directory /private/brz-demo
 * Neither output belongs under public/ or in a commit.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { build } from 'vite';
import { packBrzWheels } from './brz-wheel-pack.mjs';
import { restoreBrz, splitBrz } from './brz-progressive.mjs';

const [source, output] = process.argv.slice(2);
if (!source || !output) throw Error('Expected a private BRZ GLB path and a new private directory');
const here = import.meta.dirname;
const project = resolve(here, '../..');
const target = join(realpathSync(dirname(resolve(output))), basename(resolve(output)));
if (target === project || target.startsWith(project + sep)) throw Error('Choose a destination outside the checkout');

const sha = input => createHash('sha256').update(input).digest('hex');
const catalog = JSON.parse(readFileSync(join(here, 'staging-migrated-vehicles.json'), 'utf8'));
const pin = catalog.find(item => item.url === '/models/vehicles/land/sports-cars/brz/model.glb');
const glb = readFileSync(source);
if (glb.length !== pin?.size || sha(glb) !== pin.sha256) throw Error('BRZ does not match the staging catalog');
const packed = packBrzWheels(glb);
const parts = splitBrz(packed);
if (!packed.equals(restoreBrz(parts))) throw Error('BRZ reassembly failed');
const manifest = parts.map(part => ({ size: part.length, sha: sha(part) }));

const built = await build({
  root: resolve(here, '..'), configFile: false, publicDir: false, logLevel: 'error',
  build: {
    write: false, target: 'es2022', minify: true,
    lib: { entry: join(here, 'brz-progressive-viewer.mjs'), name: 'BrzViewer', formats: ['iife'] },
  },
});
const files = [built].flat().flatMap(item => item.output);
if (files.length !== 1 || files[0].type !== 'chunk') throw Error('Expected a single inline viewer');
const script = files[0].code.replace(/<\/script/gi, '<\\/script');
const shell = readFileSync(join(here, 'brz-progressive.html'), 'utf8');
const decoder = join(here, '../public/draco');
const data = (id, content) => `<script id="${id}" type="application/octet-stream">${content}</script>`;
const resources = [
  data('originalSize', glb.length),
  data('sizes', JSON.stringify(manifest)),
  data('wrapper', readFileSync(join(decoder, 'draco_wasm_wrapper.js'), 'base64')),
  data('wasm', readFileSync(join(decoder, 'draco_decoder.wasm'), 'base64')),
  data('thirdparty', [
    readFileSync(join(decoder, 'LICENSE'), 'utf8'),
    readFileSync(join(here, '../node_modules/three/LICENSE'), 'utf8'),
  ].join('\n')),
].join('');
const inline = parts.map((part, i) => data('part' + i, Buffer.from(part).toString('base64'))).join('');
const html = payload => shell.replace('__CODE__', () => script).replace('__DATA__', () => resources + payload);

mkdirSync(target, { mode: 0o700 });
const write = (name, contents) => writeFileSync(join(target, name), contents, { mode: 0o600, flag: 'wx' });
parts.forEach((part, i) => write(i + '.part', part));
write('index.html', html(''));
write('Avensky-BRZ-Progressive.html', html(inline));
console.log('Verified BRZ bytes', { original: glb.length, packed: packed.length }, manifest);
