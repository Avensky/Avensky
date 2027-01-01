import {exit4Axis} from "../src/world/palmExit4Sign.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import test from "node:test";
import { compileFunction } from "node:vm";
import { BufferGeometry, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, Vector3 } from "three";
import exit4 from "../../avenlab-server/src/world/palmExit4.json" with {type:"json"};
import crossing from "../../avenlab-server/src/world/palmCrossing.json" with { type: "json" };
import cycle from "../../avenlab-server/src/world/palmCycle.json" with { type: "json" };
import station from "../../avenlab-server/src/world/palmStation.json" with {type:"json"};
import north from "../../avenlab-server/src/world/palmNorth.json" with { type: "json" };
import streets from "../../avenlab-server/src/world/palmStreets.json" with { type: "json" };
import { westSection } from "../src/world/palmWestSurface.ts";
import { palmVistas } from "../src/game/qa/palmVistas.ts";
import { gridCrossings } from "../src/worldBuilder/roads/palmGridLinks.ts";
import trace from "../src/worldBuilder/roads/palmGridTrace.json" with {type:"json"};
import { samplePalm } from "../src/world/palmAvenue.ts";
import { createPalmSignalCycle } from "../src/world/palmSignalCycle.ts";
import { sectorsNear } from "../src/world/regionalSurface.ts";
import { onPalmDeck } from "../src/world/palmCrossing.ts";
import { onPalmRainbow } from "../src/world/palmRainbow.ts";
import { onPalmMain } from "../src/world/palmMainSurface.ts";
import { onPalmWest } from "../src/world/palmWest.ts";
import { onPalmStation } from "../src/world/palmStationSurface.ts";
import { exit4KeyAt } from "../src/world/palmExit4Surface.ts";
import { onPalmStreet, palmStreetKeyAt } from "../src/world/palmWestSurface.ts";

// Run the camera's pure readiness check with the real road tests. The
// remaining TSX module requires React, WebGL and the private asset client.
const source = readFileSync(new URL("../src/game/qa/PalmDriveView.tsx", import.meta.url), "utf8");
const shared = readFileSync(new URL("../src/game/qa/palmViewScene.ts", import.meta.url), "utf8");
const check = shared.match(/^export (function staticView\([\s\S]*?^})/m)[1];
const deps = { palmVistas, sectorsNear, onPalmDeck, onPalmMain, onPalmWest, palmStreetKeyAt, exit4KeyAt };
const staticView = compileFunction(stripTypeScriptTypes(check) + "\nreturn staticView;", Object.keys(deps))(...Object.values(deps));

test("A parked BRZ repaints at low cost and immediately on tab restore or scrub", () => {
  const clock = source.match(/^function palmRedraw\([\s\S]*?^}/m)[0];
  const redraw = compileFunction(stripTypeScriptTypes(clock) + "\nreturn palmRedraw();")();
  assert.ok(redraw.due(0, true));
  for (let t = 40; t <= 1480; t += 40) assert.ok(redraw.due(t, false));
  let parked = 0;
  for (let t = 1520; t <= 13520; t += 40) if (redraw.due(t, false)) parked++;
  assert.ok(parked >= 22 && parked <= 24);
  assert.ok(redraw.due(30000, false));
  assert.equal(redraw.due(30040, false), false);
  redraw.invalidate();
  assert.ok(redraw.due(30080, false));
  assert.equal(redraw.due(30120, false), false);
  assert.ok(redraw.due(30160, true));
  assert.ok(redraw.due(30200, false));
});

const near = "a".repeat(64), far = "b".repeat(64);
const roads = new Map([
  ["palm-station", onPalmStation], ["palm-crossing", onPalmDeck], ["palm-main", onPalmMain],
  ["palm-rainbow", onPalmRainbow], ["palm-medians", onPalmWest], ["palm-walks", onPalmWest],
  ["palm-exit4", exit4KeyAt], ["palm-streets", onPalmStreet], ["palm-west", onPalmWest],
]);

// Match the staging canvas. A view can have the right sector loaded and
// still crop the outer lane or look down from the higher flyover.
function frame(mode) {
  const {eye,aim,fov}=palmVistas[mode];
  const lens=new PerspectiveCamera(fov,16/9,.18,3800);
  lens.position.fromArray(eye);
  lens.lookAt(...aim);
  lens.updateMatrixWorld();
  return (x,y,z)=>{
    const p=new Vector3(x,y,z).project(lens);
    assert.ok(Math.abs(p.x)<.96 && Math.abs(p.y)<.96 && Math.abs(p.z)<1,
      mode+" crops "+[x,y,z]);
  };
}

// At the new end of the bank the deck continues on the curved span.
const [seatX] = crossing.flyover.at(-1);
const [pierX,deckY,pierZ,dx,dz] = north.span.find(([x])=>Math.abs(x-6954.255)<.01);

test("The southbound approach shows the green crossing, bank and start of the span",()=>{
  const show=frame("approach");
  show(6924.2,10.9,14648);
  show(6933.6,10.9,14650);
  for(const x of [6880,6919,seatX]) {
    const [,y,z,w]=samplePalm(crossing.flyover,x);
    show(x,y,z-w);
    show(x,11.1,z-w);
  }
  show(pierX,14,pierZ);
  show(...samplePalm(cycle.route,6974));
});

test("The trail view frames both piers and the garden view shows the full rejoin",()=>{
  const trail=frame("trail");
  for (const station of [pierX,6984.233]) {
    const [x,y,z]=north.span.find(([u])=>Math.abs(u-station)<.01);
    trail(x,y,z);
    trail(x,12,z);
  }
  trail(...samplePalm(cycle.route,6976));
  const rejoin=frame("garden");
  for(const x of cycle.rejoin) {
    const [,y,z]=samplePalm(cycle.route,x);
    rejoin(x,y,z-1.5);
    rejoin(x,y,z+1.5);
  }
});

test("The night view faces east in a Palm travel lane and covers both Saturn curbs",()=>{
  const show=frame("night");
  const {eye:[x,y,z],aim}=palmVistas.night;
  const [,h,,,,,ms]=westSection(x);
  assert.ok(aim[0]>6516 && x<6497 && z>ms && z<ms+10.65 && y-h>1.5 && y-h<2.6);
  const [u,pavement,,n,s]=crossing.stations[0];
  for(const curb of [n,s]) {
    show(u,pavement,curb);
    show(u,pavement+10,curb);
  }
});

test("The eastbound cameras frame the split, yield and full bike crossing at road level", () => {
  for(const mode of ["split","ramp"]) {
    const show=frame(mode), [x,y,,,s,,ms]=samplePalm(crossing.stations,6749);
    show(x,y+8.35,ms);
    show(x,y+8.35,s);
    show(...samplePalm(cycle.route,6760));
  }
  for(const mode of ["slip","yield","south"]) {
    const [x,y,z]=palmVistas[mode].eye;
    const [,h,c]=samplePalm(mode==="south"?crossing.lowJoin:crossing.low,x);
    assert.ok(Math.abs(z-c)<.15 && y-h>2 && y-h<2.6,mode);
  }
  const [start,end]=cycle.crossing;
  for(const mode of ["cycle","trail","garden"]) {
    const [x,y,z]=palmVistas[mode].eye;
    const [,h,c]=samplePalm(cycle.route,x);
    assert.ok(Math.abs(z-c)<.15 && y-h>1.5 && y-h<1.85,mode);
  }
  assert.ok(palmVistas.yield.eye[0]<start && palmVistas.trail.eye[0]===end);
  for(const mode of ["yield","cycle","bank"]) {
    const show=frame(mode);
    show(...samplePalm(crossing.low,start-5));
    show(...samplePalm(crossing.low,(start+end)/2));
    show(pierX+dx,deckY,pierZ+dz);
    for(const [x,y,z] of cycle.route) if(x>=start && x<=end) {
      show(x,y,z-1.5);
      show(x,y,z+1.5);
    }
  }
  // The first exposed pier and the path beneath it stay in sight from
  // the rider and driver approaches, the side and the crossing exit.
  for(const mode of ["yield","cycle","bank","trail"]) {
    const show=frame(mode);
    show(pierX,14,pierZ);
    show(...samplePalm(cycle.route,end+6));
  }
  const {eye,aim}=palmVistas.bank;
  const [,h,c,w]=samplePalm(crossing.low,eye[0]);
  assert.ok(eye[2]>c+w && eye[1]-h>2 && eye[1]-h<2.6);
  assert.ok(Math.abs(eye[0]-aim[0]) < .25*(eye[2]-aim[2]),"look across the slip toward Palm");
  for(const [mode,sign] of [["bank",1],["crown",-1]]) {
    const side=frame(mode);
    for(const x of [6915,6925,seatX]) {
      const [,y,z,w]=samplePalm(crossing.flyover,x);
      side(x,y,z+sign*w);
    }
    side(pierX+sign*dx,deckY,pierZ+sign*dz);
    side(pierX,14,pierZ);
  }
});

test("The seat check frames the full east bench, foot space and standing height",()=>{
  const show=frame("benches"),{x,y,z}=station.lot.pavilions[0];
  assert.deepEqual(palmVistas.benches.focus,palmVistas.palmcourt.focus);
  for(const u of [-.75,.75]) {
    for(const h of [0,.921]) for(const d of [-.339,.339]) show(x+9.3+u,y+h,z+4.9+d);
    for(const h of [0,1.95]) show(x+9.3+u,y+h,z+4.9+.78);
  }
});

test("Shared camera replaces and releases sector meshes without disposing stream-owned geometry",async t=>{
  const fn=shared.match(/^export (async function openPalmView\([\s\S]*?^})/m)[1];
  const scene=new Scene(),life=new AbortController(),manifest={},receipt={world_id:14,map_revision:"r"};
  const tile=new BufferGeometry(),replacement=new BufferGeometry(),material=new MeshStandardMaterial();
  let display,layers=[],released=0,disposed=0;
  t.after(()=>{life.abort();tile.dispose();replacement.dispose();material.dispose();});
  for(const g of [tile,replacement]) g.addEventListener("dispose",()=>disposed++);
  const props=()=>({replace(){},summary:()=>"loaded"});
  const context={Mesh,createPalmSignalCycle,stationCars:[],palmCrossings:new Set([manifest]),
    createPalmStreetlights:props,createPalmSigns:props,createStationFleet:props,createPalmVegetation:props,
    detailPalmMaterials:()=>()=>released++,
    openRoadViewSurface:async(data,world,revision,signal,replace)=>{
      assert.equal(data,receipt);
      assert.equal(world,14);
      assert.equal(revision,"r");
      assert.equal(signal,life.signal);
      display=replace;
      return {manifest,matches:r=>r===receipt,layers:()=>[layers]};
    }};
  const open=compileFunction(stripTypeScriptTypes(fn)+"\nreturn openPalmView;",Object.keys(context))(...Object.values(context));
  const {sync,loaded}=await open(scene,[material],life.signal,receipt,()=>{});
  const set=geometry=>{
    layers=geometry?[{geometry,layer:1}]:[];
    display("palm-station",layers);
    sync();
  };
  set(tile);
  const first=scene.children[0];
  assert.equal(first.geometry,tile);
  assert.equal(first.material,material);
  assert.ok(loaded.has("palm-station"));
  sync();
  assert.deepEqual(scene.children,[first]);
  set(replacement);
  assert.equal(first.parent,null);
  assert.equal(scene.children[0].geometry,replacement);
  set(null);
  assert.equal(scene.children.length,0);
  assert.equal(loaded.size,0);
  set(tile);
  life.abort();
  sync();
  assert.equal(released,1);
  assert.equal(scene.children.length,0);
  assert.equal(loaded.size,0);
  assert.equal(disposed,0);
});

test("Every fixed Palm camera waits for its own road and signed sector, including after eviction", () => {
  for (const [mode,{focus:[x,z]}] of Object.entries(palmVistas)) {
    const manifest = { sectors: {
      "1_0": [far,[x+60,z],[x+120,z+60]],
      "0_0": [near,[x-30,z-30],[x+30,z+30]],
    }};
    const loaded = new Set([far,"coastal-relief"]);
    const view = { manifest, ready: () => true };
    const ready = staticView(mode,view,loaded);
    assert.equal(ready(),false,mode);
    loaded.add(near);
    assert.equal(ready(),false,`${mode} needs the actual authored pavement`);
    for (const key of roads.keys()) loaded.add(key);
    for(const [u,v] of [[x,z],[palmVistas[mode].eye[0],palmVistas[mode].eye[2]]]) {
      const owner=palmStreetKeyAt(u,v) ?? exit4KeyAt(u,v);
      if(owner) loaded.add(owner);
    }
    if(mode==="coronadoterminal") {
      assert.equal(ready(),false,"wait for the long eastbound pocket");
      loaded.add(palmStreetKeyAt(7315,15475));
      loaded.add(palmStreetKeyAt(7364,15475));
    }
    if(mode==="hollistersaturn") {
      assert.equal(ready(),false,"center block alone cannot show both intersections");
      loaded.add(palmStreetKeyAt(...trace.saturn.at(-1)));
      assert.equal(ready(),false,"wait for the ramp");
      loaded.add(exit4KeyAt(...palmVistas.exit4.focus));
    }
    view.ready = (u,v) => [...roads.values()].some(onRoad => onRoad(u,v));
    assert.equal(ready(),true,mode);
    loaded.delete(near);
    assert.equal(ready(),false,`${mode} lost its signed sector`);
    loaded.add(near);
    view.ready = () => false;
    assert.equal(ready(),false,`${mode} lost its surface`);
  }
});

test("Switching from the crossing to Main and Saturn cannot reuse the previous tile", () => {
  const tile = ([x,z], digest) => [digest,[x-30,z-30],[x+30,z+30]];
  const manifest = { sectors: {
    "0_0": tile(palmVistas.crest.focus,near),
    "0_1": tile(palmVistas.main.focus,far),
  }};
  const loaded = new Set([near,"palm-crossing"]);
  const view = { manifest, ready: () => true };
  assert.equal(staticView("crest",view,loaded)(),true);
  const main = staticView("main",view,loaded);
  loaded.add("palm-main");
  assert.equal(main(),false);
  loaded.add(far);
  assert.equal(main(),true);
  loaded.delete("palm-main");
  assert.equal(main(),false);
  // Sparse side streets can have no signed tiles within streaming range.
  const saturn = staticView("donax",view,loaded);
  assert.equal(saturn(),false);
  loaded.add("palm-streets:0:0");
  assert.equal(saturn(),false,"a different street block cannot satisfy the view");
  loaded.add(palmStreetKeyAt(...palmVistas.donax.focus));
  assert.equal(saturn(),true);
});


test("The Donax and Coronado cameras follow their drive guides and frame the traced crossings",()=>{
  const grid=gridCrossings(), saturn=grid.find(c=>c.name==="Saturn");
  const thermal=grid.find(c=>c.name==="Thermal");
  const arm=streets.roads.find(r=>r.name==="Saturn" && r.queue.dir===-1);
  const avenue=streets.links.find(r=>r.name==="Imperial Beach / Coronado");
  for(const [mode,point,road,guide] of [
    ["donax",saturn.donax,arm,streets.routes.saturnSouth],
    ["coronado",thermal.south,avenue,streets.routes.coronadoWest],
    ["coronadosaturn",saturn.south,avenue],
  ]) {
    const {eye,aim,focus}=palmVistas[mode], [x,z]=point;
    assert.deepEqual(focus,point,mode);
    const owner=palmStreetKeyAt(x,z);
    assert.ok(owner,mode);
    for(const [u,,v] of [eye,aim])assert.equal(palmStreetKeyAt(u,v),owner,mode);
    // These two road-level views sit two metres over a lane waypoint.
    if(guide)assert.ok(guide.some(([u,h,v])=>Math.hypot(u-eye[0],h+2-eye[1],v-eye[2])<.02),mode);
    const show=frame(mode),[,,h,w]=samplePalm(road.rows,road===arm?z:x);
    for(const d of [-w,w]) {
      if(road===arm)show(x+d,h,z);
      else show(x,h,z+d);
    }
  }
});

test("The Coronado aerial shows both ends of the avenue and both curbs",()=>{
  const show=frame("hollistersaturn");
  for(const [x,z] of [trace.saturn.at(-1),trace.exitCoronadoSB.at(-1)]) {
    for (const dx of [-16,16])for(const dz of [-20,20])show(x+dx,12,z+dz);
  }
});

test("Nestor and Green Bay look west across each turn pocket with both bike lanes in view",()=>{
  const {rows}=streets.links.find(link=>link.name==="Imperial Beach / Coronado");
  assert.ok(palmVistas.nestor.focus[0]>palmVistas.greenbay.focus[0]);
  for(const mode of ["nestor","greenbay"]) {
    const show=frame(mode);
    const {eye,aim,focus:[x,z]}=palmVistas[mode];
    assert.ok(eye[0]>aim[0] && aim[0]>=x && Math.abs(eye[2]-aim[2])<1);
    const owner=palmStreetKeyAt(x,z);
    assert.ok(owner);
    for(const dx of [-35,-10,0,10,35]) {
      const [s,c,h,w,fall]=samplePalm(rows,x+dx);
      assert.equal(palmStreetKeyAt(s,c),owner,"the focus block must include both approaches");
      for(const side of [-1,1]) {
        show(s,h-fall*w,c+side*w);
        if(mode==="greenbay" && Math.abs(dx)===10)show(s,h+8,c+side*(w+1));
      }
    }
  }
});

test("The Exit 4 cameras frame the full west-facing ramp, overhead sign and three stop-line lanes",()=>{
  const terminal=frame("coronadoterminal");
  for(const [x,z] of [[7308,15475],[7417,15475],[7379,15440],[7379,15515]])terminal(x,11.6,z);
  const divider=frame("i5divider");
  for(const [z,x,y] of exit4.divider)if(z>15235 && z<15260) {
    for(const d of [-4,0,4])divider(x+d,y+(d===0?1.02:0),z-d);
  }
  const overview=frame("exit4west"),sign=frame("exit4sign"),turn=frame("exit4");
  for(const face of exit4.road)for(const point of face)overview(...point);
  const {x,y,z,dx,dz}=exit4Axis();
  assert.deepEqual(palmVistas.exit4sign.focus,[x,z]);
  for(const edge of [-3.6,3.6])for(const h of [5.8,9.05])
    sign(x-edge*dz-.16*dx,y+h,z+edge*dx-.16*dz);
  for(const x of [7376.37,7379.97,7383.57]) {
    turn(x,11.64,15453.5);
    turn(x,17.1,15486.75);
  }
});
