import test from "node:test";
import assert from "node:assert/strict";
import { BufferGeometry, Float32BufferAttribute } from "three";
import { roadRows } from "../src/world/bayGround.ts";
import { bayStreetFurniture } from "../src/world/bayStreetFurniture.ts";
import { i5Verge } from "../src/world/i5Verge.ts";
import { plantPlacements } from "../src/world/palmPlacements.ts";
import { gardenSpecies } from "../src/world/palmVegetation.ts";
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
