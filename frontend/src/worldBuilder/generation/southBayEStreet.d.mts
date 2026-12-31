import type { SouthBayRoad } from "./southBayCorridors.ts";

type Point = [number, number, number];

export interface EStreetMergePort {
  fromRoad: string;
  toRoad: string;
  toRow: number;
  toStation: number;
  laneOffset: number;
  point: Point;
}

export interface EStreetDelta {
  roads: SouthBayRoad[];
  mergePorts: EStreetMergePort[];
  crossings: { upperRoad: string; lowerRoad: string }[];
}

export interface EStreetSource {
  roads: SouthBayRoad[];
  terrain: {
    bounds: { west: number; east: number; north: number; south: number };
    columns: number;
    rows: number;
    heights: readonly number[];
  };
  nodes: readonly unknown[];
  edges: readonly unknown[];
  connections: readonly unknown[];
  routes: readonly unknown[];
  supports: readonly unknown[];
  aprons: readonly unknown[];
}

export function buildEStreetBraid(roads: readonly SouthBayRoad[]): EStreetDelta;
export function applyEStreetBraid<T extends EStreetSource>(source: T): T;
