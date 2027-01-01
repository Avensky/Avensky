import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import plan from "../../avenlab-server/src/world/palmStation.json" with {type:"json"};
import seats from "../../avenlab-server/src/world/palmBenches.json" with {type:"json"};
import { catalogBenchSeats } from "../src/worldBuilder/props/parkBench.ts";
import { elevation } from "../src/world/palmNorthGarden.ts";
import { buildTrolleyStop, palmAvenuePreset } from "../src/worldBuilder/roads/trolleyStop.ts";

const rounded=value=>JSON.parse(JSON.stringify(value,(_,v)=>typeof v==="number"?Math.round(v*10000)/10000:v));

test("Palm Avenue v1 recovers the installed platforms and parking without duplicating the Palm junctions",()=>{
  const stop=buildTrolleyStop();
  assert.deepEqual(stop.recipe,palmAvenuePreset);
  assert.equal(stop.recipe.preset,"palm-avenue-v1");
  assert.ok(!("junctions" in stop));
  const {rail,lot}=plan;
  for(const [index,[l,r,n,s,y]] of [rail.platform,rail.opposite].entries())
    assert.deepEqual(rounded(stop.platforms[index]),[[l,y,n],[l,y,s],[r,y,s],[r,y,n]]);
  for(const key of ["rows","edge","arc","beds","pavilions","cars","vacant"])
    assert.deepEqual(rounded(stop.lot[key]),lot[key]);
  assert.deepEqual(stop.lot.links.map(([a])=>a[2]),lot.links);
  assert.equal(stop.lot.spine[0][0],lot.spine);
  assert.equal(stop.tracks[0][0][2],rail.north);
  assert.equal(stop.access[0][0],plan.junctions[1].x);
  assert.deepEqual(stop.benches,seats);
  assert.equal(stop.lot.cars.length,201);
  assert.equal(stop.lot.vacant.length,29);
});

test("All variants keep a flush crossing, sloped boarding ramps and supported waiting areas",()=>{
  for(const parking of ["full","compact","none"]) {
    const {walks,tracks,lot,access,deck}=buildTrolleyStop({parking,origin:[0,0,0]});
    assert.equal(tracks.length,2);
    for(let x=-6;x<=6;x+=.25) assert.equal(elevation(walks,x,-13),0);
    for(const x of [-6,6]) {
      let last=0;
      for(let v=13;v<=115;v+=.25) {
        const h=elevation(walks,x,-v);
        assert.ok(Math.abs(h-last)<.012);
        if(v>=24) assert.equal(h,.4);
        last=h;
      }
    }
    if(parking==="none") {
      assert.equal(lot,null);
      assert.equal(access,null);
      assert.equal(deck.length,0);
      continue;
    }
    assert.equal(lot.pavilions.length,parking==="full"?3:2);
    for(const {x,y,z} of lot.pavilions) assert.equal(elevation(walks,x,z),y);
    for(const [x,y,z] of access) assert.equal(elevation(deck,x,z),y);
  }
});

test("Both footprints rotate with occupied and free bays, planting, access, walkways and earthwork",()=>{
  const origin=[-47.76,5,33.1],yaw=.65;
  for(const [parking,count] of [["compact",113],["full",230]]) {
    const input={name:"  Cypress  ",origin,yaw,parking,occupancy:.7,seed:1};
    const stop=buildTrolleyStop(input),{lot,deck,walks}=stop;
    assert.equal(stop.recipe.name,"Cypress");
    assert.equal(input.name,"  Cypress  ");
    assert.deepEqual(buildTrolleyStop(JSON.parse(JSON.stringify(stop.recipe))),stop);
    assert.equal(lot.cars.length,Math.round(count*.7));
    assert.equal(lot.cars.length+lot.vacant.length,count);
    for(const p of [...lot.cars,...lot.vacant]) {
      const c=Math.cos(p.yaw),s=Math.sin(p.yaw);
      for(const w of [-1.09,1.09]) for(const d of [-2.42,2.42]) {
        const x=p.x+w*c+d*s,z=p.z-w*s+d*c;
        assert.equal(elevation(deck,x,z),origin[1]);
        assert.equal(elevation(walks,x,z),-Infinity);
      }
    }
    for(const {x,y,z} of lot.beds) assert.ok(elevation(walks,x,z)>=y);
    for(const [a,b,c] of [...deck,...walks,...stop.soil,...stop.cut,...stop.bank])
      assert.ok((b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2])>.0001);
    for(const [x,y,z] of stop.access) assert.equal(elevation(deck,x,z),y);
    assert.equal(buildTrolleyStop({...input,occupancy:0}).lot.vacant.length,count);
    assert.equal(buildTrolleyStop({...input,occupancy:1}).lot.cars.length,count);
  }
});

test("Catalog bench seats stay on the walks and keep stable IDs within one site",()=>{
  const origin=[25,4,-8],yaw=.7;
  const installed=new Set(seats.map(s=>s.id));
  for(const [parking,count] of [["full",98],["compact",86],["none",48]]) {
    const {benches,props,walks}=buildTrolleyStop({origin,yaw,parking});
    const ids=benches.map(b=>b.id);
    assert.equal(benches.length,count);
    assert.equal(new Set(ids).size,count);
    assert.ok(ids.every(id=>!installed.has(id)));
    assert.deepEqual(buildTrolleyStop({origin,yaw,parking,name:"South",seed:0}).benches,benches);
    for(const {feet:[x,y,z]} of benches) assert.ok(Math.abs(elevation(walks,x,z)-y)<.001);
    assert.equal(props.length,parking==="none"?0:6);
    const catalog=props.flatMap(catalogBenchSeats);
    assert.equal(catalog.length,parking==="none"?0:14);
    for(const seat of catalog) assert.deepEqual(benches.find(b=>b.id===seat.id),seat);
  }
});

test("Reject invalid or unknown recipe fields before generating surfaces",()=>{
  for(const recipe of [null,[],{preset:"other"},{occupncy:1},{occupancy:1.01},{occupancy:NaN},
    {occupancy:"1"},{seed:-1},{seed:1.5,parking:"none"},{origin:[10,20]},{origin:[1,2,null]},
    {yaw:Infinity},{parking:"small"},{name:" "}])
    assert.throws(()=>buildTrolleyStop(recipe));
});

test("The offline trolley tool emits the same portable block as the editor",t=>{
  const dir=mkdtempSync(join(tmpdir(),"trolley-stop-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const recipe={name:"Wharf",origin:[20,4,7],parking:"compact",yaw:Math.PI/2,occupancy:.65};
  const file=join(dir,"wharf.json");
  writeFileSync(file,JSON.stringify(recipe));
  const script=fileURLToPath(new URL("../build-palm-blocks.mjs",import.meta.url));
  const result=execFileSync(process.execPath,[script,"--trolley",file],{encoding:"utf8",cwd:dir});
  assert.deepEqual(JSON.parse(result),JSON.parse(JSON.stringify(buildTrolleyStop(recipe))));
});
