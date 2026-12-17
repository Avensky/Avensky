import test from "node:test";
import assert from "node:assert/strict";
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial } from "three";
import { MAX_LAYOUT_PARTS, addPiece, emptyLayout, parseLayout } from "../src/worldBuilder/document/layoutDocument.ts";
import { fixturePlan, brightness } from "../src/worldBuilder/scene/fixtureLighting.ts";
import { lampStations, withHighwayLamps } from "../src/worldBuilder/generation/highwayLamps.ts";
import { kitAssets } from "../src/worldBuilder/mapKit/catalog.ts";
import { railCount, railParent } from "../src/worldBuilder/fences/railRuns.ts";
import { stripHighwayEdges } from "../src/worldBuilder/fences/railGeometry.ts";
import { mountainPass } from "../src/worldBuilder/generation/mountainPass.ts";

const blank = emptyLayout("coastal_district");
const piece = "kit-highway_28_wide_straight_rise10";
const near = (a,b) => a.forEach((v,i)=>assert.ok(Math.abs(v-b[i])<.0001, [a,b].join(" vs ")));

test("129 measured lights follow their highway in the editor and match the room's ramp fixture",()=>{
  const roads = kitAssets.filter(a=>a.id.startsWith("highway_")).map(a=>addPiece(blank,"kit-"+a.id,[0,0,0]).objects[0]);
  assert.equal(roads.length,28);
  const expanded = withHighwayLamps(roads);
  const faces = fixturePlan(expanded);
  assert.equal(faces.length,129);
  assert.equal(new Set(faces.map(f=>f.id)).size,129);
  for (const road of roads) {
    const row = faces.filter(f=>railParent(f.id)===road.id);
    const measured = lampStations(road.piece);
    assert.equal(row.length,measured.length);
    row.forEach((f,i)=>near(f.position,measured[i].slice(3)));
  }
  const road = addPiece(blank,piece,[10,3,5],90).objects[0];
  road.id="ramp";
  road.size = road.size.map((v,i)=>v*[2,1.5,.5][i]);
  const [,mast] = withHighwayLamps([road]);
  assert.equal(mast.id,"@ramp:lamp0");
  near(mast.position,[6.78475,4.69935,-21.0106]);
  near(mast.size,[.48,14.4,.12]);
  const [face] = fixturePlan([mast],"1,-2/");
  near(face.position,[8.4168,19.1004,-21.0106]);
  assert.equal(face.key,"1,-2/@ramp:lamp0");
  assert.equal(face.maxHp,12);
  assert.equal(mast.parts.length,1);
  const disabled = {...road,solid:false,destruction:{...mast.destruction,enabled:false}};
  assert.ok(withHighwayLamps([disabled]).slice(1).every(o=>!o.solid && !o.destruction.enabled));
});

test("one shape per mast counts against the shared editor/server budget",()=>{
  const doc = addPiece(blank,piece,[0,0,0]);
  const sample = addPiece(blank,"lamp",[0,0,0]).objects[0];
  let free = MAX_LAYOUT_PARTS-1-railCount(doc.objects)-lampStations(piece).length;
  while(free>0) {
    const n = Math.min(512,free);
    doc.objects.push({...sample,id:"fill-"+free,parts:Array(n).fill(sample.parts[0])});
    free-=n;
  }
  parseLayout(doc);
  doc.objects.push({...sample,parts:[sample.parts[0]]});
  assert.throws(()=>parseLayout(doc),new RegExp(`${MAX_LAYOUT_PARTS} shapes`));
});

test("a broken lamp removes its own steel only, with no mutation of cached source or previews",()=>{
  const key="kit-highway_25_wide_straight_level";
  const geometry = new BufferGeometry();
  const triangle = (x,y,z)=>[x,y,z,x+.1,y,z,x,y+.1,z];
  geometry.setAttribute("position",new Float32BufferAttribute([
    ...triangle(1,0,0),...triangle(2,1,6),...triangle(13,8,-4),...triangle(23,8,4),
  ],3));
  const source = new Group();
  source.add(new Mesh(geometry,new MeshStandardMaterial({name:"steel"})),
    new Mesh(geometry,new MeshStandardMaterial({name:"lamp"})));
  for (const [mask,remaining] of [[undefined,[6,7,8,9,10,11]],[0,[6,7,8,9,10,11]],[1,[9,10,11]],[2,[6,7,8]],[3,[]]]) {
    const clone = source.clone(true);
    stripHighwayEdges(key,clone,mask);
    assert.deepEqual([...clone.children[0].geometry.index.array],[0,1,2,...remaining]);
    assert.equal(clone.children[1].visible,mask===undefined);
    assert.equal(source.children[0].geometry.index,null);
    assert.ok(source.children[1].visible);
  }
});

test("partial damage dips together, reduced motion holds steady, missing posts preserve older strips",()=>{
  const {objects}=mountainPass({seed:1,biome:"forest",levels:2,flicker:false});
  const faces=fixturePlan(objects);
  const pair=faces.filter(f=>f.source==="feed-bore-light-0-0");
  assert.equal(pair.length,3);
  const times=Array.from({length:120},(_,i)=>i/10);
  const values=times.map(t=>brightness(pair[0],3,t,false));
  assert.ok(Math.max(...values)-Math.min(...values)>.1);
  for(const f of pair) {
    assert.deepEqual(times.map(t=>brightness(f,3,t,false)),values);
    assert.ok(times.every(t=>brightness(f,6,t,false)===1 && brightness(f,0,t,false)<.02));
    assert.equal(new Set(times.map(t=>brightness(f,3,t,true))).size,1);
  }
  const legacy=fixturePlan(objects.filter(o=>o.piece!=="pass-marker"));
  assert.equal(legacy.length,30);
  assert.ok(legacy.every(f=>f.source===f.id));
  const ambient={...legacy[0],flicker:true};
  assert.ok(times.some(t=>brightness(ambient,1,t,false)<.9));
  assert.ok(times.every(t=>brightness(ambient,1,t,true)===1));
});
