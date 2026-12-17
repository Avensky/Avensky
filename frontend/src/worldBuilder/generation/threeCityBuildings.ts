import type { LayoutGroup, LayoutObject, WorldLayout } from "../document/layoutDocument.ts";

export type CityBuilding = {
  id: string;
  name: string;
  address: string;
  blockId: string;
  district: string;
  object: LayoutObject;
  role: string;
  kind: "building" | "facility";
  venue?: string;
  parkingGroupId?: string;
  useSource: "catalog" | "assigned" | "authored";
  residential: boolean;
  playerProperty: boolean;
  parking: readonly string[];
};

const parkingPlans = {
  home: ["Underground resident parking", "Visitor parking"],
  apartments: ["Underground resident parking", "Accessible visitor parking", "Move-in loading"],
  playerBusiness: ["Underground player parking", "Accessible customer parking", "Delivery loading"],
  shop: ["Short-stay customer parking", "Accessible customer parking", "Delivery loading"],
  office: ["Staff parking", "Accessible visitor parking"],
  bank: ["Short-stay customer parking", "Accessible visitor parking", "Staff parking", "Secure service access"],
  court: ["Public and accessible visitor parking", "Staff parking", "Secure service access"],
  food: ["Short-stay customer parking", "Accessible customer parking", "Pickup and delivery loading"],
  hotel: ["Overnight guest parking", "Accessible guest parking", "Passenger drop-off"],
  civic: ["Public and accessible visitor parking", "Staff parking", "Service access"],
  works: ["Staff parking", "Accessible visitor parking", "Fleet parking and loading"],
  industry: ["Staff parking", "Accessible visitor parking", "Freight loading"],
  police: ["Visitor and accessible parking", "Secured patrol bays", "Clear dispatch apron"],
  mall: ["Shared customer parking", "Accessible visitor parking", "Tenant delivery loading"],
  gas: ["Fueling bays", "Short-stay customer parking", "Tanker delivery access"],
  repair: ["Customer drop-off", "Service bays", "Vehicle collection parking"],
  taxi: ["Taxi standing bays", "Driver and staff parking", "Passenger pickup"],
  bus: ["Bus layover bays", "Driver and staff parking", "Accessible passenger boarding"],
  garage: ["Underground vehicle parking", "Clear ramp and aisle"],
  courtLot: ["Marked public parking", "Clear driveway and aisle"],
} as const;

type Design = { label: string; role: string; plan: keyof typeof parkingPlans; assigned?: boolean; names?: readonly string[] };

// Source labels are the installed tricity-buildings catalog labels. Only explicit
// keys participate. Crates, forklifts and other destructible objects are separate.
const designs: Record<string, Design> = {
  arcade: {label:"Game Station", role:"Arcade", plan:"shop"},
  bookstore: {label:"Bookstore", role:"Bookshop", plan:"shop", names:["Books", "Bookshop", "Booksellers", "Reading Room"]},
  cafe: {label:"Café", role:"Café", plan:"food", names:["Coffee House", "Café", "Coffee", "Espresso Bar"]},
  comedy: {label:"Comedy club", role:"Comedy club", plan:"food"},
  corneroffice: {label:"Corner hotel", role:"Hotel", plan:"hotel", names:["Hotel", "Inn", "Suites"]},
  office: {label:"Midblock offices", role:"Offices", plan:"office", names:["Chambers", "Offices", "Business Center"]},
  tower: {label:"Storefront tower", role:"Retail tower", plan:"shop", names:["Galleria", "Arcade", "Shops"]},
  retailtower: {label:"Glass-fronted tower", role:"Office and retail tower", plan:"office", assigned:true, names:["Tower", "Centre", "Exchange"]},
  laundry: {label:"Laundromat", role:"Laundromat", plan:"shop", names:["Laundry", "Wash House", "Laundry Service"]},
  flatiron: {label:"Flatiron North", role:"Offices", plan:"office", assigned:true},
  "fry-guys-1x3": {label:"Fry Guys 1×3", role:"Restaurant", plan:"food", names:["Fry Guys"]},
  "backwater-burger": {label:"Backwater Burger", role:"Restaurant", plan:"food"},
  "com-low-01-2x2-level-1": {label:"Com Low 01 2×2 Level 1", role:"Neighborhood retail", plan:"shop", assigned:true, names:["Hardware", "Outfitters", "Pantry", "Records"]},
  "com-low-01-2x3-level-1": {label:"Com Low 01 2×3 Level 1", role:"Neighborhood retail", plan:"shop", assigned:true, names:["Provisions", "Cycle Supply", "Home Goods"]},
  "shop-03b-3x2-level-1": {label:"Shop 03B 3×2 Level 1", role:"Neighborhood shop", plan:"shop", assigned:true, names:["Clothing Co.", "Corner Store", "Florist", "Sportswear"]},
  "ridge-bungalow": {label:"Ridge brick bungalow", role:"House", plan:"home"},
  "ridge-courtyard-house": {label:"Courtyard ranch", role:"House", plan:"home"},
  "ridge-duplex": {label:"Ridge garden duplex", role:"Duplex", plan:"apartments"},
  "suburbs-maple-house": {label:"Maple House", role:"House", plan:"home"},
  "suburbs-juniper-house": {label:"Juniper House", role:"House", plan:"home"},
  "suburbs-linden-house": {label:"Linden House", role:"House", plan:"home"},
  "suburbs-park-apartments": {label:"Park Apartments", role:"Apartments", plan:"apartments"},
  "suburbs-elm-apartments": {label:"Elm Apartments", role:"Apartments", plan:"apartments"},
  "suburbs-willow-court": {label:"Willow Court", role:"Courtyard housing", plan:"apartments", assigned:true},
  "suburbs-garden-row": {label:"Garden Row", role:"Row housing", plan:"apartments", assigned:true},
  "suburbs-market-row": {label:"Market Row", role:"Neighborhood market", plan:"shop", assigned:true},
  "ridge-library": {label:"West Ridge Library", role:"Library", plan:"civic"},
  "eastbank-public-works": {label:"Eastbank Public Works", role:"Public works", plan:"works"},
  "freight-warehouse": {label:"Freight Services warehouse", role:"Warehouse", plan:"industry"},
  "industrial-canal-works": {label:"Canal Brick Works", role:"Industrial works", plan:"industry"},
  "industrial-yellow-brick-works": {label:"Yellow Brick Works", role:"Industrial works", plan:"industry"},
  "industrial-brick-commercial": {label:"Eastbank Brick Mercantile", role:"Mercantile", plan:"shop"},
  "industrial-block-one": {label:"Freight Row Works", role:"Industrial works", plan:"industry"},
  "industrial-freight-court": {label:"Freight Court Building", role:"Freight services", plan:"industry", assigned:true},
  "industrial-dockside-works": {label:"Dockside Works", role:"Industrial works", plan:"industry"},
  "industrial-foundry-row": {label:"Foundry Row Building", role:"Industrial works", plan:"industry", assigned:true},
  "industrial-east-canal": {label:"East Canal Building", role:"Industrial works", plan:"industry", assigned:true},
};

type Tenant = { design: string; name: string; role: string; plan: keyof typeof parkingPlans };
// A tenant occupies one specific lot. Replacing the model at that lot removes
// the assignment and never turns every instance of its mesh into a bank/court.
const tenants: Record<string, Tenant> = {
  "downtown-block-0-0-b-0-0-building-8": {design:"office", name:"Avensky Municipal Courthouse", role:"Courthouse", plan:"court"},
  "downtown-block-0-1-b-0-1-building-3": {design:"office", name:"Harbor Exchange Bank", role:"Bank", plan:"bank"},
  "building-C2-B2-04": {design:"com-low-01-2x2-level-1", name:"West Ridge Savings", role:"Bank", plan:"bank"},
  "building-C3-B2-03": {design:"com-low-01-2x2-level-1", name:"Eastbank Credit Union", role:"Bank", plan:"bank"},
  "building-C3-C2-04": {design:"com-low-01-2x3-level-1", name:"Eastbank Court Services", role:"Court offices", plan:"court"},
  "building-B1-3-11": {design:"com-low-01-2x2-level-1", name:"North Market Noodle House", role:"Restaurant", plan:"food"},
  "building-B4-1-06": {design:"com-low-01-2x2-level-1", name:"The Westside Kitchen", role:"Restaurant", plan:"food"},
  "building-C2-D2-05": {design:"com-low-01-2x2-level-1", name:"Juniper Table", role:"Restaurant", plan:"food"},
  "building-C3-B2-04": {design:"com-low-01-2x3-level-1", name:"Dockside Grill", role:"Restaurant", plan:"food"},
  "building-C2-B2-05": {design:"com-low-01-2x3-level-1", name:"Library Square Studios", role:"Player business", plan:"playerBusiness"},
  "building-C3-C2-05": {design:"shop-03b-3x2-level-1", name:"Eastbank Workshop", role:"Player business", plan:"playerBusiness"},
};

type NamedSite = {
  piece: string;
  address: string;
  role: string;
  plan: keyof typeof parkingPlans;
  kind: CityBuilding["kind"];
  // Components keep their engineering labels in the saved map. The directory
  // displays their facility name and focuses its actual geometry.
  name?: string;
  venue?: string;
  parkingGroupId?: string;
};

const building = (piece:string,address:string,role:string,plan:keyof typeof parkingPlans,
  name?:string): NamedSite=>({piece,address,role,plan,name,kind:"building"});
const facility = (piece:string,address:string,role:string,plan:keyof typeof parkingPlans,
  name:string,parkingGroupId?:string): NamedSite=>({piece,address,role,plan,name,parkingGroupId,kind:"facility"});

const namedSites: Record<string, NamedSite> = {
  "galleria-court-hall": building("north-market-galleria","B3-3-M1","Shopping center","mall"),
  "arcade-court-hall": building("west-arcade-hall","B4-3-M1","Shopping center","mall"),
  "galleria-clothing": {...building("prefab-tricities-shop-03b-3x2-level-1","B3-3-T1","Apparel shop","mall"),venue:"North Market Galleria"},
  "galleria-food-hall": {...building("prefab-tricities-backwater-burger","B3-3-T2","Restaurant","food"),venue:"North Market Galleria"},
  "arcade-clothing": {...building("prefab-tricities-shop-03b-3x2-level-1","B4-3-T1","Apparel shop","mall"),venue:"West Arcade Hall"},
  "arcade-food-hall": {...building("prefab-tricities-fry-guys-1x3","B4-3-T2","Restaurant","food"),venue:"West Arcade Hall"},
  "building-C2-C2-03": building("waterfront-police","C2-C2-03","Police station","police"),
  "building-C3-B2-06": building("waterfront-police","C3-B2-06","Police station","police"),
  "public-gas-garage": building("fuel-station","C3-A1-S1","Gas station","gas"),
  "repair-shop-garage": building("repair-shop","C3-D1-S1","Auto repair shop","repair"),
  "custom-shop-garage": building("service-center","C3-D1-S2","Performance garage","repair"),
  "freight-warehouse": building("prefab-tricities-freight-warehouse","C3-B1-S1","Distribution warehouse","industry"),
  "taxi-fleet-fixture-1": building("stage-prop-11","C3-B3-S1","Cab dispatch office","taxi","Eastbank Cab Dispatch"),
  "bus-fleet-fixture-5": building("stage-prop-11","C3-C3-S1","Bus depot office","bus","Eastbank Bus Depot"),
  "scene-storage-yard-1-1": building("stage-prop-11","C3-B1-S2","Storage yard office","industry","Freight Street Storage Office"),
  "scene-refinery-1-2": building("stage-prop-11","Refinery-02","Refinery office","industry","Foundry Refinery Office"),
  "scene-refinery-1-1": facility("stage-refinery","Refinery-01","Oil refinery","industry","Foundry Refinery"),
  "eastbank-quay-north-gate": facility("terrain-grid","C3-A3-Y1","Container transfer yard","industry","Eastbank Container Transfer Yard"),
  "railway-fuel-forecourt": facility("road","C3-B1-Y1","Fuel depot","industry","Railway Avenue Fuel Depot"),
  "taxi-fleet-yard-apron": facility("garage-apron","C3-B3-Y1","Taxi fleet yard","taxi","Eastbank Taxi Yard"),
  "bus-fleet-yard-apron": facility("garage-apron","C3-C3-Y1","Bus fleet yard","bus","Eastbank Bus Yard"),
  "p1-floor": facility("parking-structure","C3-D2-P1","Underground garage","garage","Works Plaza P1","works-underground-garage"),
  "resident-ash-aisle": facility("parking-structure","C2-A2-P1","Underground garage","garage","Ash Street P1"),
  "resident-magnolia-aisle": facility("parking-structure","C2-D3-P1","Underground garage","garage","Magnolia Street P1"),
};

// Each public court has a physical driveway, lot and marked bays in its own
// group. These eight block IDs are authored in the installed shopping district.
const courts: Record<string, {group:string; name:string}> = {
  "B3-3": {group:"galleria-court",name:"North Market Galleria"},
  "B4-3": {group:"arcade-court",name:"West Arcade Hall"},
  "C2-C2": {group:"orchard-court",name:"Orchard Market Court"},
  "C2-D2": {group:"ridge-court",name:"West Ridge Shops"},
  "C3-A2": {group:"exchange-court",name:"Eastbank Exchange"},
  "C3-B2": {group:"assembly-court",name:"Assembly Square"},
  "C2-B2": {group:"library-square-parking",name:"Library Square"},
  "C3-C2": {group:"works-plaza-parking",name:"Works Plaza"},
};
for (const [block,{group,name}] of Object.entries(courts)) {
  namedSites[group+"-lot"]=facility("garage-apron",block+"-P0","Surface parking court","courtLot",name+" Surface Parking",group);
}

const names = ["Alder", "Bell", "Blue Heron", "Bridgewater", "Canyon", "Cedar", "Coastline", "Compass",
  "Driftwood", "Fairview", "Finch", "Granite", "Greenway", "Harbor", "Hearth", "Hillcrest", "Ibis",
  "Juniper", "Keel", "Linden", "Lookout", "Mariner", "Meridian", "Northwind", "Orchard", "Pacific",
  "Parkside", "Pine", "Portside", "Quay", "Redwood", "Ridgeline", "Saltwater", "Seabird",
  "Sparrow", "Spruce", "Summit", "Sycamore", "Tern", "Westward", "Willow", "Wren"];

function businessName(design: Design, id: string) {
  if (!design.names) return design.label;
  if (design.names.length === 1) return design.names[0];
  let hash = 2166136261;
  for (const letter of id) hash = Math.imul(hash ^ letter.charCodeAt(0), 16777619);
  const index = hash >>> 0;
  return names[index % names.length] + " " + design.names[Math.floor(index / names.length) % design.names.length];
}

function districtName(group?: LayoutGroup) {
  if (group?.id === "city-2") return "West Ridge";
  if (group?.id === "city-3") return "Eastbank";
  return group?.name ?? "Unassigned";
}

export function threeCityBuildings(layout: WorldLayout): CityBuilding[] {
  const groups = new Map(layout.groups?.map(group=>[group.id, group]));
  const owner = new Map<string, LayoutGroup>();
  for (const group of groups.values()) for (const id of group.objectIds) owner.set(id, group);
  const buildings: CityBuilding[] = [];
  for (const object of layout.objects) {
    const asset = object.model?.asset;
    const key = asset?.startsWith("tricities-") ? asset.slice("tricities-".length) : "";
    const matched = namedSites[object.id];
    const site = matched?.piece===object.piece ? matched : undefined;
    if (!site && !Object.hasOwn(designs,key)) continue;
    const design = designs[key];
    const candidate = tenants[object.id];
    const tenant = candidate?.design === key ? candidate : undefined;
    let group = owner.get(object.id), blockId = "";
    while (group) {
      if (group.kind === "block") blockId = group.id;
      if (!group.parentId) break;
      group = groups.get(group.parentId);
    }
    const code = object.id.replace(/^building-/, "");
    const downtown = /^downtown-block-(\d+)-(\d+)-b-\d+-\d+-building-(\d+)$/.exec(code);
    // Recover the installed block address from its stable ID even if the
    // author reparents this building or renames its editing group later.
    const address = site?.address ?? (downtown ? "B"+(4 - Number(downtown[1]))+"-"+(4 + Number(downtown[2]))+"-"+downtown[3].padStart(2,"0") : code);
    const originalLabel = design && design.label+" · "+code;
    const automatic = design && (object.name===originalLabel || object.name===design.label);
    const explicitRole = /^Neighborhood grocer · /.test(object.name) ? "Grocer"
      : /^Homewares · /.test(object.name) ? "Homewares shop" : undefined;
    const plan = site?.plan ?? tenant?.plan ?? design.plan;
    const residential = plan==="home" || plan==="apartments";
    const court = courts[blockId];
    // A reparented site only points into an extant parking court. The caller
    // inspects the live group's bay objects to obtain its available spaces.
    const parkingGroup = site?.parkingGroupId ?? (!residential && court?.group);
    let name = object.name;
    if (site?.name && (site.kind==="facility" || object.name==="Cointaineer House")) name=site.name;
    else if (!site && automatic) name=(tenant?.name ?? businessName(design,object.id))+" · "+address;
    buildings.push({
      object, id:object.id, name, address, blockId, district:districtName(group),
      kind:site?.kind ?? "building",role:site?.role ?? tenant?.role ?? explicitRole ?? design.role,
      ...(site?.venue && {venue:site.venue}),
      ...(parkingGroup && groups.has(parkingGroup) && {parkingGroupId:parkingGroup}),
      residential, playerProperty:residential || plan==="playerBusiness",
      useSource:site || explicitRole ? "authored" : tenant || design.assigned ? "assigned" : "catalog",
      parking:parkingPlans[plan],
    });
  }
  return buildings;
}
