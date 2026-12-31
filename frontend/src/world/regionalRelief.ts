import fine from "../worldBuilder/generation/miniSanDiegoSurvey.json" with { type: "json" };
import coarse from "../worldBuilder/generation/binationalSurvey.json" with { type: "json" };
import { surveyTerrain } from "../worldBuilder/generation/surveyTerrain.ts";

// Land heights from USGS 3DEP and Copernicus DEM GLO-90 (© DLR e.V.
// 2010–2014 and © Airbus Defence and Space GmbH 2014–2018, provided
// under COPERNICUS by the European Union and ESA). Marine fractions
// © ESA WorldCover project 2021, modified Copernicus Sentinel data,
// CC BY 4.0. See scripts/city-surveys/{mini-san-diego,binational-practice}.json.
//
// Reuse the packed source rasters, bypassing the editor's scaled world.
// South-positive coordinates make -latitude increase down the raster.
function sampler(data: typeof fine) {
  const [west, south, east, north] = data.bounds;
  let ground: ((x: number, z: number) => number) | undefined;
  return (lon: number, lat: number) => {
    ground ??= surveyTerrain(data, { west, north: -north, east, south: -south }, 1).ground;
    return ground(lon, -lat);
  };
}

const localLand = sampler(fine);
const regionalLand = sampler(coarse);
const [west, south, east, north] = fine.bounds;

function smooth(t: number) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t * t * (3 - 2 * t);
}

// The coarse survey averages the narrowest part of Silver Strand into
// the bay. Estimate a low sandbar between the surveyed shores, fading out
// before the Cays and Imperial Beach. Leave both sides open to water.
function strand(x: number, z: number, y: number) {
  if (z <= 9300 || z >= 13300 || y >= 2.4) return y;
  const axis = 2540 + (z - 10480) * 0.285;
  const across = Math.abs(x - axis);
  if (across >= 350) return y;
  const bank = 2.4 - 5.4 * smooth((across - 65) / 285);
  const weight = smooth(Math.min((z - 9300) / 700, (13300 - z) / 800));
  return y + Math.max(0, bank - y) * weight;
}

/**
 * Estimated visual relief in native metres, X east, Z south, sea level 0.
 * The bay and ocean keep surveyTerrain's estimated −3 m shelf. A bridge
 * deck must never supply the seabed height. Local road edges and actual
 * collision heights take precedence over this distant terrain.
 */
export function coastHeight(x: number, z: number): number {
  // Local inverse of EPSG:6340 about the native origin in regional_mixed_room.rs.
  // The geodetic anchor is 0.25 m east and south of the mesh origin.
  const e = x - 0.25, s = z - 0.25;
  const lon = -117.163 + (e + 0.00154 * s) / (93714 + 0.0094 * s);
  const lat = 32.716 - (s - 0.00154 * e + 5e-8 * e * e) / 110855;

  // Blend over the last ~1 km inside the fine grid. Outside this rim
  // the sampler would otherwise stretch its final row all the way to IB.
  const edge = Math.min(lon - west, east - lon, lat - south, north - lat);
  const weight = smooth(edge / 0.01);
  if (weight === 1) return localLand(lon, lat);
  const beyond = regionalLand(lon, lat);
  const y = weight === 0 ? beyond : beyond + (localLand(lon, lat) - beyond) * weight;
  return strand(x, z, y);
}
