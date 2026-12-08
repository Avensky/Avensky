import test from "node:test";
import assert from "node:assert/strict";
import { decodeDispatch } from "../src/store/missions/dispatchModel.ts";
import { npcWalkingPose } from "../src/vehicles/drivers/npcPassengerMotion.ts";

const base = {
  calls:[],loads:[],calling:false,attaching:false,pulling:false,can_call:false,can_rescue:false,
  dispatch:null,helper:null,
  yard:{held:false,bay:null,x:0,z:0,can_reclaim:false,can_tow:false,abandon_in:null},
  freight:{offers:[],pickup:[0,0,0],eligible:false,active:null,receipt:null},
};
const offer={id:"offer-ride",live:false,party_size:2,fare:35,
  pickup:{label:"Museum entrance",position:[10,1,20]},
  dropoff:{label:"Cinema",position:[120,1,-70]}};
const body={id:"trip-1",offer,phase:"pickup",boarded:0,seats:[],
  can_pickup:true,can_dropoff:false,can_depart:false,can_cancel:true,at_pickup:true,
  npc:{phase:"waiting",elapsed:0,boarded:0}};
const shift=(active)=>({...base,rideshare:{eligible:true,capacity:2,on_shift:true,
  shift_id:"shift-1",active,offers:[],receipt:null},npc_parties:[]});
const world=(phase,elapsed=0,boarded=0)=>({
  driver:"car-1",trip:"trip-1",phase,elapsed,boarded,party_size:2,
  pickup:offer.pickup.position,exit_origin:phase==="exiting"?[120,1,-70]:null,
});

test("server-backed NPC boarding and exit states decode without fabricating occupied seats",()=>{
  assert.ok(decodeDispatch(shift(body)));
  for(const phase of ["approaching","boarding"]){
    const doc=shift({...body,npc:{phase,elapsed:1,boarded:phase==="boarding"?1:0},
      can_pickup:false});
    doc.npc_parties=[world(phase,1,phase==="boarding"?1:0)];
    assert.ok(decodeDispatch(doc),phase);
    assert.equal(doc.rideshare.active.seats.length,0);
  }
  const onboard=shift({...body,phase:"onboard",boarded:2,seats:["rear_right","rear_left"],
    npc:{phase:"onboard",elapsed:0,boarded:2},can_pickup:false,can_cancel:true});
  assert.ok(decodeDispatch(onboard));
  const exit=shift({...body,phase:"exiting",can_pickup:false,can_cancel:false,
    npc:{phase:"exiting",elapsed:.7,boarded:0,exit_origin:[120,1,-70]}});
  exit.npc_parties=[world("exiting",.7)];
  assert.ok(decodeDispatch(exit));
  assert.equal(decodeDispatch(shift({...exit.rideshare.active,can_cancel:true})),null);
});

test("malformed, duplicate and client-forged transient NPC states are rejected",()=>{
  const waiting=shift(body);
  for(const change of [
    {...body,npc:{...body.npc,phase:"teleported"}},
    {...body,npc:{...body.npc,boarded:12}},
    {...body,npc:{...body.npc,elapsed:Infinity}},
    {...body,phase:"exiting",npc:{phase:"exiting",elapsed:1,boarded:0}},
  ]) assert.equal(decodeDispatch(shift(change)),null);
  const two=shift(body);
  two.npc_parties=[world("waiting"),world("waiting")];
  assert.equal(decodeDispatch(two),null);
  const malformed=shift(body);
  malformed.npc_parties=[{...world("exiting"),exit_origin:[NaN,0,0]}];
  assert.equal(decodeDispatch(malformed),null);
  const far=shift(body);
  far.npc_parties=[{...world("approaching"),elapsed:120}];
  assert.equal(decodeDispatch(far),null);
});

test("walking NPC presentation begins at approved curb, advances toward actual car, and hides on boarding",()=>{
  const accepted=world("waiting");
  const car={position:[13,2,24],rotation:[0,0,0,1]};
  const a=npcWalkingPose(accepted,0,0,car), b=npcWalkingPose(accepted,1,0,car);
  assert.equal(a.visible,true);
  assert.equal(a.moving,false);
  assert.ok(Math.hypot(a.position[0]-b.position[0],a.position[2]-b.position[2])>.5);
  const approach=world("approaching",.4);
  const start=npcWalkingPose(approach,0,0,car);
  const halfway=npcWalkingPose(approach,0,.7,car);
  const end=npcWalkingPose(approach,0,1.4,car);
  assert.equal(start.visible,true);
  assert.equal(end.moving,false);
  assert.ok(Math.hypot(end.position[0]-a.position[0],end.position[2]-a.position[2])>1);
  assert.ok(Math.hypot(halfway.position[0]-start.position[0],halfway.position[2]-start.position[2])>0);
  const boarding=world("boarding",1.1,1);
  assert.equal(npcWalkingPose(boarding,0,.5,car).visible,false);
  assert.equal(npcWalkingPose(boarding,1,.5,car).visible,true);
});

test("exiting uses the captured location even if the car moves or is removed",()=>{
  const exit=world("exiting",0);
  const from=npcWalkingPose(exit,0,0,null);
  const to=npcWalkingPose(exit,0,2.4,null);
  assert.equal(from.visible,true);
  assert.equal(to.visible,false);
  const car={position:[10000,500,10000],rotation:[0,0,0,1]};
  const pose=npcWalkingPose(exit,0,1.4,car);
  assert.ok(Math.hypot(pose.position[0]-exit.exit_origin[0],
    pose.position[2]-exit.exit_origin[2])<6);
  assert.equal(pose.position[1],1);
});
