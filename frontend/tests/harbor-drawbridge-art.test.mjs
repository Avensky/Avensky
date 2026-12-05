import assert from 'node:assert/strict';
import test from 'node:test';
import {RepeatWrapping, Vector3} from 'three';
import {basculeGeometry, deckGrain} from '../src/world/props/basculeBridge.ts';
import {bridgeAngle, bridgeStop} from '../src/world/props/bridgeMotion.ts';
import {harborCanal} from '../src/worldBuilder/generation/harborCanal.ts';
import {streetFinish} from '../src/worldBuilder/scene/streetSurface.ts';

const raised=70*Math.PI/180;

test('both bridge detail levels leave the driving lanes and raised shipping channel clear',()=>{
  const leaves=harborCanal('fleet',417).authored_layout.objects.filter(o=>o.piece==='canal-lift');
  assert.equal(leaves.length,2);
  for(const detail of [true,false])for(const lanes of [2,4]){
    const parts=basculeGeometry(detail,lanes);
    const {surface,bank,span}=parts;
    let triangles=0;
    for(const geometry of Object.values(parts)){
      const {position,normal}=geometry.attributes;
      assert.equal(position.count,normal.count);
      assert.ok(position.array.every(Number.isFinite));
      assert.ok(normal.array.every(Number.isFinite));
      assert.ok(geometry.index.array.every(i=>i<position.count));
      triangles+=geometry.index.count/3;
      geometry.computeBoundingBox();
    }
    assert.ok(triangles<(detail?6800:3100),'indexed triangles per leaf');
    assert.ok(bank.boundingBox.max.x<.25,'fixed abutments hug the banks');
    assert.ok(surface.boundingBox.min.distanceTo(new Vector3(0,-.18,-10))<.001);
    assert.ok(surface.boundingBox.max.distanceTo(new Vector3(32,0,10))<.001);
    const ends=leaves.map(o=>new Vector3(surface.boundingBox.max.x,0,0)
      .applyAxisAngle(new Vector3(0,1,0),o.yaw*Math.PI/180).add(new Vector3(...o.position)));
    assert.ok(ends[0].distanceTo(ends[1])<.001,'closed leaves meet at the center lock');
    const vertices=span.attributes.position;
    let reach=0;
    for(let i=0;i<vertices.count;i++){
      const x=vertices.getX(i),y=vertices.getY(i),z=vertices.getZ(i);
      if(Math.abs(z)<8)assert.ok(y<=.025,'only paint and expansion joints above carriageway');
      if(x>1)assert.ok(y>=-.6,'steelwork stays within the slab clearance over water');
      reach=Math.max(reach,x*Math.cos(raised)-y*Math.sin(raised));
    }
    assert.ok(64-2*reach>40.5,'a full opening leaves the vessel corridor unobstructed');
    for(const geometry of Object.values(parts))geometry.dispose();
  }
});

test('road signals stop at command time and stay red until both leaves can be driven on',()=>{
  const up={start_angle:0,start_tick:60,target_angle:raised,broken:null};
  const down={start_angle:raised,start_tick:300,target_angle:0,broken:null};
  assert.equal(bridgeStop(bridgeAngle(60,up),up),true);
  assert.equal(bridgeStop(bridgeAngle(300,up),up),true);
  assert.equal(bridgeStop(bridgeAngle(539,down),down),true);
  assert.equal(bridgeStop(bridgeAngle(540,down),down),false);
  assert.equal(bridgeStop(0,{...down,broken:'leaf'}),true);
  assert.equal(bridgeStop(bridgeAngle(300)),true);
  assert.equal(bridgeStop(bridgeAngle(900)),false);
});

test('moving spans and crossing approaches request asphalt with a tileable public fallback',()=>{
  assert.equal(streetFinish({piece:'canal-lift',id:'harbor-215'}),'asphalt');
  for(const piece of ['road','excavated-road','intersection']){
    assert.equal(streetFinish({piece,id:'crossing-approach'}),'asphalt');
  }
  const tile=deckGrain();
  assert.equal(tile.wrapS,RepeatWrapping);
  assert.equal(tile.wrapT,RepeatWrapping);
  assert.ok(tile.image.data.every((v,i)=>i%4===3?v===255:v>=128));
  tile.dispose();
});
