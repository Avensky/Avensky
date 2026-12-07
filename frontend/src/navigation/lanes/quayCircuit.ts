import type { LayoutObject, WorldLayout } from "../../worldBuilder/document/layoutDocument.ts";
import { distance, type DrivingMap, type LanePoint } from "./drivingLanes.ts";
import { locateLane, routePoints } from "./laneRoute.ts";

import { viaductCircuit, viaductTiming, type CircuitTiming } from "./viaductLap.ts";

export type LaneCircuit = {
  timing?: CircuitTiming;
  name: string;
  lanes: number[];
  points: LanePoint[];
  metres: number;
};

export const quayCircuit = {
  name: "Quayside Circuit", start: "gate-signal-beam",
  roads: ["harbor-7", "kit-link-west", "harbor-211", "kit-east-span", "kit-link-east", "harbor-110",
    "harbor-115", "harbor-113", "harbor-116", "harbor-217", "harbor-13", "harbor-8", "harbor-7",
    "street-west-64", "west-pit-lane", "west-pit-return", "harbor-7"],
};

/** A generated project can be renamed and saved to another Free Drive map.
 * Use its persistent piece IDs, independent of array order and district names.
 * Reconstruct consecutive IDs so losing a bend cannot shorten the lap. */
export function layoutCircuit(layout: Pick<WorldLayout, "map_id" | "objects">) {
  if (layout.objects.some(o=>o.id==="sd-bay-start")) {
    const series=(id:string)=>{
      const prefix="sd-"+id+"-road-";
      const count=layout.objects.filter(o=>o.id.startsWith(prefix)).length;
      return Array.from({length:count},(_,i)=>prefix+i);
    };
    const coast=["harbor","channel","loma","mission","river","foothills","summit","torrey","valley","inland"];
    return {name:"Bay to Canyon Circuit",start:"sd-bay-start",
      roads:[...coast.flatMap(series),...series("city-cedar").reverse(),"sd-harbor-road-0"]};
  }
  // Older projects drive both links out and back. Keep that itinerary when a
  // link is damaged or deleted so a single local lap cannot replace the tour.
  if (layout.objects.some(o=>o.id==="regional-airport" || o.id==="regional-ridge" || o.id==="regional-block")) {
    const range=(district:string)=>{
      const pattern=new RegExp("^"+district+"-road-\\d+$");
      const count=layout.objects.filter(o=>pattern.test(o.id)).length;
      return Array.from({length:count},(_,i)=>district+"-road-"+i);
    };
    const city=range("downtown"), west=city.indexOf("downtown-road-151")+1;
    if(layout.objects.some(o=>o.id==="regional-summit" || o.id==="regional-terminal" || o.id.startsWith("skyway-road-")))
      return {name:"Regional Drive",start:"downtown-start",roads:[
        ...city.slice(0,west),"regional-ridge","regional-summit","alpine-junction","viaduct","descent","bore","evacuation","ascent",
        ...range("alpine"),"alpine-junction","regional-summit",...range("skyway"),"regional-terminal","airfield-junction",
        ...range("airfield"),"airfield-junction","regional-terminal","regional-airport","downtown-junction","downtown-road-0",
      ]};
    return {name:"Regional Drive",start:"downtown-start",roads:[
      ...city.slice(0,west),"regional-ridge","alpine-junction","viaduct","descent","bore","evacuation","ascent",
      ...range("alpine"),"alpine-junction","regional-ridge","downtown-road-151",...city.slice(west),
      "downtown-junction","regional-airport","airfield-junction",...range("airfield"),
      "airfield-junction","regional-airport","downtown-junction","downtown-road-0",
    ]};
  }
  for (const [prefix,name] of [["downtown","Downtown Circuit"],["airfield","Airfield Circuit"]]) {
    const start=prefix+"-start", junction=prefix+"-junction";
    if (!layout.objects.some(o=>o.id===start || o.id===junction)) continue;
    const numbered=new RegExp("^"+prefix+"-road-\\d+$");
    const count=layout.objects.filter(o=>numbered.test(o.id)).length;
    return {name,start,roads:[...Array.from({length:count},(_,i)=>prefix+"-road-"+i),junction,prefix+"-road-0"]};
  }
  // The original Summit Crossing is open-ended. Only offer a lap when
  // the ridge return was installed, and keep every trail leg mandatory.
  if (layout.objects.some(o => o.id === "summit-start" || o.id === "summit-ridge")) {
    return {
      name: "Summit Ridge Loop", start: "summit-start",
      roads: ["viaduct", "descent", "bore", "evacuation", "ascent", "city-crossing",
        "summit-bend", "summit-ridge", "summit-runout", "garage-0-turn-E", "viaduct"],
    };
  }
  if (!layout.objects.some(o => o.id === "alpine-start" || o.id === "alpine-junction")) {
    if (layout.map_id==="american_three_cities" && layout.objects.some(o=>/^inner-viaduct-ring-[0-7]$/.test(o.id)))
      return viaductCircuit;
    return layout.map_id === "harbor_gate" ? quayCircuit : null;
  }
  const bends = layout.objects.filter(o => /^alpine-road-\d+$/.test(o.id)).length;
  return {
    name: "Alpine Circuit", start: "alpine-start",
    roads: ["viaduct", "descent", "bore", "evacuation", "ascent",
      ...Array.from({length: bends}, (_, i) => "alpine-road-" + i), "alpine-junction", "viaduct"],
  };
}

/** Bind the author's ordered roads to today's lane IDs. A closed bridge or a
 * disconnected street invalidates the course instead of changing its itinerary. */

export function bindCircuit(map: DrivingMap, objects: readonly LayoutObject[], course: typeof quayCircuit): LaneCircuit | null {
  const gate = objects.find(o => o.id === course.start);
  if (!gate || course.roads.length < 2)
    return null;
  const timed=course.start===viaductCircuit.start;
  const timing=timed?viaductTiming(objects):null;
  if(timed && !timing)return null;
  const [x,,z]=gate.position, line=timing?.gates[0];
  const start=locateLane(map,line?.point??{x,z},line?.yaw??gate.yaw*Math.PI/180,"road",course.roads[0]);
  if (!start || start.distance > 6 || map.lanes[start.lane].road !== course.roads[0])
    return null;
  const states = [{ id: start.lane, stage: 0, parent: -1 }];
  const seen = new Set([start.lane + ":0"]);
  for (let i = 0; i < states.length; i++) {
    const state = states[i];
    if (state.id === start.lane && state.stage === course.roads.length - 1) {
      const lanes = [];
      for (let k = i; k !== -1; k = states[k].parent)
        lanes.push(states[k].id);
      lanes.reverse();
      const points = routePoints(map, lanes, start.point, start.point);
      return { name: course.name, ...(timing && {timing}), lanes, points, metres: points.reduce((sum, p, j) => sum + (j ? distance(p, points[j - 1]) : 0), 0) };
    }
    const next: number[] = map.lanes[state.id].next;
    for (const id of next) {
      const road: string = map.lanes[id].road;
      const stage = road === course.roads[state.stage + 1] ? state.stage + 1 : state.stage;
      if (road !== course.roads[stage] || seen.has(id + ":" + stage))
        continue;
      seen.add(id + ":" + stage);
      states.push({ id, stage, parent: i });
    }
  }
  return null;
}
