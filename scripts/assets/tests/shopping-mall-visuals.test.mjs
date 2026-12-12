import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {readGlb,writeGlb,worldMatrices,nodeBounds,subsetGlb,externalizeImages} from '../prepare_shopping_mall_visuals.mjs';

test('multi-material bounds apply a translated parent once per primitive',()=>{
  const json={nodes:[{mesh:0,translation:[100,3,200]}],
    meshes:[{primitives:[{attributes:{POSITION:0}},{attributes:{POSITION:1}}]}],
    accessors:[{min:[0,0,0],max:[1,1,1]},{min:[2,0,0],max:[3,1,1]}]};
  const box=nodeBounds(json,0,worldMatrices(json)[0]);
  assert.deepEqual(box.min.toArray(),[100,3,200]);
  assert.deepEqual(box.max.toArray(),[103,4,201]);
});

test('private section keeps shared meshes and remaps all texture channels through a parent transform',()=>{
  const positions=Buffer.from(new Float32Array([0,0,0,1,0,0,0,1,0]).buffer);
  const json={asset:{version:'2.0'},buffers:[{byteLength:positions.length}],bufferViews:[{buffer:0,byteOffset:0,byteLength:positions.length}],
    accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3',min:[0,0,0],max:[1,1,0]}],
    meshes:[{primitives:[{attributes:{POSITION:0},material:0}]}],
    materials:[{pbrMetallicRoughness:{baseColorTexture:{index:0},metallicRoughnessTexture:{index:0}},normalTexture:{index:0}}],
    textures:[{source:0,sampler:0}],images:[{bufferView:0,mimeType:'image/jpeg'}],samplers:[{wrapS:10497,wrapT:10497}],
    nodes:[{translation:[10,2,4],children:[1,2]},{name:'Entrance_North_Leaf',mesh:0,translation:[1,0,0]},{name:'Party_Walls',mesh:0,translation:[-1,0,0]}]};
  const source={json,bin:positions};
  const result=readGlb(subsetGlb(source,[1,2],worldMatrices(json),[Buffer.from([255,216,255,217])],{Entrance_North_Leaf:[-1.464,0,0]}));
  assert.equal(result.json.meshes.length,1);
  assert.equal(result.json.images.length,1);
  assert.equal(result.json.nodes[0].extras.entranceState,'open');
  assert.equal(result.json.nodes[1].extras.avenskyRole,'walls');
  assert.ok(Math.abs(result.json.nodes[0].matrix[12]-9.536)<1e-9);
  assert.equal(result.json.nodes[0].matrix[13],2);
  const bv=result.json.bufferViews[result.json.accessors[0].bufferView];
  assert.deepEqual(result.bin.subarray(bv.byteOffset,bv.byteOffset+bv.byteLength),positions);
  assert.equal(result.json.materials[0].normalTexture.index,0);
  assert.equal(result.json.materials[0].pbrMetallicRoughness.metallicRoughnessTexture.index,0);
});

test('image externalization relocates real and Meshopt compressed ranges without corrupting geometry',async()=>{
  const directory=await mkdtemp(path.join(tmpdir(),'mall-images-'));
  try {
    const image=Buffer.from([255,216,255,217]),raw=Buffer.from([1,2,3,4,5,6,7,8]),compressed=Buffer.from([9,10,11,12]);
    const bin=Buffer.concat([image,raw,compressed]);
    const json={asset:{version:'2.0'},buffers:[{byteLength:16},{byteLength:12,extensions:{EXT_meshopt_compression:{fallback:true}}}],
      bufferViews:[{buffer:0,byteOffset:0,byteLength:4},{buffer:0,byteOffset:4,byteLength:8},
        {buffer:1,byteOffset:0,byteLength:12,extensions:{EXT_meshopt_compression:{buffer:0,byteOffset:12,byteLength:4,byteStride:4,count:3,mode:'ATTRIBUTES'}}}],
      images:[{bufferView:0,mimeType:'image/jpeg'}],accessors:[{bufferView:1},{bufferView:2,sparse:{indices:{bufferView:1},values:{bufferView:2}}}]};
    const records=new Map();
    const result=readGlb(await externalizeImages(writeGlb(json,bin),directory,records),false);
    assert.equal(result.json.bufferViews.length,2);
    assert.equal(result.json.accessors[0].bufferView,0);
    assert.equal(result.json.accessors[1].bufferView,1);
    assert.equal(result.json.accessors[1].sparse.indices.bufferView,0);
    assert.deepEqual(result.bin.subarray(0,8),raw);
    assert.deepEqual(result.bin.subarray(8,12),compressed);
    assert.equal(result.json.bufferViews[1].extensions.EXT_meshopt_compression.byteOffset,8);
    assert.equal(result.json.bufferViews[1].buffer,1);
    assert.equal(result.json.buffers[0].byteLength,12);
    assert.deepEqual(await readFile(path.join(directory,path.basename(result.json.images[0].uri))),image);
    assert.equal(records.size,1);
  } finally {await rm(directory,{recursive:true,force:true});}
});

test('invalid hierarchy and truncated geometry are rejected before export',()=>{
  assert.throws(()=>worldMatrices({nodes:[{children:[1]},{children:[0]}]}),/Cycle/);
  assert.throws(()=>worldMatrices({nodes:[{children:[2]},{children:[2]},{}]}),/Ambiguous/);
  const bytes=writeGlb({asset:{version:'2.0'},buffers:[{byteLength:4}]},Buffer.from([1,2,3,4]));
  assert.throws(()=>readGlb(bytes.subarray(0,bytes.length-1)),/complete/);
});
