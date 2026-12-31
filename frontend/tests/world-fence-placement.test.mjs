import {readTunnel,fitTunnel} from "../src/worldBuilder/tunnels/tunnelGeometry.ts";
import {excavateRoute,presetPath} from "../src/worldBuilder/generation/excavation.ts";
import {paintHighway} from "../src/worldBuilder/generation/lakeAster.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { Zip, ZipPassThrough, strToU8, zipSync } from "fflate";
import { previewChunk, readChunkPlan } from "../src/worldBuilder/generation/chunkPlan.ts";
import { linkDistricts } from "../src/worldBuilder/generation/districtLink.ts";
import { Vector3 } from "three";
import { addPiece, emptyLayout, parseLayout, parseLayoutText, layoutJSON } from "../src/worldBuilder/document/layoutDocument.ts";
import { scopeBounds } from "../src/worldBuilder/document/layoutScopes.ts";
import { harborLoop, harborLoopMap } from "../src/worldBuilder/generation/harborLoop.ts";
import { guardrail } from "../src/worldBuilder/generation/harborPieces.ts";
import { waterCheck, crossesRoad } from "../src/worldBuilder/generation/linkCurves.ts";
import { colliderBox } from "../src/worldBuilder/generation/excavation.ts";
import { lakeAster, landscapeRoad } from "../src/worldBuilder/generation/lakeAster.ts";
import { riverValley } from "../src/worldBuilder/generation/riverValley.ts";
import { placeLandscape, sides } from "../src/worldBuilder/generation/landscapePlacement.ts";
import { fenceShapes, straight } from "../src/worldBuilder/fences/catalog.ts";
import { extractFenceKit, fitFences } from "../src/worldBuilder/fences/fencePack.ts";
import { fenceTransforms } from "../src/worldBuilder/fences/fenceTransforms.ts";

test("both generators append on every side of an existing harbor without replacing its project or spawns",()=>{
  const base=harborLoop(), original=structuredClone(base);
  for (const source of [lakeAster(),riverValley()]) {
    for (const side of sides) {
      const {doc,id,previous,area,live}=placeLandscape(base,source,side,harborLoopMap());
      assert.ok(live);
      assert.equal(doc.map_id,base.map_id);
      assert.equal(doc.title,base.title);
      assert.deepEqual(doc.spawns,base.spawns);
      assert.deepEqual(doc.objects.slice(0,base.objects.length),base.objects);
      assert.deepEqual(doc.groups.slice(0,base.groups.length),base.groups);
      assert.equal(doc.objects.length,base.objects.length+source.objects.length);
      assert.equal(doc.valley,undefined);
      assert.ok(scopeBounds(doc,id));
      assert.ok([0,2].some(i=>area.min[i]>=previous.max[i]+12 || area.max[i]<=previous.min[i]-12));
      assert.equal(parseLayoutText(layoutJSON(doc)).objects.length,doc.objects.length);
    }
  }
  assert.deepEqual(base,original);
});

test("existing IDs and local river controls survive another district",()=>{
  const base=riverValley();
  base.groups[0].id="land-1";
  const result=placeLandscape(base,lakeAster(),"East");
  assert.equal(result.id,"land-2");
  assert.ok(result.omitted>0);
  assert.ok(result.doc.objects.length<=2048);
  assert.deepEqual(result.doc.valley,base.valley);
});

test("nine placeable pieces retain a portable collision representation and no private files",()=>{
  let doc=emptyLayout("harbor_loop");
  for (const [id] of fenceShapes) doc=addPiece(doc,id,[0,0,0]);
  assert.equal(doc.objects.length,9);
  assert.ok(doc.objects.every(o=>o.solid && o.parts.length && o.destruction.enabled));
  assert.doesNotMatch(layoutJSON(doc),/blob:|BaseColor|data:image/);
  const panel=guardrail("test",0,0,3,0,5,.3);
  const [matrix]=fenceTransforms(panel);
  for (const x of [-.5,.5]) assert.ok(Math.abs(new Vector3(x,0,0).applyMatrix4(matrix).y*panel.size[1]-x*.3)<1e-6);
  const old={...panel,piece:straight,size:[.6,1.05,12],parts:[{shape:"box",size:[1,1,1],position:[0,.5,0]}]};
  const segments=fenceTransforms(old);
  assert.equal(segments.length,4);
  assert.equal(new Vector3(-.5,0,0).applyMatrix4(segments[0]).z,-.5);
  assert.equal(new Vector3(.5,0,0).applyMatrix4(segments.at(-1)).z,.5);
});

test("read a nested supplier ZIP locally and normalize the nine named assemblies using synthetic geometry",async()=>{
  const names=["highway_fence_01_01","highway_fence_01_pole_01","highway_fence_01_pole_02","highway_fence_01_pole_03",
    "fence_A_bended_01","fence_B_bended_01","fence_A_rounded_01","fence_B_rounded_01",
    "highway_fence_end_01","fence_attach_01","fence_rounded_attach_A_01"];
  const maps=Object.fromEntries(names.map(n=>["PBR/"+n+"_BaseColor.jpg",new Uint8Array([255,216,255,217])]));
  const part=name=>"g "+name+"\nusemtl highway_fence_01_04\nv 0 1 0\nv 2 1 0\nv 1 3 1\nvt 0 0\nvt 1 0\nvt 1 1\nf -3/-3 -2/-2 -1/-1\n";
  const obj=fenceShapes.map(s=>part(s[1])).join("")+Array.from({length:18},(_,i)=>part("pole_"+String(i).padStart(2,"0"))).join("");
  // Stored entries with sizes in trailing data descriptors, including a nested ZIP.
  const chunks=[];
  const archive=new Zip((error,bytes)=>{if(error) throw error;chunks.push(bytes);});
  for(const [name,data] of Object.entries({"road/Road_Highway_Fence.obj":strToU8(obj),"PBR.zip":zipSync(maps)})) {
    const entry=new ZipPassThrough(name);
    archive.add(entry);
    entry.push(data,true);
  }
  archive.end();
  const file=new Blob(chunks);
  const result=await extractFenceKit(file);
  assert.equal(result.images.size,11);
  const fitted=fitFences({obj:result.obj,slots:names});
  assert.equal(fitted.size,9);
  assert.equal(fitted.get(straight).attributes.position.count,12);
  assert.throws(()=>fitFences({obj:"",slots:names}),/Missing mesh/);
  await assert.rejects(extractFenceKit(new Blob([zipSync({"wrong.txt":strToU8("no")})])),/Select road-fence-kit/);
});

test("pond plans round-trip and clear the ground plane of a flat host map",()=>{
  for (const style of ["duck","park"]) {
    const plan={version:1,recipe:{kind:"pond",style},anchor:null,side:"North",connect:false};
    assert.deepEqual(readChunkPlan(JSON.stringify(plan)),plan);
    const base={...emptyLayout("coastal_district"),ground:true};
    const {doc}=previewChunk(base,plan);
    const bank=doc.objects.find(o=>o.id.endsWith("-pond-bank"));
    assert.ok(bank.position[1]>0);
    assert.ok(doc.objects.some(o=>o.id.endsWith("-pond-footbridge")));
  }
  assert.throws(()=>readChunkPlan(JSON.stringify({version:1,recipe:{kind:"pond",style:"bog"},
    anchor:null,side:"North",connect:false})),/duck pond or park pond/);
});

test("reusable plans grow a chain of uniquely named, linked city districts",()=>{
  let doc=harborLoop();
  const plan={version:1,recipe:{kind:"city",seed:17,blocks:2},anchor:null,side:"North",connect:true};
  assert.deepEqual(readChunkPlan(JSON.stringify(plan)),plan);
  assert.throws(()=>readChunkPlan(JSON.stringify({...plan,recipe:{...plan.recipe,blocks:200}})));
  assert.throws(()=>previewChunk(doc,{...plan,anchor:"missing"}));
  assert.throws(()=>readChunkPlan(" ".repeat(8200)));
  const names=new Set();
  for(let i=0;i<4;i++) {
    const before=structuredClone(doc);
    const next=previewChunk(doc,plan);
    assert.deepEqual(doc,before);
    assert.ok(next.link,next.reason);
    assert.equal(next.link.from,plan.anchor??"harbor-district");
    assert.throws(()=>linkDistricts(next.doc,next.id,next.link.from),/already share/);
    names.add(next.doc.groups.find(g=>g.id===next.id).name);
    doc=parseLayoutText(layoutJSON(next.doc));
    plan.anchor=next.id;
  }
  assert.equal(names.size,4);
  assert.ok(doc.objects.length<=2048);
});

test("shoreline approaches connect all four sides of both default layouts within the live piece budget",()=>{
  const base=harborLoop();
  for(const source of [lakeAster(),riverValley()]) {
    for(const side of sides) {
      const p=placeLandscape(base,source,side);
      const join=()=>linkDistricts(p.doc,"harbor-district",p.id,true);

      const link=join();
      assert.equal(link.curved,side==="East" || side==="West");
      assert.ok(link.doc.objects.length<=2048);
      assert.ok(link.crossing>0);
      assert.ok(link.length<(link.curved?1000:350));
      assert.equal(parseLayoutText(layoutJSON(link.doc)).objects.length,link.doc.objects.length);
      for(let i=1;i<link.path.length;i++){
        const a=link.path[i-1],b=link.path[i];
        assert.ok(Math.abs(b[1]-a[1])<=.1*Math.hypot(a[0]-b[0],a[2]-b[2]));
      }
      assert.deepEqual(link.doc.objects.slice(0,base.objects.length),base.objects);
      assert.deepEqual(link.doc.spawns,base.spawns);
    }
  }
});

function gap(obstacle) {
  const a=landscapeRoad([[-140,5,0],[-100,5,0]],"a",()=>"A");
  const b=landscapeRoad([[100,5,0],[140,5,0]],"b",()=>"B");
  return parseLayout({...emptyLayout("coastal_district"),objects:[...a,...b,obstacle],spawns:[],
    groups:[a,b].map((r,i)=>({kind:"district",id:i?"east":"west",name:i?"East":"West",parentId:null,objectIds:r.map(o=>o.id)}))});
}

test("an existing hill or pond gets a smooth bypass with continuous rails, leaving both districts intact",()=>{
  for(const piece of ["mountain-segment-standard","excavated-water"]) {
    const hill=piece.startsWith("mountain");
    const base=gap(colliderBox("obstacle",piece,[0,0,0],[50,hill?36:.1,60],"#888888",0,hill));
    const before=structuredClone(base);
    const link=linkDistricts(base,"west","east");
    assert.deepEqual(base,before);
    assert.deepEqual(link.doc.objects.slice(0,base.objects.length),before.objects);
    assert.ok(link.curved && link.length>200 && link.crossing===0);
    assert.deepEqual(linkDistricts(base,"west","east").path,link.path);
    for(const [x,,z] of link.path) if(Math.abs(x)<30) assert.ok(Math.abs(z)>34.5);
    for(const side of [-1,1]) {
      let last;
      for(let i=2;i<link.path.length-1;i++) {
        const panels=link.doc.objects.filter(o=>o.id.startsWith("link-1-rail-"+i+"-"+side+"-"));
        assert.ok(panels.length);
        for(const rail of panels){
          const [x,,z]=rail.position,angle=rail.yaw*Math.PI/180;
          const dx=Math.cos(angle)*rail.size[0]/2,dz=-Math.sin(angle)*rail.size[0]/2;
          if(last) assert.ok(Math.hypot(x-dx-last[0],z-dz-last[1])<.001);
          last=[x+dx,z+dz];
        }
      }
    }
  }
});

test("bridge a clear canal, reject submerged spans, a locked ridge and unplanned road crossings",()=>{
  const canal=colliderBox("channel","excavated-water",[0,0,0],[9,.1,400],"#888888",0,false);
  const link=linkDistricts(gap(canal),"west","east");
  assert.ok(!link.curved && link.crossing>0);
  assert.equal(link.length,200);
  assert.ok(!link.doc.objects.some(o=>o.piece==="bridge-pier"));
  const high={...canal,position:[0,4,0]};
  assert.throws(()=>linkDistricts(gap(high),"west","east"),/No clear/);
  const ridge=colliderBox("wall","mountain-segment-standard",[0,0,0],[30,20,500]);
  ridge.locked=true;
  assert.throws(()=>linkDistricts(gap(ridge),"west","east"),/No clear/);
  const narrow={...high,size:[.5,.1,5],yaw:45,position:[1,4,4]};
  assert.equal(waterCheck([canal,narrow])([-7,5,0],[7,5,0]),Infinity);
  assert.ok(crossesRoad(link.path,[[[10,5,-80],[10,5,80]]]));
});

const sample=["v 0 0 -700","v 100 80 -700","v 50 110 -700",
  ...["A","B","C"].flatMap(style=>["g Entrance"+style,"f 1 2 3","g Straight"+style,"f 1 2 3"])].join("\n");

test("wide ridges get an undoable cut or covered road with a portable lane surface",()=>{
  for(const height of [8,20]) {
    const base=gap(colliderBox("wall","mountain-segment-standard",[0,0,0],[30,height,500]));
    const initial=structuredClone(base),link=linkDistricts(base,"west","east");
    assert.deepEqual(base,initial);
    assert.equal(link.excavation.kind,height===20?"Tunnel":"Hillside cut");
    assert.equal(link.excavation.count,1);
    assert.notDeepEqual(link.doc.objects.find(o=>o.id==="wall").parts,initial.objects.at(-1).parts);
    const saved=parseLayoutText(layoutJSON(link.doc));
    const roofs=saved.objects.filter(o=>o.piece==="excavated-tunnel-roof");
    assert.equal(roofs.length>0,height===20);
    const result=fitTunnel(readTunnel(sample),saved.objects);
    assert.equal(result.ends.length,roofs.length);
    assert.equal(result.hidden.size,3*roofs.length);
    assert.ok(result.geometry.attributes.position.array.every(Number.isFinite));
  }
});

test("a water channel through a wide ridge prevents automatic excavation",()=>{
  const base=gap(colliderBox("wall","mountain-segment-standard",[0,0,0],[30,20,500]));
  base.objects.push(colliderBox("water","excavated-water",[0,0,0],[12,.1,500],"#888888",0,false));
  assert.throws(()=>linkDistricts(base,"west","east"),/No clear/);
});

test("private styles fit graded highway turns and fall back on edited walls",()=>{
  assert.throws(()=>readTunnel("garbage"),/Choose/);
  assert.throws(()=>readTunnel(sample.replace("v 0","v NaN")),/Invalid/);
  const points=presetPath(48,50,[0,0,0],0,4);
  const {doc}=excavateRoute(emptyLayout("test"),{points,kind:"tunnel",width:9,height:7,depth:6,shoulder:1.5,resolution:2,rails:true,waterfall:false});
  for(const road of doc.objects.filter(o=>o.piece==="excavated-road")) {
    const slab=structuredClone(road.parts[0]);
    paintHighway(road,9);
    assert.deepEqual(road.parts[0],slab);
    assert.equal(road.parts.length,5);
    // The shorter center stripes must keep the deck's slope through the bend.
    for (const stripe of road.parts.slice(1)) {
      assert.equal(stripe.solid, false);
      assert.equal(stripe.rise, slab.rise * stripe.size[0]);
    }
    assert.ok(road.parts[2].size[0] < slab.size[0]);
  }
  const saved=parseLayoutText(layoutJSON(doc));
  for(const style of ["A","B","C"]) {
    const kit=readTunnel(sample,style);
    const m=fitTunnel(kit,saved.objects);
    assert.equal(m.ends.length,12);
    assert.equal(m.geometry.attributes.uv.count,m.geometry.attributes.position.count);
    assert.ok(m.geometry.attributes.uv.array.every(Number.isFinite));
    assert.equal(fitTunnel(kit,saved.objects,m.ends[0].id).ends.length,11);
    assert.equal(fitTunnel(kit,harborLoop().objects).ends.length,4);
  }
  saved.objects.find(o=>o.id.endsWith("-wall-left")).position[1]++;
  assert.equal(fitTunnel(readTunnel(sample),saved.objects).ends.length,11);
});
