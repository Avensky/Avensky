/** Compare source and game-scale gradients. Bare earth is never deck height. */
import {readFileSync, writeFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {resolve} from "node:path";
import {region} from "../../frontend/src/worldBuilder/generation/binationalGeo.ts";
import frame from "../../frontend/src/worldBuilder/generation/binationalFrame.json" with {type:"json"};
import {pathProfile} from "../../frontend/src/worldBuilder/roads/regionalRoadNetwork.ts";
import {prepareRoadCenterlines} from "./prepare-road-centerlines.mjs";

const key=(x,y)=>[x,y].map(n=>n.toFixed(8)).join(",");
const service="https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer";

export function reviewRamps(roads, receipt) {
  if (receipt?.source!==service || !Array.isArray(receipt.samples) || receipt.samples.length>1000 ||
      !Number.isFinite(Date.parse(receipt.fetched))) throw Error("Missing bounded 3DEP receipt");
  const heights=new Map();
  for (const {location,value,rasterId,resolution} of receipt.samples) {
    const elevation=typeof value==="number" || (typeof value==="string" && value.trim()) ? Number(value) : NaN;
    if (location?.spatialReference?.wkid!==4326 || ![location.x,location.y,elevation,resolution].every(Number.isFinite)
        || Math.abs(elevation)>9000 || resolution<=0 || !Number.isSafeInteger(rasterId)) throw Error("Invalid 3DEP sample");
    const id=key(location.x,location.y);
    if (heights.has(id)) throw Error("Duplicate 3DEP location");
    heights.set(id,{elevation,rasterId,resolution});
  }
  const sample=(lon,lat)=>{
    const height=heights.get(key(lon,lat));
    if (!height) throw Error("Missing 3DEP coverage at a ramp vertex");
    return height;
  };
  const survey=prepareRoadCenterlines(roads,{sourceId:"sangis_ramps",bounds:frame.bounds,
    project:region.project,elevation:(_x,_z,lon,lat)=>sample(lon,lat).elevation*frame.verticalScale});
  if (!survey.imported || survey.features.some(f=>f.road_class!=="motorway_link")) throw Error("Expected SanGIS ramps");
  const used=new Set();
  const features=survey.features.map(f=>{
    const samples=f.raw_wgs84.map(([lon,lat])=>{used.add(key(lon,lat));return sample(lon,lat);});
    const actual=f.raw_wgs84.map(([lon,lat],i)=>{
      const {x,z}=region.project(lon,lat);
      return [x/frame.horizontalScale,samples[i].elevation,z/frame.horizontalScale];
    });
    const ground=pathProfile(actual), projected=pathProfile(f.game_frame_profile);
    if (![ground.maxGrade,projected.maxGrade].every(Number.isFinite)) throw Error("Collapsed ramp interval");
    return {...f,samples,source_terrain_profile:ground,scaled_terrain_profile:projected,
      exceeds_ramp_review_grade:projected.maxGrade>.12,deck_elevation_verified:false};
  });
  if (used.size!==heights.size) throw Error("Unmatched 3DEP locations");
  return {...survey,features,elevation_origin:"USGS 3DEP bare earth",datum_reconciled:false,
    source:receipt.source,fetched:receipt.fetched,frame,unique_samples:used.size};
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const [folder,output]=process.argv.slice(2);
  if (!folder || !output) throw Error("Usage: node scripts/gis/ramp-terrain-review.mjs INPUT_DIR REPORT.json");
  const read=name=>JSON.parse(readFileSync(resolve(folder,name),"utf8"));
  const report=reviewRamps(read("ramps.geojson"),read("heights.json"));
  writeFileSync(output,JSON.stringify(report,null,2)+"\n",{flag:"wx"});
  console.table(report.features.map(f=>({name:f.name,source_id:f.source_feature_id,
    terrain_grade_pct:+(100*f.source_terrain_profile.maxGrade).toFixed(2),
    game_grade_pct:+(100*f.scaled_terrain_profile.maxGrade).toFixed(2),review:f.exceeds_ramp_review_grade})));
}
