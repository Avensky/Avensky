import test from "node:test";
import assert from "node:assert/strict";
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial } from "three";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";

test("only the GT hatch emblem disappears and both mirror ranges survive", () => {
  const position = new Float32BufferAttribute(24920*3,3);
  position.setXYZ(3542,.898926,.239380,-.774987);
  for(let v=4007;v<4893;v++) position.setXYZ(v,.01,-2.13,-.69);
  const first = 4040*3, end = 5354*3;
  const indices = Array.from({length:82827},(_,i)=>i>=first && i<end ? 4007+i%886 : 4+i%100);
  indices[3544*3]=3542;
  indices[first-1]=4006;
  const source = new BufferGeometry().setAttribute("position",position).setIndex(indices);
  const trim = new Mesh(source,new MeshStandardMaterial({name:"T:Toyota_SupraMKIVF1_1994Coloured_Material1"}));
  const root = new Group().add(trim);
  const gt = "review-supra-jza80-bomex";
  const restore = prepareTrialSurfaces(gt,root);
  assert.equal(trim.geometry.index.count,indices.length);
  for(let i=0;i<indices.length;i++) assert.equal(trim.geometry.index.getX(i),i>=first && i<end ? indices[0] : indices[i]);
  const panes = trim.geometry.getAttribute("mirrorPane");
  assert.equal(panes.getX(3542),1);
  assert.equal(panes.getX(4006),1);
  assert.equal(panes.getX(4007),0);
  restore();
  assert.equal(trim.geometry,source);
  assert.deepEqual([...source.index.array],indices);
  for(const id of ["review-supra-jza80-versus",gt]){
    if(id===gt) position.setY(4007,-2.011);
    const release = prepareTrialSurfaces(id,root);
    assert.equal(trim.geometry.index,source.index);
    release();
  }
  source.dispose();
  trim.material.dispose();
});
