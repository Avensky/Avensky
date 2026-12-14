import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Color } from 'three';
import { compatibleGarment, readGlbJson, vesperWardrobeRig } from './discover-wardrobe-garments.mts';

const parts = {
  top:    { slot: 'bra', piece: 'bra', category: 'underwear', section: 'Fitted tops', label: 'Top' },
  bottom: { slot: 'briefs', piece: 'briefs', category: 'underwear', section: 'Fitted briefs', label: 'Briefs' },
  belt:   { slot: 'belt', piece: 'belt', category: 'belts', section: 'Garter belts', label: 'Garter belt' },
  dress:  { slot: 'dress', piece: 'dress', category: 'outfits', section: 'Swim cover-ups', label: 'Cover-up dress' },
  skirt:  { slot: 'skirt', piece: 'skirt', category: 'bottoms', section: 'Swim cover-ups', label: 'Wrap skirt' },
};
const names = ['Garter set', 'Halter wrap', 'Waist wrap', 'Cross straps', 'Lace band', 'Lace triangle', 'Cross waist',
  'Lace panel', 'Cutout', 'Side tie', 'Suspender straps', 'Cross bands', 'Strappy', 'Double straps', 'Lattice'];

function dyeFor(materials) {
  const dye = {};
  for (const material of materials) {
    const channel = material.extras?.tintChannel ?? 'fabric';
    const field = channel === 'fabric' ? 'color' : channel === 'binding' ? 'accent' : undefined;
    if (!field || dye[field]) continue;
    const [r, g, b] = material.pbrMetallicRoughness?.baseColorFactor ?? [1, 1, 1];
    dye[field] = '#' + new Color(r, g, b).getHexString();
  }
  if (!dye.color) throw Error('Expected a dyeable fabric material');
  return dye;
}

function fitsFor(style) {
  if (style === 1) return ['top', 'bottom', 'belt'];
  if (style === 2) return ['dress', 'bottom'];
  if (style === 3) return ['top', 'bottom', 'skirt'];
  return ['top', 'bottom'];
}

export function indexSwimwear(directory) {
  const rig = vesperWardrobeRig();
  return names.flatMap((name, i) => fitsFor(i + 1).map(part => {
    const number = String(i + 1).padStart(2, '0');
    const id = `vesper-swim-${number}-${part}`;
    const filename = id + '.glb';
    const file = pathToFileURL(join(directory, filename));
    const { label, ...fields } = parts[part];
    const model = readGlbJson(file);
    const expectedNode = new RegExp(`^CLOTH_${id.replaceAll('-', '_').toUpperCase()}(?:_|$)`);
    if (!model || !compatibleGarment(file, rig, fields.piece, expectedNode)) {
      throw Error(`Invalid private fit ${filename}. Check embedded resources, skin, joint order and node tags.`);
    }
    const bytes = readFileSync(file);
    return { id, label: `${number} · ${name} · ${label}`, ...fields,
      url: '/models/characters/female/wardrobe/swimwear/' + filename, preserveSkin: true, dye: dyeFor(model.materials ?? []),
      size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
  }));
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [directory, ...rest] = process.argv.slice(2);
  if (!directory || rest.length) throw Error('Usage: node frontend/scripts/index-vesper-swimwear.mjs /private/fits');
  const rows = indexSwimwear(directory);
  writeFileSync(new URL('../../packages/wardrobe-catalog/swimwear-exports.json', import.meta.url), JSON.stringify(rows, null, 2) + '\n');
}
