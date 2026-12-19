import {pairedTrack,trackOffset} from "../../worldBuilder/generation/railCrossings.ts";
import { bayWidth, hasCurbParking } from "../../worldBuilder/roads/regionalCurbs.ts";
import { laneCenters, regionalSection } from "../../worldBuilder/roads/regionalSections.ts";
import { roadProfile, profileLanePaths } from "../../worldBuilder/roads/roadProfiles.ts";
import { modelAsset, modelSolid } from "../../worldBuilder/models/modelCatalog.ts";
import { bindDeckPanel, laneDeck, onDeck, type DeckPanel } from "./viaductLaneSurface.ts";
import { laneObstacles } from "./laneObstacles.ts";
import measured from "./highwayCenterlines.json" with { type: "json" };
import { districtAsphalt, downtownPavement, downtownAsphaltSlabs } from "../../worldBuilder/roads/threeCityStreet.ts";
import { viaductRoadForPiece } from "../../worldBuilder/generation/threeCityViaductIds.ts";
import { freewayRampId } from "../../worldBuilder/generation/freewayInterchange.ts";
import { excavationRun } from "../../worldBuilder/generation/excavationProfile.ts";
import type { LayoutObject, V3 } from "../../worldBuilder/document/layoutDocument.ts";
import { roadAsset } from "../../worldBuilder/roads/roadCatalog.ts";
import { kitAsset } from "../../worldBuilder/mapKit/catalog.ts";
import { southBayDrivingCorridors, southBayNavigationSection, southBayMovementAllowed, type SouthBayLaneIdentity } from "./southBayNavigation.ts";

export type LanePoint = {
  x: number;
  y: number;
  z: number;
};
type Flow = "both" | "forward" | "reverse";
export type Corridor = {
  road: string;
  a: LanePoint;
  b: LanePoint;
  width: number;
  flow: Flow;
  mode?: Transport;
  deck?: DeckPanel;
  centers?: number[];
  ramp?: boolean;
  divided?: boolean;
  slabWidth?: number;
  endLanding?: number;
  apron?: { center: LanePoint; entry?: LanePoint };
  trailEnd?: "a" | "b";
  yieldAtEnd?: boolean;
  endpointsOnly?: boolean;
  nodeA?: LanePoint;
  nodeB?: LanePoint;
  /** Fraction of the last lane's merge into its left neighbour at each end. */
  outerMerge?: [number,number];
  southBay?: {forwardEdge: string; reverseEdge?: string; kind: string; externalRoadPrefixes: readonly string[]};
};

export type Transport = "road" | "trolley";

export type DrivingLane = {
  mode: Transport;
  road: string;
  from: number;
  to: number;
  start: LanePoint;
  end: LanePoint;
  length: number;
  next: number[];
  /** Circulating lanes that have priority at this entry. */
  yieldTo?: number[];
};

export type DrivingMap = {
  version: 1;
  junctions: LanePoint[];
  lanes: DrivingLane[];
};
// Optional route refinements reuse this graph's existing authored-obstacle
// index. Keeping the binding outside the document preserves lane-map JSON.
const roadBlockers = new WeakMap<DrivingMap, ReturnType<typeof laneObstacles>>();
export const drivingRoadBlocker = (map: DrivingMap) => roadBlockers.get(map);
// Installed West Ridge rear alleys with surveyed dropped curbs on both ends.
// IDs survive an editor rename; nearby retail entrances have other geometry.
const residentialAlleys=new Set(["new-paving-500","new-paving-507","new-paving-514","new-paving-521",
  "new-paving-531","new-paving-538","new-paving-547","new-paving-554","new-paving-563"]);
const point = ([x, y, z]: V3): LanePoint => ({ x, y, z });

export const distance = (a: LanePoint, b: LanePoint) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

export function interpolate(a: LanePoint, b: LanePoint, t: number): LanePoint {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
}

export function drivingCorridors(item: LayoutObject): Corridor[] {
  if (!item.solid)
    return [];
  const southBay = southBayDrivingCorridors(item);
  if (southBay) return southBay;
  const [w, h, d] = item.size;
  const [x, y, z] = item.position;
  const angle = item.yaw * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
  const local = (u: number, height: number, v: number) => ({ x: x + u * c + v * s, y: y + height, z: z - u * s + v * c });
  const line = (ux: number, vz: number, height: number, width: number, flow: Flow = "both"): Corridor => ({ road: item.id, a: local(-ux, height, -vz), b: local(ux, height, vz), width, flow });
  const profile=roadProfile(item.piece);
  if(profile && item.parts[0]?.solid!==false && item.parts.length) {
    return profileLanePaths(item,profile).flatMap(points=>points.slice(1).map((end,i)=>({
      road:item.id,a:point(points[i]),b:point(end),width:profile.laneWidth,flow:"forward" as const,endpointsOnly:true
    })));
  }
  function ribbon(samples: number[][], size: V3, width: number): Corridor[] {
    const sx = w / size[0], sy = h / size[1], sz = d / size[2];
    const points = samples.map(([u, v, t]) => local(u * sx, v * sy, t * sz));
    return points.slice(1).map((b, i) => {
      // Scale the local ribbon's area and divide by the scaled segment length.
      // World yaw must not change clearance, even on a stretched bend.
      const dx = samples[i + 1][0] - samples[i][0], dz = samples[i + 1][2] - samples[i][2];
      const length = Math.hypot(dx * sx, dz * sz);
      const clearance = length ? width * sx * sz * Math.hypot(dx, dz) / length : 0;
      return { road: item.id, a: points[i], b, width: clearance, flow: "both" };
    });
  }
  // The district builder publishes its swept asphalt as paired road edges.
  // Pin the rule to its road IDs; sidewalks and plazas use the same grid format.
  const basementRamp = item.id==="p1-ramp-0" || /^resident-(?:ash|magnolia)-ramp$/.test(item.id);
  // The viaduct mesh folds its outer columns into raised parapets. Columns
  // one and two are the actual carriageway edges, including on the slopes.
  const viaduct = item.piece === "terrain-grid" && item.terrain?.columns === 4 && item.terrain.surface === "firm" &&
    viaductRoadForPiece(item.id) !== undefined;
  const traffic=item.terrain?.traffic;
  if (traffic === "apron") return [];
  if (traffic || viaduct || districtAsphalt(item) || (basementRamp && item.terrain?.columns===2)) {
    const { points } = item.terrain!;
    const section=traffic==="two-way" ? regionalSection(item.id) : undefined;
    const strips: Corridor[] = [];
    let previous: LanePoint | undefined;
    let previousWidth = 0;
    let edges: [LanePoint, LanePoint] | undefined;
    for (let i = viaduct ? 1 : 0; i + 1 < points.length; i += item.terrain!.columns) {
      const [u, height, v] = points[i], [u2, height2, v2] = points[i + 1];
      const a = local(u * w, height * h, v * d), b = local(u2 * w, height2 * h, v2 * d);
      const center = interpolate(a, b, .5), width = Math.hypot(b.x-a.x, b.z-a.z);
      if (previous) strips.push({ road: item.id, a: previous, b: center, width: Math.min(width, previousWidth),
        flow: traffic && traffic!=="two-way" ? "forward" : "both",
        ...(traffic && { endpointsOnly: true }),
        ...(traffic==="yield" && i+2===points.length && {yieldAtEnd:true}),
        ...(section && {centers:laneCenters(section)}),
        ...((viaduct || section) && edges && {deck: [...edges, a, b] as DeckPanel}) });
      previous = center;
      previousWidth = width;
      edges = [a,b];
    }
    if (traffic === "street-approach" && strips.length === 1) {
      // The first edge mates to a profile's two independent lane sockets. Both
      // paths meet the internal fork, where its separate splitter arms begin.
      const approach = strips[0], standard = roadProfile("section-street-2")!;
      const mouthA = points[0], mouthB = points[1];
      const offset = (standard.median + standard.laneWidth) / (2 * standard.width);
      const side = (sign:number) => local(
        (mouthA[0]+mouthB[0])/2*w + (mouthA[0]-mouthB[0])*offset*sign*w,
        (mouthA[1]+mouthB[1])/2*h + (mouthA[1]-mouthB[1])*offset*sign*h,
        (mouthA[2]+mouthB[2])/2*d + (mouthA[2]-mouthB[2])*offset*sign*d);
      return [{ ...approach, a:side(1), b:approach.b }, { ...approach, a:approach.b, b:side(-1) }];
    }
    if (item.id==="p1-ramp-0" && strips.length) {
      const mouth = strips[0].a;
      // The installed P1 gate apron reaches Assembly Street 12 m west of the trench.
      strips.unshift({road:item.id, a:{x:mouth.x-12*c,y:mouth.y-.035,z:mouth.z+12*s},
        b:mouth, width:6, flow:"both"});
    }
    return strips;
  }
  if (item.piece==="road" && residentialAlleys.has(item.id)) {
    // Both ends reach a lowered sidewalk crossing and the street center
    // 4.75 m beyond each apron end. The alley runs along local X.
    return [line(w/2+4.75,0,h,d)];
  }
  if (item.piece==="garage-apron" && /^sd-market-garage-ramp-\d+$/.test(item.id)) {
    // The editable ramp is a sheared slab. Recover its actual portals so
    // relocating or resizing a whole garage preserves its two-way entrance.
    const slab = item.parts[0];
    const top = (slab.position[1] + slab.size[1]/2) * h;
    const rise = (slab.rise ?? 0) * h;
    return [{road:item.id, a:local(-w/2, top-rise/2, 0), b:local(w/2, top+rise/2, 0),
      width:d, flow:"both"}];
  }
  if (item.piece==="garage-apron" && item.id==="sd-market-garage-b1-apron") {
    // Only the central aisle reaches the ramp. Stop before the rear wall.
    return [{road:item.id, a:local(-w/2,h,0), b:local(w/2-2.5,h,0), width:6.4, flow:"both"}];
  }
  if (item.piece==="garage-apron" && item.id.startsWith("resident-visitors-")) {
    // The first slab is the turning apron. Join its central entry to the
    // through alley at the front of the dropped edge.
    const slab=item.parts[0], mid=slab.position[2]*d, top=(slab.position[1]+slab.size[1]/2)*h;
    const center=local(0,top,mid);
    return [{road:item.id,a:local(-w/2,top,mid),b:local(w/2,top,mid),width:slab.size[2]*d,flow:"both"},
      {road:item.id,a:local(0,top,mid+slab.size[2]*d/2+1.75),b:center,width:4.2,flow:"both"}];
  }
  if (item.piece==="parking-structure" && (item.id==="p1-floor" || /^resident-(?:ash|magnolia)-aisle$/.test(item.id))) {
    return [line(w/2,0,h,6.4)];
  }
  if (downtownPavement(item)) {
    return downtownAsphaltSlabs(item).flatMap(part => {
      const [u, k, v] = part.position.map((n,i)=>n*item.size[i]);
      const [width, height, depth] = part.size.map((n,i)=>n*item.size[i]);
      const top = k+height/2;
      const cross = Math.max(width, depth) < 1.6*Math.min(width, depth);
      const strips: Corridor[] = [];
      if (cross || width > depth)
        strips.push({road:item.id, a:local(u-width/2,top,v), b:local(u+width/2,top,v), width:depth, flow:"both"});
      if (cross || depth > width)
        strips.push({road:item.id, a:local(u,top,v-depth/2), b:local(u,top,v+depth/2), width, flow:"both"});
      return strips;
    });
  }
  if (item.piece === "terrain-grid" && item.terrain?.trail && item.terrain.columns === 3) {
    const { points } = item.terrain;
    const at = (i: number) => local(points[i][0]*w, points[i][1]*h, points[i][2]*d);
    const strips: Corridor[] = [];
    for (let i=1; i+3<points.length; i+=3) {
      const width = Math.min(distance(at(i-1),at(i+1)), distance(at(i+2),at(i+4)));
      strips.push({road:item.id,a:at(i),b:at(i+3),width,flow:"both"});
    }
    if (strips.length > 1) {
      strips[0].trailEnd = "a";
      strips[strips.length-1].trailEnd = "b";
    }
    return strips;
  }
  if (item.model) {
    const asset = modelAsset(item.model.asset);
    if (!asset?.paths || !modelSolid("floor", item.model)) return [];
    return asset.paths.flatMap(path => ribbon(path.points, asset.size, path.width));
  }
  if (item.road) {
    const asset = roadAsset(item.road.asset);
    if (!asset || !item.road.collision.surface)
      return [];
    const { min, max } = asset.surface;
    const width = (max[0] - min[0]) * w / asset.size[0], length = (max[2] - min[2]) * d / asset.size[2];
    const height = max[1] * h / asset.size[1];
    if (asset.id === "intersection")
      return [line(width / 2, 0, height, length), line(0, length / 2, height, width)];
    const flow = item.road.variant.flow;
    const direction = flow === "one-way-reverse" ? "reverse" :
      flow === "one-way-forward" || (flow === "source" && asset.id === "road_narrow") ? "forward" : "both";
    // The road kit's normalized forward axis is local -Z.
    return [line(0, -length / 2, height, width, direction)];
  }
  if (item.piece === "garage-turn" || item.piece === "garage-ramp-turn") {
    // Preserve the 24 ft aisle as a fraction of the 60 or 84 ft module when resized.
    const wraps = item.piece === "garage-ramp-turn";
    const aisle = w * 2 / (wraps ? 7 : 5);
    const lines = [line(w / 2, 0, h, d)];
    for (const offset of wraps ? [-aisle / 2, w / 2 - aisle / 2] : [0]) {
      lines.push({road: item.id, a: local(offset, h, -d / 2), b: local(offset, h, d / 2), width: aisle, flow: "both"});
    }
    if (!wraps) {
      const apron = { center: local(0, h, 0) };
      for (const axis of lines) axis.apron = apron;
    }
    return lines;
  }
  if (item.piece === "intersection")
    return [line(w / 2, 0, h, d), line(0, d / 2, h, w)];
  if (["ramp", "ramp-low", "ramp-roof", "coastal-ramp", "launch-gallery"].includes(item.piece)) {
    const slope = item.parts.find(p => p.solid !== false && (p.shape === "wedge" || p.shape === "deck"));
    if (!slope) return [];
    // Wedges and suspended decks both rise from local +Z to -Z.
    const [u, v, t] = slope.position, [width, rise, run] = slope.size;
    const end = (sign: number) => local(u * w, (v + sign * rise / 2) * h, (t - sign * run / 2) * d);
    return [{ road: item.id, a: end(-1), b: end(1), width: width * w, flow: "both" }];
  }
  if (["road", "bridge-span", "landing-deck", "coastal-landing", "coastal-road", "coastal-bridge",
    "coastal-land-bridge", "coastal-broken-bridge", "canal-breakable", "canal-lift"].includes(item.piece)) {
    const slab = item.parts[0];
    if (slab?.shape !== "box" || slab.solid === false) return [];
    // The drawbridge pivots at its bank. Its deck center is half a leaf
    // beyond the origin. Short broken approaches still follow local Z.
    const [u, v, t] = slab.position, [width, height, depth] = slab.size;
    const alongX = ["canal-lift", "canal-breakable", "coastal-land-bridge"].includes(item.piece) ||
      ((item.piece === "coastal-road" || item.piece === "coastal-bridge") && w > d);
    const end = (sign: number) => local((u + (alongX ? sign * width / 2 : 0)) * w,
      (v + height / 2) * h, (t + (alongX ? 0 : sign * depth / 2)) * d);
    return [{ road: item.id, a: end(-1), b: end(1), width: alongX ? depth * d : width * w, flow: "both" }];
  }
  // The Sweetwater viaduct uses local X for the deck run at every grade.
  // Its grouped sleepers and girders do not describe independent tracks.
  if (item.piece === "trolley-track" && /^south-bay-river-trolley-\d+$/.test(item.id)) {
    const halfRise = (item.parts[0].rise ?? 0) * h / 2;
    return [{
      road: item.id, a: local(-w/2,-halfRise,0), b: local(w/2,halfRise,0),
      width: d, flow: "both", mode: "trolley", centers: [d*2/8.9], endpointsOnly: true,
    }];
  }
  if (item.piece === "excavated-road" || item.piece === "trolley-track" || item.piece === "exchange-ramp") {
    const run = excavationRun(item);
    if (!run)
      return [];
    const { a, b, width } = run;
    if(item.piece==="trolley-track" && item.id.startsWith("mts-track-") && pairedTrack(width))
      return [{road:item.id,a:point(a),b:point(b),width,flow:"both",mode:"trolley",centers:[trackOffset]}];
    const throughWidth = hasCurbParking(item.id) ? (item.parts[0].rise ? d : w) - 2 * bayWidth : width;
    return [{ road: item.id, a: point(a), b: point(b), width: throughWidth, flow: freewayRampId(item.id) ? "forward" : "both",
      divided: item.parts.some(p=>p.solid!==false && p.color==="#a9a69e"), mode: item.piece === "trolley-track" ? "trolley" : "road",
      ramp: item.piece === "exchange-ramp" && a[1] !== b[1],
      endLanding: item.id.startsWith("bin-city-") && item.parts[0].rise ? (Math.hypot(b[0]-a[0],b[2]-a[2])-item.parts[0].size[0]*w)/2 : undefined,
      slabWidth: item.piece === "excavated-road" && a[1] === b[1] ? w : undefined }];
  }
  const asset = kitAsset(item.piece);
  if (asset?.sockets.length !== 2)
    return [];
  const [a, b] = asset.sockets;
  const samples = (measured as Record<string, number[][]>)[item.piece] ?? [a.position, b.position];
  return ribbon(samples, asset.size, Math.min(a.widthM, b.widthM));
}
export const hasDrivingSurface = (item: LayoutObject) => drivingCorridors(item).length > 0;
const seam = .14, grade = .25;

// Harbor Exchange ramps end at the side of the elevated slab, perpendicular
// to its axis. Only the inside half of a corner mouth is backed by the slab.
// Move the approach into that half and continue level to the bridge axis.
function connectCornerRamps(roads: Corridor[]) {
  const decks = roads.filter(r => r.slabWidth);
  for (const ramp of roads.filter(r => r.ramp)) {
    const top = ramp.a.y > ramp.b.y ? "a" : "b";
    const high = ramp[top], low = ramp[top === "a" ? "b" : "a"];
    const run = Math.hypot(high.x - low.x, high.z - low.z);
    const rx = (high.x - low.x) / run, rz = (high.z - low.z) / run;
    const width = ramp.width / 2;
    if (width < 2.2) continue;
    for (const deck of decks) {
      if (Math.abs(high.y - deck.a.y) > grade) continue;
      const side = distance(high, deck.a) < distance(high, deck.b) ? "a" : "b";
      const corner = deck[side], far = deck[side === "a" ? "b" : "a"];
      const span = distance(corner, far);
      const ux = (far.x - corner.x) / span, uz = (far.z - corner.z) / span;
      const reach = deck.slabWidth! / 2;
      if (span < width || Math.abs(rx * ux + rz * uz) > .001 ||
        Math.hypot(high.x + rx * reach - corner.x, high.z + rz * reach - corner.z) > seam) continue;
      const inset = (p: LanePoint) => ({ x: p.x + ux * width / 2, y: p.y, z: p.z + uz * width / 2 });
      ramp[top] = inset(high);
      ramp.width = width;
      deck[side] = inset(corner);
      roads.push({ road: deck.road, a: ramp[top], b: deck[side], width, flow: "both" });
      break;
    }
  }
}

// A right-hand ramp starts on the through lane rather than on the median.
// Restore its logical junction from the surveyed pair of perpendicular offsets;
// the lane trim keeps the driven turn on the correct side of the divider.
function freewaySlipMouths(roads:Corridor[]) {
  const attachments=new Map<string,LanePoint>();
  const freeway=roads.filter(r=>r.divided);
  if(!freeway.length)return attachments;
  const ends=new Map<string,{arm:Corridor; index:number; exiting:boolean}>();
  for(const arm of roads){
    const match=freewayRampId(arm.road);
    if(!match)continue;
    const exiting=match[3]==="off", index=Number(match[4]);
    if(!Number.isSafeInteger(index) || (exiting && index!==0))continue;
    const id=arm.road.slice(0,arm.road.lastIndexOf("-"));
    if(index>(ends.get(id)?.index??-1))ends.set(id,{arm,index,exiting});
  }
  for(const {arm,exiting} of ends.values()){
    const end=exiting?"a":"b",mouth=arm[end];
    for(const segment of freeway){
      const dx=segment.b.x-segment.a.x,dz=segment.b.z-segment.a.z,span=Math.hypot(dx,dz);
      const station=[segment.a,segment.b].find(p=>{
        const ux=mouth.x-p.x,uz=mouth.z-p.z,lateral=Math.hypot(ux,uz);
        return Math.abs(p.y-mouth.y)<.12 && lateral>=segment.width*.23 && lateral<=segment.width*.49 &&
          Math.abs(ux*dx+uz*dz)/span<.3;
      });
      if(!station)continue;
      arm[end]=station;
      attachments.set(arm.road,station);
      break;
    }
  }
  return attachments;
}

type Cut = {
  t: number;
  node: number;
};

// The trail mesh stops at the asphalt edge. Extend its lane across only
// the paved half-width, and only at a flush, perpendicular, level mouth.
function joinTrailMouths(roads: Corridor[], objects: readonly LayoutObject[]) {
  const ends = roads.filter(r=>r.trailEnd);
  if (!ends.length) return;
  // A flush trail can also end directly on the side of a garage landing.
  // Reserve more of that short cross aisle for the turn into the main road.
  for (const axis of roads) {
    if (!axis.apron) continue;
    for (const trail of ends) {
      const mouth = trail[trail.trailEnd!];
      if (distance(mouth, axis.a) < seam || distance(mouth, axis.b) < seam)
        axis.apron.entry = mouth;
    }
  }
  const paved = new Set(objects.filter(o=>o.piece==="road").map(o=>o.id));
  const links = roads.filter(r=>paved.has(r.road));
  for (const trail of ends) {
    const side = trail.trailEnd!, p = trail[side], back = trail[side==="a"?"b":"a"];
    for (const road of links) {
      const dx=road.b.x-road.a.x, dz=road.b.z-road.a.z;
      const t=((p.x-road.a.x)*dx+(p.z-road.a.z)*dz)/(dx*dx+dz*dz);
      if (t<0 || t>1) continue;
      const q=interpolate(road.a,road.b,t), gap=Math.hypot(p.x-q.x,p.z-q.z);
      if (Math.abs(gap-road.width/2)>.03 || Math.abs(q.y-p.y)>.05) continue;
      if ((p.x-q.x)*(back.x-p.x)+(p.z-q.z)*(back.z-p.z) < .995*gap*Math.hypot(back.x-p.x,back.z-p.z)) continue;
      trail[side]=q;
      break;
    }
  }
}

export function buildDrivingMap(objects: readonly LayoutObject[], closed: ReadonlySet<string> = new Set()): DrivingMap {
  const roads = objects.filter(item => !closed.has(item.id)).flatMap(drivingCorridors).filter(r => distance(r.a, r.b) > .24 && r.width >= 2.2);
  const freewayMouths=freewaySlipMouths(roads);
  joinTrailMouths(roads, objects);
  connectCornerRamps(roads);
  const roadBlocked = laneObstacles(objects, closed, .85, 1.5);
  const railBlocked = roads.some(r => r.mode === "trolley") ? laneObstacles(objects, closed, 1.25, 3.7) : roadBlocked;
  const junctions: LanePoint[] = [], cuts: Cut[][] = roads.map(() => []);
  const buckets = new Map<string, number[]>();
  const modes: Transport[] = [];
  function node(p: LanePoint, mode: Transport) {
    const bx = Math.floor(p.x), bz = Math.floor(p.z);
    for (let i = bx - 1; i <= bx + 1; i++)
      for (let j = bz - 1; j <= bz + 1; j++) {
        for (const id of buckets.get(i + "," + j) ?? []) {
          const n = junctions[id];
          if (modes[id] === mode && Math.abs(n.y - p.y) <= grade && Math.hypot(n.x - p.x, n.z - p.z) <= seam)
            return id;
        }
      }
    modes.push(mode);
    const id = junctions.push(p) - 1, key = bx + "," + bz;
    if (!buckets.has(key))
      buckets.set(key, []);
    buckets.get(key)!.push(id);
    return id;
  }
  function cut(i: number, t: number, id: number) {
    if (!cuts[i].some(c => c.node === id))
      cuts[i].push({ t, node: id });
  }
  roads.forEach((r, i) => { cut(i, 0, node(r.nodeA ?? r.a, r.mode ?? "road")); cut(i, 1, node(r.nodeB ?? r.b, r.mode ?? "road")); });
  function join(i: number, t: number, j: number, u: number) {
    if ((roads[i].endpointsOnly && t>.00001 && t<.99999) || (roads[j].endpointsOnly && u>.00001 && u<.99999)) return;
    if ((roads[i].mode ?? "road") !== (roads[j].mode ?? "road"))
      return;
    if (t < -.00001 || t > 1.00001 || u < -.00001 || u > 1.00001)
      return;
    t = Math.max(0, Math.min(1, t));
    u = Math.max(0, Math.min(1, u));
    if (roads[i].mode === "trolley" && ((t > .001 && t < .999) || (u > .001 && u < .999)))
      return;
    const p = interpolate(roads[i].a, roads[i].b, t), q = interpolate(roads[j].a, roads[j].b, u);
    if (Math.abs(p.y - q.y) > grade || Math.hypot(p.x - q.x, p.z - q.z) > seam)
      return;
    const id = node(interpolate(p, q, .5), roads[i].mode ?? "road");
    cut(i, t, id);
    cut(j, u, id);
  }
  // Sweep in X; a road on a bridge only joins another surface at the same elevation.
  const order = roads.map((r, i) => ({ i, min: Math.min(r.a.x, r.b.x), max: Math.max(r.a.x, r.b.x) })).sort((a, b) => a.min - b.min);
  for (const [index, left] of order.entries()) {
    const i = left.i, a = roads[i], ax = a.b.x - a.a.x, az = a.b.z - a.a.z;
    for (let k = index + 1; k < order.length && order[k].min <= left.max + seam; k++) {
      const j = order[k].i, b = roads[j];
      if (Math.min(a.a.z, a.b.z) > Math.max(b.a.z, b.b.z) + seam || Math.min(b.a.z, b.b.z) > Math.max(a.a.z, a.b.z) + seam)
        continue;
      const bx = b.b.x - b.a.x, bz = b.b.z - b.a.z, dx = b.a.x - a.a.x, dz = b.a.z - a.a.z, determinant = ax * bz - az * bx;
      if (Math.abs(determinant) > .0001) {
        join(i, (dx * bz - dz * bx) / determinant, j, (dx * az - dz * ax) / determinant);
      }
      else {
        for (const t of [0, 1]) {
          const p = interpolate(a.a, a.b, t);
          join(i, t, j, ((p.x - b.a.x) * bx + (p.z - b.a.z) * bz) / (bx * bx + bz * bz));
          const q = interpolate(b.a, b.b, t);
          join(i, ((q.x - a.a.x) * ax + (q.z - a.a.z) * az) / (ax * ax + az * az), j, t);
        }
      }
    }
  }
  // A ground intersection can join surfaces within the seam tolerance at
  // different heights. Keep each approach on its own asphalt until the turn.
  const deckJunctions = new Set(cuts.flatMap((nodes,i) => roads[i].deck ? nodes.map(cut => cut.node) : []));
  const lanes: DrivingLane[] = [], exits: number[][] = junctions.map(() => []);
  const yieldEntries: number[]=[];
  const ranks=new Map<DrivingLane,{index:number;count:number}>();
  const southBayLanes=new Map<DrivingLane,SouthBayLaneIdentity>();
  const portals=new Map<DrivingLane,{start:LanePoint;end:LanePoint}>();
  function lane(road: Corridor, from: number, to: number, index = 0, reverse = false) {
    const override = road.nodeA || road.nodeB;
    const a = override ? reverse ? road.b : road.a : junctions[from];
    const b = override ? reverse ? road.a : road.b : junctions[to];
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    if (length < .2)
      return;
    // Swing wide only on entry from the trail. The opposing lane keeps
    // its normal offset. Equal trims here can make the GPS curve double
    // back and aim the returning car at the viaduct's center divider.
    const apron = road.apron?.entry ? road.apron : undefined;
    const entering = apron?.entry && distance(a, apron.entry) < seam;
    const offset = road.centers ? road.centers[index] : road.deck ? road.width * (index ? 3/8 : 1/8) : road.flow === "both" && road.mode !== "trolley" ? Math.min(road.width * .24, entering ? .55 : 2.5) : 0;
    const rightX = -(b.z - a.z) * offset / length, rightZ = (b.x - a.x) * offset / length;
    const shift = (p: LanePoint) => {
      let y = p.y;
      if (deckJunctions.has(from) || deckJunctions.has(to)) {
        const dx = road.b.x-road.a.x, dz = road.b.z-road.a.z;
        const t = ((p.x-road.a.x)*dx + (p.z-road.a.z)*dz)/(dx*dx+dz*dz);
        y = road.a.y+t*(road.b.y-road.a.y);
      }
      // The park streets level out for the last few metres. A straight
      // interpolation sinks the turning path into the uphill landing.
      if(road.endLanding && length>2*road.endLanding){
        const u=(Math.hypot(p.x-a.x,p.z-a.z)-road.endLanding)/(length-2*road.endLanding);
        y=a.y+(b.y-a.y)*Math.max(0,Math.min(1,u));
      }
      if(road.outerMerge && road.centers && index>0 && index===road.centers.length-1){
        const [first,last]=road.outerMerge;
        const t=Math.hypot(p.x-a.x,p.z-a.z)/length;
        const amount=(first+(last-first)*t)*(offset-road.centers[index-1])/length;
        return onDeck({x:p.x+rightX+(b.z-a.z)*amount,y,z:p.z+rightZ-(b.x-a.x)*amount},road.deck);
      }
      return onDeck({x:p.x+rightX, y, z:p.z+rightZ},road.deck);
    };
    // Reserve asphalt on either side of the junction for the steering arc.
    // Keep the center of a change within 8 m of either adjacent lane
    // for GPS acquisition. Leave short segments and local streets alone.
    const weave=road.southBay && weaveLinks.has(road.southBay.forwardEdge);
    const trim = weave && length>=31 ? 7.65/length : Math.min(7, length * .30) / length;
    const inset = (p: LanePoint) => apron
      ? Math.min(7 / length, distance(p, apron.center) < seam ? .76 : .12)
      : trim;
    const start = shift(interpolate(a, b, inset(a))), end = shift(interpolate(a, b, 1 - inset(b)));
    if ((road.mode === "trolley" ? railBlocked : roadBlocked)(start, end, road.road))
      return;
    exits[from].push(lanes.length);
    const entry: DrivingLane = { mode: road.mode ?? "road", road: road.road, from, to, start, end, length: distance(start, end), next: [] };
    if (road.deck) bindDeckPanel(entry,road.deck);
    if (road.centers) ranks.set(entry,{index,count:road.centers.length});
    portals.set(entry,{start:shift(a),end:shift(b)});
    if (road.southBay) southBayLanes.set(entry,{
      edge:reverse ? road.southBay.reverseEdge! : road.southBay.forwardEdge,
      kind:road.southBay.kind,index,count:road.centers?.length??1,
      externalRoadPrefixes:road.southBay.externalRoadPrefixes,
    });
    if (road.yieldAtEnd && distance(b,road.b)<seam) yieldEntries.push(lanes.length);
    lanes.push(entry);
  }
  roads.forEach((road, i) => {
    const ordered = cuts[i].sort((a, b) => a.t - b.t);
    for (let k = 1; k < ordered.length; k++) {
      const a = ordered[k - 1].node, b = ordered[k].node;
      const count=road.centers?.length??(road.deck?2:1);
      for(let index=0;index<count;index++)if(road.flow!=="reverse")lane(road,a,b,index);
      for(let index=0;index<count;index++)if(road.flow!=="forward")lane(road,b,a,index,true);
    }
  });
  for (const l of lanes)
    l.next = exits[l.to].filter(id => {
      const next = lanes[id];
      if (next.to === l.from)
        return false;
      const beforeSouthBay=southBayLanes.get(l),afterSouthBay=southBayLanes.get(next);
      if(!southBayMovementAllowed(beforeSouthBay,afterSouthBay,l.road,next.road))return false;
      // A survey seam on a through road is not a license to cut across
      // three lanes. Follow the same lane around short bends and approach
      // one adjacent lane at a time where both links have room.
      const prior=ranks.get(l),after=ranks.get(next);
      const freewayBoundary = beforeSouthBay && afterSouthBay
        ? [beforeSouthBay.kind,afterSouthBay.kind].every(kind=>kind==='freeway'||kind==='transition')
        : !!(beforeSouthBay || afterSouthBay) && (beforeSouthBay ? next.road : l.road).startsWith('bi-i5-');
      if (freewayBoundary && prior && after && prior.count!==after.count) {
        const heading=((l.end.x-l.start.x)*(next.end.x-next.start.x)+(l.end.z-l.start.z)*(next.end.z-next.start.z))/(l.length*next.length);
        // A three-to-four-lane boundary keeps each existing physical lane.
        // The additional lane becomes reachable along the wider carriageway.
        // Match the outside-to-inside taper by physical rank first. On this
        // bend adjacent chord normals differ even at a common cross section.
        const taper = beforeSouthBay?.edge==='i5-south-3' && afterSouthBay?.edge==='i5-south-taper'
          || beforeSouthBay?.edge==='sr54-west-8' && afterSouthBay?.edge==='sr54-west-taper'
          || beforeSouthBay?.edge==='i5-north-5-merge' && afterSouthBay?.edge==='i5-north-5-taper'
          || beforeSouthBay?.edge==='i5-north-5-taper' && afterSouthBay?.edge==='i5-north-5';
        const limit = taper ? (prior.index===after.count ? 4 : 1.5) : 1;
        if(heading>.8 && distance(portals.get(l)!.end,portals.get(next)!.start)>limit)return false;
      }
      if (!!beforeSouthBay !== !!afterSouthBay) {
        if (beforeSouthBay?.edge.startsWith('otay-') &&
          (distance(portals.get(l)!.end,portals.get(next)!.start)>1.6 ||
           (l.end.x-l.start.x)*(next.end.x-next.start.x)+(l.end.z-l.start.z)*(next.end.z-next.start.z)<=0))
          return false;
        const external=beforeSouthBay ? next.road : l.road;
        if(external.startsWith("bi-i5-") &&
          (l.end.x-l.start.x)*(next.end.x-next.start.x)+(l.end.z-l.start.z)*(next.end.z-next.start.z)<=0)return false;
      }
      if(prior && after && prior.count===after.count && prior.index!==after.index) {
        const heading=((l.end.x-l.start.x)*(next.end.x-next.start.x)+(l.end.z-l.start.z)*(next.end.z-next.start.z))/(l.length*next.length);
        if(heading>.8 && (Math.abs(prior.index-after.index)>1 || Math.min(l.length,next.length)<15))return false;
      }
      const merge=freewayMouths.get(l.road)??freewayMouths.get(next.road);
      if (merge && distance(merge,junctions[l.to])<seam) {
        if (freewayMouths.has(l.road) && freewayMouths.has(next.road)) return false;
        const heading=(l.end.x-l.start.x)*(next.end.x-next.start.x)+(l.end.z-l.start.z)*(next.end.z-next.start.z);
        if (heading<=0) return false;
      }
      const blocked = l.mode === "trolley" ? railBlocked : roadBlocked;
      let previous = l.end;
      for (const p of laneTurn(l, next)) {
        if (blocked(previous, p, l.road, next.road))
          return false;
        previous = p;
      }
      return true;
    });
  const yielding=new Set(yieldEntries);
  for (const i of yieldEntries) {
    const entry=lanes[i];
    entry.yieldTo=lanes.flatMap((other,j)=>other.to===entry.to && !yielding.has(j) ? [j] : []);
  }
  const map: DrivingMap = { version: 1, junctions, lanes };
  roadBlockers.set(map, roadBlocked);
  return map;
}

const weaveLinks=new Set(['i5-south-approach','i5-south-e-approach','i5-south-2',
  'i5-south-3','i5-south-taper','sr54-east-1','sr54-east-2']);

export function laneTurn(a: DrivingLane, b: DrivingLane): LanePoint[] {
  // With near-parallel freeway tangents the longer corner handles
  // concentrate an entire lane change into the middle of the turn.
  const edge=southBayNavigationSection(a.road)?.forwardEdge;
  const weave=edge && weaveLinks.has(edge) &&
    (a.road===b.road || southBayNavigationSection(b.road)?.forwardEdge==='i5-south-taper');
  const reach = distance(a.end, b.start) * (weave ? .33 : .45);
  const c = interpolate(a.end, a.start, -reach / a.length), d = interpolate(b.start, b.end, -reach / b.length);
  const steps = Math.max(2, Math.ceil(distance(a.end, b.start) / 1.4));
  return Array.from({ length: steps }, (_, i) => {
    const t = (i + 1) / steps;
    const p = interpolate(a.end, c, t), q = interpolate(c, d, t), r = interpolate(d, b.start, t);
    return onDeck(interpolate(interpolate(p, q, t), interpolate(q, r, t), t),laneDeck(a),laneDeck(b));
  });
}
