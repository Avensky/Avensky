import { readFileSync, writeFileSync } from 'node:fs';
import { harborLoopMap } from '../frontend/src/worldBuilder/generation/harborLoop.ts';
import { mapExport } from '../frontend/src/worldBuilder/document/mapDocument.ts';

// Keep the generated transport artifact compact. The typed generator is the
// reviewable source; whitespace should not multiply a mobile map download.
const map = harborLoopMap(), text = JSON.stringify(JSON.parse(mapExport(map))) + '\n';
const output = new URL('../avenlab-server/src/assets/blocks/harbor_loop_colliders.json', import.meta.url);
if (process.argv.includes('--check')) {
  if (readFileSync(output, 'utf8') !== text) throw Error('Harbor Loop is stale. Run node scripts/build-harbor-loop.mjs');
} else writeFileSync(output, text);
const layout = map.authored_layout;
console.log(`Harbor Loop: ${layout.objects.length} pieces, ${layout.objects.reduce((n, o) => n + o.parts.length, 0)} shapes; ${Buffer.byteLength(JSON.stringify(map))} live-editor bytes; ${map.cell.join(' × ')} m map cell`);
