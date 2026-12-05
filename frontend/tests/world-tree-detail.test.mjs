import assert from "node:assert/strict";
import test from "node:test";
import { Color, Group, InstancedMesh, Matrix4, PerspectiveCamera, Vector3 } from "three";
import { pineBatches } from "../src/worldBuilder/scene/pineLod.ts";
import { pineGeometry, pineSpray } from "../src/worldBuilder/scene/pineGeometry.ts";
import { nearestTrees, treeModels, treePalette, treeSeed } from "../src/worldBuilder/scene/treeDetail.ts";

const tree = x => ({position:[x,0,0], size:[4,10,4]});

test("tree variants stay in family and only request available release URLs",()=>{
  const ids=Array.from({length:6},(_,k)=>"garden-tree-1-"+k);
  assert.equal(new Set(ids.map(id=>treeSeed(id)%2)).size,2);
  assert.deepEqual(ids.map(treeSeed),ids.slice().reverse().map(treeSeed).reverse());
  for(const broadleaf of [false,true]) {
    assert.deepEqual(treePalette(broadleaf,()=>false),[]);
    const palette=treePalette(broadleaf,url=>url.endsWith("/lod1.glb"));
    assert.equal(palette.length,2);
    for(const {definition,url} of palette){
      assert.equal(definition.kind,"tree");
      assert.match(definition.id,broadleaf ? /birch|beech|oak|maple/ : /pine|fir|spruce/);
      assert.equal(url,definition.urls[1]);
    }
  }
});

test("detail has a hard cap and keeps nearby trees stable until leaving the grove",()=>{
  const items=Array.from({length:500},(_,i)=>tree(i));
  const at=x=>new Vector3(x,3.5,0);
  const active=nearestTrees(items,at(0),[]);
  assert.deepEqual(active,[0,1,2,3,4,5,6,7]);
  assert.deepEqual(nearestTrees(items,at(6),active),active);
  assert.deepEqual(nearestTrees(items,at(499),active),[492,493,494,495,496,497,498,499]);
  assert.deepEqual(nearestTrees([tree(50)],at(0),[]),[]);
  assert.deepEqual(nearestTrees([tree(50)],at(0),[0]),[0]);
  assert.deepEqual(nearestTrees(items,new Vector3(0,100,0),active),[]);
});

test("a loaded tree takes over its wind transform and returns it to the current batch slot",()=>{
  const items=[tree(0),tree(35),tree(50)];
  const group=new Group(), camera=new PerspectiveCamera(65);
  const near=new InstancedMesh(pineGeometry(true),undefined,3);
  const far=new InstancedMesh(pineGeometry(true,true),undefined,3);
  const matrix=new Matrix4(), model=new Group(), detail=treeModels();
  group.add(near,far);
  items.forEach(({position},i)=>{
    matrix.makeScale(4,10,4).setPosition(...position);
    matrix.elements[4]=.25;
    near.setMatrixAt(i,matrix);
    near.setColorAt(i,new Color("#224d39"));
  });
  const lod=pineBatches(items,near,far);
  // No replacement while a model is loading or if it fails.
  detail.sync(near,lod);
  near.getMatrixAt(1,matrix);
  assert.equal(matrix.elements[5],10);
  detail.ready.set(1,model);
  detail.sync(near,lod);
  assert.deepEqual(model.matrix.elements,matrix.elements);
  near.getMatrixAt(1,matrix);
  assert.equal(matrix.elements[5],0);
  model.matrix.elements[4]=-.75;
  camera.position.set(2000,200,0);
  lod.update(camera);
  detail.ready.delete(1);
  detail.sync(near,lod);
  assert.equal(lod.level[1],1);
  far.getMatrixAt(lod.slot[1],matrix);
  assert.deepEqual(matrix.elements,model.matrix.elements);
  assert.equal(matrix.elements[12],35);
  assert.equal(matrix.elements[4],-.75);
});

test("the folded pine crown and needle cutout are repeatable and fit both draw budgets",()=>{
  const spray=pineSpray(), again=pineSpray();
  assert.deepEqual(spray.image.data,again.image.data);
  const alpha=spray.image.data.filter((_,i)=>i%4===3);
  assert(alpha.includes(0) && alpha.includes(255));
  for(const distant of [false,true]) {
    const geo=pineGeometry(true,distant);
    assert.equal(geo.index.count/3,distant ? 30 : 222);
    if(!distant) assert.equal(geo.attributes.uv.count,geo.attributes.position.count);
    for(const attr of Object.values(geo.attributes))assert(attr.array.every(Number.isFinite));
    assert(geo.index.array.every(i=>i<geo.attributes.position.count));
    geo.computeBoundingBox();
    const {min,max}=geo.boundingBox;
    assert(min.y>=-.041 && max.y===1);
    assert(min.x>=-.5 && min.z>=-.5 && max.x<=.5 && max.z<=.5);
    geo.dispose();
  }
  spray.dispose();
  again.dispose();
});
