// Fixed upright BRZ poses across the shared edge of the two disposable road meshes.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {addExteriorCollider, loadProbeInputs, probeArcChord} from './brz-receiver-support.mjs';

export async function measureReturn(parent, extension, sourceRoot) {
  const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
  assert.equal(digest(parent),'6da46fb72684f788e162fea1d7ad85c34368a9d2af554c331bce1f526a106266');
  assert.equal(digest(extension),'83a17434b78a7616cbb7ab7c5d6e75e3eaa03c9a549753118195586b37d7f12e');
  const {R,makeWorld,objects} = await loadProbeInputs(sourceRoot);
  const midpoint = ([a,b]) => a.map((v,i)=>(v+b[i])/2);
  const seam = midpoint(extension.parentEnd), terminal = midpoint(extension.tie);
  const length = Math.hypot(seam[0]-terminal[0],seam[2]-terminal[2]);
  const point = distance => ({
    x:seam[0]+distance*(seam[0]-terminal[0])/length,
    y:seam[1]+distance*(seam[1]-terminal[1])/length,
    z:seam[2]+distance*(seam[2]-terminal[2])/length,
  });
  const path = [point(-2), point(2)];
  const results = {};
  for (const [name,meshes] of [['installed',[]],['parent',[parent]],['extended',[parent,extension]]]) {
    const world = name==='installed' ? makeWorld({objects}) : new R.World({x:0,y:-9.81,z:0});
    try {
      for (const mesh of meshes) addExteriorCollider(world,R,{
        fixtureId:mesh.fixtureId, exterior:mesh===parent ? mesh.triangles : mesh.surface,
      });
      results[name] = probeArcChord(world,R,path,0);
    } finally { world.free(); }
  }
  const strip = extension.downstreamStrip;
  const [[a,d,b],[,,c]] = strip.faces;
  const centerline = [[a,d],[b,c]].map(edge => {
    const [x,y,z] = midpoint(edge);
    return {x,y,z};
  });
  const downstream = {centerline};
  for (const installed of [true,false]) {
    const world = installed ? makeWorld({objects}) : new R.World({x:0,y:-9.81,z:0});
    try {
      if (!installed) addExteriorCollider(world,R,{fixtureId:strip.fixtureId, exterior:strip.faces});
      downstream[installed ? 'installed' : 'isolatedStrip'] = probeArcChord(world,R,centerline,0);
    } finally { world.free(); }
  }
  return {generatorRevision:'a38fbf32674fb18137478be1d11e0496706411d9',downstream,
    worldRevision:extension.revision,rapierVersion:R.version(),path,results};
}

if (import.meta.main) {
  const read = path => JSON.parse(readFileSync(path,'utf8'));
  console.log(JSON.stringify(await measureReturn(read(process.argv[2]),read(process.argv[3]),process.argv[4]),null,2));
}
