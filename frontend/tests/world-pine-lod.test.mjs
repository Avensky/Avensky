import assert from "node:assert/strict";
import test from "node:test";
import { BoxGeometry, Color, Group, InstancedMesh, Matrix4, PerspectiveCamera, Vector3 } from "three";
import { alpineCircuit } from "../src/worldBuilder/generation/alpineCircuit.ts";
import { alpineAlignment } from "../src/worldBuilder/generation/alpineAlignment.ts";
import { pineBatches } from "../src/worldBuilder/scene/pineLod.ts";

function grove(items) {
  const tile=new Group(), camera=new PerspectiveCamera(65);
  const mesh=()=>new InstancedMesh(new BoxGeometry(),undefined,items.length);
  const near=mesh(), far=mesh();
  tile.add(near,far);
  items.forEach((item,i)=>{
    const m=new Matrix4().makeRotationY(item.yaw*Math.PI/180)
      .scale(new Vector3(...item.size)).setPosition(...item.position);
    // Give each tree a distinct pre-existing wind displacement.
    m.elements[4]=i*.001;
    m.elements[6]=-i*.002;
    near.setMatrixAt(i,m);
    near.setColorAt(i,new Color(item.color));
  });
  const matrices=near.instanceMatrix.array.slice(), colors=near.instanceColor.array.slice();
  const lod=pineBatches(items,near,far);
  function check() {
    assert.equal(near.count+far.count,items.length);
    const seen=new Set();
    for (let i=0;i<items.length;i++) {
      const level=lod.level[i], j=lod.slot[i], batch=lod.meshes[level];
      assert(j<batch.count && batch.visible);
      seen.add(level*items.length+j);
      for (const [attr,values,n] of [[batch.instanceMatrix,matrices,16],[batch.instanceColor,colors,3]]) {
        for(let k=0;k<n;k++) assert.equal(attr.array[j*n+k],values[i*n+k]);
      }
      assert(batch.boundingSphere.containsPoint(new Vector3(...items[i].position)));
    }
    assert.equal(seen.size,items.length);
  }
  return {near,far,tile,camera,check,move:(x,y,z)=>{
    camera.position.set(x,y,z);
    return lod.update(camera);
  }};
}

test("the full Alpine sweep and a teleport preserve every transform, wind offset and color",()=>{
  const trees=alpineCircuit({seed:41,biome:"forest",levels:2,flicker:false}).objects.filter(o=>o.piece==="scenic-pine");
  const {near,far,check,move}=grove(trees);
  const buffers=[near.instanceMatrix,far.instanceMatrix,near.instanceColor,far.instanceColor];
  for(const [x,y,z] of alpineAlignment(41)) {
    move(x,y+3,z);
    check();
    assert(far.count>trees.length/2);
    const versions=buffers.map(b=>b.version);
    assert.equal(move(x,y+3,z),0);
    assert.deepEqual(buffers.map(b=>b.version),versions);
    for (const mesh of [near,far]) if (mesh.count)
      assert.equal(mesh.instanceMatrix.updateRanges[0].count,mesh.count*16);
  }
  move(2000,3000,4000);
  assert.equal(near.visible,false);
  check();
  move(...trees[0].position);
  assert(near.count>0);
  check();
  assert.equal(near.instanceMatrix,buffers[0]);
  assert.equal(far.instanceMatrix,buffers[1]);
});

test("switching uses tile-local distance, hysteresis, altitude and zoom",()=>{
  const {near,far,tile,camera,move,check}=grove([{position:[0,0,0],size:[4,10,4],yaw:0,color:"#224d39"}]);
  tile.position.set(2000,0,-300);
  assert.equal(move(2000,5,-300),0);
  assert.equal(move(2100,5,-300),0);
  assert.equal(move(2110,5,-300),1);
  assert.equal(move(2100,5,-300),0);
  assert.equal(far.count,1);
  assert.equal(move(2088,5,-300),1);
  assert.equal(move(2000,160,-300),1);
  camera.zoom=2;
  camera.updateProjectionMatrix();
  assert.equal(move(2000,160,-300),1);
  assert.equal(near.count,1);
  check();
});
