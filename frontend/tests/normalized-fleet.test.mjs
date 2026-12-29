import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'vite';
import {readFile} from 'node:fs/promises';
import catalog from '../scripts/pending-fleet.json' with {type:'json'};
import {collectApprovedPrivateAssets,stagingRelease} from '../scripts/staging-release.mjs';
import {VEHICLE_ASSETS} from '../src/vehicles/assetCatalog.ts';
import {BoxGeometry, Euler, Group, Matrix4, Mesh, Quaternion, Vector3} from 'three';
import {bindWheelView} from '../src/vehicles/tools/bajaWheelView.ts';
import {createWheelPoseSolver} from '../src/vehicles/tools/bajaWheelPose.ts';
import {createFrontRig,createStrokeSection} from '../src/vehicles/tools/bajaFrontRig.ts';
import {normalizedWheels} from '../src/vehicles/tools/normalizedWheels.ts';
import {stagingTestVehicles, stagingTestVehicle} from '../src/vehicles/stagingTestVehicles.ts';

test('private staging covers every registered vehicle and authored tier',()=>{
  const {assets}=stagingRelease();
  const urls=new Set(stagingTestVehicles.map(v=>v.url));
  for(const entry of Object.values(VEHICLE_ASSETS)){
    for(const url of [entry.model,...Object.values(entry.lods),...Object.values(entry.variants)])urls.add(url);
  }
  for(const url of urls)assert.ok(assets[url]?.size>0,url);
  console.log('Verified release metadata for',urls.size,'vehicle files');
});

async function review(t,paths){
  const vite=await createServer({configFile:false,server:{middlewareMode:true,watch:null,hmr:false,ws:false},
    optimizeDeps:{noDiscovery:true,include:[]},define:{__STAGING_ASSET_RELEASE__:JSON.stringify({id:'review',paths})}});
  t.after(()=>vite.close());
  return vite.ssrLoadModule('/src/game/heroes/normalizedFleet.ts');
}
test('37 private vehicles are sorted, illustrated and selectable when installed',async t=>{
  const pending=collectApprovedPrivateAssets([catalog]);
  const vite=await createServer({configFile:false,server:{middlewareMode:true,watch:null,hmr:false,ws:false},
    optimizeDeps:{noDiscovery:true,include:[]},define:{__STAGING_ASSET_RELEASE__:JSON.stringify({id:'trials',paths:pending})}});
  t.after(()=>vite.close());
  const {availableFleet}=await vite.ssrLoadModule('/src/game/social/stagingFleet.ts');
  const {vehicleDirectory}=await vite.ssrLoadModule('/src/game/alpha/vehicleDirectory.ts');
  const {roadMetadata}=await vite.ssrLoadModule('/src/vehicles/stagingTestVehicles.ts');
  const fleet=availableFleet();
  const ids=new Set(fleet.map(v=>v.id));
  assert.equal(ids.size,37);
  assert.equal(fleet.length,37);
  assert.deepEqual(fleet,[...fleet].sort((a,b)=>a.label.localeCompare(b.label,'en',{numeric:true})));
  const {assets}=stagingRelease();
  assert.ok(assets['/textures/vehicles/normalized-portraits.webp']?.size);
  const entries=vehicleDirectory([],fleet,ids);
  for(const [index,row] of catalog.entries()){
    const item=entries.find(v=>v.id===row.id);
    assert.equal(item.access,'trial');
    assert.equal(roadMetadata.get(row.id).index,index);
    assert.ok(item.craft.mass>0 && item.craft.frontAxle>item.craft.rearAxle);
    assert.equal(assets[row.url].sha256,row.sha256);
  }
  for(const term of ['jeep','racing','wrx','honda','motorcycle'])assert.ok(entries.some(p=>p.terms.includes(term)),term);
  // Road groups pickups with the other drivable road vehicles. Keep the
  // single installed Baja entry and its original fleet launch identity.
  const {workshopOrder,workshopResults}=await vite.ssrLoadModule('/src/game/heroes/workshopGroups.ts');
  const sierra={id:'sierra',vehicle:'sierra',name:'Sierra',role:'support',note:''};
  const road=vehicleDirectory([sierra],fleet,ids).sort(workshopOrder);
  const baja=road.find(item=>item.id==='review-tacoma-baja');
  assert.equal(road.indexOf(baja),road.findIndex(item=>item.hero===sierra)+1);
  assert.equal(baja.access,'trial');
  assert.equal(baja.craft.url,catalog.find(row=>row.id===baja.id).url);
  for(const [category,mode,group,query] of [
    ['all','Class','','Baja concept car'], ['cars','Class','Pickups','Tacoma Baja'],
    ['cars','Make','Toyota','Baja'], ['cars','Collection','Off-road','desert truck'],
    ['cars','Collection','Normalized fleet','Baja'],
  ]) {
    const {results}=workshopResults(road,category,{mode,group,query,access:'',anchor:0});
    assert.deepEqual(results.map(entry=>entry.id),[baja.id],query);
  }
  assert.deepEqual((await review(t,pending)).installedPreviews(),[]);
});
test('pending previews require exact local bytes and never accept a renamed model',async t=>{
  const api=await review(t,{});
  assert.deepEqual(api.installedPreviews(),[]);
  const row=catalog[0];
  assert.equal(await api.openFleetFiles([new File([new Uint8Array(row.size)],row.url.split('/').pop())]),0);
  if(process.env.FLEET_EXPORTS){
    for(const entry of catalog){
      const file=entry.url.split('/').pop();
      const bytes=await readFile(process.env.FLEET_EXPORTS+'/'+file);
      assert.equal(await api.openFleetFiles([new File([bytes],file)]),1,file);
    }
    assert.equal(api.installedPreviews().length,37);
  }
});

test('private paint is reversible and leaves shared factory materials and glass intact',async()=>{
  const {Group,Mesh,MeshStandardMaterial}=await import('three');
  const {applyTrialPaint,finishes}=await import('../src/vehicles/cosmetics/trialFinish.ts');
  const root=new Group(),body=new MeshStandardMaterial(),glass=new MeshStandardMaterial();
  body.name='CarPaint';
  glass.name='Window Glass';
  const painted=new Mesh(undefined,body),windowMesh=new Mesh(undefined,glass);
  root.add(painted,windowMesh);
  for(const finish of Object.keys(finishes)){
    const reset=applyTrialPaint(root,catalog[0].id,{color:'#246ace',finish});
    assert.equal(painted.material.color.getHexString(),'246ace');
    assert.equal(body.color.getHexString(),'ffffff');
    assert.equal(windowMesh.material,glass);
    assert.deepEqual([painted.material.roughness,painted.material.metalness],finishes[finish]);
    reset();
    assert.equal(painted.material,body);
  }
});

test('Baja brakes steer intact on the upright while tires spin',()=>{
  const vehicle=stagingTestVehicle('review-tacoma-baja');
  const source=new Group(), frame=new Group();
  source.add(frame);
  frame.scale.setScalar(.5);
  frame.position.y=.1;
  const names=['obj_152','obj_157','obj_162','obj_160'];
  for(const [index,name] of names.entries()){
    const front=index<2, sign=index%2 ? 1 : -1;
    const x=sign*(front?vehicle.frontTrack:vehicle.rearTrack)/2+.012;
    const z=front?vehicle.frontAxle:vehicle.rearAxle;
    const tire=new Mesh(new BoxGeometry(.6,1.76,1.76));
    tire.position.set(2*x,.68,2*z);
    const brake=new Group();
    brake.name=name;
    brake.position.copy(tire.position);
    brake.position.x-=sign*.12;
    // Two round primitives with different centers and four narrow details.
    for(let j=0;j<6;j++){
      const piece=new Mesh(new BoxGeometry(.08,j<2 ? .56:.25,j<2 ? .56:.07));
      piece.position.set(.01*j,.01*j,-.01*j);
      brake.add(piece);
    }
    frame.add(tire,brake);
  }
  const spare=new Mesh(new BoxGeometry(.3,.88,.88));
  spare.position.set(0,1.5,-1);
  spare.name='spare';
  source.add(spare);
  source.updateMatrixWorld(true);
  const same=(a,b)=>assert.ok(a.elements.every((v,i)=>Math.abs(v-b.elements[i])<1e-8));
  const root=source.clone(), steering=new Group();
  root.updateMatrixWorld(true);
  const hubs=normalizedWheels(root,vehicle,steering);
  assert.equal(hubs.length,4);
  assert.equal(root.getObjectByName('spare').parent,root);
  for(const {definition,pivot,spin} of hubs){
    const name=names[(definition.steers?0:2)+(definition.left?0:1)];
    const original=source.getObjectByName(name), brake=pivot.getObjectByName(name);
    assert.equal(brake?.parent,pivot);
    assert.equal(brake.children.length,6);
    assert.equal(spin.children.length,1);
    steering.updateMatrixWorld(true);
    const offsets=original.children.map(piece=>new Matrix4().copy(pivot.matrixWorld).invert().multiply(piece.matrixWorld));
    const tireRest=spin.children[0].matrixWorld.clone();
    for(const turn of [0,-.66,.33,.66,0]){
      pivot.rotation.y=definition.steers?turn:0;
      for(const angle of [0,Math.PI/2,Math.PI,2*Math.PI]){
        spin.rotation.x=angle;
        steering.updateMatrixWorld(true);
        brake.children.forEach((piece,i)=>same(piece.matrixWorld, pivot.matrixWorld.clone().multiply(offsets[i])));
        if(angle===Math.PI) assert.ok(!spin.children[0].matrixWorld.equals(tireRest));
      }
    }
    same(spin.children[0].matrixWorld,tireRest);
    assert.equal(original.children.length,6);
    brake.children.forEach((piece,i)=>same(piece.matrixWorld,original.children[i].matrixWorld));
  }

  // Unrelated sources must not acquire mounts by name alone.
  const other=source.clone();
  other.updateMatrixWorld(true);
  normalizedWheels(other,{...vehicle,url:'/different.glb'},new Group());
  for(const name of names) assert.ok(other.getObjectByName(name));
});

test('front rig follows an offset hub without scaling links or accumulating pose changes',()=>{
  const near=(a,b)=>assert.ok(a.distanceTo(b)<1e-9);
  const limits={travel:[-.15,.12],yaw:[-.7,.55]};
  for(const sign of [-1,1]){
    const center=new Vector3(sign,.4,1.5);
    const mounts=[.2,.5,.7].map(y=>({
      inner:new Vector3(.2*sign,y,1.6),outer:new Vector3(.8*sign,y-.1,1.4),insertRadius:.01,
    }));
    const rig=createFrontRig(center,mounts,limits);
    const delta=rig.carrier;
    const I=new Matrix4();
    let extended=false, retracted=false;
    for(const yaw of [-.7,-.4,0,.25,.55]){
      for(const travel of [-.15,-.05,0,.06,.12]){
        assert.ok(rig.sample(travel,yaw));
        assert.equal(rig.carrier,delta);
        const moved=center.clone().setY(center.y+travel);
        near(center.clone().applyMatrix4(delta),moved);
        for(const [i,link] of rig.links.entries()){
          const {inner,outer,insertRadius}=mounts[i];
          const tip=outer.clone().sub(center).applyAxisAngle(new Vector3(0,1,0),yaw).add(moved);
          const tail=inner.clone().applyMatrix4(link.motion);
          near(outer.clone().applyMatrix4(link.motion),tip);
          const axis=tip.clone().sub(inner).normalize();
          near(tail,inner.clone().addScaledVector(axis,link.stroke));
          assert.ok(Math.abs(tip.distanceTo(tail)-inner.distanceTo(outer))<1e-9);
          assert.ok(Math.abs(link.motion.determinant()-1)<1e-9);
          near(new Vector3().setFromMatrixScale(link.motion),new Vector3(1,1,1));
          assert.equal(link.visible,link.stroke>0);
          if(link.visible){
            extended=true;
            near(new Vector3(0,-.5,0).applyMatrix4(link.insert),inner.clone().addScaledVector(axis,-.003));
            near(new Vector3(0,.5,0).applyMatrix4(link.insert),tail.clone().addScaledVector(axis,.005));
            near(new Vector3().setFromMatrixScale(link.insert),
              new Vector3(insertRadius,link.stroke+.008,insertRadius));
          }else{
            retracted ||= link.stroke<0;
            assert.ok(link.insert.equals(I));
          }
        }
      }
    }
    assert.ok(extended&&retracted);
    const atRest=()=>assert.ok(rig.carrier.equals(I)&&rig.links.every(l=>
      l.motion.equals(I)&&!l.visible&&l.insert.equals(I)&&l.stroke===0));
    for(const [d,a] of [[NaN,0],[0,Infinity],[.13,0],[-.16,0],[0,-.71],[0,.56]]){
      assert.ok(rig.sample(.12,.4));
      assert.equal(rig.sample(d,a),false);
      atRest();
    }
    assert.ok(rig.sample(-.15,-.7));
    assert.ok(rig.sample(0,0));
    atRest();
  }
});

test('front rig rejects invalid mounts and rolls back the entire corner on a singular link',()=>{
  const hub=new Vector3();
  const limits={travel:[-.5,.5],yaw:[-1,1]};
  const a={inner:new Vector3(),outer:new Vector3(1,0,0),insertRadius:.02};
  const b={...a,outer:new Vector3(0,.25,0)};
  for(const bad of [{...a,insertRadius:0},{...a,outer:hub},{...a,inner:new Vector3(NaN,0,0)}]){
    assert.throws(()=>createFrontRig(hub,[bad],limits),RangeError);
  }
  assert.throws(()=>createFrontRig(hub,[a],{...limits,travel:[1,2]}),RangeError);
  const rig=createFrontRig(hub,[a,b],limits);
  b.outer.y=1;
  for(const d of [-.25,-.5]){
    assert.ok(rig.sample(.1,0));
    assert.ok(rig.links[1].visible);
    assert.ok(Number.isFinite(rig.links[1].insert.determinant()));
    assert.equal(rig.sample(d,0),false);
    assert.ok(rig.carrier.equals(new Matrix4()));
    assert.ok(rig.links.every(l=>l.motion.equals(new Matrix4())&&!l.visible&&l.stroke===0));
  }
});

test('split arms keep both seats rigid while an attached damper follows the lower arm',()=>{
  const near=(a,b)=>assert.ok(a.distanceTo(b)<1e-9);
  const v=(...args)=>new Vector3(...args);
  const identity=new Matrix4();
  for(const sign of [-1,1]){
    const hub=v(sign,0,0), inner=v(0,0,0), outer=v(sign,0,0);
    const arm={inner,outer,insertRadius:.01,workingSpan:[.25,.65]};
    const rig=createFrontRig(hub,[arm],{travel:[-.2,.2],yaw:[-.6,.6]});
    const link=rig.links[0], section=link.section;
    const foot=v(.8*sign,0,.05), top=v(.8*sign,1,.05);
    const spring=createStrokeSection(top,foot,[.15,.8]);
    arm.workingSpan[1]=0;
    let compression=false,extension=false;
    for(const height of [-.2,-.1,.1,.2,0]){
      for(const yaw of [-.6,.6,0]){
        assert.ok(rig.sample(height,yaw));
        const tip=outer.clone().applyMatrix4(rig.carrier);
        const axis=tip.clone().normalize();
        assert.ok(!link.visible && link.insert.equals(identity));
        near(section.transformPoint(inner,v()),inner);
        near(section.transformPoint(outer,v()),tip);
        near(section.transformPoint(v(sign*.25,0,0),v()),axis.clone().multiplyScalar(.25));
        near(section.transformPoint(v(sign*.65,0,0),v()),tip.clone().addScaledVector(axis,-.35));
        near(section.transformPoint(v(sign*.45,0,0),v()),axis.clone().multiplyScalar(.45+link.stroke/2));
        const bottom=section.transformPoint(foot,v());
        near(bottom,foot.clone().applyMatrix4(link.motion));
        assert.ok(spring.sample(bottom));
        near(spring.transformPoint(top,v()),top);
        near(spring.transformPoint(foot,v()),bottom);
        const end=foot.clone().add(v(0,.1,0));
        spring.transformPoint(end,end);
        assert.ok(Math.abs(end.distanceTo(bottom)-.1)<1e-9);
        compression ||= top.distanceTo(bottom)<.95;
        extension ||= top.distanceTo(bottom)>1.05;
      }
    }
    assert.ok(compression&&extension);
    assert.ok(section.anchored.equals(identity)&&section.movingEnd.equals(identity));
    assert.ok(spring.anchored.equals(identity)&&spring.movingEnd.equals(identity));
  }
});

test('a collapsed working span restores every link, including previously sampled sections',()=>{
  const v=y=>new Vector3(0,y,0), I=new Matrix4();
  for(const bad of [[0,.7],[.1,.1],[.7,.6],[.1,1],[NaN,.4],[.3,Infinity]]){
    assert.throws(()=>createStrokeSection(v(0),v(1),bad),RangeError);
  }
  const link={inner:v(0),outer:v(1),insertRadius:.01};
  const rig=createFrontRig(v(1),[{...link,workingSpan:[.1,.9]},link,
    {...link,workingSpan:[.25,.5]}],{travel:[-.4,.4],yaw:[-.1,.1]});
  for(const invalid of [-.25,-.3,NaN]){
    assert.ok(rig.sample(.15,0));
    assert.ok(rig.links[1].visible);
    assert.equal(rig.sample(invalid,0),false);
    assert.ok(rig.carrier.equals(I));
    for(const item of rig.links){
      assert.ok(item.motion.equals(I)&&item.insert.equals(I)&&item.stroke===0&&!item.visible);
      if(item.section) assert.ok(item.section.transformPoint(v(.4),v(0)).equals(v(.4)));
    }
  }
  const damper=createStrokeSection(v(0),v(1),[.1,.8]);
  for(const y of [NaN,Infinity,-1,0]){
    assert.ok(damper.sample(v(1.2)));
    assert.equal(damper.sample(v(y)),false);
    assert.ok(damper.anchored.equals(I)&&damper.movingEnd.equals(I));
  }
});

function wheelFrame(layout, offsets, yaw, body, rotation, nominal=layout.wheelRadius-layout.originY) {
  const tilt=Math.atan2(offsets[3]-offsets[2],layout.rearTrack);
  // Physical sides and serialized IDs differ. Permute the packet separately.
  const wheels=['fr','fl','rr','rl'].map((id,i)=>{
    const front=i<2, sign=i%2?1:-1;
    const local=new Vector3(sign*(front?layout.frontTrack:layout.rearTrack)/2,
      nominal+offsets[i],front?layout.frontAxle:layout.rearAxle);
    const axis=front?new Vector3(0,1,0):new Vector3(0,0,1);
    const angle=front?yaw[i]:tilt;
    const q=rotation.clone().multiply(new Quaternion().setFromAxisAngle(axis,angle));
    return {id,position:local.applyQuaternion(rotation).add(body).toArray().map(Math.fround),
      rotation:q.toArray().map(Math.fround),steer_angle:front?Math.fround(angle):0,
      grounded:i!==2,wheel_speed:3+i};
  });
  return {vehicle_id:layout.id,position:body.toArray().map(Math.fround),
    rotation:rotation.toArray().map(Math.fround),wheels};
}

test('relative wheel travel preserves four authored hubs through shuffled float32 poses',()=>{
  const layout=stagingTestVehicle('review-tacoma-baja');
  const travel=[-.12,.08], yaw=[-.61,.47];
  const mounts=[0,1,2,3].map(i=>{
    const left=i%2===0, steers=i<2;
    const center=[(left?-1:1)*(steers?1:1.1),.41+.002*i,steers?1.5:-1.5];
    const outer=new Vector3().fromArray(center).multiplyScalar(.95);
    const inner=outer.clone().setX(0);
    const rig=steers?createFrontRig(new Vector3().fromArray(center),
      [{inner,outer,insertRadius:.01,workingSpan:[.2,.7]}],{travel,yaw}):undefined;
    return {left,steers,center,rig,yaw:steers?yaw:undefined};
  });
  const order=[3,0,2,1];
  const solver=createWheelPoseSolver(layout,order.map(i=>mounts[i]),travel);
  const body=new Vector3(32,31.2383,-41);
  const q=new Quaternion().setFromEuler(new Euler(-.25,.93,2.8));
  const sets=[[0,0,0,0],[-.12,.08,.08,-.12],[.08,-.12,-.12,.08],[.05,.06,.02,-.03]];
  let samples=0;
  for(const d of sets){
    const packet=wheelFrame(layout,d,yaw,body,q);
    const original=structuredClone(packet);
    for(const a of [0,1,2,3]) for(const b of [0,1,2,3]) for(const c of [0,1,2,3]){
      if(new Set([a,b,c]).size!==3) continue;
      const wheels=[a,b,c,6-a-b-c].map(i=>packet.wheels[i]);
      assert.ok(solver.sample({...packet,wheels}));
      samples++;
      for(const [index,i] of order.entries()){
        const hub=solver.hubs[index], rest=new Vector3().fromArray(mounts[i].center);
        const destination=rest.clone().setY(rest.y+d[i]);
        assert.ok(hub.position.distanceTo(destination)<1e-5);
        assert.equal(hub.speed,3+i);
        const expected=new Quaternion().setFromAxisAngle(
          i<2?new Vector3(0,1,0):new Vector3(0,0,1),
          i<2?yaw[i]:Math.atan2(d[3]-d[2],layout.rearTrack));
        assert.ok(hub.rotation.angleTo(expected)<1e-5);
        if(i<2) assert.ok(rest.applyMatrix4(mounts[i].rig.carrier).distanceTo(destination)<1e-5);
      }
    }
    assert.deepEqual(packet,original);
  }
  assert.equal(samples,96);
  // Sparse network positions can each lose a fraction of a millimetre.
  for(const d of sets.slice(1,3)){
    for(const x of [-8192,8192]){
      const far=wheelFrame(layout,d,yaw,new Vector3(x,17,-6000),q);
      assert.ok(solver.sample(far));
      solver.hubs.forEach((hub,k)=>assert.ok(Math.abs(hub.travel-d[order[k]])<.001));
    }
  }
  const good=wheelFrame(layout,sets[3],yaw,body,q);
  const identity=new Matrix4();
  for(const corrupt of [
    p=>p.wheels.pop(), p=>p.wheels[3]=p.wheels[2], p=>p.wheels[3].rotation.fill(0),
    p=>p.wheels[3].position[0]+=1, p=>p.wheels[2].wheel_speed=NaN,
    p=>p.position[1]-=.1,p=>p.vehicle_id='other',p=>p.rotation.fill(0),
    p=>p.wheels[1].steer_angle=yaw[1]+.0001,p=>p.wheels[2].rotation=q.toArray(),
    p=>p.wheels[0].position[0]=Infinity,p=>p.wheels=undefined,
  ]){
    assert.ok(solver.sample(good));
    const bad=structuredClone(good);
    corrupt(bad);
    assert.equal(solver.sample(bad),false);
    solver.hubs.forEach((hub,k)=>{
      const mount=mounts[order[k]];
      assert.deepEqual(hub.position.toArray(),mount.center);
      assert.ok(hub.rotation.equals(new Quaternion())&&hub.travel===0&&hub.speed===0);
      if(mount.rig) assert.ok(mount.rig.carrier.equals(identity));
    });
  }
  assert.equal(solver.sample(null),false);
  assert.throws(()=>createWheelPoseSolver(layout,[...mounts.slice(0,3),mounts[1]],travel),RangeError);
});

test('interpolated hub poses steer the brake once and keep rear articulation during droop',async t=>{
  const vite=await createServer({configFile:false,server:{middlewareMode:true,hmr:false,ws:false},
    appType:'custom',logLevel:'error',optimizeDeps:{noDiscovery:true,include:[]}});
  t.after(()=>vite.close());
  const {PhysicsInterpolationBuffer}=await vite.ssrLoadModule('/src/hooks/usePhysicsInterpolator.ts');
  const layout=stagingTestVehicle('review-tacoma-baja');
  const nominal=layout.wheelRadius-layout.originY+.02;
  const within=[-.12,.12];
  const mounts=[0,1,2,3].map(i=>({left:i%2===0,steers:i<2,
    center:[i%2?1:-1,.4,i<2?1.6:-1.6]}));
  const solve=createWheelPoseSolver(layout,mounts,within);
  const initial=wheelFrame(layout,[.02,.05,-.12,.08],[-.5,-.35],
    new Vector3(1,1,10),new Quaternion(),nominal);
  const final=wheelFrame(layout,[.08,-.01,.02,.04],[.2,.3],
    new Vector3(3,2,11),new Quaternion().setFromEuler(new Euler(.3,.4,1.7)),nominal);
  final.wheels.reverse();
  // Quaternion sign can change between snapshots without changing orientation.
  final.wheels[0].rotation=final.wheels[0].rotation.map(v=>-v);
  const history=new PhysicsInterpolationBuffer();
  const collider={nominal_wheel_center_y:nominal};
  // Two 60 Hz ticks per packet. Keep receipt and simulation clocks aligned
  // here so the expected fraction is independent of the jitter buffer.
  const interval=1000/30;
  history.setSnapshot('test',{...initial,collider},{tick:2,simulation_time_s:0,received_at_ms:0});
  history.setSnapshot('test',{...final,collider},{tick:4,simulation_time_s:1/30,received_at_ms:interval});
  for(let step=0;step<=16;step++){
    const u=step/16;
    const pose=history.getInterpolated('test',0,interval*u);
    assert.ok(solve.sample(pose));
    const [fl,fr,rl,rr]=solve.hubs;
    assert.ok(Math.abs(fl.travel-(.02+.06*u))<1e-5, 'front travel at '+step+' was '+fl.travel);
    assert.ok(Math.abs(fr.travel-(.05-.06*u))<1e-5);
    assert.ok(Math.abs(rl.travel-(-.12+.14*u))<1e-5);
    assert.ok(Math.abs(rr.travel-(.08-.04*u))<1e-5);
    assert.ok(rl.rotation.equals(rr.rotation));
    const start=Math.atan2(.20,layout.rearTrack), end=Math.atan2(.02,layout.rearTrack);
    assert.ok(Math.abs(2*Math.atan2(rl.rotation.z,rl.rotation.w)-(start+(end-start)*u))<1e-5);
    const pivot=new Group(),brake=new Group(),spin=new Group();
    pivot.add(brake,spin);
    brake.position.z=.1;
    pivot.position.copy(fl.position);
    pivot.quaternion.copy(fl.rotation);
    spin.rotation.x=fl.speed*u;
    const angle=-.5+.7*u;
    const point=brake.getWorldPosition(new Vector3());
    assert.ok(point.distanceTo(new Vector3(-1+.1*Math.sin(angle),.42+.06*u,1.6+.1*Math.cos(angle)))<1e-5);
  }
  history.clearVehicle('test');
  assert.equal(solve.sample(history.getInterpolated('test')),false);
  assert.ok(solve.hubs.every(h=>h.travel===0&&h.yaw===0&&h.speed===0));
});

function rearFixture() {
  const layout={id:'sleeve-test',frontTrack:1.8,rearTrack:2,frontAxle:1.5,rearAxle:-1.5,
    wheelRadius:.375,originY:1.125};
  const mounts=[
    {steers:false,left:false,center:[1.1,.4,-1.53]},
    {steers:true,left:true,center:[-.9,.4,1.5]},
    {steers:false,left:true,center:[-.9,.4,-1.47]},
    {steers:true,left:false,center:[.9,.4,1.5]},
  ];
  const fit={restGap:.04,socketDepth:.03,stemLength:.03,shoulderDepth:.005,
    minimumEngagement:.014,radialClearance:.002};
  const make=(right={})=>createWheelPoseSolver(layout,mounts,[-.14,.14],
    {left:fit,right:{...fit,...right}});
  const packet=(l,r)=>wheelFrame(layout,[.02,.04,l,r],[.2,.15],new Vector3(),new Quaternion());
  return {mounts,make,packet};
}

test('rear beam stays rigid and both sliding carriers remain seated through opposed travel',()=>{
  const {mounts,make,packet}=rearFixture(), solve=make();
  const {beam,left,right}=solve.rear;
  const a=new Vector3().fromArray(mounts[2].center), b=new Vector3().fromArray(mounts[0].center);
  const identity=new Matrix4();
  for(const [l,r] of [[0,0],[.07,.07],[-.1,.1],[.1,-.1],[-.04,.09],[0,0]]){
    const pkt=packet(l,r);
    pkt.wheels.reverse();
    assert.ok(solve.sample(pkt));
    const mid=a.clone().lerp(b,.5);
    const destination=mid.clone().add(new Vector3(0,(l+r)/2,0));
    assert.ok(mid.applyMatrix4(beam).distanceTo(destination)<1e-6);
    assert.ok(Math.abs(a.clone().applyMatrix4(beam).distanceTo(b.clone().applyMatrix4(beam))-a.distanceTo(b))<1e-10);
    const extra=(Math.hypot(2,r-l)-2)/2;
    for(const [seat,hub,p,sign] of [[left,solve.hubs[2],a,-1],[right,solve.hubs[0],b,1]]){
      assert.ok(p.clone().applyMatrix4(seat.carrier).distanceTo(hub.position)<1e-10);
      assert.ok(Math.abs(seat.extension-extra)<1e-6 && seat.radialOffset<1e-6);
      assert.ok(Math.abs(seat.engagement-(.02-extra))<1e-6);
      const socket=p.clone().add(new Vector3(-sign*.15,0,0));
      const shoulder=socket.clone().add(new Vector3(sign*.04,0,0));
      const tip=shoulder.clone().add(new Vector3(-sign*.03,0,0)).applyMatrix4(seat.carrier);
      const lip=socket.clone().add(new Vector3(sign*.03,0,0)).applyMatrix4(beam);
      const axis=new Vector3(sign,0,0).applyQuaternion(hub.rotation);
      assert.ok(Math.abs(lip.sub(tip).dot(axis)-seat.engagement)<1e-10);
    }
  }
  assert.ok([beam,left.carrier,right.carrier].every(m=>m.equals(identity)));
  assert.ok(solve.sample(packet(-.1,.1)));
  assert.equal(solve.sample(undefined),false);
  assert.ok([beam,left.carrier,right.carrier].every(m=>m.equals(identity)));
  assert.throws(()=>make({radialClearance:NaN}),RangeError);
  assert.throws(()=>make({restGap:.035-1e-6}),RangeError);
  assert.throws(()=>make({stemLength:0}),RangeError);
  assert.throws(()=>make({minimumEngagement:.03}),RangeError);
  const short=make({minimumEngagement:.019});
  assert.ok(short.sample(packet(.05,.05)));
  assert.equal(short.sample(packet(-.1,.1)),false);
  assert.ok(short.rear.beam.equals(identity));
  for(const side of [short.rear.left,short.rear.right]){
    assert.ok(side.carrier.equals(identity)&&side.radialOffset===0&&side.extension===0);
    assert.ok(Math.abs(side.engagement-.02)<1e-10);
  }
  assert.ok(short.hubs.every(h=>h.travel===0&&h.speed===0&&h.yaw===0));
});

test('rear sleeve checks transverse clearance between valid interpolated endpoints',async t=>{
  const vite=await createServer({configFile:false,server:{middlewareMode:true,hmr:false,ws:false},
    appType:'custom',logLevel:'error',optimizeDeps:{noDiscovery:true,include:[]}});
  t.after(()=>vite.close());
  const {PhysicsInterpolationBuffer}=await vite.ssrLoadModule('/src/hooks/usePhysicsInterpolator.ts');
  const {make,packet}=rearFixture();
  const solve=make(), tight=make({radialClearance:.00005});
  const start=packet(.1,-.1), end=packet(-.05,.05);
  end.wheels.reverse();
  const history=new PhysicsInterpolationBuffer(), ms=1000/30;
  history.setSnapshot('axle',start,{tick:2,simulation_time_s:0,received_at_ms:0});
  history.setSnapshot('axle',end,{tick:4,simulation_time_s:1/30,received_at_ms:ms});
  let rejected=0;
  for(let i=0;i<=32;i++){
    const u=i/32, frame=history.getInterpolated('axle',0,ms*u);
    assert.ok(solve.sample(frame));
    const roll=Math.atan(-.1)*(1-u)+Math.atan(.05)*u;
    const transverse=Math.abs((-.1+.15*u)*Math.cos(roll)-Math.sin(roll));
    assert.ok(Math.abs(solve.rear.right.radialOffset-transverse)<1e-6);
    const valid=tight.sample(frame);
    if(i===0||i===32) assert.ok(valid);
    if(i===10) assert.equal(valid,false);
    if(!valid){
      rejected++;
      assert.ok(tight.hubs.every(h=>h.travel===0));
      assert.ok([tight.rear.beam,tight.rear.left.carrier,tight.rear.right.carrier].every(m=>m.equals(new Matrix4())));
    }
  }
  assert.ok(rejected>0&&rejected<31);
});

test('fitted wheel view preserves model centers, isolates spin and releases all four together',()=>{
  const layout={id:'rig',frontTrack:2,rearTrack:1.8,frontAxle:1.3,rearAxle:-1.4,wheelRadius:.4,originY:1};
  const root=new Group();
  const mounts=[0,1,2,3].map(i=>({left:i%2===0,steers:i<2,
    center:[i%2?1:-1,.4,i<2?1.3:0]}));
  const views=mounts.map((definition,i)=>{
    const pivot=new Group(),spin=new Group(),brake=new Group();
    pivot.position.set((i%2?1:-1)+.01,.41,i<2?1.31:-1.41);
    spin.rotation.x=.15;
    brake.position.x=.09;
    brake.add(new Group(),new Group());
    spin.add(new Group());
    root.add(pivot);pivot.add(spin,brake);
    return {definition,pivot,spin,brake,center:pivot.position.clone(),rest:spin.quaternion.clone(),
      rollingParts:spin.children.slice(),brakeParts:brake.children.slice()};
  });
  const solve=createWheelPoseSolver(layout,mounts,[-.12,.12]);
  assert.throws(()=>bindWheelView(solve,mounts,views.slice(1)),RangeError);
  assert.throws(()=>bindWheelView(solve,mounts,[...views.slice(0,3),views[0]]),RangeError);
  const unexpected=new Group();
  views[1].spin.add(unexpected);
  assert.throws(()=>bindWheelView(solve,mounts,views),RangeError);
  views[1].spin.remove(unexpected);
  const driver=bindWheelView(solve,mounts,[views[2],views[1],views[3],views[0]]);
  const offsets=[.035,-.02,.08,-.1], yaw=[.36,.28];
  const pose=wheelFrame(layout,offsets,yaw,new Vector3(5,1,-10),
    new Quaternion().setFromEuler(new Euler(.28,-.9,-.13)));
  pose.wheels[3].wheel_speed=-6;
  pose.wheels.reverse();
  function atRest(){
    for(const {pivot,spin,center,rest} of views){
      assert.ok(pivot.position.equals(center));
      assert.ok(pivot.quaternion.equals(new Quaternion()));
      assert.ok(spin.quaternion.equals(rest));
    }
    assert.ok(solve.hubs.every(h=>h.travel===0));
  }
  assert.ok(driver.sample(pose,.2));
  root.updateMatrixWorld(true);
  for(const [i,{pivot,spin,center,brake}] of views.entries()){
    assert.equal(pivot.position.x,center.x);assert.equal(pivot.position.z,center.z);
    assert.ok(Math.abs(pivot.position.y-center.y-offsets[i])<1e-5);
    const roll=Math.atan2(offsets[3]-offsets[2],layout.rearTrack);
    const q=new Quaternion().setFromAxisAngle(i<2?new Vector3(0,1,0):new Vector3(0,0,1),i<2?yaw[i]:roll);
    assert.ok(pivot.quaternion.angleTo(q)<1e-5);
    assert.ok(brake.getWorldQuaternion(new Quaternion()).angleTo(q)<1e-5);
    const phase=.15+.05*(i===3?-6:3+i);
    assert.ok(spin.quaternion.angleTo(new Quaternion().setFromAxisAngle(new Vector3(1,0,0),phase))<1e-6);
  }
  const prior=views.map(v=>v.pivot.matrixWorld.clone());
  for(let i=0;i<200;i++)assert.ok(driver.sample(pose,.016));
  root.updateMatrixWorld(true);
  views.forEach((v,i)=>assert.ok(v.pivot.matrixWorld.equals(prior[i])));
  for(const bad of [null,{...pose,vehicle_id:'other'},{...pose,wheels:pose.wheels.slice(1)}]){
    assert.equal(driver.sample(bad,.01),false);atRest();
    assert.ok(driver.sample(pose,.01));
  }
  const brake=views[3].brake, part=brake.children[0];
  brake.remove(part);
  assert.equal(driver.sample(pose,.01),false);atRest();
  brake.add(part);assert.ok(driver.sample(pose,.01));
  assert.equal(driver.sample(pose,NaN),false);atRest();
  assert.ok(driver.sample(pose,0));driver.reset();atRest();
});
