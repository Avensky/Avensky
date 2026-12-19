// Run against the source checkout used to build the stock BRZ replay server.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const assets = join(process.argv[2] ?? '.', 'avenlab-server/src/assets');
const receipt = {
  release: 'south-bay-i5-sr905-control-v1',
  roadSource: '734b08ea2425db616b4d0e41e6132f7e1406d1a0',
  fixtureRevision: '2cdb09d18e4574f0aa9a34d3c7664c9f0415db1f',
  files: [],
};
for (const [path, expected] of [
  ['navigation/binational_practice.json', '361d9424ddedd0cefd751174e4da857a7dc44049a6857aa694e585ee6a32c99f'],
  ['blocks/binational_practice_colliders.json', 'afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9'],
]) {
  const bytes = readFileSync(join(assets, path));
  const actual = createHash('sha256').update(bytes).digest('hex');
  receipt.files.push({ path, expected, actual });
  if (actual !== expected) process.exitCode = 1;
}
console.log(JSON.stringify(receipt, null, 2));
