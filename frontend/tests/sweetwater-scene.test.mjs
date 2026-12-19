import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { harborScene,harborTier,sweetwaterSites } from '../src/worldBuilder/scene/sweetwaterGeometry.ts';
import { readFileSync } from 'node:fs';
import { landSurvey } from '../src/worldBuilder/generation/landSurvey.ts';
import { sweetwaterMosaic } from '../src/worldBuilder/generation/sweetwaterMosaic.mjs';
import { sweetwaterPort } from '../src/worldBuilder/generation/sweetwaterPort.mjs';
import { sweetwaterHorizon } from '../src/worldBuilder/generation/sweetwaterHorizon.mjs';
import { sweetwaterShore } from '../src/worldBuilder/generation/sweetwaterShore.mjs';

test('only loaded grounds and berths activate their corresponding scenery',()=>{
  const marker=(id,x=219,z=811)=>({id,position:[x,1,z]});
  const yard=marker('south-bay-coast-terminal-0');
  const loaded=sweetwaterSites([yard,marker('south-bay-coast-slough-0')]);
  assert.deepEqual(loaded,{yard:true,marina:false,tidal:true,liner:false,north:false,south:false,railNorth:false,railSouth:false});
  const elsewhere=sweetwaterSites([marker(yard.id,-450),marker('harbor-liner')]);
  assert.ok(!Object.values(elsewhere).some(Boolean));
  assert.equal(sweetwaterSites([marker('south-bay-club-marshlight-quay')]).marina,true);
  const tracks=sweetwaterSites([marker('south-bay-river-trolley-22',359,845.5)]);
  assert.ok(tracks.railNorth&&!tracks.railSouth);
  assert.equal(harborTier(430,250,false),-1);
  assert.equal(harborTier(100,4300,true),1);
  assert.equal(harborTier(100,4300,false),2);
});

test('waterfront levels reuse three draws, preserve primitive counts and release shared resources',()=>{
  const parts=[...sweetwaterPort(),...sweetwaterShore(),...sweetwaterMosaic()];
  const scene=harborScene(parts,[],false), group=scene.root.getObjectByName('sweetwater-waterfront');
  const resources=new Set();
  assert.ok(group.children.length>0 && group.children.length<=3);
  for(const m of group.children) {
    assert.equal(m.castShadow,false);
    assert.ok(Number.isFinite(m.boundingSphere?.radius??m.geometry.boundingSphere?.radius));
    for(const item of [m.geometry,m.material,...(m.isInstancedMesh?[m]:[])]){
      resources.add(item);
      item.addEventListener('dispose',()=>resources.delete(item));
    }
  }
  for(const [z,tier] of [[810,2],[1190,1],[1380,0],[2110,-1],[810,2]]){
    scene.update({x:215,y:6,z},4300,true,false,1,4300);
    assert.equal(group.visible,tier!==-1);
    if(tier===-1)continue;
    const count=group.children.reduce((v,m)=>v+(m.isInstancedMesh?m.count:m.geometry.drawRange.count/3),0);
    assert.equal(count,parts.filter(p=>p.detail<=tier).length);
  }
  scene.dispose();
  assert.equal(resources.size,0);
});

test('a phone sees the same peak bearing, while cockpit fog and explicit distance settings hide the horizon',()=>{
  const scene=harborScene([],sweetwaterHorizon(),true);
  const ridge=scene.root.getObjectByName('sweetwater-ridge'),eye=new Vector3(210,3,947);
  const view=(range,auto=true,fog=4300,resident=false)=>{
    scene.update(eye,range,auto,resident,1,fog);
    scene.root.updateMatrixWorld(true);
  };
  view(4300);
  assert.equal(ridge.children.length,1);
  assert.equal(ridge.visible,true);
  assert.equal(scene.root.getObjectByName('sweetwater-coronado').visible,true);
  assert.equal(scene.root.getObjectByName('sweetwater-downtown').visible,true);
  assert.equal(scene.root.getObjectByName('sweetwater-installed'),undefined);
  assert.equal(scene.root.getObjectByName('sweetwater-fleet').visible,true);
  const sample=new Vector3(3450,216,960);
  const direction=()=>sample.clone().applyMatrix4(ridge.matrixWorld).sub(eye);
  const desktop=direction().normalize();
  view(2000,true,2000,true);
  assert.equal(scene.root.getObjectByName('sweetwater-fleet').visible,false);
  assert.ok(direction().length()<2000);
  assert.ok(desktop.distanceTo(direction().normalize())<1e-6);
  view(1000,false);assert.equal(ridge.visible,false);
  view(4300,true,220);assert.equal(ridge.visible,false);
  eye.y=-4;
  view(4300);assert.equal(ridge.visible,false);
  scene.dispose();
});

test('each painted garden streams with its own dry earthwork above the water',()=>{
  const map=new URL('../../avenlab-server/src/assets/blocks/binational_practice_colliders.json',import.meta.url);
  const {objects}=JSON.parse(readFileSync(map)).authored_layout;
  const art=sweetwaterMosaic();
  assert.deepEqual(art,sweetwaterMosaic());
  for(const bank of ['north','south']){
    const ground=objects.filter(x=>x.id==='south-bay-coast-garden-'+bank+'-0');
    assert.equal(ground.length,1);
    assert.equal(sweetwaterSites(ground)[bank],true);
    const bed=landSurvey(ground);
    const elements=art.filter(p=>p.group==='garden-'+bank);
    assert.ok(elements.length>0);
    for(const item of elements){
      for(const [x,y,z] of item.points??[item.position]){
        const h=bed(x,z);
        assert.ok(h>1 && y-h>0 && y-h<.21,bank+' '+[x,y,z,h]);
      }
    }
  }
});
