import catalog from "../../worldBuilder/roads/southBayRoadSections.json" with { type: "json" };
import type { LayoutObject, V3 } from "../../worldBuilder/document/layoutDocument.ts";
import type { Corridor, LanePoint } from "./drivingLanes.ts";
import type { DeckPanel } from "./viaductLaneSurface.ts";

/** Derived with the installed road meshes; no commercial art or build-time terrain data. */
export type SouthBayNavigationSection = {
  roadId: string;
  kind: string;
  first: boolean;
  last: boolean;
  startStation: number;
  endStation: number;
  lanes: {forward: number; backward: number};
  width: number;
  forwardEdge: string;
  reverseEdge?: string;
  sourceSize: V3;
  /** Normalized offsets from each actual pavement row's midpoint. */
  offsets: V3[];
  centers: number[];
  nodeStart?: V3;
  nodeEnd?: V3;
  externalRoadPrefixes: string[];
  /** Reconciled legacy streets keep their existing unrestricted local identity. */
  legacyApproach?: boolean;
};
export type SouthBayLaneIdentity = {
  edge: string;
  kind: string;
  index: number;
  count: number;
  externalRoadPrefixes: readonly string[];
};

const sections = catalog.sections as unknown as Record<string, SouthBayNavigationSection>;
const movements = new Set(catalog.connections.map(pair => pair.join("\n")));

export function southBayNavigationSection(id: string) { return sections[id]; }

/** The authored freeway axis follows its outside lane, where the ramp sockets meet. */
export function southBayDrivingCorridors(item: LayoutObject): Corridor[] | undefined {
  const section = sections[item.id];
  if (!section) return;
  const terrain = item.terrain;
  // Archived/source layouts can still contain the original boxed approaches
  // under these stable IDs. Their ordinary street resolver remains authoritative.
  if (section.legacyApproach && !terrain) return;
  if (!terrain || terrain.columns !== 2 || terrain.points.length !== section.offsets.length * 2)
    return [];
  const angle = item.yaw * Math.PI / 180, cosine = Math.cos(angle), sine = Math.sin(angle);
  const local = (p: V3): LanePoint => {
    const [x, y, z] = p.map((n, i) => n * item.size[i]);
    return {x: item.position[0] + cosine*x + sine*z, y: item.position[1] + y,
      z: item.position[2] - sine*x + cosine*z};
  };
  const edges: [LanePoint, LanePoint][] = [];
  const guides: LanePoint[] = [];
  for (let i = 0; i < section.offsets.length; i++) {
    const a = terrain.points[i*2], b = terrain.points[i*2+1];
    edges.push([local(a), local(b)]);
    guides.push(local(a.map((n, axis) => (n + b[axis])/2 + section.offsets[i][axis]) as V3));
  }
  const result: Corridor[] = [];
  for (let i = 1; i < guides.length; i++) {
    const a = guides[i-1], b = guides[i];
    if (Math.hypot(b.x-a.x, b.z-a.z) < .24) continue;
    const sourceA = terrain.points[(i-1)*2], sourceB = terrain.points[i*2];
    const dx = (sourceB[0]-sourceA[0])*section.sourceSize[0];
    const dz = (sourceB[2]-sourceA[2])*section.sourceSize[2];
    const sourceLength = Math.hypot(dx, dz);
    const scale = sourceLength > 1e-8 ? Math.hypot(
      dz/sourceLength*item.size[0]/section.sourceSize[0],
      dx/sourceLength*item.size[2]/section.sourceSize[2]) : 1;
    const width = Math.min(...[edges[i-1], edges[i]].map(([p,q]) => Math.hypot(p.x-q.x,p.z-q.z)));
    result.push({road: item.id, a, b, width,
      flow: section.reverseEdge ? "both" : "forward", endpointsOnly: true,
      centers: section.centers.map(center => center*scale),
      deck: [...edges[i-1], ...edges[i]] as DeckPanel,
      ...(!section.legacyApproach && {southBay: {forwardEdge: section.forwardEdge, reverseEdge: section.reverseEdge,
        kind: section.kind, externalRoadPrefixes: section.externalRoadPrefixes}}),
    });
  }
  // Give the last westbound lane the length of its taper to move left.
  // Waiting for the socket alone makes a full lane change in just 5 m.
  if (section.last && (section.forwardEdge === 'sr54-west-8' || section.forwardEdge === 'sr54-west-taper')) {
    let remaining=0;
    const slide=(s:number)=>{
      const t=Math.max(0,1-s/36);
      return t*t*(3-2*t);
    };
    for (let i=result.length-1;i>=0;i--) {
      const segment=result[i], {a,b}=segment;
      const end=slide(remaining);
      remaining+=Math.hypot(b.x-a.x,b.z-a.z);
      if (end>0) segment.outerMerge=[slide(remaining),end];
    }
  }
  // The retained I-5 uses a shared two-way junction centre. These overrides
  // connect that logical node while the lane remains on its own carriageway.
  if (result.length && section.nodeStart) result[0].nodeA = local(section.nodeStart);
  if (result.length && section.nodeEnd) result[result.length-1].nodeB = local(section.nodeEnd);
  return result;
}

export function southBayMovementAllowed(a: SouthBayLaneIdentity | undefined,
    b: SouthBayLaneIdentity | undefined, fromRoad: string, toRoad: string): boolean {
  if (!a && !b) return true;
  if (!a || !b) {
    const own = a ?? b!;
    const external = a ? toRoad : fromRoad;
    // The public cross-bay tunnel meets the retained Sweetwater Road row.
    // Only that surface-street socket admits this external road in either direction.
    if(external==="south-bay-tube-road-23" && (own.edge==="street-22:forward" || own.edge==="street-22:reverse"))return true;
    return own.externalRoadPrefixes.some(prefix => external.startsWith(prefix));
  }
  if (a.edge !== b.edge && !movements.has(a.edge + "\n" + b.edge)) return false;
  // Match paired lanes in travel order. The westbound return lands after the
  // eastbound exit, and the two flyovers never connect at a crossing.
  if (a.edge !== b.edge) {
    switch (a.edge + ">" + b.edge) {
      case "i5-south-e-approach>ramp-i5-e-street":
      case "i5-south-approach>ramp-i5-sr54-2":
      case "sr54-west-6>ramp-i5-sr54-3":
        return a.index === a.count - 2 + b.index;
      case "ramp-i5-sr54-4>ramp-sr54-e-street":
        return a.index === 1;
      case "ramp-sr54-e-street>ramp-e-street-signal":
        return b.index === 1;
      case "ramp-i5-sr54-4>ramp-sr54-i5-landing":
      case "ramp-i5-e-street>ramp-e-street-signal":
        return a.index === b.index;
      case "i5-south-3>i5-south-taper":
        return b.index === Math.min(a.index,b.count-1);
      // Change left within the taper. At its tip the fifth lane is
      // already the H Street departure and must not cut across the gore.
      case "i5-south-taper>i5-south-4":
        return b.index === a.index;
      case "i5-south-taper>ramp-h-i5-off-s":
        return a.index === 4;
      case "ramp-sr54-i5-landing>i5-south-3":
      case "ramp-i5-sr54-3>i5-north-5-merge":
        return b.index === b.count - 2 + a.index;
      case "i5-north-4-after-e-merge>i5-north-5-merge":
        return a.index === b.index;
      case "i5-north-5-merge>i5-north-5-taper":
      case "i5-north-5-taper>i5-north-5":
      case "sr54-west-8>sr54-west-taper":
      case "sr54-west-taper>ramp-i5-sr54-4":
        return b.index === Math.min(a.index,b.count-1);
      case "ramp-i5-sr54-1-after-e-merge>sr54-east-2":
        return b.index === a.index+2;
      case "ramp-i5-sr54-1>ramp-i5-sr54-1-after-e-merge":
        return b.index === 0;
      case "e-street-to-sr54-east>ramp-i5-sr54-1-after-e-merge":
        return b.index === 1;
      case "ramp-e-street-signal>e-street-bridge:forward":
        return a.index === 0;
      case "ramp-e-street-signal>e-street-west:reverse":
        return a.index === 1;
      case "i5-south-2>i5-south-e-approach":
      case "i5-south-e-approach>i5-south-braid":
      case "i5-south-braid>i5-south-3":
      case "ramp-i5-sr54-2>sr54-east-1":
      case "sr54-east-1>sr54-east-2":
      case "i5-south-approach>i5-south-2":
        return a.index === b.index;
    }
  }
  // A connector reaches the outside lane. Other lanes approach it through a
  // supported lane change, rather than jumping across a whole carriageway.
  if (a.kind === "freeway" && b.kind === "ramp" && a.index !== a.count-1) return false;
  if (a.kind === "ramp" && b.kind === "freeway" && b.index !== b.count-1) return false;
  return true;
}
