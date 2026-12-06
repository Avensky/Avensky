import type { LayoutGroup } from "../document/layoutDocument.ts";
import type { geoRoads } from "./geoRoads.ts";
import type { Point, StreetGraph } from "./geoStreets.ts";

export type StreetSketch = [name: string, start: Point, end: Point];
const harborLongitude = -117.17335;
const crossings = [
  ["Harbor Gardens Way", -117.17113, 32.71795],
  ["Pier C Street", -117.17128, 32.71690],
  ["Broadway Pier Approach", -117.17143, 32.71585],
] as const;

// The road ends share the same surveyed game points as Pacific Highway.
// Each of the three junctions can be used to enter or leave the waterfront.
export const harborStreets: StreetSketch[] = [
  ["Harbor Drive", [harborLongitude, crossings[0][2]], [harborLongitude, crossings[2][2]]],
  ...crossings.map(([name, longitude, latitude]): StreetSketch =>
    [name, [harborLongitude, latitude], [longitude, latitude]]),
];

export const depotId = "geo-depot-quarter";
export const waterfrontId = "geo-waterfront";

export function waterfrontDistricts(graph: StreetGraph, streets: ReturnType<typeof geoRoads>) {
  const groups: LayoutGroup[] = [
    { kind: "district", parentId: null, id: depotId, name: "Depot Quarter", objectIds: [] },
    { kind: "district", parentId: null, id: waterfrontId, name: "Waterfront", objectIds: [] },
  ];
  const harborNodes = new Set<number>();
  const waterfrontEdges = new Set<number>();
  const gateways = new Map<number, string>();
  const coast = new Set(harborStreets.map(([name]) => name));

  for (const [i, edge] of graph.edges.entries()) {
    if (!coast.has(edge.name)) continue;
    waterfrontEdges.add(i);
    if (edge.name === "Harbor Drive") {
      harborNodes.add(edge.a);
      harborNodes.add(edge.b);
    } else {
      const inland = graph.nodes[edge.a][0] > graph.nodes[edge.b][0] ? edge.a : edge.b;
      gateways.set(inland, edge.name + " gateway");
    }
  }
  for (const [i, pieces] of streets.objectsByEdge.entries()) {
    const district = waterfrontEdges.has(i) ? groups[1] : groups[0];
    district.objectIds.push(...pieces.map(piece => piece.id));
  }
  for (const [i, apron] of streets.junctions.entries()) {
    const gateway = gateways.get(i);
    if (gateway) apron.name = gateway;
    groups[harborNodes.has(i) ? 1 : 0].objectIds.push(apron.id);
  }
  return { groups, isWaterfrontBlock: (ring: number[]) => ring.some(i => harborNodes.has(i)) };
}
