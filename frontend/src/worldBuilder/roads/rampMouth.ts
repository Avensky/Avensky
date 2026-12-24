import type { V3 } from "../document/layoutDocument.ts";
import { guardrailRun, GUARDRAIL_MODULE_METERS } from "../generation/harborPieces.ts";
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
  designHeightM: number;
};

/** Offline right-hand mouth in local metres. The common seam is at z=0.
 * Use navigation ribbons ONLY for buildDrivingMap. The widening apron is
 * the sole physical pavement, including where the paths coincide.
 */
export function syntheticRampMouth(design: MouthDesign) {
  const { movement, mainLevel, rampLevel, permitted, taperM, gradeAlongZ, designHeightM } = design;
  if (permitted !== true || (movement !== "merge" && movement !== "diverge"))
    throw Error("Explicit permitted movement required");
  if (!Number.isSafeInteger(mainLevel) || mainLevel !== rampLevel)
    throw Error("Mouth requires matching explicit levels");
  const { laneWidth, shoulder } = roadProfile("section-freeway-4")!;
  const widthM = laneWidth + 2 * shoulder;
  if (!Number.isFinite(taperM) || taperM < widthM || !Number.isFinite(gradeAlongZ))
    throw Error("Invalid taper or grade");

  if (!Number.isFinite(designHeightM)) throw Error("Explicit synthetic seam height required");
  // Bound allocation before splitting long edges. Each of the 26 runs
  // rounds up once. The branch lateral travel is exactly one full width.
  const stemM = 24;
  const chords = 12;
  const maxPanels = (2*(stemM+taperM)+widthM)/GUARDRAIL_MODULE_METERS + 2*(chords+1);
  if (maxPanels > 4096) throw Error("Taper may exceed the guardrail panel budget");

  const merge = movement === "merge";
  const id = `trial-${movement}-level-${mainLevel}`;
  const point = (z: number, x = 0): V3 => [x, designHeightM + gradeAlongZ * z, z];
  // Cubic with zero lateral derivative at both parallel tangents.
  const ramp = Array.from({ length: chords + 1 }, (_, i) => {
    const t = i / chords;
    return point(t * taperM, (merge ? 1 : -1) * widthM * t * t * (3 - 2 * t));
  });
  const stem = point(-stemM), fork = point(0), through = point(taperM);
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
  const [, main, branch] = links;
  branch.taperBeside = main.id;
  const network = { nodes, links, destinations: [] };
  const issues = auditRoadNetwork(network);
  if (issues.length) throw Error(issues[0].code + " " + issues[0].detail);

  function sections(path: readonly RoadV3[], physical: boolean) {
    return path.map(([x,y,z]) => {
      const left = physical ? Math.min(0,x) : x;
      const right = physical ? Math.max(0,x) : x;
      const row: V3[] = [[left-widthM/2,y,z], [right+widthM/2,y,z]];
      return merge && !physical ? row.reverse() : row;
    });
  }
  function strip(key: string, rows: V3[][], traffic: "apron" | "one-way" | "yield") {
    const patch = terrainPatch(key,key,rows,"#45494a","terrain-grid","firm");
    patch.terrain!.traffic = traffic;
    return patch;
  }
  const rows = sections([stem, ...ramp], true);
  const pavement = strip(id + "-apron", rows, "apron");
  // Follow only the outside shoulders. No transverse end caps or divider
  // across the opening. Inset panel centers by half the 0.4 m kit depth.
  const rails = [0, 1].flatMap(edge => rows.slice(1).flatMap((row, i) => {
    const [x,y,z] = rows[i][edge], [u,v,w] = row[edge];
    const inset = edge === 0 ? .2 : -.2;
    return guardrailRun(id + "-rail-" + edge + "-" + i,
      x+inset, z, u+inset, w, (y+v)/2, v-y);
  }));
  const navigation = links.map(link => strip(link.id, sections(link.path, false),
    merge && link.kind === "motorway_link" ? "yield" : "one-way"));
  return { basis: "synthetic" as const, network, navigation, pavement, rails };
}
