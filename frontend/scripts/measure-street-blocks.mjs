// Compare the same fitted grid as one model and as a moving window.
// Counts are street layer position/normal buffers, excluding shared GLBs,
// textures, GPU driver overhead and native collision memory.
import assert from "node:assert/strict";
import { PerspectiveCamera, Frustum, Matrix4 } from "three";
import plan from "../../avenlab-server/src/world/palmStreets.json" with {type:"json"};
import { palmStreets, palmStreetBlocks } from "../src/world/palmStreets.ts";
import { palmStreetKeyAt } from "../src/world/palmWestSurface.ts";
import { streetBlockSize,streetBlockWindow } from "../src/worldBuilder/roads/streetBlockStream.ts";
import { plantPlacements, hidePlantProxies } from "../src/world/palmPlacements.ts";
import { roadSigns } from "../src/world/roadSigns.ts";
import { palmLampSites } from "../src/world/palmAvenue.ts";

function measure(layers,whole=false) {
  // Three tests the world bounding sphere of each untransformed layer.
  // Approximate camera submissions separately from resident buffer size.
  const spheres=[];
  if(whole)hidePlantProxies(layers,new Set(plantPlacements(layers)));
  const totals={triangles:0,bytes:0,layers:layers.length,plants:plantPlacements(layers).length,
    lamps:palmLampSites(layers).length,signs:roadSigns(layers).length};
  for(const {geometry} of layers) {
    const {position,normal}=geometry.attributes;
    totals.triangles+=position.count/3;
    totals.bytes+=position.array.byteLength+normal.array.byteLength;
    if(geometry.drawRange.count>0) {
      geometry.computeBoundingSphere();
      spheres.push(geometry.boundingSphere);
    }
    geometry.dispose();
  }
  return {totals,spheres};
}

export function measureStreetBlocks() {
  const {totals:baseline,spheres:original}=measure(palmStreets(true),true);
  const camera=new PerspectiveCamera(52,16/9,.18,3800), frustum=new Frustum();
  const visible=spheres=>spheres.filter(s=>frustum.intersectsSphere(s)).length;
  const {blocks}=palmStreetBlocks(true);
  const resident=new Map();
  let builds=0,transitionBytes=0;
  const view=streetBlockWindow(blocks,true,(key,layers)=>{
    builds++;
    const incoming=measure(layers);
    const current=[...resident.values()].reduce((sum,page)=>sum+page.totals.bytes,0);
    transitionBytes=Math.max(transitionBytes,current+incoming.totals.bytes);
    resident.set(key,incoming);
  },key=>resident.delete(key));
  const samples=[];
  // Visit every guide station, including both sides of the Saturn grade.
  for(const route of ["coronadoApproach","saturnNorth","saturnSouth","donaxEast"]) {
    const path=plan.routes[route];
    for(const [i,[x,y,z]] of path.entries()) {
      const a=path[Math.max(0,i-1)],b=path[Math.min(i+1,path.length-1)];
      camera.position.set(x,y+2,z);
      camera.lookAt(x+b[0]-a[0],y+2+b[1]-a[1],z+b[2]-a[2]);
      camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
      view.update(x,z);
      const id=palmStreetKeyAt(x,z);
      if(id)assert.equal(view.active.get(id),true,"Missing detailed surface on "+route+" at "+x+","+z);
      const totals={};
      let visibleLayers=0;
      for(const {totals:metrics,spheres} of resident.values()) {
        visibleLayers+=visible(spheres);
        for(const [key,value] of Object.entries(metrics))totals[key]=(totals[key]??0)+value;
      }
      samples.push({route,x,z,visibleLayers,originalVisible:visible(original),resident:resident.size,full:[...view.active.values()].filter(Boolean).length,...totals});
    }
  }
  const peak=Object.fromEntries(["resident","full","triangles","bytes","layers","visibleLayers","originalVisible"].map(k=>[k,Math.max(...samples.map(s=>s[k]))]));
  const [x,,z]=plan.routes.donaxEast.at(-1),before=builds;
  for(let i=0;i<100;i++)view.update(x,z);
  assert.equal(builds,before);
  view.update(0,0);
  assert.equal(resident.size,0);
  assert.ok(peak.resident<blocks.size && peak.bytes<baseline.bytes);
  return {blockSizeM:streetBlockSize,blocks:blocks.size,baseline,peak,transitionBytes,builds,afterExit:resident.size,samples};
}
