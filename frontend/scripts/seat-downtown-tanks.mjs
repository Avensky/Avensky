// Write a private copy of the original props bake. Mesh, texture, and Draco
// payloads pass through unchanged. Recheck the new GLB before returning it.
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { createHash } from 'node:crypto';
import { surveyFiles } from './survey-downtown-rooftops.mjs';

const defaultIndex = fileURLToPath(new URL('../../docs/examples/Downtown_Placements.json', import.meta.url));
const usage = 'node frontend/scripts/seat-downtown-tanks.mjs --props original.glb --buildings original-blocks.glb --same-source-frame --tank WaterTank_008 [--tank ID ...] --out-parent folder [--placements index.json]';
const digest = buffer => createHash('sha256').update(buffer).digest('hex');

function readGlb(bytes) {
  if (bytes.length < 28 || bytes.toString('ascii', 0, 4) !== 'glTF' ||
      bytes.readUInt32LE(4) !== 2 || bytes.readUInt32LE(8) !== bytes.length ||
      bytes.toString('ascii', 16, 20) !== 'JSON') throw Error('Expected a self-contained glTF 2 GLB.');
  const end = 20 + bytes.readUInt32LE(12);
  if (end + 8 > bytes.length || bytes.readUInt32LE(end + 4) !== 0x004e4942 ||
      end + 8 + bytes.readUInt32LE(end) !== bytes.length) throw Error('Expected a single embedded BIN chunk.');
  const gltf = JSON.parse(bytes.toString('utf8', 20, end));
  if (gltf.buffers.length !== 1 || gltf.buffers[0].uri || gltf.images?.some(image => image.uri))
    throw Error('Use a self-contained GLB.');
  return { gltf, binaryChunk: bytes.subarray(end) };
}

function encodeGlb(gltf, binaryChunk) {
  const json = Buffer.from(JSON.stringify(gltf));
  const aligned = Math.ceil(json.length / 4) * 4;
  const head = Buffer.alloc(20 + aligned, 0x20);
  head.write('glTF', 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(head.length + binaryChunk.length, 8);
  head.writeUInt32LE(aligned, 12);
  head.write('JSON', 16);
  json.copy(head, 20);
  return Buffer.concat([head, binaryChunk]);
}

export function seatTank(gltf, placements, record) {
  if (!['gap', 'surface-above-feet'].includes(record.status) || record.feet?.length !== 4)
    throw Error(record.id + ': requires four feet uniformly above or below a measured roof.');
  const roofs = new Set(record.feet.flatMap(foot => foot.surfaces));
  const materials = new Set(record.feet.flatMap(foot => foot.materials));
  if (roofs.size !== 1 || materials.size !== 1 || !/^roof(?:[_ .-]|$)/i.test([...materials][0]) ||
      record.feet.some(foot => foot.missingSamples || !foot.gapRange || !foot.samples))
    throw Error(record.id + ': select one continuous named roof surface.');
  const gaps = record.feet.flatMap(foot => foot.gapRange);
  if (Math.max(...gaps) - Math.min(...gaps) > record.tolerance)
    throw Error(record.id + ': a single vertical move cannot seat every foot.');
  const matching = placements.filter(entry => entry.source === record.id && entry.family === 'WaterTank');
  const target = matching[0];
  if (matching.length !== 1 || placements.filter(entry => entry.batch === target.batch).length !== 1)
    throw Error(record.id + ': split this cell into individual props before moving a shared batch.');
  const nodes = gltf.nodes.filter(node => node.name === target.batch);
  const node = nodes[0];
  const index = gltf.nodes.indexOf(node);
  // The prepared Downtown bake uses root-level static mesh leaves. A local Y
  // offset on a rotated parent, joined child or animated node would be unsafe.
  if (nodes.length !== 1 || node.mesh == null || node.matrix || node.skin != null || node.children?.length ||
      gltf.nodes.some(parent => parent.children?.includes(index)) ||
      !gltf.scenes[gltf.scene ?? 0].nodes.includes(index) ||
      gltf.animations?.some(anim => anim.channels.some(channel => channel.target.node === index)))
    throw Error(record.id + ': expected a static root-level tank mesh in the Downtown bake.');
  const delta = -(Math.min(...gaps) + Math.max(...gaps)) / 2;
  node.translation ??= [0, 0, 0];
  node.translation[1] += delta;
  target.sourceCenter[1] += delta;
  return { id: record.id, batch: target.batch, surface: [...roofs][0], verticalOffsetSourceUnits: delta };
}

async function main() {
  const { values } = parseArgs({ options: {
    props: { type: 'string' }, buildings: { type: 'string' }, placements: { type: 'string', default: defaultIndex },
    tank: { type: 'string', multiple: true }, 'out-parent': { type: 'string' },
    'same-source-frame': { type: 'boolean' }, help: { type: 'boolean' },
  } });
  if (values.help) { console.log(usage); return; }
  if (!values.props || !values.buildings || !values.tank?.length || !values['out-parent'] || !values['same-source-frame'])
    throw Error(usage);
  const selected = new Set(values.tank);
  const source = await readFile(values.props);
  const index = JSON.parse(await readFile(values.placements, 'utf8'));
  const before = await surveyFiles(values.props, values.buildings, index.placements);
  const { gltf, binaryChunk } = readGlb(source);
  const corrections = Array.from(selected, id => {
    const record = before.records.find(record => record.id === id);
    if (!record) throw Error('Unknown tank ID ' + id);
    return seatTank(gltf, index.placements, record);
  });
  const corrected = encodeGlb(gltf, binaryChunk);
  const dir = await mkdtemp(join(resolve(values['out-parent']), 'Downtown-Rooftops-'));
  try {
    const propsPath = join(dir, 'Downtown-Props-Seated.glb');
    await writeFile(propsPath, corrected);
    const after = await surveyFiles(propsPath, values.buildings, index.placements);
    for (const record of after.records) {
      if (selected.has(record.id)) {
        if (record.status !== 'contact' || record.feet.some(foot => foot.contactSamples !== foot.samples))
          throw Error(record.id + ': the corrected GLB did not pass the contact survey.');
      } else if (JSON.stringify(record) !== JSON.stringify(before.records.find(r => r.id === record.id))) {
        throw Error(record.id + ': an unrelated tank changed.');
      }
    }
    await writeFile(join(dir, 'Downtown-Placements-Seated.json'), JSON.stringify(index, null, 2) + '\n');
    await writeFile(join(dir, 'Roof-Contact-Report.json'), JSON.stringify({
      originalPropsSha256: digest(source), correctedPropsSha256: digest(corrected),
      buildingsSha256: digest(await readFile(values.buildings)), corrections, before, after,
    }, null, 2) + '\n');
  } catch (error) {
    await rm(dir, { recursive: true, force: true });
    throw error;
  }
  console.log(dir);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
