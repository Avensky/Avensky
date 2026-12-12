import { region, ground, landCoverAt, waterAt } from "./binationalGeo.ts";
import { sanDiegoDistricts } from "./sanDiegoDistricts.ts";
import { sanDiegoGolf } from "./sanDiegoGolf.ts";
import { sanDiegoWaterfront } from "./sanDiegoWaterfront.ts";
import { bajaDistricts } from "../roads/bajaCaliforniaCorridors.ts";

// Hand-matched references only. A missing point is preferable to placing
// fictional districts or unmigrated maps at arbitrary grid coordinates.
export const districtReferences: Record<string,string[]> = {
  downtown: ["sd-horton-plaza","sd-gaslamp","marriott-marquis-marina","b-street-cruise-pier","broadway-pier"],
  coronado_bridge: ["coronado-tidelands-park"],
  coronado: ["sd-coronado","coronado-yacht-club","glorietta-bay-marina","coronado-golf-course"],
  silver_strand: ["coronado-cays-yacht-club"],
  imperial_beach: ["sd-imperial-beach"],
  south_bay_i5: ["sd-national-city","chula-vista-bayfront-marina"],
  barrio_logan: ["sd-barrio-logan"],
  airport_midway: ["sd-old-town","harbor-island-west-marina","cabrillo-isle-marina"],
  balboa_north_park: ["sd-balboa-park","sd-north-park","balboa-park-golf-course"],
  mission_bay: ["sd-mission-beach","mission-bay-yacht-club","mission-bay-golf-course"],
  mission_valley: ["sd-mission-valley"],
  la_jolla: ["sd-la-jolla","sd-mount-soledad","torrey-pines-golf-course"],
  penasquitos: ["sd-rancho-penasquitos","sd-penasquitos-canyon"],
  chula_vista: ["sd-chula-vista","chula-vista-boat-launch","chula-vista-golf-course"],
  otay_mesa: ["sd-otay-mesa"], san_ysidro: ["sd-san-ysidro"],
  tijuana: ["playas-tijuana","el-soler","zona-centro","zona-rio","mesa-otay"],
  tecate: ["tecate"], ensenada: ["ensenada"],
};
const sites = new Map([...sanDiegoDistricts,...sanDiegoGolf,...sanDiegoWaterfront,
  ...bajaDistricts.map(d=>({...d,lon:d.point[0],lat:d.point[1]}))].map(site=>[site.id,site]));
const cover: Record<number,string> = {10:"Tree cover",20:"Shrubland",30:"Grassland",40:"Cropland",
  50:"Built area",60:"Bare ground",80:"Water",90:"Wetland",95:"Mangroves"};

/** Survey space only. These are not lane bindings, spawn points or edited surfaces. */
export function districtSurvey(id: string) {
  return (districtReferences[id] ?? []).map(key=>{
    const site=sites.get(key);
    if (!site) throw Error("Missing district reference " + key);
    const {x,z}=region.project(site.lon,site.lat);
    return {id:key,name:site.name,x,z,sector:[Math.floor(x/512),Math.floor(z/512)],
      y:waterAt(x,z) ? null : ground(x,z),cover:cover[landCoverAt(x,z)] ?? "Unclassified"};
  });
}
