#!/usr/bin/env node
/** Offline, bounded GIS intake. Converts WGS84 GeoJSON centerline references
 * into reviewable game-frame survey JSON, NEVER an installed drivable map.
 * Obtain source data and review licensing/projection independently.
 */
import {readFileSync, writeFileSync} from "node:fs";
import {region, ground} from "../../frontend/src/worldBuilder/generation/binationalGeo.ts";

const validPair = p => Array.isArray(p) && p.length >= 2 &&
  Number.isFinite(p[0]) && Number.isFinite(p[1]) &&
  p[0] >= -180 && p[0] <= 180 && p[1] >= -90 && p[1] <= 90;
const inRegion = ([lon,lat], bounds) => lon >= bounds[0] && lon <= bounds[2] &&
  lat >= bounds[1] && lat <= bounds[3];
export const roadKind = (properties={}) => {
  const classId=Number(properties.SEGCLASS ?? properties.segclass);
  if(classId===1) return "motorway";
  if(classId===8 || classId===9) return "motorway_link";
  if(classId===4) return "collector";
  if(["alley","service","residential","motorway","motorway_link"].includes(properties.highway))
    return properties.highway;
  return "residential";
};
const cleanId = (v,fallback)=>String(v??fallback).replace(/[^a-zA-Z0-9_-]/g,"_").slice(0,80);
export function prepareRoadCenterlines(geojson,{sourceId,project,elevation,bounds,maxFeatures=10000}){
  if(!geojson||geojson.type!=="FeatureCollection"||!Array.isArray(geojson.features))
    throw Error("Expected GeoJSON FeatureCollection in WGS84 longitude/latitude.");
  if(typeof sourceId!=="string" || !/^[a-z0-9_-]{2,80}$/.test(sourceId) || !Array.isArray(bounds) ||
    bounds.length!==4 || !bounds.every(Number.isFinite) || bounds[0]>=bounds[2] || bounds[1]>=bounds[3] ||
    !Number.isSafeInteger(maxFeatures) || maxFeatures<1 || maxFeatures>10000)
    throw Error("Provide an approved source ID and a WGS84 bounding box.");
  if(geojson.features.length>maxFeatures) throw Error("Source file exceeds reviewable feature limit.");
  const features=[], ids=new Set();
  let vertices=0;
  for(const [i,feature] of geojson.features.entries()){
    const geometry=feature.geometry;
    if(!geometry || !["LineString","MultiLineString"].includes(geometry.type))continue;
    const lines=geometry.type==="LineString"?[geometry.coordinates]:geometry.coordinates;
    for(const [part,coords] of lines.entries()){
      if(!Array.isArray(coords)||coords.length<2||coords.some(p=>!validPair(p)))
        throw Error(`Invalid WGS84 road coordinates at feature ${i}`);
      vertices+=coords.length;
      if(vertices>250000 || features.length>=maxFeatures)throw Error("Source exceeds line or vertex limit");
      if(!coords.some(p=>inRegion(p,bounds)))continue;
      if(!coords.every(p=>inRegion(p,bounds)))throw Error("Clip road to the survey frame before sampling");
      // Sampling actual elevation must use a separate datum-controlled DEM.
      // Existing in-game terrain heights are temporary and must not be called source elevations.
      const points=coords.map(([lon,lat])=>{
        const {x,z}=project(lon,lat);
        const y=elevation(x,z,lon,lat);
        if(![x,y,z].every(Number.isFinite)) throw Error("Invalid projected road sample");
        return [Number(x.toFixed(4)),Number(y.toFixed(4)),Number(z.toFixed(4))];
      });
      const raw=feature.properties??{},id=cleanId(raw.ROADSEGID??raw.roadsegid??feature.id,`feature_${i}`);
      const key=sourceId+"_"+id+"_"+part;
      if(ids.has(key))throw Error("Duplicate source segment ID");
      ids.add(key);
      features.push({
        id:key,name:String(raw.RD20NAME??raw.rd20name??raw.name??"Unnamed road").slice(0,96),
        road_class:roadKind(raw),one_way_verified:false,
        source_topology:{
          segment_class:raw.segclass??raw.SEGCLASS??null,
          from:raw.fnode??raw.FNODE??null,to:raw.tnode??raw.TNODE??null,
          from_level:raw.f_level??raw.F_LEVEL??null,to_level:raw.t_level??raw.T_LEVEL??null,
          oneway:raw.oneway??raw.ONEWAY??null,status:raw.segstat??raw.SEGSTAT??null
        },
        design_status:"survey_reference_only_not_drivable",
        source_id:sourceId,source_feature_id:String(raw.ROADSEGID??raw.roadsegid??feature.id??i),
        raw_wgs84:coords.map(p=>[p[0],p[1]]),game_frame_profile:points
      });
    }
  }
  return {schema_version:1,source_id:sourceId,output_kind:"survey_reference_only",
    elevation_origin:"existing_game_survey_not_official_dem",
    imported:features.length,features};
}

if(process.argv[1] && /prepare-road-centerlines\.mjs$/.test(process.argv[1])){
  const [input,output,sourceId]=process.argv.slice(2);
  if(!input||!output||!sourceId)throw Error("Usage: node scripts/gis/prepare-road-centerlines.mjs input.geojson output.json sangis_ramps");
  const geojson=JSON.parse(readFileSync(input,"utf8"));
  const result=prepareRoadCenterlines(geojson,{sourceId,project:region.project,elevation:(x,z)=>ground(x,z)+.42,
    bounds:[-117.43,31.795,-116.475,33.255]});
  writeFileSync(output,JSON.stringify(result,null,2)+"\n");
  console.log(`Reviewed ${result.imported} projected road line parts (NOT installed into a map)`);
}
