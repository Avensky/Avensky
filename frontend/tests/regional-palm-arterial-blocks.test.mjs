import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import test from "node:test";
import { streetBlockIndex, streetBlockWindow } from "../src/worldBuilder/roads/streetBlockStream.ts";
import { signalLayers } from "../src/world/bayColors.ts";
import { signalLenses } from "../src/world/palmSignalCycle.ts";
import { palmLampSites } from "../src/world/palmAvenue.ts";
import { plantPlacements, hidePlantProxies } from "../src/world/palmPlacements.ts";
import { palmStreetBlocks, palmStreets } from "../src/world/palmStreets.ts";
import { roadSigns } from "../src/world/roadSigns.ts";

// Sort fixed-size records so block visitation order is immaterial. Include
// every occurrence and keep the vertex order within each face for winding.
function inventory() {
  const faces=new Map(), signs=[], lamps=[], plants=[];
  function capture(layers) {
    signs.push(...roadSigns(layers));
    lamps.push(...palmLampSites(layers));
    plants.push(...plantPlacements(layers));
    for(const {layer,geometry} of layers) {
      const {start,count}=geometry.drawRange;
      const pos=geometry.getAttribute("position");
      const index=geometry.getIndex();
      const end=Math.min(start+count,index?.count??pos.count);
      if(start===end)continue;
      assert.equal((end-start)%3,0);
      assert.ok(pos.itemSize===3 && pos.array instanceof Float32Array);
      const bytes=Buffer.from(pos.array.buffer,pos.array.byteOffset,pos.array.byteLength);
      const records=faces.get(layer)??[];
      faces.set(layer,records);
      // The original plant swap may leave an indexed subset of a shared
      // material. Compare the submitted triangles, respecting its draw range.
      const vertex=i=>bytes.toString("latin1",12*i,12*i+12);
      for(let i=start;i<end;i+=3) {
        records.push(index
          ?vertex(index.getX(i))+vertex(index.getX(i+1))+vertex(index.getX(i+2))
          :bytes.toString("latin1",12*i,12*i+36));
      }
    }
  }
  function summary() {
    const surfaces={};
    let triangles=0;
    for(const [layer,records] of faces) {
      triangles+=records.length;
      surfaces[layer]=[records.length,createHash("sha256").update(records.sort().join(""),"latin1").digest("hex")];
    }
    faces.clear();
    const sites=items=>items.map(o=>JSON.stringify(o,Object.keys(o).sort())).sort();
    return {surfaces,triangles,signs:sites(signs),lamps:sites(lamps),plants:sites(plants)};
  }
  return {capture,summary};
}

function stream(blocks,full,instances) {
  const data=inventory(),keys=new Set();
  let vertices=0,unlit=0;
  for(const block of [...blocks.values()].reverse()) {
    assert.ok(!keys.has(block.key),"Duplicate owner "+block.key);
    keys.add(block.key);
    const layers=block.build(full,instances);
    try {
      data.capture(layers);
      for(const {geometry,layer} of layers) {
        vertices+=geometry.getAttribute("position").count;
        // Each timed signal has two inactive lenses in the still view.
        // Only these ranges may remain allocated outside the draw list.
        for(const lens of signalLenses(geometry))
          if(lens.k!==(layer===signalLayers.green?0:2))unlit+=lens.end-lens.start;
      }
    }
    finally {for(const {geometry} of layers)geometry.dispose();}
  }
  const result=data.summary();
  // A hidden proxy still occupies a vertex buffer. Instances should avoid
  // allocating those positions altogether.
  if(instances)assert.equal(vertices-unlit,3*result.triangles);
  return result;
}

for(const trail of [false,true])test("Arterial blocks retain Palm geometry and props "+(trail?"with":"without")+" the Baja trail",()=>{
  const layers=palmStreets(trail);
  const baseline=inventory(),replaced=inventory();
  try {
    baseline.capture(layers);
    hidePlantProxies(layers,new Set(plantPlacements(layers)));
    replaced.capture(layers);
  } finally {
    for(const {geometry} of layers)geometry.dispose();
  }
  const original=baseline.summary(), instanced=replaced.summary();
  // Whole-corridor baseline including both Saturn approaches and the new IB grades.
  assert.equal(original.triangles,trail?211490:211482);
  assert.equal(instanced.triangles,trail?90675:90667);
  assert.deepEqual([original.signs.length,original.lamps.length,original.plants.length],[105,531,1024]);

  const {blocks}=palmStreetBlocks(trail);
  assert.ok(blocks.size>1);
  assert.deepEqual(stream(blocks,true,false),original);
  assert.deepEqual(stream(blocks,true,true),instanced);
  const {surfaces}=stream(blocks,false,false);
  // Some palms share the concrete color. Use the proxy-free batch to
  // isolate the actual walk, including lowered curbs and corner aprons.
  for(const layer of [2,7])assert.deepEqual(surfaces[layer],instanced.surfaces[layer]);
  for(const paint of [3,4,18])assert.equal(surfaces[paint],undefined);
  const distant=stream(blocks,false,true);
  assert.deepEqual(distant.surfaces,surfaces);
  assert.deepEqual(distant.plants,original.plants);
});

test("Street window cost stays bounded across negative coordinates, LOD thresholds and distant jumps",()=>{
  const pages=streetBlockIndex("test",(parts,full,instances)=>({parts,full,instances}));
  pages.add(-1,-1,"west");
  pages.add(-320,-320,"edge");
  const far=10**9;
  for(let i=0;i<2000;i++)pages.add(far+i*320,far,"remote");
  let reads=0;
  const events=[];
  const index={get:id=>{ reads++; return pages.blocks.get(id); }};
  const view=streetBlockWindow(index,true,(id,data)=>events.push(["put",id,data]),id=>events.push(["drop",id]));
  view.update(-1,-1);
  assert.deepEqual(events,[["put","test:-1:-1",{parts:["west","edge"],full:true,instances:true}]]);
  const first=reads;
  assert.ok(first<=49);
  view.update(-2,-2);
  assert.equal(reads,first);
  view.update(512,0);
  assert.equal(events.length,1);
  view.update(576,0);
  assert.equal(view.active.get("test:-1:-1"),false);
  view.update(512,0);
  assert.equal(events.length,2);
  view.update(480,0);
  assert.equal(view.active.get("test:-1:-1"),true);
  const before=reads;
  view.update(far,far);
  assert.equal(reads-before,first);
  assert.equal(events.at(-2)[0],"put");
  assert.deepEqual(events.at(-1),["drop","test:-1:-1"]);
  assert.ok(view.active.size>0 && view.active.size<=first);
  view.update(-far,-far);
  assert.equal(view.active.size,0);
});
