import type { V3 } from "../document/layoutDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { auditRoadNetwork, type RoadNode, type RoadV3 } from "./regionalRoadNetwork.ts";
import type { DistrictLink } from "./roadClearance.ts";
import { roadProfile } from "./roadProfiles.ts";

type MouthDesign = {
  movement: "merge" | "diverge";
  mainLevel: number;
  rampLevel: number;
  permitted: boolean;
  taperM: number;
  gradeAlongZ: number;
};

/** Offline right-hand mouth in local metres. The common seam is at z=0.
 * Use navigation ribbons ONLY for buildDrivingMap. The widening apron is
 * the sole physical pavement, including where the paths coincide.
 */
export function syntheticRampMouth(design: MouthDesign) {
  const { movement, mainLevel, rampLevel, permitted, taperM, gradeAlongZ } = design;
  if (permitted !== true || (movement !== "merge" && movement !== "diverge"))
    throw Error("Explicit permitted movement required");
  if (!Number.isSafeInteger(mainLevel) || mainLevel !== rampLevel)
    throw Error("Mouth requires matching explicit levels");
  const { laneWidth, shoulder } = roadProfile("section-freeway-4")!;
  const widthM = laneWidth + 2 * shoulder;
  if (!Number.isFinite(taperM) || taperM < widthM || !Number.isFinite(gradeAlongZ))
    throw Error("Invalid taper or grade");

  const merge = movement === "merge";
  const id = `trial-${movement}-level-${mainLevel}`;
  const point = (z: number, x = 0): V3 => [x, gradeAlongZ * z, z];
  // Cubic with zero lateral derivative at both parallel tangents.
  const ramp = Array.from({ length: 13 }, (_, i) => {
    const t = i / 12;
    return point(t * taperM, (merge ? 1 : -1) * widthM * t * t * (3 - 2 * t));
  });
  const stem = point(-24), fork = point(0), through = point(taperM);
  const nodes: RoadNode[] = [
    { id: id + "-stem", position: stem, kind: "district_gateway" },
    { id: id + "-fork", position: fork, kind: movement },
    { id: id + "-through", position: through, kind: "district_gateway" },
    { id: id + "-branch", position: ramp[ramp.length - 1], kind: "district_gateway" }
  ];
  function arm(name: string, a: string, b: string, path: V3[]): DistrictLink {
    return {
      id: id + "-" + name, kind: name === "ramp" ? "motorway_link" : "motorway",
      from: id + "-" + (merge ? b : a), to: id + "-" + (merge ? a : b),
      fromLevel: mainLevel, toLevel: mainLevel, lanes: 1, widthM,
      direction: "one_way", path: merge ? path.slice().reverse() : path
    };
  }
  const links = [
    arm("common", "stem", "fork", [stem, fork]),
    arm("main", "fork", "through", [fork, through]),
    arm("ramp", "fork", "branch", ramp)
  ];
  const network = { nodes, links, destinations: [] };
  const issues = auditRoadNetwork(network);
  if (issues.length) throw Error(issues[0].code + " " + issues[0].detail);

  function strip(key: string, path: readonly RoadV3[], traffic: "apron" | "one-way" | "yield") {
    const physical = traffic === "apron";
    const rows = path.map(([x,y,z]) => {
      const left = physical ? Math.min(0,x) : x;
      const right = physical ? Math.max(0,x) : x;
      const row: V3[] = [[left-widthM/2,y,z], [right+widthM/2,y,z]];
      return merge && !physical ? row.reverse() : row;
    });
    const patch = terrainPatch(key,key,rows,"#45494a","terrain-grid","firm");
    patch.terrain!.traffic = traffic;
    return patch;
  }
  const pavement = strip(id + "-apron", [stem, ...ramp], "apron");
  const navigation = links.map(link => strip(link.id, link.path,
    merge && link.kind === "motorway_link" ? "yield" : "one-way"));
  return { basis: "synthetic" as const, network, navigation, pavement };
}
