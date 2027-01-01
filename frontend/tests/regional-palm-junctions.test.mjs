import assert from "node:assert/strict";
import test from "node:test";
import { BoxGeometry, Group } from "three";
import west from "../../avenlab-server/src/world/palmWest.json" with {type:"json"};
import { approachPlan, palmJunction } from "../src/worldBuilder/roads/approachPlan.ts";
import { avenueLanes, avenuePaint, palmLampSites } from "../src/world/palmAvenue.ts";
import { onPalmWest, palmWest } from "../src/world/palmWest.ts";
import { onPalmStreet } from "../src/world/palmWestSurface.ts";
import { palmStreets } from "../src/world/palmStreets.ts";
import { palmNorth } from "../src/world/palmNorth.ts";
import { roadSigns } from "../src/world/roadSigns.ts";
import { createPalmSigns } from "../src/world/palmSigns.ts";
import { signLettering } from "../src/world/signLettering.ts";

function sector(t,build) {
  const layers=build();
  t.after(()=>layers.forEach(({geometry})=>geometry.dispose()));
  return {layers,sites:roadSigns(layers)};
}

test("Saved T and cross controls turn with the actual approaches",()=>{
  for(const lanes of [2,4,6]) for(const [north,south] of [[0,1],[1,0],[1,1]]) {
    for(const rule of ["signal","stop","minor-stop"]) {
      const {profile,arms}=approachPlan({north,south},lanes,rule);
      assert.equal(profile.piece.id,`junction-${north && south?"cross":"tee"}-${rule}-${lanes}`);
      assert.deepEqual(arms.filter(a=>a.axis==="side").map(a=>a.side),[-1,1].filter(d=>d<0?north:south));
      assert.equal(arms.length,2+north+south);
      assert.equal(arms.filter(a=>a.rule==="stop").length,rule==="minor-stop"?north+south:rule==="signal"?0:arms.length);
    }
  }
  assert.throws(()=>approachPlan({north:0,south:0},2,"stop"));
});

test("Every Palm junction is named and only the 14 minor inbound arms have stop signs",t=>{
  const {sites,layers}=sector(t,palmWest);
  const lamps=palmLampSites(layers);
  const stops=sites.filter(o=>o.kind==="stop");
  assert.equal(stops.length,14);
  assert.equal(west.junctions.filter(j=>palmJunction(j).arms.length===3).length,6);
  for(const j of west.junctions) {
    const near=sites.filter(o=>Math.abs(o.position[0]-j.x)<20);
    assert.ok(near.some(o=>o.kind==="street" && o.text.startsWith(j.name.toUpperCase()+" ")),j.name);
    for(const d of [-1,1]) {
      const open=!!(d<0?j.north:j.south);
      const side=near.filter(o=>Math.sign(o.position[2]-j.z)===d);
      assert.equal(side.filter(o=>o.text==="PALM AVE").length,+open,j.name);
      const sign=side.find(o=>o.kind==="stop");
      assert.equal(!!sign,open && palmJunction(j).profile.control==="minor-stop",j.name);
      if(!sign) continue;
      assert.equal(Math.cos(sign.yaw),d);
      const [x,,z]=side.find(o=>o.kind==="post").position;
      assert.ok(d*(x-j.x)>j.half && !onPalmWest(x,z));
      assert.ok(lamps.every(l=>Math.hypot(l.x-x,l.z-z)>2));
    }
  }
});

test("11th and Donax use all four near-right posts outside pavement",t=>{
  const {sites}=sector(t,palmStreets);
  const posts=sites.filter(o=>o.kind==="post" && Math.abs(o.position[0]-4894)<20);
  assert.equal(posts.length,4);
  assert.equal(new Set(posts.map(o=>o.yaw)).size,4);
  for(const {position:[x,,z],yaw} of posts) {
    assert.ok(!onPalmStreet(x,z));
    const dx=x-4894,dz=z-14817;
    assert.ok(dx*Math.sin(yaw)+dz*Math.cos(yaw)>8);
    assert.ok(dx*Math.cos(yaw)-dz*Math.sin(yaw)>5);
  }
});

test("Freeway arrows line up with four inbound lanes before the split and both I-5N signs face south",t=>{
  const guides=sector(t,avenuePaint).sites.filter(o=>o.kind==="guide");
  assert.deepEqual(guides.map(g=>[g.text,g.arrows]),[["PALM AVE",2],["I-5 NORTH",1],["I-5 N / S",1]]);
  const lanes=avenueLanes(guides[0].position[0]).eb;
  assert.equal(lanes.length,4);
  let index=0;
  for(const {arrows,position:[,,z],width,yaw} of guides) {
    assert.equal(yaw,-Math.PI/2);
    for(let k=0;k<arrows;k++)
      assert.ok(Math.abs(z+width*((k+.5)/arrows-.5)-lanes[index++].center)<.06);
  }
  assert.deepEqual(sector(t,palmNorth).sites.map(s=>[s.kind,s.number,s.yaw,s.distance]),
    [["exit","5B",0,"3/4 MILE"],["gore","5A",0,undefined]]);
});

test("Stream eviction and late model loads never leave a duplicate or dispose editor-owned meshes",async t=>{
  const root=new Group(),life=new AbortController();
  const {layers}=sector(t,palmWest);
  const kit={blade:new BoxGeometry(),post:new BoxGeometry()};
  const highway={board:new BoxGeometry(),stop:new BoxGeometry()};
  let released=0,shared=0,loads=0;
  for(const g of Object.values(kit)) g.addEventListener("dispose",()=>shared++);
  for(const g of Object.values(highway)) g.addEventListener("dispose",()=>released++);
  const {promise,resolve}=Promise.withResolvers();
  const signs=createPalmSigns(root,life.signal,()=>{},async()=>kit,async()=>{loads++;return promise;},()=>undefined);
  signs.replace("palm-west",layers);
  signs.replace("palm-west",layers);
  assert.equal(root.children.length,4);
  await new Promise(r=>setImmediate(r));
  assert.equal(root.getObjectByName("Palm · blade").geometry,kit.blade);
  assert.equal(root.getObjectByName("Palm · stop").count,14);
  signs.replace("palm-west",[]);
  resolve(highway);
  await new Promise(r=>setImmediate(r));
  assert.equal(root.children.length,0);
  signs.replace("palm-west",layers);
  assert.equal(root.getObjectByName("Palm · board").geometry,highway.board);
  assert.equal(loads,1);
  life.abort();
  assert.equal(root.children.length,0);
  assert.equal(released,2);
  assert.equal(shared,0);
  for(const g of Object.values(kit)) g.dispose();
});

test("Blue and green street blades share lettering only within the same color",t=>{
  const fills=[],labels=[];
  const ctx=new Proxy({
    fillRect(){fills.push(this.fillStyle);},
    fillText(text){labels.push([text,this.fillStyle]);},
  },{get:(obj,k)=>obj[k]??(()=>{})});
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  t.after(()=>{delete globalThis.document;});
  const blade={kind:"street",text:"PALM AVE",width:2.6,height:.45,yaw:0,position:[0,3,0]};
  const blue={...blade,color:"blue"};
  const {mesh,dispose}=signLettering([blade,blue,{...blue,both:true},blade]);
  t.after(dispose);
  assert.deepEqual(fills,["#006346","#1754a3"]);
  assert.deepEqual(labels,[["PALM AVE","#fafbf3"],["PALM AVE","#fafbf3"]]);
  const {uv}=mesh.geometry.attributes;
  assert.notEqual(uv.getX(0),uv.getX(6));
  assert.equal(uv.getX(6),uv.getX(12));
  assert.equal(uv.getX(6),uv.getX(18));
  assert.equal(uv.getX(0),uv.getX(24));
});

test("Two-sided street blades read from both directions without mirrored lettering",t=>{
  const {sites}=sector(t,palmWest);
  const words=[];
  const ctx=new Proxy({fillText(text){words.push(text);}},{get:(obj,k)=>obj[k]??(()=>{})});
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  t.after(()=>{delete globalThis.document;});
  const {mesh,dispose}=signLettering(sites);
  t.after(dispose);
  assert.equal(words.filter(w=>w==="STOP").length,1);
  const palmColors=new Set(sites.filter(s=>s.kind==="street" && s.text==="PALM AVE").map(s=>s.color??"green"));
  assert.ok(palmColors.has("green"));
  assert.equal(words.filter(w=>w==="PALM AVE").length,palmColors.size);
  const {position,uv}=mesh.geometry.attributes;
  let index=0;
  for(const s of sites) if(s.kind!=="post") {
    for(const d of s.both?[1,-1]:[1]) {
      const dx=position.getX(index+1)-position.getX(index);
      const dz=position.getZ(index+1)-position.getZ(index);
      assert.ok(uv.getX(index+1)>uv.getX(index));
      assert.ok(d*(Math.cos(s.yaw)*dx-Math.sin(s.yaw)*dz)>.85*s.width);
      index+=6;
    }
  }
  assert.equal(index,position.count);
});
