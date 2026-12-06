import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {threeCityBuildings} from "../src/worldBuilder/generation/threeCityBuildings.ts";

const read = path => JSON.parse(readFileSync(new URL(path,import.meta.url)));
const catalog = read("../../avenlab-server/src/assets/models/tricity-buildings.json").assets;
const installed = read("../../avenlab-server/src/assets/blocks/american_three_cities_colliders.json").authored_layout;

test("each building design has a use and parking plan; industrial fixtures are excluded",()=>{
  const sample = installed.objects.find(object=>object.model?.asset==="tricities-bookstore");
  const objects = catalog.map(asset=>({...sample,id:"sample-"+asset.id,name:asset.label,
    model:{...sample.model,asset:asset.id}}));
  const result = threeCityBuildings({...installed,objects,groups:[]});
  assert.deepEqual(result.map(row=>row.object.model.asset).sort(), catalog.filter(a=>a.category==="buildings").map(a=>a.id).sort());
  for (const row of result) {
    assert.ok(row.role && row.name.trim() && row.parking.length && row.parking.every(p=>p.trim()));
  }
  const buildings = threeCityBuildings(installed);
  assert.equal(buildings.filter(row=>row.kind==="building").length,779);
  assert.equal(buildings.filter(row=>row.kind==="facility").length,16);
  assert.equal(new Set(buildings.map(row=>row.address)).size,buildings.length);
  assert.equal(new Set(buildings.map(row=>row.name)).size,buildings.length);
  assert.equal(installed.objects.filter(o=>o.model?.asset.startsWith("tricities-industrial-prop-")).length,27);
  assert.ok(buildings.every(row=>row.address && row.blockId));
});

test("old raw template names upgrade and custom names, placement identity and ownership survive directory rebuilds",()=>{
  const target = installed.objects.find(o=>o.model?.asset==="tricities-bookstore" && o.id.startsWith("building-"));
  const address=target.id.slice("building-".length);
  const original = {...target,name:"Bookstore · "+address};
  const bank = installed.objects.find(o=>o.id==="downtown-block-0-1-b-0-1-building-3");
  const rows = objects=>threeCityBuildings({...installed,objects});
  const [shop] = rows([original]);
  assert.equal(shop.role,"Bookshop");
  assert.notEqual(shop.name,original.name);
  assert.equal(shop.id,original.id);
  assert.equal(shop.address,address);
  const renamed = {...original,name:"Mara’s Books",position:[1,0,1]};
  const [first,second] = rows([bank,renamed]);
  assert.equal(first.role,"Bank");
  assert.equal(second.name,renamed.name);
  assert.equal(second.blockId,shop.blockId);
  assert.deepEqual(rows([renamed,bank]).map(b=>b.id),[second.id,first.id]);
  assert.equal(rows([{...original,name:shop.name}])[0].name,shop.name);
  assert.equal(rows([{...original,id:bank.id}])[0].role,"Bookshop");
  assert.equal(rows([{...bank,id:"another-office"}])[0].role,"Offices");
  assert.match(threeCityBuildings(installed).find(b=>b.id==="building-C2-B2-01").name,/West Ridge Library/);
});

test("the installed city distinguishes assigned housing, hotels, public offices and real food premises",()=>{
  const rows=threeCityBuildings(installed);
  const homes=rows.filter(b=>b.residential);
  assert.equal(homes.length,54);
  assert.equal(homes.filter(b=>b.useSource==="catalog").length,38);
  assert.equal(homes.filter(b=>b.useSource==="assigned").length,16);
  assert.ok(homes.every(b=>b.district==="West Ridge" && b.playerProperty && b.parking.includes("Underground resident parking")));
  assert.ok(rows.filter(b=>b.role==="Hotel").every(b=>!b.playerProperty && !b.residential && b.parking.includes("Overnight guest parking")));
  const playerBusinesses=rows.filter(b=>b.playerProperty && !b.residential);
  assert.deepEqual(playerBusinesses.map(b=>b.id).sort(),["building-C2-B2-05","building-C3-C2-05"]);
  assert.ok(playerBusinesses.every(b=>b.parking.includes("Underground player parking")));
  const banks=rows.filter(b=>b.role==="Bank"),courts=rows.filter(b=>["Court offices","Courthouse"].includes(b.role));
  assert.equal(banks.length,3);
  assert.equal(courts.length,2);
  assert.equal(new Set(banks.map(b=>b.district)).size,3);
  assert.ok([...banks,...courts].every(b=>b.parking.includes("Secure service access")));
  assert.equal(rows.filter(b=>b.role==="Restaurant").length,39);
  assert.ok(rows.filter(b=>b.role==="Restaurant").every(b=>b.parking.includes("Pickup and delivery loading")));
});

test("named shopping, public service and industrial premises survive alongside individual tenants",()=>{
  const rows=threeCityBuildings(installed), byId=new Map(rows.map(row=>[row.id,row]));
  const premises = [
    ["building-C2-C2-03","West Ridge Precinct","Police station"],
    ["building-C3-B2-06","Eastbank Port Police","Police station"],
    ["galleria-court-hall","North Market Galleria","Shopping center"],
    ["galleria-clothing","North Market Outfitters","Apparel shop"],
    ["arcade-court-hall","West Arcade Hall","Shopping center"],
    ["arcade-clothing","Arcade Apparel","Apparel shop"],
    ["public-gas-garage","Quality Fuels","Gas station"],
    ["repair-shop-garage","Foundry Auto Repair","Auto repair shop"],
    ["custom-shop-garage","Eastbank Performance","Performance garage"],
    ["freight-warehouse","Freight Street Distribution","Distribution warehouse"],
    ["taxi-fleet-fixture-1","Eastbank Cab Dispatch","Cab dispatch office"],
    ["bus-fleet-fixture-5","Eastbank Bus Depot","Bus depot office"],
    ["scene-refinery-1-1","Foundry Refinery","Oil refinery"],
  ];
  for (const [id,name,role] of premises) {
    const row=byId.get(id);
    assert.equal(row.name,name);
    assert.equal(row.role,role);
    assert.equal(row.useSource,"authored");
  }
  assert.equal(byId.get("galleria-food-hall").venue,"North Market Galleria");
  assert.equal(byId.get("arcade-clothing").venue,"West Arcade Hall");
  assert.equal(byId.get("building-C2-C2-03").parkingGroupId,"orchard-court");
  assert.equal(byId.get("galleria-clothing").parkingGroupId,byId.get("galleria-court-hall").parkingGroupId);
  assert.equal(byId.get("p1-floor").kind,"facility");
  assert.equal(byId.get("resident-magnolia-aisle").object.name,"Magnolia Street P1 · parking floor");
  assert.equal(byId.get("resident-ash-aisle").name,"Ash Street P1");
  assert.equal(rows.filter(b=>b.role==="Surface parking court").length,8);
  assert.equal(rows.filter(b=>b.role==="Grocer").length,24);
  assert.equal(rows.filter(b=>b.role==="Homewares shop").length,4);
  for (const row of rows.filter(b=>b.parkingGroupId)) {
    assert.ok(installed.groups.some(g=>g.id===row.parkingGroupId));
  }
});
