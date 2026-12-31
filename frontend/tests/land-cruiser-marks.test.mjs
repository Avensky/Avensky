import assert from "node:assert/strict";
import test from "node:test";
import { BufferAttribute, BufferGeometry, Mesh, MeshStandardMaterial } from "three";
import { removeLandCruiserMarks } from "../src/vehicles/tools/landCruiserMarks.ts";

function trim(rear) {
  const g=new BufferGeometry();
  const p=new BufferAttribute(new Float32Array((rear ? 4874 : 2117)*3),3);
  const indices=new Uint16Array(rear ? 11739 : 5283);
  if (rear) {
    indices.fill(3466,2915*3,3410*3);
    p.setXYZ(3466,.49,.21,-2.404);
    indices.fill(2306,1837*3,2176*3);
    p.setXYZ(2306,.12,.20,-2.432);
  } else {
    indices.fill(599,504*3,706*3);
    p.setXYZ(599,-.15,.04,2.408);
  }
  g.setAttribute("position",p);
  g.setIndex(new BufferAttribute(indices,1));
  const m=new Mesh(g,new MeshStandardMaterial({name:rear ? "landcruiser_plas_black_shine" : "roof_secondary"}));
  m.name=rear ? "TRIM_GEO_6" : "TRIM_GEO_5";
  return m;
}

test("Land Cruiser lettering leaves grille, roof, window trim and liftgate backing intact",()=>{
  for (const rear of [true,false]) {
    const mesh=trim(rear), other=mesh.clone(), source=mesh.geometry;
    const undo=removeLandCruiserMarks(mesh);
    assert.equal(other.geometry,source);
    assert.equal(other.children.length,0);
    assert.equal(mesh.geometry.index.count,rear ? 10254 : 4677);
    assert.equal(mesh.geometry.index.array.includes(rear ? 3466 : 599),false);
    if (rear) {
      assert.ok(mesh.geometry.index.array.includes(2306));
      assert.equal(mesh.children[0].material,mesh.material);
      assert.ok(mesh.children[0].geometry.attributes.normal.getZ(0)<0);
    } else {
      const slat=mesh.children[0];
      assert.notEqual(slat.material,mesh.material);
      slat.geometry.computeBoundingBox();
      const bounds=slat.geometry.boundingBox.translate(slat.position);
      assert.ok(bounds.min.x<-.173 && bounds.max.x>.163);
      assert.ok(bounds.min.y<.010 && bounds.max.y>.062 && bounds.max.z>2.406);
      let disposed=false;
      slat.material.addEventListener("dispose",()=>{ disposed=true });
      undo();
      assert.ok(disposed);
    }
    if (rear) undo();
    assert.equal(mesh.geometry,source);
    assert.equal(mesh.children.length,0);
  }
});

test("Land Cruiser trim matching fails closed on altered mounts and other roof draws",()=>{
  const rear=trim(true);
  rear.geometry.attributes.position.setX(2306,.5);
  assert.equal(removeLandCruiserMarks(rear),undefined);
  assert.equal(rear.children.length,0);
  const front=trim(false);
  front.name="TRIM_GEO_11";
  assert.equal(removeLandCruiserMarks(front),undefined);
});
