import {readFileSync,writeFileSync} from 'node:fs';
import {regionalGrades} from '../frontend/src/worldBuilder/generation/regionalGrades.mjs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const map=JSON.parse(read('avenlab-server/src/assets/blocks/binational_practice_colliders.json'));
const {stats,faces}=regionalGrades(map.authored_layout.objects);
const path='frontend/src/worldBuilder/generation/regionalBanks.json';
const bytes=JSON.stringify(faces)+'\n';
if(process.argv.includes('--check')){
  if(read(path)!==bytes)throw Error('Run node scripts/build-regional-banks.mjs after changing regional roads or terrain');
}else writeFileSync(new URL('../'+path,import.meta.url),bytes);
console.table(Object.fromEntries(Object.entries(stats).map(([name,values])=>[name,
  Object.fromEntries(Object.entries(values).map(([k,v])=>[k,Math.round(v)]))])));
