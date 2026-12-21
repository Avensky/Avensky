import test from "node:test";
import assert from "node:assert/strict";
import { OrthographicCamera, Scene, Vector3 } from "three";
import { basinRoom } from "../previews/home-greetings/basin-room.mjs";
import { basinStation } from "../previews/home-greetings/basin-motion.mjs";
import { partnerPose, handTarget } from "../previews/home-greetings/motion.mjs";

test("Mirror practice needs its own fixture and shares the standing space with rinsing",()=>{
  const station=basinStation(), parts=new Set(["basin","mirror","tap"]);
  assert.equal(station.reserve("mirror","Dorian",new Set(["mirror"])),null);
  const first=station.reserve("mirror","Dorian",parts);
  assert.equal(first.item,"mirror");
  assert.equal(station.reserve("rinse","Vesper",parts),null);
  first.release();
  const next=station.reserve("rinse","Vesper",parts);
  first.release();
  assert.equal(station.reserve("mirror","Dorian",parts),null);
  next.release();
  assert.ok(station.reserve("mirror","Dorian",parts));
});

function fixture(){
  const scene=new Scene(),room=basinRoom(scene,()=>{});
  let glass;
  scene.traverse(m=>{if(m.material?.map?.isRenderTargetTexture)glass=m;});
  const previous={},passes=[];
  let current=previous;
  const renderer={
    getRenderTarget:()=>current,
    setRenderTarget:t=>{current=t;},
    render(world,virtual){
      assert.equal(world,scene);
      assert.equal(glass.parent.visible,false);
      assert.equal(current.texture,glass.material.map);
      passes.push(virtual.clone());
    },
  };
  return {scene,room,glass,renderer,passes,previous};
}

test("A detached mirror cannot be booked and a failed pass restores the render target",()=>{
  const {scene,room,glass,renderer,previous}=fixture();
  room.draw("mirror",2,"Dorian");
  const camera=new OrthographicCamera();
  camera.position.set(-4,1.5,1);
  camera.lookAt(0,1.5,0);
  renderer.render=()=>{throw Error("Interrupted");};
  assert.throws(()=>room.reflect(renderer,scene,camera),/Interrupted/);
  assert.equal(renderer.getRenderTarget(),previous);
  assert.equal(glass.parent.visible,false);
  glass.removeFromParent();
  assert.equal(room.reserve("mirror","Dorian"),null);
  assert.ok(room.reserve("rinse","Dorian"));
});

for(const [role,hero] of ["Dorian","Vesper"].entries()){
  test(hero+" rehearses with a single waving hand, two open palms and a clean return",()=>{
    const pose=t=>partnerPose("mirror",t,role);
    const hand=(t,right)=>handTarget(pose(t),right,role?1.36:1.46,.58,.05);
    assert.ok(hand(2.17,true).normal[0]>.85);
    assert.ok(hand(2.17,false).palm[1]<1.04);
    assert.ok(Math.abs(hand(2.02,true).palm[2]-hand(2.37,true).palm[2])>.07);
    assert.ok(pose(2.17).face.smile>.4 && pose(6.32).nod>.1);
    for(const right of [true,false]){
      assert.ok(hand(4.82,right).normal[1]>.7);
      assert.deepEqual(hand(7.8,right),hand(0,right));
      for(let i=0;i<=468;i++){
        const t=i/60,h=hand(t,right);
        assert.equal(pose(t).flow,0);
        assert.equal(h.hook+h.wrap,0);
        assert.ok(h.palm[0]<.37 && Math.abs(h.palm[2])>.10);
        assert.ok(Math.hypot(h.palm[0]-.392,h.palm[1]-1.215,h.palm[2])>.16);
      }
    }
  });
  test(hero+" reflected camera aligns the glass on both sides and clears after interruption",()=>{
    const {scene,room,glass,renderer,passes,previous}=fixture();
    const frame=glass.parent,side=role?-1:1;
    for(const aspect of [.55,1.78])for(const angle of [1.14,1.99]){
      const cam=new OrthographicCamera(-aspect,aspect,1,-1,.05,30);
      cam.position.set(-6*side*Math.sin(angle),1.84,-6*side*Math.cos(angle));
      cam.lookAt(.69*side,1.46,0);
      room.draw("mirror",2.17,hero);
      room.reflect(renderer,scene,cam);
      const reflected=passes.at(-1);
      assert.equal(renderer.getRenderTarget(),previous);
      assert.ok(frame.visible);
      assert.ok(Math.abs(reflected.position.x+cam.position.x-2*.79*side)<1e-6);
      const {position,uv}=glass.geometry.attributes;
      for(let i=0;i<4;i++){
        const corner=new Vector3().fromBufferAttribute(position,i).applyMatrix4(glass.matrixWorld).project(cam);
        assert.ok(Math.abs(uv.getX(i)-(.5-.5*corner.x))<1e-6);
        assert.ok(Math.abs(uv.getY(i)-(.5+.5*corner.y))<1e-6);
      }
      cam.position.x*=-1;
      cam.lookAt(0,1.4,0);
      room.reflect(renderer,scene,cam);
      assert.equal(frame.visible,false);
    }
    assert.equal(passes.length,4);
    room.draw("wash",0,hero);
    assert.equal(frame.visible,false);
  });
}

test("Checking makeup and rehearsing compete for one mirror and clear on cancellation",()=>{
  const {room,glass,scene,renderer}=fixture();
  const first=room.reserve("makeup","Vesper");
  assert.equal(first.item,"mirror");
  assert.equal(room.reserve("mirror","Dorian"),null);
  const camera=new OrthographicCamera();
  camera.position.set(4,1.46,1);
  camera.lookAt(0,1.46,0);
  room.draw("makeup",2.62,"Vesper");
  room.reflect(renderer,scene,camera);
  assert.ok(glass.parent.visible);
  room.draw("five",0,"Dorian");
  first.release();
  assert.equal(glass.parent.visible,false);
  const second=room.reserve("rinse","Dorian");
  first.release();
  assert.equal(room.reserve("makeup","Vesper"),null);
  second.release();
  glass.removeFromParent();
  assert.equal(room.reserve("makeup","Vesper"),null);
  assert.ok(room.reserve("wash","Dorian"));
});

for(const [role,hero] of ["Dorian","Vesper"].entries()){
  test(hero+" checks both sides and clears the cheek before turning",()=>{
    const pose=t=>partnerPose("makeup",t,role);
    const hand=(t,right=true)=>handTarget(pose(t),right,role?1.36:1.46,.58,.05);
    const rest=hand(0,false),contact=hand(2.62);
    assert.equal(pose(1.67).face.blink,1);
    assert.ok(pose(2.62).turn>.15 && pose(4.95).turn<-.24);
    assert.ok(pose(5.97).face.smile>.5);
    assert.ok(contact.pole[0]>.55 && contact.pole[2]>.8);
    assert.ok(contact.wrist[0]>contact.palm[0]);
    assert.ok(contact.normal[0]<-.67 && contact.normal[2]<-.6);
    assert.ok(Math.abs(contact.palm[1]-(role?1.428:1.511))<.002);
    assert.ok(hand(2.99).palm[2]>contact.palm[2]+.01);
    assert.deepEqual(hand(3.46),contact);
    assert.ok(hand(4.14).palm[2]>.16);
    for(let frame=0;frame<=432;frame++){
      const t=frame/60,p=pose(t);
      assert.equal(p.flow,0);
      assert.deepEqual(hand(t,false).palm,rest.palm);
      if(p.turn<0)assert.ok(hand(t).palm[2]>.16);
      if(t>=2.6 && t<=3.51)assert.equal(p.face.blink,0);
    }
    assert.deepEqual(hand(7.2),hand(0));
    assert.deepEqual(hand(2.62),contact);
  });
}

test("Collar inspection shares the mirror and releases it on a mid-stroke interruption",()=>{
  const {room,glass,scene,renderer}=fixture();
  const first=room.reserve("collar","Dorian");
  assert.equal(first.item,"mirror");
  assert.equal(room.reserve("makeup","Vesper"),null);
  const camera=new OrthographicCamera();
  camera.position.set(-4,1.46,1);
  camera.lookAt(0,1.46,0);
  room.draw("collar",2.98,"Dorian");
  room.reflect(renderer,scene,camera);
  assert.ok(glass.parent.visible);
  room.draw("wash",0,"Vesper");
  first.release();
  assert.equal(glass.parent.visible,false);
  const next=room.reserve("wash","Vesper");
  first.release();
  assert.equal(room.reserve("collar","Dorian"),null);
  next.release();
  glass.removeFromParent();
  assert.equal(room.reserve("collar","Vesper"),null);
  assert.ok(room.reserve("rinse","Vesper"));
});

for(const [role,hero] of ["Dorian","Vesper"].entries()){
  test(hero+" checks the fitted collar with both hands and releases before turning",()=>{
    const pose=t=>partnerPose("collar",t,role);
    const hand=(t,right)=>handTarget(pose(t),right,role?1.36:1.46,.58,.05);
    assert.ok(pose(.87).pitch>.2);
    assert.ok(pose(4.64).turn<-.2 && pose(5.48).face.smile>.4);
    assert.ok(hand(1.4,true).palm[1]>hand(1.4,false).palm[1]+.02);
    for(const right of [true,false]){
      const side=right?1:-1;
      const edge=hand(2.38,right),smooth=hand(3.54,right);
      // Fitted shirt and high collar differ in depth, height and hand angle.
      const x=role?.155:right?.19:.196;
      assert.ok(Math.abs(edge.palm[0]-x)<.002);
      assert.ok(Math.abs(edge.palm[1]-(role?1.352:1.468))<.002);
      assert.ok(Math.abs(edge.along[1]-(role?.267:.637))<.01);
      assert.ok(smooth.palm[1]<edge.palm[1]-.02);
      assert.ok(side*(smooth.palm[2]-edge.palm[2])>.015);
      for(let i=0;i<=384;i++){
        const t=i/60,p=pose(t),{palm:[x,y,z],normal,along}=hand(t,right);
        assert.equal(p.flow,0);
        assert.ok(side*z>.11);
        assert.ok(Math.hypot(x-.392,z,Math.max(0,1.187-y,y-1.254))>.16);
        if(t>=2.3 && t<=3.55){
          assert.ok(normal[0]<-.96 && side*along[2]<-.73);
          assert.ok(Math.abs(p.turn)<.001);
        }
        if(p.turn<0)assert.ok(side*z>.16);
      }
      assert.deepEqual(hand(6.4,right),hand(0,right));
      assert.deepEqual(hand(2.38,right),edge);
    }
  });
}
