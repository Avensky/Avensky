import test from "node:test";
import assert from "node:assert/strict";
import {Scene,Mesh,BoxGeometry,MeshBasicMaterial,Vector3} from "three";
import {napkinTake,napkinState,napkinRest,napkinHalf,napkinPlate,napkinLips} from "../previews/home-greetings/napkin-motion.mjs";
import {napkinRoom} from "../previews/home-greetings/napkin-room.mjs";
import {biteTake} from "../previews/home-greetings/bite-motion.mjs";
import {biteRoom} from "../previews/home-greetings/bite-room.mjs";
import {partnerPose,handTarget,expression} from "../previews/home-greetings/motion.mjs";
import {suite} from "../previews/home-greetings/joint-audit.mjs";
import {reservePour,tableTakes} from "../previews/home-greetings/pour-motion.mjs";
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+" vs "+b);
function fixture(){
  const scene=new Scene(),claims=new Map(),cafeTable=group=>{
    const m=new Mesh(new BoxGeometry(.7,.03,.7),new MeshBasicMaterial());m.position.y=.775;group.add(m);
  };
  return {scene,claims,cafeTable,room:napkinRoom(scene,cafeTable,claims)};
}
test("Both fitted actors have independent strict scan cases and the drink path cannot claim a napkin",()=>{
  const jobs=suite({napkin:tableTakes.napkin});
  assert.deepEqual(jobs.map(j=>j.partner),["Vesper","Dorian"]);
  assert.equal(new Set(jobs.map(j=>j.label)).size,2);
  assert.equal(reservePour("napkin","Dorian",new Map(),{jug:true,cup:true,seat:true}),null);
});
for(const role of [0,1]){
  test("Actor "+role+" lifts one folded napkin, dabs twice, and returns it beside the plate",()=>{
    const take=napkinTake(),start=napkinState(0,role,take),end=napkinState(take.duration,role,take);
    assert.deepEqual(start.center,napkinRest);assert.deepEqual(start.center,end.center);
    near(start.center[1]-napkinHalf[1],.79);
    assert.ok(Math.hypot(start.center[0]-napkinPlate[0],start.center[2]-napkinPlate[2])-.052>.106);
    assert.ok(Math.hypot(...[start.center[0]+napkinHalf[0],start.center[2]-napkinHalf[2]])<.368);
    for(const t of [3.36,3.94]){
      const q=napkinState(t,role,take);
      q.center.forEach((v,i)=>near(v+q.edge[i],napkinLips[role][i]));
    }
    const pause=napkinState(3.69,role,take);near(pause.center[0]+pause.edge[0],napkinLips[role][0]-.016);
    let transitions=0,last;
    for(let i=0;i<=take.duration*60;i++){
      const q=napkinState(i/60,role,take);
      if(q.owner==="table")assert.deepEqual(q.center,start.center);
      else{assert.equal(q.owner,"right");assert.equal(q.grip,1);}
      if(last&&last.owner!==q.owner)transitions++;
      const axes=q.basis.map(a=>new Vector3(...a));
      axes.forEach(v=>near(v.length(),1));
      near(axes[0].dot(axes[1]),0);near(axes[0].clone().cross(axes[1]).dot(axes[2]),1);
      if(last)assert.ok(Math.hypot(...q.center.map((v,j)=>v-last.center[j]))<.025);
      last=q;
    }
    assert.equal(transitions,2);assert.deepEqual(napkinState(-1,role,take),start);assert.deepEqual(napkinState(90,role,take),end);
  });
  test("Actor "+role+" keeps feet planted, rotates the grasp, and returns both hands without swapping ownership",()=>{
    const take=napkinTake(),pose=t=>partnerPose("napkin",t,role,false,take);
    const hand=(t,right)=>handTarget(pose(t),right,role?1.36:1.46,.58,.05);
    for(const right of [true,false])assert.deepEqual(hand(0,right),hand(take.duration,right));
    let prev,distance;
    for(let i=0;i<=take.duration*60;i++){
      const t=i/60,p=pose(t),q=p.napkin,r=hand(t,true),l=hand(t,false);
      assert.equal(p.sit,1);assert.deepEqual(p.feet,pose(0).feet);
      assert.equal(l.wrap,0);assert.ok(Math.abs(l.palm[2])>=.15-1e-8);
      assert.ok(Object.values(expression(p)).every(v=>v>=0&&v<=1));
      if(prev)assert.ok(Math.hypot(...r.palm.map((v,j)=>v-prev.palm[j]))<.03);
      if(q.owner==="right"){
        assert.equal(r.wrap,1);
        const delta=[r.palm[0]-p.gap+q.center[0],r.palm[1]-q.center[1],r.palm[2]+q.center[2]];
        distance??=Math.hypot(...delta);near(Math.hypot(...delta),distance);
      }
      prev=r;
    }
    assert.notDeepEqual(hand(1.7,true).along,hand(3.4,true).along);
    // Thin linen needs a higher grasp than a roll. The previous seated
    // food frame drove the pinky below the round tabletop at 1.567 s.
    for(const t of [1.56,1.64,5.98,6.04])assert.ok(hand(t,true).palm[1]-napkinRest[1]>=(role?.03:.039));
  });
}
test("One visible napkin keeps exact rotation and ownership when replayed or scrubbed",()=>{
  const {scene,room,claims}=fixture(),take=napkinTake(),ticket=room.reserve(take,"Vesper");
  const root=scene.children[0],cloth=root.getObjectByName("personal napkin");
  for(const t of [0,3.4,3.69,3.94,5.98,8.4,2.3,1.64,0,8.4]){
    assert.ok(ticket.draw(t));const q=napkinState(t,1,take);
    assert.deepEqual(cloth.position.toArray(),q.center);assert.equal(cloth.userData.owner,q.owner);
    for(const [i,a] of [[0,[1,0,0]],[1,[0,1,0]],[2,[0,0,1]]]){
      const actual=new Vector3(...a).applyQuaternion(cloth.quaternion);
      near(actual.distanceTo(new Vector3(...q.basis[i])),0);
    }
    assert.equal(root.children.filter(o=>o.name==="personal napkin").length,1);
  }
  ticket.release();assert.equal(root.visible,false);assert.equal(claims.size,0);
});
test("Missing linen, busy hands, unavailable actor, occupied table/seat and obstacles fail before reservation",()=>{
  for(const c of [{available:false},{occupiedSeat:true},{actorAvailable:false},{rightBusy:true},{leftBusy:true},{plateOccupied:true},{napkinOccupied:true},{obstacles:[{x:.23,z:-.15,radius:.05}]}]){
    const {room,claims}=fixture();assert.equal(room.reserve(napkinTake(),"Dorian",c),null);assert.equal(claims.size,0);
  }
  for(const name of ["personal napkin","personal plate","folded fabric"]){
    const {scene,room,claims}=fixture();scene.getObjectByName(name).removeFromParent();
    assert.equal(room.reserve(napkinTake(),"Dorian"),null);assert.equal(claims.size,0);
  }
});
test("A concurrent meal excludes the napkin ticket; cancellation preserves another owner's replacement claim",()=>{
  const {scene,room,claims,cafeTable}=fixture(),meals=biteRoom(scene,cafeTable,claims);
  const conditions={actorAvailable:true},first=room.reserve(napkinTake(),"Dorian",conditions);
  assert.ok(first.draw(3.4));assert.equal(meals.reserve(biteTake(),"Vesper"),null);
  assert.equal(room.reserve(napkinTake(),"Vesper"),null);
  conditions.actorAvailable=false;claims.set("table","replacement");
  assert.equal(first.draw(3.5),false);assert.deepEqual([...claims],[["table","replacement"]]);
  claims.delete("table");const next=meals.reserve(biteTake(),"Vesper");assert.ok(next);
  first.release();assert.ok(next.draw(3));next.release();assert.equal(claims.size,0);
});
test("Mid-dab disappearance, displaced linen/plate, rotation or ownership invalidation cancels the preview",()=>{
  for(const change of [
    root=>root.getObjectByName("folded fabric").visible=false,
    root=>root.getObjectByName("personal napkin").position.x+=.04,
    root=>root.getObjectByName("personal napkin").rotateX(.1),
    root=>root.getObjectByName("personal plate").position.x+=.01,
    root=>root.getObjectByName("personal napkin").userData.owner="other actor",
    root=>root.getObjectByName("folded fabric").scale.setScalar(2),
    root=>root.getObjectByName("personal napkin").scale.setScalar(2),
    root=>root.rotateX(.05)]){
    const {scene,room,claims}=fixture(),ticket=room.reserve(napkinTake(),"Vesper");
    assert.ok(ticket.draw(3.4));change(scene.children[0]);
    assert.equal(ticket.draw(3.5),false);assert.equal(scene.children[0].visible,false);assert.equal(claims.size,0);
  }
});
