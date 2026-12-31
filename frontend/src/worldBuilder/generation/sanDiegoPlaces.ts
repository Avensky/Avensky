import type { WorldLayout, V3 } from "../document/layoutDocument.ts";
import { authoredSurfaceHeight } from "./authoredSurfaceHeight.ts";
import regionalFrame from "./binationalFrame.json" with { type:"json" };
import localFrame from "./miniSanDiegoFrame.json" with { type:"json" };
import { geographicFrame } from "./geographicFrame.ts";
import { sanDiegoGolf } from "./sanDiegoGolf.ts";
import { sanDiegoWaterfront } from "./sanDiegoWaterfront.ts";

export const placeMaps = {
  binational_practice: regionalFrame,
  mini_san_diego: localFrame,
};
export type PlaceMap = keyof typeof placeMaps;
export type PlaceCategory = "Yacht clubs" | "Golf courses";
const clubs = sanDiegoWaterfront.filter(site => site.kind === "yacht club");
const collections = { "Yacht clubs": clubs, "Golf courses": sanDiegoGolf };

export function placesOnMap(map: PlaceMap, category: PlaceCategory) {
  if (!Object.hasOwn(placeMaps, map)) return [];
  const [west, south, east, north] = placeMaps[map].bounds;
  return collections[category].filter(site => site.lon >= west && site.lon <= east && site.lat >= south && site.lat <= north);
}

export function locateSanDiegoPlace(doc: WorldLayout, map: PlaceMap, category: PlaceCategory, id: string) {
  if (doc.map_id !== map) return;
  const place = placesOnMap(map,category).find(site => site.id === id);
  if (!place) return;
  const point = geographicFrame(placeMaps[map]).project(place.lon,place.lat);
  const y = authoredSurfaceHeight(doc.objects,point.x,point.z) ?? 0;
  return {name:place.name,center:[point.x,y,point.z] as V3,radius:category === "Golf courses" ? 85 : 38};
}
