import assert from 'node:assert/strict';
import test from 'node:test';
import {ShaderLib} from 'three';
import {cloudNoise} from '../src/world/cloudNoise.ts';
import {terrainIndices,terrainPatch} from '../src/worldBuilder/document/terrainGrid.ts';
import {naturalSurface,terrainGeometry,terrainShader} from '../src/worldBuilder/scene/terrainSurface.ts';

test('mud reuses the same detailed and low-LOD geometry, with no extra triangles',()=>{
  const grass=terrainPatch('test-mud','Marsh patch',[[[-4,.5,0],[0,.6,0],[4,.5,0]],[[-2,.6,8],[2,.4,8],[6,.5,8]]],'#77604c','terrain-grid','grass');
  const mud={...grass,terrain:{...grass.terrain,surface:'mud'}};
  assert.equal(naturalSurface(mud),'mud');
  assert.equal(naturalSurface({...mud,piece:'tunnel-lining'}),undefined);
  assert.equal(naturalSurface({...mud,terrain:{...mud.terrain,surface:'firm'}}),undefined);
  const base=terrainGeometry(grass,'plain'),low=terrainGeometry(mud,'plain'),detailed=terrainGeometry(mud,'soil'),tracks=terrainGeometry(mud,'tracks');
  for(const mesh of [low,detailed,tracks]){
    assert.deepEqual([...mesh.index.array],terrainIndices(grass.terrain));
    assert.deepEqual(mesh.attributes.position.array,base.attributes.position.array);
    assert.deepEqual(mesh.attributes.normal.array,base.attributes.normal.array);
  }
  assert.equal(tracks.hasAttribute('crossTrack'),true);
  for(const mesh of [base,low,detailed,tracks])mesh.dispose();
});
test('wet mud shader uses the existing shared noise texture and leaves ordinary grass/sand/dirt values unchanged',()=>{
  const field=cloudNoise();
  for(const soil of ['grass','sand','dirt','mud']){
    const shader={...ShaderLib.standard,uniforms:{}};
    terrainShader(field,soil,false)(shader);
    assert.equal(shader.uniforms.landField.value,field);
    assert.equal(shader.uniforms.wetMud.value,Number(soil==='mud'));
    assert.equal(shader.uniforms.looseSand.value,Number(soil==='sand'));
    assert.equal(shader.uniforms.bareSoil.value,Number(soil!=='grass'));
    assert.match(shader.fragmentShader,/roughnessFactor = mix\(roughnessFactor, mix\(\.42, \.78, dry\), wetMud\)/);
  }
  field.dispose();
});
