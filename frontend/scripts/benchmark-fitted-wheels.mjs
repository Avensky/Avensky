// Run from frontend on both revisions using the same Node and Three versions.
import {createHash} from 'node:crypto';
import {initialWheels,RIMS} from '../src/game/heroes/wheelStudio.ts';
import {fittedWheel} from '../src/vehicles/cosmetics/fittedWheel.ts';

const hash=createHash('sha256');
let bytes=0, triangles=0, calls=0, count=0;
const times=[];
for (let pass=0;pass<9;pass++) {
  const start=performance.now();
  for(const rim of Object.keys(RIMS)) for(const wall of ['white','black']) {
    const wheel={...initialWheels('brz').front,rim,wall};
    const set=fittedWheel(wheel,1.4,1,-.5);
    const g=set.mesh.geometry;
    if(!pass) {
      bytes+=Object.values(g.attributes).reduce((sum,a)=>sum+a.array.byteLength,0)+(g.index?.array.byteLength??0);
      const expanded=g.index?g.toNonIndexed():g;
      for(const key of ['position','normal','uv']) hash.update(Buffer.from(expanded.attributes[key].array.buffer));
      hash.update(JSON.stringify(g.groups));
      triangles+=expanded.attributes.position.count/3;
      calls+=g.groups.length;
      count++;
      if(expanded!==g)expanded.dispose();
    }
    set.dispose();
  }
  if(pass)times.push(performance.now()-start);
}
times.sort((a,b)=>a-b);
console.log({node:process.version,count,bytes,triangles,calls,hash:hash.digest('hex'),medianBuildMs:(times[3]+times[4])/2});

// Report CPU times without treating shared runner contention as a GPU regression.
if(process.argv.includes('--check')){
  if(count!==38 || bytes>4800000 || triangles>116000 || calls>210)
    throw Error("Wheel sample count or geometry budget changed. Review the baseline.");
}
