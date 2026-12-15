import type { LayoutObject } from "../../worldBuilder/document/layoutDocument.ts";
import { distance, drivingCorridors, interpolate, type DrivingMap } from "./drivingLanes.ts";
import type { DistrictPlace } from "./districtPlaces.ts";
import { locateLane } from "./laneRoute.ts";
import { southBayNavigationSection } from "./southBayNavigation.ts";

// A stop owns one installed pavement segment, including its elevation. A closure
// hides the stop until its own lane returns. The gallery's map-label pins are
// independently approximate and do not participate in the driving graph.
const stops = [
  { id:"logan-heights", name:"Logan Heights · Logan Court", category:"Neighborhood", road:"bin-city-logan-west", end:false },
  { id:"east-village", name:"East Village · Park Boulevard", category:"Neighborhood", road:"bin-city-village", end:true },
  { id:"little-italy", name:"Little Italy · Piazza", category:"Neighborhood", road:"bin-city-italy-plaza", end:false },
  { id:"hillcrest", name:"Hillcrest · University", category:"Neighborhood", road:"bin-city-hillcrest", end:true },
  { id:"balboa-park", name:"Balboa Park · El Prado", category:"Park", road:"bin-city-prado", end:true },
  { id:"animal-park", name:"San Diego Animal Park", category:"Park", road:"bin-city-zoo", end:true },
  { id:"airport-view", name:"Lindbergh overlook · turnoff", category:"Airport approach", road:"bin-city-italy-west", end:true },
  { id:"logan-circuit", name:"Logan Heights · race start", category:"Neighborhood", road:"bin-city-heights", end:true },
  { id:"coronado-village", name:"Coronado Village", category:"Neighborhood", road:"bay-village-0", end:true },
  { id:"silver-strand", name:"Silver Strand", category:"Coast", road:"bay-strand-1", end:true },
  { id:"tecate-trail", name:"Tecate · foothill trail", category:"Off-road", road:"tecate-dirt-0", end:true },
  { id:"north-wash", name:"North County · sand wash", category:"Off-road", road:"north-sand-0", end:true },
  { id:"imperial-beach-pier", name:"Imperial Beach Pier", category:"Coast", road:"bin-ib-seacoast-1", end:true },
  { id:"downtown-san-diego", name:"Downtown San Diego", category:"Neighborhood", road:"bin-horton-cross-1-1-0", end:false },
  { id:"north-park", name:"North Park · 30th and University", category:"Neighborhood", road:"bin-university-avenue-6", end:true },
  { id:"tijuana-airport-road", name:"Tijuana Airport Road", category:"Airport approach", road:"bi-airport-otay-0", end:false },
  { id:"el-soler", name:"El Soler · east tunnel portal", category:"Viaduct", road:"bi-soler-tunnel-0", end:true },
  { id:"tecate", name:"Tecate · inland junction", category:"City", road:"bi-tecate-transfer-0", end:true },
  { id:"ensenada", name:"Ensenada · waterfront approach", category:"Coast", road:"bi-1-port-3", end:true },
] as const;

export function binationalPlaces(map: DrivingMap, objects: readonly LayoutObject[], closed: ReadonlySet<string>): DistrictPlace[] {
  const byId = new Map(objects.map(object => [object.id, object]));
  const places: DistrictPlace[] = [];
  const southBayStops = [
    {id:"plaza-bonita", name:"Plaza Bonita Mall", category:"Shopping", sourceRoad:"street-40"},
    {id:"southwestern-college", name:"Southwestern College", category:"College", sourceRoad:"street-16"},
  ].flatMap(stop => {
    const object = objects.find(object => {
      const section=southBayNavigationSection(object.id);
      return section?.roadId===stop.sourceRoad && section.last;
    });
    return object ? [{...stop,road:object.id,end:true}] : [];
  });
  for (const stop of [...stops,...southBayStops]) {
    const road = byId.get(stop.road);
    if (!road || closed.has(stop.road)) continue;
    const segments = drivingCorridors(road);
    const segment = stop.end ? segments.at(-1) : segments[0];
    if (!segment) continue;
    const from = stop.end ? segment.a : segment.b;
    const to = stop.end ? segment.b : segment.a;
    // Lanes stop short of junction centers. Choose a point inside the arrival
    // lane even on a short street, then verify the direction and both junctions.
    const heading = Math.atan2(to.x - from.x, to.z - from.z);
    const position = locateLane(map, interpolate(from, to, stop.id==="logan-circuit" ? .425 : .65), heading, "road", stop.road);
    if (!position || position.distance > segment.width / 2 + .25) continue;
    const lane = map.lanes[position.lane];
    if (distance(map.junctions[lane.from], from) > .5 || distance(map.junctions[lane.to], to) > .5) continue;
    places.push({ ...position.point, placeId: "bin-gps-" + stop.id, roadId: stop.road, name: stop.name, category: stop.category });
  }
  return places;
}
