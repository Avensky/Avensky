import test from "node:test";
import assert from "node:assert/strict";
import { BufferGeometry, Float32BufferAttribute, Group } from "three";
import { roadRows } from "../src/world/bayGround.ts";
import { bayStreetFurniture } from "../src/world/bayStreetFurniture.ts";
import { i5Verge } from "../src/world/i5Verge.ts";
import { plantPlacements } from "../src/world/palmPlacements.ts";
import { createPalmVegetation, gardenSpecies } from "../src/world/palmVegetation.ts";
import beds from "../src/world/i5Verge.json" with { type:"json" };

function slab(x,z,y,w,d){
  return new BufferGeometry().setAttribute("position",new Float32BufferAttribute([
    x-w,y,z-d,x-w,y,z+d,x+w,y,z+d,x+w,y,z-d],3)).setIndex([0,1,2,0,2,3]);
}

test("I-5 low beds stay on installed ground and skip missing cuts, raised ramps and displacement",t=>{
  const [,,,cx,cz,x,z,h]=beds[0];
  const earth=slab(x,z,h,5,5), road=slab(cx,cz,h+2,9,22);
  const ramp=slab(x,z,h+8,4,8), wrong=slab(x,z,h+3,5,5);
  t.after(()=>[earth,road,ramp,wrong].forEach(g=>g.dispose()));
  const rows=(...pieces)=>roadRows(pieces.map(geometry=>[{layer:2,geometry}]),false);
  const sample=(bands,land,origin=cx)=>{
    const layers=i5Verge([],origin,cz,bands,land);
    const plants=plantPlacements(layers);
    layers.forEach(l=>l.geometry.dispose());
    return plants;
  };
  const upper=slab(cx+26,cz,h+8,9,22);
  t.after(()=>upper.dispose());
  assert.deepEqual(sample(rows(road,upper),[earth]),[]);
  const a=sample(rows(road),[earth]);
  assert.ok(a.some(p=>p.x===x && p.z===z && Math.abs(p.y-h)<.001));
  assert.deepEqual(sample(rows(road),[earth,earth],cx+64),a);
  assert.deepEqual(sample(rows(road),[earth],cx+800),[]);
  assert.deepEqual(sample(rows(road,ramp),[earth]),[]);
  assert.deepEqual(sample(rows(),[earth]),[]);
  assert.deepEqual(sample(rows(road),[]),[]);
  assert.deepEqual(sample(rows(road),[wrong]),[]);
  const layers=bayStreetFurniture(cx,cz,[[{layer:1,geometry:earth},{layer:2,geometry:road}]],true,[]);
  assert.deepEqual(plantPlacements(layers).filter(p=>p.kind!=="palm"),a);
  layers.forEach(l=>l.geometry.dispose());
});

test("Every dry I-5 pocket has a unique root and resolves to the approved low plant catalog",()=>{
  const ids=new Set(),roots=new Set(),models=new Set();
  for(const [side,s,j,cx,cz,x,z,h] of beds){
    ids.add([side,s,j].join("/"));
    roots.add([x,z].join("/"));
    assert.ok(Math.hypot(x-cx,z-cz)>18 && h>.5);
    const earth=slab(x,z,h,1,1);
    const bands=new Map([-5,0,5].map(d=>[Math.round(cz)+d,[{lo:cx-9,hi:cx+9,left:h,right:h}]]));
    const layers=i5Verge([],cx,cz,bands,[earth]);
    const found=plantPlacements(layers).filter(p=>p.x===x && p.z===z);
    assert.equal(found.length,1);
    assert.ok(found[0].height<1);
    models.add(gardenSpecies(found[0]));
    earth.dispose();
    layers.forEach(l=>l.geometry.dispose());
  }
  assert.equal(ids.size,beds.length);
  assert.equal(roots.size,beds.length);
  assert.deepEqual([...models].sort(),["laurel","oleander","rose"]);
});

test("I-5 ground cover checks each clump and streams once across overlapping pages",t=>{
  const [,,,cx,cz,x,z,h]=beds[0];
  const earth=slab(x,z,h,1.5,1.5);
  const road=[{lo:cx-9,hi:cx+9,left:h,right:h}];
  const rows=()=>new Map([-5,0,5].map(d=>[Math.round(cz)+d,road]));
  const sample=bands=>{
    const layers=i5Verge([],cx,cz,bands,[earth]);
    t.after(()=>layers.forEach(l=>l.geometry.dispose()));
    return layers;
  };
  const layers=sample(rows()), roots=plantPlacements(layers);
  const clumps=roots.filter(p=>p.vergeModel);
  assert.equal(clumps.length,2);
  assert.ok(clumps.every(p=>p.height<.51 && Math.abs(p.y-h)<.001));
  const blocked=rows();
  const deck={lo:x-5.8,hi:x-5.3,left:h+8,right:h+8};
  // An upper deck on the cross section excludes the entire bed.
  const stacked=rows();
  stacked.set(Math.round(cz)+5,[...road,deck]);
  assert.equal(plantPlacements(sample(stacked)).length,0);
  // Outside those three rows the same deck only clips the outward clump.
  blocked.set(Math.round(z)+2,[deck]);
  const kept=plantPlacements(sample(blocked));
  assert.equal(kept.length,2);
  assert.ok(kept.every(p=>p.x===x));
  const life=new AbortController(),calls=[];
  const stream=createPalmVegetation(new Group(),life.signal,(signal,install,meadow=false)=>{
    calls.push({signal,meadow});
  });
  stream.replace("coastal-relief",layers);
  stream.replace("coastal-relief",sample(rows()));
  assert.deepEqual(calls.map(c=>c.meadow),[false,true]);
  life.abort();
  assert.ok(calls.every(c=>c.signal.aborted));
  earth.dispose();
});

test("Both secondary roots at each eligible bed fit the signed dry verge palette",()=>{
  const counts=new Map(), positions=[];
  for(const [,,,cx,cz,x,z,h] of beds){
    const earth=slab(x,z,h,1.3,1.3);
    const bands=new Map([-5,0,5].map(d=>[Math.round(cz)+d,[{lo:cx-9,hi:cx+9,left:h,right:h}]]));
    const layers=i5Verge([],cx,cz,bands,[earth]);
    const roots=plantPlacements(layers).filter(p=>p.vergeModel && Math.hypot(p.x-x,p.z-z)<1);
    assert.equal(roots.length,2);
    for(const p of roots){
      const id=gardenSpecies(p);
      counts.set(id,(counts.get(id)??0)+1);
      assert.ok(positions.every(q=>Math.hypot(q.x-p.x,q.z-p.z)>q.radius+p.radius));
      positions.push(p);
    }
    layers.forEach(l=>l.geometry.dispose());
    earth.dispose();
  }
  assert.deepEqual([...counts.keys()].sort(),["ChamomileFlowersDetail02","GrassBigDetail01","GrassDetail04"]);
});
