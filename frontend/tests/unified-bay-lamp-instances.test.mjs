import test from "node:test";
import assert from "node:assert/strict";
import {bayStreetFurniture} from "../src/world/bayStreetFurniture.ts";
import {PlaneGeometry, Group, MeshStandardMaterial, Matrix4} from "three";
import {bayLampBatches, lampSite, lampParts} from "../src/world/bayLampInstances.ts";

test("Shared bay lamps retain one anchor at a seam and reuse the same four finishes",t=>{
  const root=new Group(),materials=Array.from({length:21},()=>new MeshStandardMaterial());
  const batch=bayLampBatches(root,materials);
  t.after(()=>materials.forEach(m=>m.dispose()));
  const a=lampSite(319.99,2,320,1,0,false),b=lampSite(320,2,320,0,-1,true);
  assert.notEqual(a.cell,b.cell);
  const expected=new Map();
  for(const site of [a,b])lampParts(site,(layer,x,y,z,w,h,d)=>{
    const rows=expected.get(layer)??[];
    rows.push(new Matrix4().makeScale(w,h,d).setPosition(x,y+h/2,z).elements.map(Math.fround));
    expected.set(layer,rows);
  });
  batch.replace([a,b,{...a}]);
  assert.equal(root.children.length,4);
  assert.equal(new Set(root.children.map(m=>m.geometry)).size,1);
  for(const mesh of root.children){
    assert.ok(mesh.isInstancedMesh);
    const rows=expected.get(materials.indexOf(mesh.material)+1);
    assert.equal(mesh.count,rows.length);
    rows.forEach((row,i)=>{
      const m=new Matrix4();
      mesh.getMatrixAt(i,m);
      assert.deepEqual(m.elements,row);
    });
  }
  const ids=root.children.map(m=>m.uuid);
  batch.replace([]);
  assert.ok(root.children.every(m=>!m.visible && !m.count));
  batch.replace([a,b]);
  assert.deepEqual(root.children.map(m=>m.uuid),ids);
  batch.replace(Array.from({length:120},(_,i)=>lampSite(i,2,320,1,0,false)));
  assert.equal(root.children.length,4);
  assert.equal(root.children.reduce((sum,m)=>sum+m.count,0),600);
  batch.dispose();
  assert.equal(root.children.length,0);
});

test("The same installed road edge yields identical lamp feet from adjacent camera windows",t=>{
  const plane=(w,d,y)=>new PlaneGeometry(w,d,2,12).rotateX(-Math.PI/2).translate(5000,y,8192);
  const ground=plane(128,256,2),road=plane(16,192,2.1);
  t.after(()=>{ground.dispose();road.dispose();});
  const sectors=[[{layer:1,geometry:ground},{layer:2,geometry:road}]];
  function sites(z) {
    const lights=[];
    const layers=bayStreetFurniture(4992,z,sectors,true,lights);
    for(const l of layers)l.geometry.dispose();
    return lights;
  }
  const first=sites(8192);
  assert.ok(first.length>1);
  assert.equal(new Set(first.map(s=>s.id)).size,first.length);
  assert.deepEqual(sites(8256),first);
  assert.ok(first.every(s=>Math.abs(s.x-5000)>8 && Math.abs(s.y-2)<.001));
});
