// Run with Node 24. The application imports this same registry, including order.
import assert from "node:assert/strict";
import {readFileSync, writeFileSync} from "node:fs";
import {kitLayers, factoryResetLabel, resetWholeCarLabel, interiorLabel, borderPatrolLabel, policeEquipmentLabel, streetKitLabel, collectionLabel, vehicleActionOrder, vehicleActions, vehicleFacets, vehicleShortcuts, vehicleTabs, vehicleZones, vehicleWorkshopModes} from "../src/game/heroes/vehicleMenuFlow.ts";

const file = new URL("../../docs/VEHICLE_MENU.md",import.meta.url);
const current = readFileSync(file,"utf8");
const unique = items => assert.equal(new Set(items.map(text=>text.toLowerCase())).size, items.length, "Duplicate menu option");
const tabs = {all:"All", cars:"Road", trucks:"Utility", law:"Law", air:"Air", sea:"Water"};
const outcomes = {
  bay:"Places or returns the display vehicle. Remains in the garage.",
  bottle:"Toggles a compatible trial loadout.",
  posture:"Toggles the bus passenger posture.",
  retry:"Retries the selected model after loading fails.",
  reset:"Resets the inspection camera.",
  garage:"Opens the garage from a review link. The garage checks ownership.",
  drive:"Requests admission to the active world for this vehicle.",
};
unique([...Object.values(kitLayers), borderPatrolLabel, policeEquipmentLabel, streetKitLabel]);
unique(vehicleTabs);
unique(vehicleZones);
unique([...Object.values(vehicleActions),...Object.values(vehicleShortcuts)]);
assert.deepEqual(Object.keys(tabs),[...vehicleTabs], "Update the header routes");
assert.deepEqual(Object.keys(outcomes),vehicleActionOrder, "Document each action and its destination");
const lines = [
  "<!-- vehicle-flow:start -->",
  "~~~mermaid",
  "flowchart TD",
  '  Garage["Garage access"] --> Tabs["' + vehicleTabs.map(id=>tabs[id]).join(' · ') + '"]',
  '  Tabs --> Results{"Matching vehicles?"}',
  '  Results -->|No| Empty["Clear filters or change category"]',
  '  Empty --> Tabs',
  '  Results -->|Yes| Cards["Vehicle cards"]',
  '  Cards -->|Favorites or page| Results',
  '  Cards --> Refine["Refine"]',
  '  Refine -->|Search or choose a picture| Results',
  '  Cards -->|Focus or tap| Preview["Static vehicle portrait"]',
  '  Preview -->|A · '+vehicleShortcuts.A+'| Studio["Available parts and builds"]',
  '  Studio --> Visual["'+vehicleWorkshopModes[0].label+'"]',
  '  Studio --> Performance["'+vehicleWorkshopModes[1].label+'"]',
  '  Visual -->|'+interiorLabel+' · BRZ| Cabin["Choose a cabin part"]',
  '  Cabin --> Colors["Preview a color or factory finish"]',
  '  Colors -->|Back with preview| Cabin',
  '  Cabin -->|Apply or discard| InteriorFinish["Current car on this device"]',
  '  Visual -->|'+factoryResetLabel+'| Reset["Review the selected car number"]',
  '  Reset -->|'+resetWholeCarLabel+'| Factory["Stock appearance, interior and running gear"]',
  '  Reset -->|Cancel| Visual',
  '  Visual -->|Body kits| Kits["Picture cards"]',
  '  Kits -->|'+kitLayers.variants+'| Builds["Choose a complete build · stay on variants"]',
  '  Builds -->|BRZ · FR-S · GT86| Coast["'+kitLayers.base+' or '+kitLayers.wide+'"]',
  '  Coast -->|Back| Builds',
  '  Kits -->|'+kitLayers.trail+' or another part| Options["Preview one set or part"]',
  '  Options -->|Back with preview| Kits',
  '  Kits -->|'+collectionLabel+'| Collection["Select or buy a copy, spend Veyrite"]',
  '  Visual -->|'+collectionLabel+' · fleet| Collection',
  '  Kits -->|'+kitLayers.presets+'| Learned["Learn a build · preview parts or the set · apply"]',
  '  Visual -->|Compatible pickup, Service SUV or Tactical Transport| Patrol["'+borderPatrolLabel+'"]',
  '  Visual -->|Tacoma or F-150 Single Cab| Street["'+streetKitLabel+'"]',
  '  Visual -->|Chevrolet crew cab or Lightbody| Trail["'+kitLayers.trail+'"]',
  '  Visual -->|Silverado Centennial| Bed["'+kitLayers.bed+'"]',
  '  Bed -->|Camper shell or open bed| PickupParts',
  '  Bed --> InspectBed["Preview glass and tailgate"]',
  '  Visual -->|Raptor Crew Cab| Police["'+policeEquipmentLabel+'"]',
  '  Street & Patrol & Trail & Police --> PickupParts["Preview kit or individual parts"]',
  '  PickupParts -->|Apply or discard| Visual',
  '  Performance --> Setup["Stock specifications and compatible upgrades"]',
  '  Studio -->|Back| Cards',
  '  Preview -->|View or eye| Hidden["Preview without interface"]',
  '  Hidden -->|View, eye or Back| Preview',
  '  Preview --> Header["Upper right · available commands"]',
  '  Header -->|'+vehicleActions.bay+'| Display["Garage display"]',
  '  Header -->|'+vehicleActions.drive+'| Check{"Saves and world admission valid?"}',
  '  Check -->|No| Preview',
  '  Check -->|Yes| World["Enter current world"]',
  "~~~", "",
  "The secondary focus cycle is **" + vehicleZones.join(" → ") + "**. It wraps and skips unavailable controls.", "",
  "| Controller | Selected vehicle |", "| --- | --- |",
  ...Object.entries(vehicleShortcuts).map(([key,label])=>"| "+key+" | "+label+" |"),
  "", "| Header | Possible Refine tiles |", "| --- | --- |",
  ...vehicleTabs.map(id=>{
    const choices = vehicleFacets(id);
    unique(choices);
    assert.ok(choices.every(name=>!Object.values(tabs).includes(name)), "The header already covers this option");
    return "| " + tabs[id] + " | " + choices.join(", ") + " |";
  }),
  "", "| Upper right | Effect |", "| --- | --- |",
  ...vehicleActionOrder.map(id=>"| " + vehicleActions[id] + " | " + outcomes[id] + " |"),
  "<!-- vehicle-flow:end -->",
].join("\n");
const block = /<!-- vehicle-flow:start -->[\s\S]*?<!-- vehicle-flow:end -->/g;
assert.equal(current.match(block)?.length,1,"Keep one flowchart in docs/VEHICLE_MENU.md");
const expected = current.replace(block,()=>lines);
if (process.argv.includes("--write")) writeFileSync(file,expected);
else assert.ok(expected===current,"Vehicle menu changed. Review the routes and run node scripts/vehicle-menu-flow.mjs --write from frontend.");
