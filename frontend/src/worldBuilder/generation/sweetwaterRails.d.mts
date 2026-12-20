import type { BayPart } from "../scene/sweetwaterGeometry.ts";
export function sweetwaterRails(): BayPart[];
export function sweetwaterRailApproachPort(side: "north" | "south", z: number): {point:[number,number,number];tangent:[number,number];curvature:number;grade:number};
