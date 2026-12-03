import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, PerspectiveCamera, Vector3 } from 'three';
import { bindSecondaryVehicleView, readSecondaryVehicleViews } from '../src/vehicles/drivers/secondaryVehicleViews.ts';
import { createFleetViewSelector } from '../src/vehicles/fleetDetail.ts';
import { createDriverFleet } from '../src/vehicles/drivers/driverFleet.ts';

function cameras() {
  const main = new PerspectiveCamera(60, 16/9, .1, 1000);
  main.position.set(0, 1, 0); main.lookAt(0, 1, 1); main.updateMatrixWorld(true);
  const rear = new PerspectiveCamera(60, 512/160, .1, 1000);
  rear.position.set(0, 1, -2); rear.lookAt(0, 1, -3); rear.updateMatrixWorld(true);
  return { main, rear };
}

test('secondary view replacement, temporary inactivity and stale cleanup retain only the active renderer owner', () => {
  const { main, rear } = cameras(), first = bindSecondaryVehicleView('ownership-test');
  let second;
  try {
    first.update(rear, {width:512,height:160});
    const published = readSecondaryVehicleViews();
    assert.equal(published.length, 1); assert.equal(published[0].camera, rear);
    first.update(rear, {width:512,height:160});
    assert.equal(readSecondaryVehicleViews(), published, 'ordinary camera motion does not replace the registry array');
    second = bindSecondaryVehicleView('ownership-test');
    assert.equal(readSecondaryVehicleViews().length, 0);
    second.update(main, {width:384,height:120});
    first.update(rear, {width:512,height:160}); first.dispose();
    assert.deepEqual(readSecondaryVehicleViews(), [{camera:main,width:384,height:120}]);
    second.update(null); assert.equal(readSecondaryVehicleViews().length, 0);
    second.update(main, {width:384,height:120});
    second.update(main, {width:384,height:NaN});
    assert.equal(readSecondaryVehicleViews().length, 0, 'invalid target dimensions do not grant visibility');
  } finally { first.dispose(); second?.dispose(); }
});

test('a rear-only car is retained at mirror pixel detail, strongest visible demand wins, and inactive views release it', () => {
  const { main, rear } = cameras(), owner = bindSecondaryVehicleView('fleet-test');
  const selector = createFleetViewSelector(), point = new Vector3(0, 0, -12), size = [2, 1.3, 4];
  const choose = (previous, distance=12) => selector.choose(point,size,distance,previous,false,false);
  try {
    selector.update(main,1080);
    assert.equal(choose(),null,'a following car is outside the main-camera frustum');
    owner.update(rear,{width:512,height:160}); selector.update(main,1080);
    assert.equal(choose(),'far','the small mirror does not borrow 1080px or the nearby main-view combat promotion');
    point.z=-11.1;
    assert.equal(choose('far'),'far');
    assert.equal(choose('medium'),'medium','the mirror retains the normal pixel hysteresis band');
    point.z=-12;
    owner.update(rear,{width:1024,height:320}); selector.update(main,1080);
    assert.equal(choose(),'medium','larger rear targets request the detail their pixels can display');
    owner.update(rear,{width:2048,height:640}); selector.update(main,80);
    assert.equal(choose(),'near','a stronger secondary demand can select the shared near tier');
    main.lookAt(0,1,-20); main.updateMatrixWorld(true);
    owner.update(rear,{width:512,height:160}); selector.update(main,1080);
    assert.equal(choose(),'near','primary close detail is not reduced by the small mirror');
    point.set(80,0,-12); assert.equal(choose(),null,'offscreen vehicles are not globally shown');
    point.set(0,0,-12); main.lookAt(0,1,1); main.updateMatrixWorld(true);
    owner.update(null); selector.update(main,1080);
    assert.equal(choose('near'),null,'leaving the rear view removes rear-only geometry on the next poll');
  } finally { owner.dispose(); }
});

test('secondary vehicle visibility follows a parented camera in world space without modifying vehicle positions', () => {
  const { main, rear } = cameras(), owner = bindSecondaryVehicleView('transformed-fleet-test');
  const parent = new Group(); parent.position.set(30,2,10); parent.rotation.y=.8; parent.add(main,rear);
  parent.updateMatrixWorld(true);
  const point = parent.localToWorld(new Vector3(0,0,-12)), original = point.clone(), selector = createFleetViewSelector();
  try {
    selector.update(main,1080);
    assert.equal(selector.choose(point,[2,1.3,4],12,undefined,false,false),null);
    owner.update(rear,{width:512,height:160}); selector.update(main,1080);
    assert.equal(selector.choose(point,[2,1.3,4],12,undefined,false,false),'far');
    assert(point.equals(original));
  } finally { owner.dispose(); }
});

test('the instanced driver fleet includes a real rear frustum at target resolution and keeps its existing poll and upload budget', () => {
  const { main, rear } = cameras(), owner = bindSecondaryVehicleView('driver-fleet-test');
  const positions = new Map([['following',[0,0,-12]],['outside',[80,0,-12]],['tiny',[0,0,-800]]]);
  const appearance = {body:'female',skin:'#d49673',hair:'#4a251b',hairStyle:'long',headwear:'hat',headwearColor:'#eed29a',top:'#6f203f',bottom:'#172b4a'};
  const reads = [];
  const fleet = createDriverFleet([...positions.keys()].map(id=>({id,vehicle_id:'brz'})), {
    appearance:()=>appearance,
    pose:id=>{reads.push(id);return {position:positions.get(id),rotation:[0,0,0,1]};},
    offset:(_car,out)=>out.set(0,0,0),
  });
  try {
    fleet.update(main,1080,0,false); assert.equal(fleet.batches.skin.count,0);
    owner.update(rear,{width:512,height:160});
    fleet.update(main,1080,.05,false); assert.equal(fleet.batches.skin.count,0,'new views keep the existing 10Hz visibility cadence');
    fleet.update(main,1080,.11,false);
    assert.equal(fleet.batches.skin.count,1,'only the visible, sufficiently large following occupant is batched');
    const versions = Object.values(fleet.batches).map(mesh=>[mesh.instanceMatrix.version,mesh.instanceColor.version]);
    const before=reads.length; fleet.update(main,1080,.14,false);
    assert.deepEqual(reads.slice(before),['following'],'culled occupants still skip interpolation between polls');
    assert.deepEqual(Object.values(fleet.batches).map(mesh=>[mesh.instanceMatrix.version,mesh.instanceColor.version]),versions,
      'a stationary rear occupant does not upload unchanged buffers');
    owner.update(rear,{width:128,height:40}); fleet.update(main,1080,.22,false);
    assert.equal(fleet.batches.skin.count,0,'small mirror pixels cannot borrow the main viewport occupant budget');
    owner.update(rear,{width:512,height:160}); fleet.update(main,1080,.33,false);
    assert.equal(fleet.batches.skin.count,1);
    owner.dispose(); fleet.update(main,1080,.44,false);
    assert.equal(fleet.batches.skin.count,0);
  } finally { owner.dispose(); fleet.dispose(); }
});
