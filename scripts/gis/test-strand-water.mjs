import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {marineIndex} from '../../frontend/src/worldBuilder/generation/strandWater.mjs';
const load=p=>JSON.parse(readFileSync(p));
const data=load(process.argv[2]),zones=load(process.argv[3]);
assert.deepEqual(data.frame,zones.frame);
const {water,candidates}=marineIndex(zones);
let checked=0,peak=0;
for(const {origin:[x,z],faces,positions,classes} of data.tiles){
 const picks=candidates(x+62,z+62);
 peak=Math.max(peak,picks.length);
 assert(picks.length<=24&&picks.every(([u,v])=>water(u,v)));
 for(let i=0;i<faces.length;i++){
  const [a,b,c]=faces[i].map(k=>positions[k]);
  if(Math.abs((b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0]))<.001)continue;
  assert.equal(water(x+(a[0]+b[0]+c[0])/3,z+(a[2]+b[2]+c[2])/3),classes[i]===1);
  checked++;
 }
}
for(const [,x,z] of data.sites)assert(!water(x,z));
assert(peak>0);
console.log({checked,peak,waterSectors:zones.water.length});
