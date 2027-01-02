import assert from "node:assert/strict";
import test from "node:test";
import { Group, Matrix4, MeshStandardMaterial, PlaneGeometry } from "three";
import data from "../../avenlab-server/src/world/strandFurniture.json" with {type:"json"};
import rainbow from "../../avenlab-server/src/world/rainbowFixtures.json" with {type:"json"};
import openings from "../../avenlab-server/src/world/ibPalmOpenings.json" with {type:"json"};
import palm from "../../avenlab-server/src/world/palmRainbow.json" with {type:"json"};
import { coastalSites, installedApproach, strandBatches } from "../src/world/strandFixtures.ts";
import { bayStreetFurniture } from "../src/world/bayStreetFurniture.ts";
import { plantPlacements } from "../src/world/palmPlacements.ts";
import { onCaysBay } from "../src/world/caysBaySurface.ts";
import { onPalmRainbow, palmRainbow } from "../src/world/palmRainbow.ts";
import { palmLampSites } from "../src/world/palmAvenue.ts";
import { roadSigns } from "../src/world/roadSigns.ts";
import { signalParts } from "../src/world/californiaSignals.ts";
import { strandSignalPlans } from "../src/world/strandSignals.ts";
import { bindPalmInstallation, ibShoreInstallations, strandFurnitureInstallations } from "../src/world/regionalSurface.ts";
import { fixtureCell, strandFootprint } from "../src/world/strandFootprint.ts";
import { strandCrossing } from "../src/world/strandAlignment.ts";

const rounded=x=>JSON.parse(JSON.stringify(x,(_,n)=>typeof n==="number"?Math.round(n*10000)/10000:n));
const positions=sites=>sites.map(([x,y,z])=>[x,y,z].join("/")).sort();
test("Complete and partially streamed Strand and island cuts have identical, single owners",t=>{
  assert.equal(fixtureCell(-.01,160),"-1:1");
  assert.equal(fixtureCell(0,160),"0:1");
  const all=[...data.lamps,...data.palms];
  assert.equal(new Set(positions(all)).size,all.length);
  assert.ok(data.palms.length>100 && data.lamps.length>100);
  for(const [x,,z] of all){
    assert.ok(strandFootprint(x,z));
    assert.ok(!onPalmRainbow(x,z) && !onCaysBay(x,z,true));
  }
  for(const [cx,cz] of [[1536,7936],[0,3200],[-1248,3904]]) {
    const slab=(x,z,w,h,layer)=>{
      const geometry=new PlaneGeometry(w,h,2,8).rotateX(-Math.PI/2).translate(x,layer===1?2:2.1,z);
      t.after(()=>geometry.dispose());
      return [{geometry,layer}];
    };
    const ground=slab(cx,cz,240,320,1), full=slab(cx,cz,17.4,320,2);
    const a=slab(cx-4.35,cz,8.7,320,2),b=slab(cx+4.35,cz,8.7,320,2);
    const c=slab(cx,cz-80,17.4,160,2),d=slab(cx,cz+80,17.4,160,2);
    const expected=positions(all.filter(([x,,z])=>Math.abs(x-cx)<235 && Math.abs(z-cz)<235));
    assert.ok(expected.length>0);
    for(const sectors of [[ground,full],[ground,a,b],[ground,b,a],[ground,c,d],
      [ground,full,full],[ground,b],[],[ground,a],[ground,full]]){
      const lights=[];
      const layers=bayStreetFurniture(cx,cz,sectors,true,lights,true);
      const sites=[...lights,...plantPlacements(layers)].filter(p=>strandFootprint(p.x,p.z));
      assert.deepEqual(positions(sites.map(({x,y,z})=>[x,y,z])),expected);
      for(const l of layers)l.geometry.dispose();
    }
  }
  assert.equal(all.filter(([x,,z])=>strandCrossing(x,z)).length,0);
});

test("A neighbouring cut can support a single palm in a cell with no tile origins",()=>{
  for(const [x,z] of [[-1115.2475,3680],[-616,3840.7391]]){
    const seam=Math.floor(z/160)*160;
    for(const eye of [seam-.05,seam,seam+.05,seam+320,seam-.05]){
      const palms=[];
      coastalSites(x,eye,122,()=>{},row=>palms.push(row));
      const roots=palms.filter(p=>p[0]===x && p[2]===z);
      assert.equal(roots.length,Math.abs(eye-z)<122?1:0);
    }
  }
});

test("The native inputs reproduce the signal builder, shared corner posts and every approach foot",t=>{
  const parts=signalParts(),src=palmRainbow(parts),live=palmRainbow(signalParts(),installedApproach);
  t.after(()=>[...src,...live].forEach(l=>l.geometry.dispose()));
  assert.deepEqual(rounded(parts),data.signals);
  assert.deepEqual(rounded(roadSigns(live).map(s=>[...s.position,s.yaw,s.width,s.height])),data.signs);
  assert.deepEqual(rounded(plantPlacements(src).filter(p=>p.kind!=="agave")),data.plants);
  assert.deepEqual(plantPlacements(live),data.plants);
  const source=palmLampSites(src),lights=palmLampSites(live);
  assert.deepEqual(rounded(source.filter(p=>!rainbow.lamps.some(([,x,,z])=>x===p.x && z===p.z))),data.lights);
  assert.equal(lights.length,source.length);
  const masts=strandSignalPlans().flatMap(s=>s.plan.masts).filter(m=>m.mount!=="existing-post");
  const bases=parts.posts.filter(p=>p[3]===.25);
  assert.equal(new Set(positions(bases)).size,masts.length);
  assert.equal(bases.length,14);
  for(const p of lights)assert.ok(!data.plants.some(q=>Math.hypot(p.x-q.x,p.z-q.z)<.15));
  assert.equal(parts.heads.length,34);
  assert.ok(parts.arms.every(p=>p[4]<0));
});

test("The four IB street mouths cut the same walk with and without Strand hardware",()=>{
  for(const installed of [false,true]) {
    let anchors;
    for(const shore of [false,true]) {
      const layers=installed ? palmRainbow(signalParts(),installedApproach,shore) : palmRainbow(undefined,undefined,shore);
      try {
        const deck=palm.deck.slice(0,palm.asphaltStart);
        const walk=shore ? deck.filter((_,i)=>!openings.remove.includes(i)).concat(openings.walk) : deck;
        const vertices=layers.find(l=>l.layer===7).geometry.getAttribute("position").array;
        assert.deepEqual(vertices.subarray(0,9*walk.length),new Float32Array(walk.flat(2)));
        const sites=palmLampSites(layers);
        assert.equal(sites.length,data.lights.length+rainbow.lamps.length);
        if(shore)assert.deepEqual(sites,anchors);
        else anchors=sites;
      } finally {
        layers.forEach(l=>l.geometry.dispose());
      }
    }
  }
});

test("Instanced signals keep phase and bridge owners survive reversal, eviction and reload",t=>{
  const root=new Group(),materials=Array.from({length:35},()=>new MeshStandardMaterial());
  const gpu=strandBatches(root,materials);
  t.after(()=>{gpu.dispose();materials.forEach(m=>m.dispose());});
  gpu.approach(true);
  const names=root.children.map(m=>m.uuid);
  gpu.approach(true);
  assert.deepEqual(root.children.map(m=>m.uuid),names);
  const count=prefix=>root.children.filter(m=>m.name.includes(prefix)).reduce((a,m)=>a+m.count,0);
  assert.equal(count("post/"),data.signals.posts.length);
  assert.equal(count("arm/"),data.signals.arms.length);
  assert.equal(count("visor/"),3*data.signals.heads.length);
  const colors=()=>root.children.filter(m=>m.instanceColor).flatMap(m=>[...m.instanceColor.array]);
  gpu.tick(0);
  const initial=colors();
  gpu.tick(44);
  assert.notDeepEqual(colors(),initial);
  gpu.tick(80);
  assert.deepEqual(colors(),initial);
  gpu.approach(false);
  assert.equal(root.children.length,0);
  const matrices=()=>{
    const ids=new Set(),matrix=new Matrix4();
    for(const mesh of root.children){
      assert.ok(mesh.isInstancedMesh);
      for(let i=0;i<mesh.count;i++){
        mesh.getMatrixAt(i,matrix);
        assert.ok(matrix.elements.every(Number.isFinite));
        const id=matrix.elements.join("/");
        assert.ok(!ids.has(id));
        ids.add(id);
      }
    }
    return [...ids].sort();
  };
  gpu.update(800,2800);
  const first=matrices();
  assert.ok(first.length>100);
  for(const x of [959,961,959,800]){gpu.update(x,2800);matrices();}
  gpu.update(4200,14580);
  assert.equal(root.children.length,0);
  gpu.update(800,2800);
  assert.deepEqual(matrices(),first);
  gpu.dispose();
  assert.equal(root.children.length,0);
});

test("Only a compatible native installation enables the shared fixture pass",()=>{
  const manifest={map_revision:"60cf963c1bfc50b45c19c9d8dadf60392f7368ac81520fa9ee47d3c4ea159f87",
    manifest_sha256:"d9d4cc503932af299a2be07db0b65a7da645462234b87f99931b7e263dda543f",
    collision_sha256:"3120008244452b3ae9a5c2d899f2563d4e42435ff78ba9e3e4a63b926ee2e14c"};
  const native={...manifest,source:"regional_mixed",exit_5a:true,halted:false,palm_crossing:1,
    palm_avenue:2,palm_north:1,palm_streets:1,palm_west:1,palm_rainbow:1,cays_bay_repair:2,strand_furniture:1};
  const active=bindPalmInstallation(manifest,{native});
  assert.ok(strandFurnitureInstallations.has(active));
  const both={...native,street_ground:1,ib_ground:1,ib_eighth:1,ib_shore_roads:1};
  const joint=bindPalmInstallation(active,{native:both});
  assert.ok(ibShoreInstallations.has(joint) && strandFurnitureInstallations.has(joint));
  assert.equal(bindPalmInstallation(joint,{native:both}),joint);
  for(const [field,shore,fixtures] of [["ib_shore_roads",false,true],["ib_eighth",false,true],
    ["strand_furniture",true,false],["palm_rainbow",true,false],["palm_west",false,false]]) {
    const downgraded=bindPalmInstallation(joint,{native:{...both,[field]:0}});
    assert.equal(ibShoreInstallations.has(downgraded),shore,field);
    assert.equal(strandFurnitureInstallations.has(downgraded),fixtures,field);
  }
  for(const invalid of [{halted:true},{strand_furniture:undefined},{palm_rainbow:0},{cays_bay_repair:1},{collision_sha256:""}])
    assert.ok(!strandFurnitureInstallations.has(bindPalmInstallation(active,{native:{...native,...invalid}})));
});
