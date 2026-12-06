import test from "node:test";
import assert from "node:assert/strict";
import { emptyLayout, parseLayout, partTransform } from "../src/worldBuilder/document/layoutDocument.ts";
import { crossingMarina } from "../src/worldBuilder/generation/crossingMarina.ts";
import { crossingDefault, crossingProfile, waterCrossings } from "../src/worldBuilder/generation/waterCrossings.ts";
import { waterSurfaceAt } from "../src/worldBuilder/generation/waterRegions.ts";
import { lakeMap } from "../src/worldBuilder/generation/lakeAster.ts";
import { mapExport, parseMapText } from "../src/worldBuilder/document/mapDocument.ts";
import { liveDrivingMap, roadClosures } from "../src/navigation/lanes/liveDrivingMap.ts";
import { drivingDirections } from "../src/navigation/lanes/drivingDirections.ts";
import { transitSlots } from "../src/worldBuilder/scene/transitFit.ts";

const objects=crossingMarina();
const at=id=>objects.find(o=>o.id===id);
const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-6,`${x} vs ${y}`);
const surface=o=>o.position[1]+o.size[1];

test("the editable marina fits the west basin and remains outside the shipping lane",()=>{
  parseLayout({...emptyLayout("coastal_district"),objects});
  assert.ok(objects.length<=100 && objects.reduce((n,o)=>n+o.parts.length,0)<=375);
  assert.ok(Buffer.byteLength(JSON.stringify(objects))<55000);
  for(const o of objects)for(const part of o.parts){
    const {position:[x,,z],size:[w,,d],yaw}=partTransform(o,part);
    const c=Math.abs(Math.cos(yaw)),s=Math.abs(Math.sin(yaw));
    const dx=(c*w+s*d)/2,dz=(s*w+c*d)/2;
    assert.ok(x-dx>=-308 && x+dx<=-55 && z-dz>=537 && z+dz<=780,o.id);
  }
});

test("gangway collider, pontoon caps and slip fingers join at the displayed heights",()=>{
  const gangway=at("marina-gangway"), quay=at("marina-quay"), dock=at("marina-spine");
  const slab=gangway.parts[0], {position:[x,y],size:[length,height]}=partTransform(gangway,slab);
  assert.ok(gangway.solid && slab.solid);
  const slope=slab.rise*gangway.size[1]/length;
  assert.ok(slope<0 && slope>=-.08);
  const top=u=>y+height/2+slope*(u-x);
  close(quay.position[0]+quay.size[0]/2,x-length/2);
  close(dock.position[0]-dock.size[0]/2,x+length/2);
  close(top(x-length/2),surface(quay));
  close(top(x+length/2),surface(dock));
  for(const o of objects.filter(o=>o.piece==="gangway-float")){
    const cap=o.parts.at(-1);
    close(surface(o),top(o.position[0])-height);
    close(cap.rise*o.size[1]/(cap.size[0]*o.size[0]),slope);
  }
  for(const arm of objects.filter(o=>o.id.startsWith("marina-finger-"))){
    close(Math.abs(arm.position[0]-dock.position[0]),(dock.size[0]+arm.size[0])/2);
    close(surface(arm),surface(dock));
  }
});

test("yachts use Transit art and each full berth sits in water clear of neighboring docks",()=>{
  const yachts=objects.filter(o=>o.piece==="moored-boat");
  assert.equal(yachts.length,12);
  assert.equal(transitSlots(yachts).filter(slot=>slot.family==="Yacht" && slot.replace).length,yachts.length);
  for(const depth of [54,72]){
    const {water,sea}=crossingProfile({...crossingDefault,depth});
    for(const yacht of yachts){
      const [x,y,z]=yacht.position;
      close(y,sea-.45);
      for(const dx of [-7.55,7.55])for(const dz of [-2.6,2.6])close(waterSurfaceAt(water,x+dx,z+dz),sea);
      for(const dock of objects.filter(o=>o.piece==="pier" || o.piece==="gangway"))
        assert.ok(Math.abs(x-dock.position[0])>7.55+dock.size[0]/2 ||
          Math.abs(z-dock.position[2])>2.6+dock.size[2]/2,yacht.id);
    }
  }
});

test("Marina Drive connects the promenade to the original network in both directions at either approach length",()=>{
  for(const [depth,grade] of [[54,10],[72,6]]){
    const recipe={...crossingDefault,shore:"Marina",start:"Lift",depth,grade};
    const {half}=crossingProfile(recipe);
    const map=parseMapText(mapExport(lakeMap(waterCrossings(recipe))));
    const {position:[x,y,z],yaw}=map.authored_layout.spawns.find(s=>s.team==="blue");
    // Arrive on the water side of the one-block loop, then continue south.
    const promenade={x:-279.5,y:0,z:644};
    const graph=liveDrivingMap(map,"",0,0);
    const arriving=drivingDirections(graph,{x,y,z},yaw*Math.PI/180,promenade);
    const leaving=drivingDirections(graph,promenade,Math.PI,{x,y,z:-z});
    assert.ok(arriving && leaving);
    assert.deepEqual(arriving.at(-1),promenade);
    assert.deepEqual(leaving[0],promenade);
    close(arriving[0].x,x);
    close(leaving.at(-1).x,x);
    assert.ok(arriving.some(p=>p.z>=680) && leaving.every(p=>p.z<=644));
    for(const path of [arriving,leaving]){
      assert.ok(path.every(p=>p.y===0));
      assert.ok(path.some(p=>Math.abs(p.x+half)<4 && p.z>425 && p.z<460));
    }
    // The lift closure cannot disconnect the marina from the opposite shore.
    const closed=roadClosures(map.authored_layout,{tick:0,drawbridge:{start_angle:0,start_tick:60,target_angle:1}});
    const detour=drivingDirections(liveDrivingMap(map,closed,0,0),promenade,Math.PI,{x,y,z:-z});
    assert.ok(detour && detour.some((p,i)=>i>0 && detour[i-1].x<0 && p.x>=0 && Math.abs(p.z)>400));
  }
});
