import assert from "node:assert/strict";
import test from "node:test";
import { Box3, Group, Matrix4, Vector3 } from "three";
import { avenueBrush, avenuePaint, palmLampSites } from "../src/world/palmAvenue.ts";
import { palmStation } from "../src/world/palmStation.ts";
import { palmSignals } from "../src/world/palmSignals.ts";
import { palmNorth, onNorthDeck } from "../src/world/palmNorth.ts";
import { palmWest, onPalmWest } from "../src/world/palmWest.ts";
import { palmStreets } from "../src/world/palmStreets.ts";
import { onPalmStreet } from "../src/world/palmWestSurface.ts";
import { onPalmBranch } from "../src/world/palmLoop.ts";
import { bayColors, bayEmission, signalLayers } from "../src/world/bayColors.ts";
import { createPalmStreetlights } from "../src/world/palmStreetlights.ts";
import { palmLampModel, roadway, intersection } from "../src/world/palmLampModel.ts";
import kit from "../../avenlab-server/src/assets/models/highway-lamps.json" with {type:"json"};

function build(t,builder) {
  const layers=builder();
  t.after(()=>layers.forEach(({geometry})=>geometry.dispose()));
  return layers;
}

test("The selected lamp stays on the curb, clear of asphalt, bike crossings and ramp cuts",t=>{
  for(const [builder,minimum] of [[palmWest,65],[palmStreets,200],[avenuePaint,18]]) {
    const sites=palmLampSites(build(t,builder)).filter(s=>s.mastGround===undefined);
    assert.ok(sites.length>=minimum);
    for(const {x,y,z,dx,dz} of sites) {
      assert.ok(Number.isFinite(x+y+z));
      assert.equal(Math.hypot(dx,dz),1);
      assert.ok(!onPalmStreet(x,z) && !onPalmWest(x,z) && !onPalmBranch(x,z) && !onNorthDeck(x,z));
      // Coronado Avenue also spans these eastings about 800 m farther south.
      if(x>6884 && x<6986) assert.ok(z<14661 || (z>15400 && (z<15495 || (x>6964 && z<15525))));
    }
  }
});

test("The highway lens matches the kit, and signal lights start on their mast",t=>{
  const [x,y,z,u,h,v]=kit["kit-highway_25_wide_straight_level"][0];
  assert.ok(Math.abs(roadway.reach-Math.hypot(x-u,z-v))<.001);
  assert.equal(roadway.height,h-y);
  assert.ok(intersection.reach>roadway.reach);
  for(const mast of [false,true]) {
    const model=palmLampModel(mast);
    t.after(()=>model.dispose());
    const {geometry}=model,{reach,height}=mast?intersection:roadway;
    const p=geometry.attributes.position;
    assert.ok(p.array.every(Number.isFinite));
    assert.ok(geometry.attributes.normal.array.every(Number.isFinite));
    assert.equal(geometry.groups.length,2);
    const lens=geometry.groups[1], bounds=new Box3();
    for(let i=lens.start;i<lens.start+lens.count;i++) bounds.expandByPoint(new Vector3().fromBufferAttribute(p,i));
    assert.ok(Math.abs(bounds.min.y-height)<.001);
    assert.ok(Math.abs(bounds.getCenter(new Vector3()).z+reach)<.001);
    geometry.computeBoundingBox();
    assert.ok(geometry.boundingBox.min.y>-.24 && geometry.boundingBox.min.y<0);
    assert.ok(geometry.boundingBox.max.y<height+.35);
  }
});

test("Signal extensions sit on real posts on both axes, including the station and ramps",t=>{
  for(const builder of [palmWest,palmStreets,avenuePaint,palmStation,palmNorth,palmSignals]) {
    const layers=build(t,builder);
    const sites=palmLampSites(layers).filter(s=>s.mastGround!==undefined);
    assert.ok(sites.length>0,builder.name);
    const steel=layers.find(l=>l.layer===8).geometry.attributes.position;
    for(const {x,y,z,dx,dz,mastGround} of sites) {
      assert.equal(Math.hypot(dx,dz),1);
      assert.ok(y+intersection.height-mastGround>10);
      let mounted=false;
      for(let i=0;i<steel.count;i++) {
        if(Math.abs(steel.getY(i)-y)<.003 && Math.hypot(steel.getX(i)-x,steel.getZ(i)-z)<.19) {
          mounted=true;
          break;
        }
      }
      assert.ok(mounted,builder.name);
    }
    if(builder===palmStation) assert.equal(sites.length,8);
    if(builder===palmWest) assert.equal(new Set(sites.map(s=>[s.dx,s.dz].join())).size,4);
  }
});

test("Only the selected signal aspects glow, independently of the road paint",t=>{
  const layers=build(t,palmWest);
  for(const id of Object.values(signalLayers)) {
    assert.ok(layers.some(l=>l.layer===id));
    assert.ok(bayEmission(bayColors[id-7]));
  }
  for(const id of [18,20,22]) assert.equal(bayEmission(bayColors[id-7]),0);
});

test("Each spotlight starts at its own lens, turns inward and targets its road grade",t=>{
  const root=new Group(),life=new AbortController();
  t.after(()=>life.abort());
  const lamps=createPalmStreetlights(root,life.signal);
  const g=avenueBrush();
  g.tri(3,[0,0,0],[0,0,1],[1,0,1]);
  g.mastLight(10,13,0,-1,0,5.4);
  g.lamp(0,3,20,0,-1);
  lamps.replace("palm-test",build(t,g.finish));
  assert.ok(lamps.tick(0,0,0,1));
  const lights=root.children.filter(c=>c.isSpotLight);
  assert.equal(lights.length,2);
  const [mast,curb]=lights;
  assert.equal(mast.position.x,10-intersection.reach);
  assert.equal(mast.position.y,13+2.35+intersection.height);
  assert.equal(mast.target.position.y,5.4);
  assert.equal(curb.position.z,20-roadway.reach);
  assert.equal(curb.position.y,3+roadway.height);
  assert.ok(mast.target.position.x<mast.position.x && curb.target.position.z<curb.position.z);
  for(const group of root.children.filter(c=>c.isInstancedMesh)) {
    const transform=new Matrix4();
    group.getMatrixAt(0,transform);
    const shared=group.name.includes("Signal");
    const {height,reach}=shared?intersection:roadway;
    const lens=new Vector3(0,height,-reach).applyMatrix4(transform);
    assert.ok(lens.distanceTo((shared?mast:curb).position)<.001);
  }
});

test("The two Palm fixture types share 96 slots and four night pools, with no pack requests",t=>{
  const root=new Group(),life=new AbortController();
  t.after(()=>life.abort());
  const fetch=t.mock.method(globalThis,"fetch",()=>{ throw Error("unexpected lamp download"); });
  const lamps=createPalmStreetlights(root,life.signal);
  const crossing=build(t,avenuePaint);
  lamps.replace("palm-crossing",crossing);
  assert.ok(lamps.tick(6930,14640,0,1));
  const batches=()=>root.children.filter(c=>c.isInstancedMesh);
  const pools=()=>root.children.filter(c=>c.isSpotLight);
  assert.equal(batches().length,2);
  assert.ok(batches().every(b=>b.count>0 && b.material[1].emissiveIntensity>1));
  const count=()=>batches().reduce((a,b)=>a+b.count,0);
  assert.ok(count()>20 && count()<=96);
  assert.equal(pools().length,4);
  assert.ok(pools().some(light=>light.intensity>0 && light.position.y>light.target.position.y));
  const base=new Vector3(),matrix=new Matrix4();
  const batch=batches().find(b=>b.name.includes("Highway"));
  for(let i=0;i<batch.count;i++) {
    batch.getMatrixAt(i,matrix);
    const {x,z}=base.setFromMatrixPosition(matrix);
    assert.ok(!onNorthDeck(x,z) && !onPalmBranch(x,z));
  }
  assert.equal(lamps.tick(6930,14640,2,1),false);
  assert.ok(lamps.tick(6930,14640,3));
  assert.ok(batches().every(b=>b.material[1].emissiveIntensity===0));
  assert.equal(pools().length,0);
  const many=avenueBrush();
  many.tri(3,[0,0,0],[0,0,1],[1,0,1]);
  for(let i=0;i<150;i++) many.lamp(6930+i,3,14640,0,1);
  lamps.replace("palm-dense",build(t,many.finish));
  lamps.tick(6930,14640,4,1);
  assert.equal(count(),96);
  lamps.replace("palm-dense",[]);
  lamps.replace("palm-crossing",[]);
  lamps.tick(6930,14640,5,1);
  assert.equal(count(),0);
  assert.equal(pools().length,0);
  let disposed=0;
  for(const b of batches()) b.geometry.addEventListener("dispose",()=>disposed++);
  life.abort();
  lamps.replace("palm-crossing",crossing);
  assert.equal(lamps.tick(6930,14640,6,1),false);
  assert.equal(root.children.length,0);
  assert.equal(disposed,2);
  assert.equal(fetch.mock.callCount(),0);
});

test("The 16th median has one twin-arm lamp with opposing heads",t=>{
  const pair=palmLampSites(build(t,palmWest)).filter(s=>s.x===5920 && s.mastGround!==undefined);
  assert.equal(pair.length,2);
  assert.equal(pair[0].z,pair[1].z);
  assert.equal(pair[0].y,pair[1].y);
  assert.deepEqual(pair.map(s=>s.dz),[-1,1]);
});
