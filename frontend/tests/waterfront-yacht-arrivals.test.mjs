import assert from "node:assert/strict";
import test from "node:test";
import { colliderBox } from "../src/worldBuilder/generation/excavation.ts";
import { emptyLayout, layoutJSON, parseLayoutText } from "../src/worldBuilder/document/layoutDocument.ts";
import { placeLandscape } from "../src/worldBuilder/generation/landscapePlacement.ts";
import { restaurantArrivalPaths, yachtClubLanding } from "../src/worldBuilder/generation/yachtClubLanding.ts";
import { arrivalFirstGuestsAt, arrivalSampleAt, yachtArrivalSites } from "../src/worldBuilder/generation/yachtArrivalRehearsal.ts";

import { useYachtArrivalPreview } from "../src/worldBuilder/state/yachtArrivalPreview.ts";

const d = (a,b) => Math.hypot(...a.map((v,k)=>v-b[k]));
const close = (a,b) => assert.ok(d(a,b)<.0001, JSON.stringify([a,b]));
function isOnWalk(point, waypoints) {
  return waypoints.slice(1).some((end,i)=>Math.abs(d(waypoints[i],end)-d(point,end)-d(point,waypoints[i]))<.00001);
}

test("both visiting yachts use one alongside berth in order, while the next yacht waits clear", () => {
  const doc=yachtClubLanding(17), original=layoutJSON(doc), [site]=yachtArrivalSites(doc);
  assert.ok(site);
  const [first,second]=site.visits;
  const fleet=arrivalSampleAt(site,0).boats;
  fleet.forEach((p,i)=>close(p.position,restaurantArrivalPaths[i].start));
  assert.equal(arrivalSampleAt(site,0).guests.length,0);
  assert.ok(first.castOff < second.start && second.alongside < second.castOff);
  for (let t=0;t<=site.duration;t+=.2) {
    const {boats,guests}=arrivalSampleAt(site,t);
    if (t<=second.start) close(boats[1].position,restaurantArrivalPaths[1].start);
    if (boats.every(Boolean)) {
      // Even during release both hull bounding circles remain disjoint.
      const minimum = site.boats.reduce((sum,h)=>sum+Math.hypot(h.size[0],h.size[2])/2,0);
      assert.ok(d(boats[0].position,boats[1].position)>minimum);
    }
    if (!guests.length) continue;
    const alongside=t<second.start ? 0 : 1;
    close(boats[alongside].position,restaurantArrivalPaths[alongside].berth);
    assert.ok(Math.abs(boats[alongside].yaw - Math.PI/2)<1e-7);
    assert.ok(guests.every(g=>isOnWalk(g.position,restaurantArrivalPaths[alongside].passengers)));
    for (let i=1;i<guests.length;i++) assert.ok(d(guests[i-1].position,guests[i].position)>1.2);
  }
  const end=arrivalSampleAt(site,site.duration);
  assert.deepEqual(end.boats,[null,null]);
  assert.equal(end.guests.length,0);
  assert.equal(end.status,"Both yachts departed · 7 guests ashore");
  assert.ok(arrivalSampleAt(site,arrivalFirstGuestsAt(site)).guests.length>=2);
  assert.equal(layoutJSON(doc),original);
});

test("each group steps off its yacht, crosses its own ramp, and reaches the restaurant before castoff", () => {
  const [site]=yachtArrivalSites(yachtClubLanding(123456));
  for (const [i,v] of site.visits.entries()) {
    const route=restaurantArrivalPaths[i].passengers;
    const distances=route.slice(1).map((p,j)=>d(p,route[j]));
    let travelled=0;
    for (const [j,p] of route.entries()) {
      // At the threshold the actor is removed, just before it their feet are still on the terrace.
      const finish=j===route.length-1;
      const t=v.unload+(travelled-(finish ? .00001 : 0))/1.45;
      const guest=arrivalSampleAt(site,t).guests.find(g=>g.slot===0);
      assert.ok(guest);
      close(guest.position,p);
      travelled+=distances[j] ?? 0;
    }
    assert.equal(arrivalSampleAt(site,v.unload+.1).guests.length,1);
    assert.equal(arrivalSampleAt(site,v.unload+4).guests.length,i===0 ? 4 : 3);
    assert.equal(arrivalSampleAt(site,v.castOff-.1).guests.length,0);
  }
});

test("independent pasted districts survive save/reopen, translated in all three axes", () => {
  const club=yachtClubLanding(17);
  const first=placeLandscape(emptyLayout("test"),club,"East");
  const second=placeLandscape(first.doc,yachtClubLanding(0),"South");
  const saved=parseLayoutText(layoutJSON(second.doc));
  const sites=yachtArrivalSites(saved);
  assert.equal(sites.length,2);
  assert.notEqual(sites[0].name,sites[1].name);
  assert.ok(sites.every(site=>site.boats.every(b=>saved.objects.includes(b))));
  for (const [i,site] of sites.entries()) {
    const shift=[first,second][i].shift;
    assert.ok(shift[1]>0);
    const p=restaurantArrivalPaths[0].passengers[0];
    close(arrivalSampleAt(site,site.visits[0].unload).guests[0].position,p.map((n,k)=>n+shift[k]));
  }
});

test("the rehearsal follows a complete rigid rotation of the restaurant district", () => {
  const doc=yachtClubLanding(123), turn=.73, t=[122,8,-57], s=Math.sin(turn), c=Math.cos(turn);
  const move=([x,y,z])=>[t[0]+c*x+s*z,t[1]+y,t[2]-s*x+c*z];
  const rotated={...doc,objects:doc.objects.map(o=>({...o,position:move(o.position),yaw:o.yaw+turn*180/Math.PI}))};
  const [site]=yachtArrivalSites(rotated);
  assert.ok(site);
  close(arrivalSampleAt(site,2).boats[0].position,move(arrivalSampleAt(yachtArrivalSites(doc)[0],2).boats[0].position));
  assert.ok(Math.abs(arrivalSampleAt(site,2).boats[0].yaw-Math.PI/2-turn)<1e-6);
});

test("missing or edited boarding geometry and obstructed walks or channels disable only the affected rehearsal", () => {
  const doc=yachtClubLanding(4);
  const edited=(id,edit)=>({...doc,objects:doc.objects.map(o=>o.id===id ? edit(o) : o)});
  for (const id of ["club-guest-lip-high","club-guest-ramp-low","marina-moored-club-holding","club-restaurant"]) {
    assert.deepEqual(yachtArrivalSites({...doc,objects:doc.objects.filter(o=>o.id!==id)}),[]);
    assert.deepEqual(yachtArrivalSites(edited(id,o=>({...o,position:[o.position[0]+1,...o.position.slice(1)]}))),[]);
  }
  const rampId="club-guest-ramp-high";
  assert.deepEqual(yachtArrivalSites(edited(rampId,o=>({...o,terrain:{...o.terrain,points:o.terrain.points.toReversed()}}))),[]);
  // A raised obstacle has a bottom pivot. Native floating docks are anchored at
  // their walking deck, with their entire body below that anchor.
  const barrier=colliderBox("added-barrier","pier",[0,0,0],[2,5,2],"#777777");
  for (const position of [[-5,0,-12],[90,-3,11]]) {
    assert.deepEqual(yachtArrivalSites({...doc,objects:[...doc.objects,{...barrier,position}]}),[]);
  }
  for(const position of [[85,0,-12],[98,28,12]]) assert.equal(yachtArrivalSites({...doc,objects:[...doc.objects,{...barrier,position}]}).length,1);
  assert.equal(yachtArrivalSites(edited(rampId,o=>({...o,color:"#ffeedd",name:"Port gangway"}))).length,1);
});


test("replaying, seeking back from completion, and stopping affect transient state only", () => {
  const doc=yachtClubLanding(21), [site]=yachtArrivalSites(doc), saved=layoutJSON(doc);
  const store=useYachtArrivalPreview;
  store.getState().start(doc,site);
  store.getState().seek(site.duration+300);
  assert.equal(store.getState().session.clock.seconds,site.duration);
  const ended=store.getState().seekRevision;
  store.getState().seek(arrivalFirstGuestsAt(site));
  assert.ok(store.getState().seekRevision>ended);
  assert.equal(store.getState().status,"Superyacht unloading · 0 ashore");
  const firstFrame=arrivalSampleAt(site,store.getState().session.clock.seconds);
  store.getState().start(doc,site);
  assert.equal(store.getState().session.clock.seconds,0);
  store.getState().seek(arrivalFirstGuestsAt(site));
  assert.deepEqual(arrivalSampleAt(site,store.getState().session.clock.seconds),firstFrame);
  store.getState().stop();
  assert.equal(store.getState().session,null);
  assert.equal(layoutJSON(doc),saved);
});
