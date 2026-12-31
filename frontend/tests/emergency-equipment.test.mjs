import test from "node:test";
import assert from "node:assert/strict";
import { Box3, BoxGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { emergencyEquipment, resolveEquipmentPlan } from "../src/vehicles/equipment/emergencyEquipment.ts";
import { patrolEquipmentPilots } from "../src/vehicles/equipment/patrolEquipmentPilot.ts";
import { mountEmergencyEquipmentPreview } from "../src/vehicles/equipment/mountEmergencyEquipment.ts";
import { emergencyFrame } from "../src/vehicles/emergency/emergencySignals.ts";
import { patrolKits } from "../src/vehicles/tools/patrolKit.ts";
import { readFileSync } from "node:fs";

const sha="a".repeat(64);
function synthetic(role="ems"){
  return {vehicleId:"synthetic-equipment-fixture",assetSha256:sha,role,sockets:[
    {id:"roof",kind:"roof-bar",origin:[0,2.8,0],clear:[1.2,.2,.3],feet:.51},
    {id:"grille",kind:"speaker",origin:[0,.6,3],clear:[.3,.2,.2]},
    {id:"case",kind:"medical-cargo",origin:[.7,.8,-2],clear:[.5,.3,.4]},
    {id:"stretcher",kind:"medical-cargo",origin:[-.5,.8,-1.5],clear:[.65,.3,2]},
  ]};
}
const select=(part,socket)=>({part,socket});
const complete=[select("led-rescue-bar","roof"),select("compact-siren-speaker","grille"),select("medical-response-case","case"),select("folding-stretcher","stretcher")];
const frame=(mode,now=0,reduced=false)=>emergencyFrame({mode,changedAtMs:0,receivedAtMs:now},now,reduced);
const mounted=(root,survey,parts)=>mountEmergencyEquipmentPreview(root,survey,survey,parts);

function verifyBounds(unit,part,socket){
  const box=new Box3().setFromObject(unit,true);
  const size=box.getSize(new Vector3()).toArray();
  assert.ok(size.every((n,i)=>n<=part.size[i]+1e-6),JSON.stringify({size,allowed:part.size}));
  assert.ok(Math.abs(box.min.y-socket.origin[1])<1e-6);
  assert.ok(Math.abs(box.max.y-socket.origin[1]-part.size[1])<1e-6);
  for(const axis of [0,2])assert.ok(Math.abs(box.getCenter(new Vector3()).toArray()[axis]-socket.origin[axis])<1e-6);
}

test("the two preview pilots are pinned to existing catalog bytes and surveyed patrol roof feet",()=>{
  const source=JSON.parse(readFileSync(new URL("../scripts/pending-fleet.json",import.meta.url),"utf8"));
  for(const survey of patrolEquipmentPilots){
    const row=source.find(r=>r.id===survey.vehicleId), legacy=patrolKits.get(survey.vehicleId);
    assert.equal(survey.assetSha256,row.sha256);
    const reviewedRoof=survey.vehicleId==="review-fortuner-sigma4"?1.740:legacy.roof;
    assert.deepEqual(survey.sockets[0].origin,[0,reviewedRoof,legacy.z]);
    assert.equal(survey.sockets[0].feet,legacy.feet);
    const root=new Group(), result=mounted(root,survey,[select("led-patrol-bar","roof-main")]);
    assert.ok(result.ok);verifyBounds(result.group.children[0],emergencyEquipment["led-patrol-bar"],survey.sockets[0]);
    result.dispose();assert.equal(root.children.length,0);
  }
});
test("all roles have explicit light colors and only authorized service roles may fit a speaker",()=>{
  for(const [role,part,color] of [["law","led-patrol-bar",0x1476ff],["ems","led-rescue-bar",0xff102a],["fire","led-rescue-bar",0xff102a],["recovery","led-recovery-bar",0xff9b12]]){
    const s=synthetic(role),root=new Group();
    const fit=mounted(root,s,[select(part,"roof")]);assert.ok(fit.ok);
    const optical=fit.group.getObjectByName("positive-x optical lens").material;
    assert.equal(optical.emissive.getHex(),color);
    assert.equal(fit.sirenMode(frame("wail")),null);
    fit.dispose();
    assert.equal(resolveEquipmentPlan(s,s,[select("compact-siren-speaker","grille")]).ok,role!=="recovery");
    assert.equal(resolveEquipmentPlan(s,s,[select("medical-response-case","case")]).ok,role==="ems"||role==="fire");
  }
});
test("fit rejects changed digest, unknown model, missing socket, incorrect role, clearance and roof feet",()=>{
  const s=synthetic();
  for(const [survey,active,parts] of [
    [s,{...s,assetSha256:"b".repeat(64)},complete],
    [s,{...s,vehicleId:"another"},complete],
    [s,s,[select("led-patrol-bar","roof")]],
    [s,s,[select("led-rescue-bar","missing")]],
    [s,s,[select("folding-stretcher","case")]],
    [s,s,[select("compact-siren-speaker","roof")]],
    [s,s,[select("__proto__","roof")]],
    [{...s,sockets:[{...s.sockets[0],feet:.56}]},s,[select("led-rescue-bar","roof")]],
    [{...s,sockets:[{...s.sockets[0],clear:[NaN,.2,.3]}]},s,[select("led-rescue-bar","roof")]],
    [{...s,sockets:[{...s.sockets[0],origin:[0,Infinity,0]}]},s,[select("led-rescue-bar","roof")]],
  ]){
    const root=new Group();const stock=new Group();root.add(stock);
    assert.equal(mountEmergencyEquipmentPreview(root,survey,active,parts).ok,false);
    assert.deepEqual(root.children,[stock]);
  }
});
test("duplicate sockets and intersecting equipment fail atomically",()=>{
  const s=synthetic(), overlapping={...s,sockets:s.sockets.map(x=>x.id==="case"?{...x,origin:[-.5,.8,-1.5]}:x)};
  assert.match(resolveEquipmentPlan(overlapping,s,complete).reason,/overlap/);
  assert.match(resolveEquipmentPlan(s,s,[complete[0],complete[0]]).reason,/occupied/);
  const duplicate={...s,sockets:[...s.sockets,s.sockets[0]]};
  assert.match(resolveEquipmentPlan(duplicate,s,complete).reason,/survey/);
});
test("complete EMS fixture keeps exact local envelopes and does not touch donor, plates or another instance",()=>{
  const s=synthetic(), root=new Group(), stock=new Mesh(new BoxGeometry(),new MeshStandardMaterial());
  stock.name="custom-rear-plate"; root.add(stock);
  const other=root.clone(), mat=stock.material, geo=stock.geometry;
  const a=mounted(root,s,complete), b=mounted(other,s,complete);assert.ok(a.ok&&b.ok);
  for(let i=0;i<complete.length;i++)verifyBounds(a.group.children[i],emergencyEquipment[complete[i].part],s.sockets[i]);
  assert.equal(mounted(root,s,complete).ok,false);
  const lens=(fit,name)=>fit.group.getObjectByName(name).material;
  assert.notEqual(lens(a,"negative-x optical lens"),lens(b,"negative-x optical lens"));
  assert.equal(a.update(frame("wail",25)),true);
  assert.equal(lens(a,"negative-x optical lens").emissiveIntensity,3.6);
  assert.equal(lens(a,"positive-x optical lens").emissiveIntensity,0);
  assert.equal(lens(b,"negative-x optical lens").emissiveIntensity,0);
  assert.equal(a.update(frame("wail",25)),false);
  a.update(frame("yelp",425));
  assert.equal(lens(a,"positive-x optical lens").emissiveIntensity,3.6);
  a.update(frame("wail",100,true));
  assert.ok(Math.abs(lens(a,"negative-x optical lens").emissiveIntensity-1.98)<1e-6);
  assert.ok(Math.abs(lens(a,"positive-x optical lens").emissiveIntensity-1.98)<1e-6);
  assert.equal(a.sirenMode(frame("wail")),"wail");assert.equal(a.sirenMode(frame("yelp")),"yelp");
  assert.equal(a.sirenMode(frame("lights")),null);
  // Stale authority cuts lights and sound without a new local clock.
  const stale=emergencyFrame({mode:"wail",changedAtMs:0,receivedAtMs:0},1600);
  a.update(stale);assert.equal(a.sirenMode(stale),null);
  assert.equal(lens(a,"negative-x optical lens").emissiveIntensity,0);
  let released=0,owned=0;
  a.group.traverse(o=>{if(o.isMesh){owned+=2;o.geometry.addEventListener("dispose",()=>released++);o.material.addEventListener("dispose",()=>released++);}});
  a.dispose();a.dispose();assert.equal(released,owned);assert.equal(a.update(frame("wail")),false);
  assert.equal(a.sirenMode(frame("wail")),null);assert.deepEqual(root.children,[stock]);assert.equal(stock.material,mat);assert.equal(stock.geometry,geo);
  assert.equal(other.children.includes(b.group),true);b.dispose();
  const remount=mounted(root,s,complete);assert.ok(remount.ok); remount.dispose();
});
