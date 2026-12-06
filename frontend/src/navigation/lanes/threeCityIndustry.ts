// Surveyed street-side arrivals. A gate names an existing driveway, while a
// block frontage is a delivery stop on the public street outside that block.
export type IndustryFrontage = {
  name: string;
  siteId: string;
  facilityId?: string;
  road: string;
  x: number;
  z: number;
  heading: readonly [number, number];
};

export const industryFrontages = {
  downtownYard: {name:"Downtown Freight Yard · south frontage",siteId:"yard-0",road:"pavement-52",x:292,z:307.5,heading:[-1,0]},
  quay: {name:"Container quay · north gate",siteId:"eastbank-quay-north-gate",facilityId:"new-paving-569",road:"drivable-city-3-avenue-3-0",x:1210,z:32.5,heading:[1,0]},
  yellowBrick: {name:"Yellow Brick Works · Eastbank Boulevard",siteId:"building-C3-A3-01",road:"drivable-city-3-avenue-3-0",x:1249.5,z:32.5,heading:[1,0]},
  freightRow: {name:"Freight Row Works · Eastbank Boulevard",siteId:"building-C3-B3-01",road:"drivable-city-3-avenue-3-0",x:1384.7,z:32.5,heading:[1,0]},
  dockside: {name:"Dockside Works · Eastbank Boulevard",siteId:"building-C3-C3-01",road:"drivable-city-3-avenue-3-0",x:1509.5,z:32.5,heading:[1,0]},
  eastCanal: {name:"East Canal Building · Eastbank Boulevard",siteId:"building-C3-D3-01",road:"drivable-city-3-avenue-3-1",x:1643,z:32.5,heading:[1,0]},
  freightServices: {name:"Freight Services warehouse · Harbor Street",siteId:"building-C3-D2-01",road:"drivable-city-3-street-5-0",x:1697.6,z:-35,heading:[0,1]},
  performance: {name:"Eastbank Performance · Railway Avenue",siteId:"custom-shop-gate",facilityId:"custom-shop-garage",road:"drivable-city-3-avenue-2-1",x:1668,z:-81.4,heading:[-1,0]},
  foundryRow: {name:"Foundry Row Building · Railway Avenue",siteId:"building-C3-D1-01",road:"drivable-city-3-avenue-2-1",x:1641.7,z:-81.4,heading:[-1,0]},
  autoRepair: {name:"Foundry Auto Repair · Railway Avenue",siteId:"repair-shop-gate",facilityId:"repair-shop-garage",road:"drivable-city-3-avenue-2-1",x:1604,z:-81.4,heading:[-1,0]},
  freightCourt: {name:"Freight Court Building · Railway Avenue",siteId:"building-C3-C1-01",road:"drivable-city-3-avenue-2-0",x:1511,z:-81.4,heading:[-1,0]},
  fuel: {name:"Railway Avenue fuel depot",siteId:"railway-fuel-forecourt",road:"drivable-city-3-avenue-2-0",x:1360,z:-81.4,heading:[-1,0]},
  canalBrick: {name:"Canal Brick Works · Railway Avenue",siteId:"building-C3-A1-01",road:"drivable-city-3-avenue-2-0",x:1249.2,z:-81.4,heading:[-1,0]},
  publicWorks: {name:"Eastbank Public Works · Railway Avenue",siteId:"building-C3-C2-01",road:"drivable-city-3-avenue-2-0",x:1505,z:-76.6,heading:[1,0]},
  warehouse: {name:"Freight Street warehouse",siteId:"distribution-gate",facilityId:"freight-warehouse",road:"drivable-city-3-street-2-0",x:1312.4,z:-130,heading:[0,-1]},
  storage: {name:"Freight Street Storage Yard · west frontage",siteId:"scene-storage-yard-1-1",road:"drivable-city-3-street-2-0",x:1312.4,z:-163,heading:[0,-1]},
  refinery: {name:"Foundry refinery",siteId:"foundry-tanker-gate",facilityId:"scene-refinery-1-1",road:"drivable-city-3-avenue-1-0",x:1510,z:-206.4,heading:[-1,0]},
} as const satisfies Record<string, IndustryFrontage>;
