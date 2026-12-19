import type {LayoutObject} from "../document/layoutDocument.ts";

// Derive sites from the active district, including user-edited placements.
// IDs survive save/load. These are connection points, not balances or rewards.
const services:Record<string,string>={
  "works-085":"Crude oil","works-087":"Crude oil","city-oilpump":"Crude oil",
  "works-073":"Fuel storage","works-086":"Oil storage","works-096":"Power distribution",
  "works-072":"Electricity","works-138":"Water treatment","works-046":"Cooling",
  "works-120":"Freight storage","works-121":"Freight storage",
  "works-045":"Cargo transfer","works-076":"Cargo transfer","works-125":"Cargo transfer",
  "city-container-crane":"Cargo transfer","city-harbour-crane":"Cargo transfer",
};
export function resourceSites(objects:readonly LayoutObject[]){
  return objects.flatMap(({piece,id,position})=>{
    const service=/^works-03[2-7]$/.test(piece)?"Fuel refining":services[piece];
    return typeof service==="string"?[{id,position,service}]:[];
  });
}
