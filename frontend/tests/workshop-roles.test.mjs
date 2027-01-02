import assert from "node:assert/strict";
import test from "node:test";
import { vehicleAudioProfile } from "../src/audio/audioProfiles.ts";
import { vehicleDirectory } from "../src/game/alpha/vehicleDirectory.ts";
import { garageCatalog } from "../src/game/heroes/garageAccess.ts";
import { workshopResults } from "../src/game/heroes/workshopGroups.ts";
import { normalizedRoad, stagingTestVehicles, workshopTrucks } from "../src/vehicles/stagingTestVehicles.ts";

const hd = "review-sierra-2500-hd-double-cab", trd = "review-tacoma-trd-pro-2024";
const camry = "review-camry-xv70-hybrid", suv = "review-fortuner-sigma4";
const sprint = "review-tacoma-baja-sprint", rescue = "review-strand-rescue-08";
const heroes = ["sierra", "enforcer", "interceptor", "tank", "fortuner", "brz"].map(vehicle =>
  ({vehicle,id:vehicle === "fortuner" ? "mechanic" : vehicle,name:vehicle,role:"support"}));
const fleet = [...normalizedRoad,...workshopTrucks,...stagingTestVehicles];
const directory = vehicleDirectory(heroes, fleet, new Set(fleet.map(v=>v.id)));
function browse(category, overrides={}, active=null, entries=directory, favorites=[]) {
  return workshopResults(entries,category,{query:"",mode:"Class",group:"",access:"",anchor:0,...overrides},active,favorites);
}
const ids = (...args) => browse(...args).results.map(v=>v.id);

test("Lightbody is one civilian chassis across Road and Utility, with no Law entry",()=>{
  const id="review-lightbody-85";
  for(const tab of ["all","cars","trucks"]){
    assert.deepEqual(ids(tab,{query:"Lightbody"}),[id]);
    assert.deepEqual(ids(tab,{query:"Lightbody"},null,garageCatalog(directory,["brz"])),[]);
    assert.deepEqual(ids(tab,{query:"Lightbody"},null,garageCatalog(directory,[id])),[id]);
  }
  assert.deepEqual(ids("law",{query:"Lightbody"}),[]);
});

test("both EMS vans are independent rescue builds and leave the Silverado trial intact", async () => {
  const { roadStance } = await import("../src/net/suspensionKits.ts");
  for(const [id,query,engine,mm] of [["review-vito-ambulance","Vito","diesel",10],["review-shvan-92","Shvan","v8",5]]) {
    assert.deepEqual(ids("trucks",{group:"Service",query}),[id]);
    assert.deepEqual(ids("trucks",{mode:"Collection",group:"Emergency response",query}),[id]);
    assert.ok(!ids("law",{query}).includes(id));
    assert.equal(vehicleAudioProfile(id).family, engine);
    for(const n of [-2,-1,0,1,2]) assert.equal(roadStance(n,id).front,n * (n < 0 ? mm : 10));
  }
  assert.deepEqual(ids("trucks",{group:"Service",query:"ambulance"}).sort(),
    ["review-shvan-92","review-vito-ambulance","stage-silverado-ambulance"]);
});

test("the S730 road tractor stays in Freight and uses a heavy diesel",()=>{
  const id="review-s730-2016";
  assert.deepEqual(ids("trucks",{group:"Freight",query:"Scania S730"}),[id]);
  assert.deepEqual(ids("trucks",{mode:"Make",group:"Scania"}),[id]);
  assert.deepEqual(ids("trucks",{mode:"Collection",group:"Heavy haulers",query:"S730"}),[id]);
  assert.ok(!ids("law",{query:"S730"}).includes(id));
  assert.equal(vehicleAudioProfile(id).family,"diesel");
});

test("Sentinel 44 and SWAT lead to one owned utility chassis with road diesel audio",()=>{
  const id="review-tactical-44";
  for(const [section,group] of [["trucks","Service"], ["law","Patrol"], ["all",""]]){
    for(const query of ["SWAT","Sentinel 44","Tactical Transport"]){
      assert.deepEqual(ids(section,{group,query}),[id]);
      assert.deepEqual(ids(section,{group,query},null,garageCatalog(directory,[id])),[id]);
      assert.deepEqual(ids(section,{group,query},null,garageCatalog(directory,["review-valley-32"])),[]);
    }
  }
  assert.ok(!ids("law",{group:"Military"}).includes(id));
  const profile=vehicleAudioProfile(id);
  assert.equal(profile.family,"diesel");
  assert.equal(profile.tracks,false);
  assert.equal(profile.marine,false);
});

test("Law shows eligible patrol builds and military vehicles and keeps civilian donors on Road",()=>{
  const patrol = ids("law",{group:"Patrol"});
  const donors=["review-tacoma-single-cab","review-cars3-ford-f-150-raptor","review-f450-platinum","review-cars3-2021-ram-1500-trx","review-colorado-z71","review-silverado-centennial","review-f150-raptor-crew","review-valley-32","review-tactical-44"];
  const families=donors.filter(id=>id!=="review-f150-raptor-crew");
  assert.deepEqual(new Set(patrol),new Set(["enforcer","interceptor","stage-nissan-gt-r-black-edition",camry,suv,...families]));
  for (const section of ["law","cars","trucks"]) {
    const eligible = section==="cars" ? families.filter(id=>id!=="review-tactical-44") : families;
    assert.deepEqual(new Set(ids(section,{query:"Border Patrol"})),new Set(eligible));
  }
  for (const [index,query] of ["Pacific 14","Dune 26","Sierra 45","Mesa 38","Canyon 71","Summit 18","Ridge 62","Valley 32","Sentinel 44"].entries()) {
    assert.deepEqual(ids("law",{query}),[donors[index]]);
    assert.deepEqual(ids("law",{},null,garageCatalog(directory,[donors[index]])),[donors[index]]);
  }
  assert.deepEqual(ids("law",{},null,vehicleDirectory([],fleet.filter(row=>donors.includes(row.id)))),[]);
  const military=ids("law",{group:"Military"});
  for(const id of ["tank","stage-ah-64","stage-f-16","stage-uss-nimitz"])assert.ok(military.includes(id));
  assert.ok(!ids("law").includes("stage-rescue-helicopter"));
  assert.ok(!ids("law").includes(rescue));
  assert.ok(ids("cars").includes(camry));
  assert.ok(ids("cars").includes("mechanic"));
  assert.ok(!ids("cars").includes("interceptor"));
  assert.deepEqual(new Set(ids("law",{query:"Police SUV"})),new Set([suv,"review-valley-32"]));
  assert.deepEqual(ids("law",{},null,vehicleDirectory([],fleet.filter(row=>[camry,suv].includes(row.id)))),[]);
  assert.deepEqual(ids("law",{},null,garageCatalog(directory,["fortuner","brz"])),[]);
  assert.deepEqual(ids("law",{},null,garageCatalog(directory,[camry])),[camry]);
});

test("the Raptor family follows the active, owned and searched cab in every section",()=>{
  const single="review-cars3-ford-f-150-raptor", crew="review-f150-raptor-crew";
  for (const section of ["law","cars","trucks","all"]) {
    const search={query:"F-150 Raptor"};
    assert.deepEqual(ids(section,search),[single]);
    for(const [cab,sibling,term] of [[single,crew,"Dune 26"],[crew,single,"Ridge 62"]]){
      assert.deepEqual(ids(section,search,cab),[cab]);
      assert.deepEqual(ids(section,{query:term},sibling),[cab]);
      assert.deepEqual(ids(section,search,sibling,garageCatalog(directory,[cab])),[cab]);
      assert.deepEqual(ids(section,{...search,favoritesOnly:true},sibling,directory,[cab]),[cab]);
      assert.deepEqual(ids(section,{query:term},null,garageCatalog(directory,[sibling])),[]);
    }
  }
  assert.deepEqual(ids("cars",{query:"Canyon Copper"},crew),[single]);
  assert.deepEqual(ids("cars",{query:"Raptor four door"},single),[crew]);
});

test("police hardware searches lead to the installed Raptor Crew Cab under its own title",()=>{
  const crew="review-f150-raptor-crew";
  for (const category of ["law","cars","trucks","all"]) {
    for (const query of ["Police Raptor","Police equipment","Push bar","Police livery","Raptor Unit 62"])
      assert.deepEqual(ids(category,{query}),[crew]);
    assert.deepEqual(new Set(ids(category,{query:"Police lightbar"})),new Set([crew,"review-valley-32"]));
    assert.deepEqual(ids(category,{query:"Police Raptor"},null,vehicleDirectory([],fleet)),[]);
    assert.deepEqual(ids(category,{query:"Police Raptor"},null,garageCatalog(directory,["review-cars3-ford-f-150-raptor"])),[]);
  }
});

test("pickup families preserve role, active model, title, search and favorites",()=>{
  const sierra={query:"sierra"};
  assert.deepEqual(ids("all",sierra),["sierra"]);
  assert.deepEqual(ids("all",sierra,hd),[hd]);
  assert.deepEqual(ids("cars",sierra,hd),["sierra"]);
  assert.deepEqual(ids("trucks",sierra,"sierra"),[hd]);
  assert.deepEqual(ids("all",{query:"2500 HD"}),[hd]);
  assert.deepEqual(ids("all",sierra,"sierra",garageCatalog(directory,[hd])),[hd]);
  const favorites = {...sierra,favoritesOnly:true};
  assert.deepEqual(ids("all",favorites,null,directory,["sierra",hd]),["sierra"]);
  assert.deepEqual(ids("all",favorites,hd,directory,["sierra",hd]),[hd]);
  assert.deepEqual(ids("trucks",favorites,"sierra",directory,["sierra",hd]),[hd]);
  assert.deepEqual(ids("all",favorites,hd,directory,["sierra"]),["sierra"]);
  assert.deepEqual(ids("trucks",{query:"Tacoma"},rescue),[rescue]);
  assert.deepEqual(ids("all",{query:"Baja Sprint"}),[sprint]);
  const cab="review-tacoma-single-cab", baja="review-tacoma-baja";
  assert.deepEqual(ids("all",{query:"Tacoma"}),[cab]);
  assert.deepEqual(ids("cars",{query:"Tacoma"}),[cab]);
  for (const exact of [cab, trd, sprint, baja]) {
    assert.deepEqual(ids("cars",{query:"Tacoma"},exact),[exact]);
    assert.deepEqual(ids("cars",{favoritesOnly:true},null,directory,[exact]),[exact]);
    assert.deepEqual(ids("cars",{query:"Tacoma"},cab,garageCatalog(directory,[exact])),[exact]);
  }
  assert.deepEqual(ids("cars",{query:"Baja No. 27"}),[baja]);
  assert.ok(ids("trucks",{query:"parcel delivery"}).includes(cab));
  const {results,groups}=browse("trucks",{group:"Work pickups"});
  assert.equal(results.length,8);
  assert.ok(results.some(x=>x.id==="review-cars3-ford-f-150-raptor"));
  assert.equal(groups.find(g=>g.value==="Work pickups").count,8);
});

test("utility jobs find the registered chassis",()=>{
  for(const [query,id] of [["electrical truck","stage-heavy-truck-03"],["loading elevator","stage-medium-truck"],
    ["liftgate","stage-medium-truck"],["waste collection","stage-garbage-truck"],["work van","stage-van"],
    ["work van","review-sprinter-2006"]])assert.ok(ids("trucks",{query}).includes(id),query);
});

test("trade and equipment searches find existing hosts in Utility and All",()=>{
  for(const [host,queries] of [
    ["stage-van",["plumber","Plumbing","Pest Control","exterminator"]],
    ["review-sprinter-2006",["Electrician","HVAC","air conditioning"]],
    ["review-cars3-ford-f-150-raptor",["Landscaping","gardener","mower"]],
  ])for(const query of queries){
    for(const section of ["trucks","all"])assert.ok(ids(section,{query}).includes(host),section+" "+query);
    const absent=directory.filter(row=>row.id!==host);
    assert.equal(ids("trucks",{query},null,absent).includes(host),false);
  }
});

test("service searches find installed hosts without granting work vehicles a patrol role",()=>{
  for(const query of ["Animal Control","Park Police","Parking Enforcement","Fire Marshal"]){
    for(const section of ["cars","law","trucks","all"])assert.deepEqual(ids(section,{query}),["review-valley-32"],query+" in "+section);
  }
  for(const id of ["review-tacoma-single-cab","stage-medium-truck","stage-van"])
    assert.ok(ids("trucks",{query:"Parcel Delivery"}).includes(id),id);
  assert.ok(!ids("law",{query:"Parcel Delivery"}).includes("stage-van"));
  for(const [query,hosts] of [["Water Service",["stage-van"]],["Public Works",["stage-heavy-truck-03","stage-van"]],
    ["Sanitation",["stage-garbage-truck"]]]){
    assert.deepEqual(ids("trucks",{query}).sort(),hosts,query);
    assert.deepEqual(ids("law",{query}),[]);
  }
});
