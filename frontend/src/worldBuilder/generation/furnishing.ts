import type { V3 } from "../document/layoutDocument.ts";
import { modelAsset } from "../models/modelCatalog.ts";
import loft from "./loftInterior13Layout.json" with { type: "json" };
import type { SceneKit } from "./sceneKits.ts";

type SeatCount = 2 | 4 | 6;
type Member = SceneKit["members"][number];
type Point = [number, number];
export type Approach = { label: string; x: number; z: number };
export type Furnishing = SceneKit & { approaches: Approach[] };

// All templates use the walking surface as their local Y origin. Original
// scene transforms stay untouched, including their small floor offsets.
function onFloor(asset: string, x: number, z: number, yaw = 0): Member {
  const model = modelAsset(asset)!;
  return { piece: "prefab-" + asset, x, z, yaw, y: -model.bounds.min[1] };
}

const source = (id: string) => loft.placements.find(row => row.id === "loft13-" + id)!;
const closestRightAngle = (angle: number) => Math.round(angle / 90) * 90;
const approach = (label: string, x: number, z: number): Approach => ({ label, x, z });

function dining(count: SeatCount): Furnishing {
  const table = source("dining-table");
  const top = modelAsset(table.asset)!.size;
  const members = [onFloor(table.asset, 0, 0)];
  const approaches: Approach[] = [];
  const chairs = loft.placements.filter(row => row.asset === "loft13-dining-chair");
  // Preserve the source's facing and spacing along each edge. Pull tucked
  // chairs out just enough to clear the table envelope at standing height.
  for (const chair of chairs) {
    const yaw = closestRightAngle(chair.yaw);
    const side = yaw % 180 === 0;
    if (!side && count !== 6) continue;
    const edge = side ? 0 : 2;
    const sign = Math.sign(chair.position[edge] - table.position[edge]);
    const depth = modelAsset(chair.asset)!.size[0];
    const gap = (top[edge] + depth) / 2 + .035;
    let x = chair.position[0] - table.position[0];
    let z = chair.position[2] - table.position[2];
    if (count === 2 && z < 0) continue;
    if (count === 2) z = 0;
    if (side) x = sign * gap;
    else z = sign * gap;
    members.push(onFloor(chair.asset, x, z, yaw));
    const step = sign * (depth / 2 + .46);
    approaches.push(approach("Chair " + (approaches.length + 1),
      x + (side ? step : 0), z + (side ? 0 : step)));
  }
  return {
    id: "dining-" + count, name: "Dining for " + count,
    use: "Pick the centre of the table. Each chair has its own standing space and can be moved separately.",
    members, approaches,
  };
}

function kitchen(fridge: boolean): Furnishing {
  const island = source("kitchen-island");
  function relative(name: string) {
    const o = source(name);
    return onFloor(o.asset, o.position[0] - island.position[0],
      o.position[2] - island.position[2], closestRightAngle(o.yaw));
  }
  const stools = relative("kitchen-stools");
  const members = [relative("kitchen-island"), stools];
  const approaches = [
    approach("Stool row", stools.x, stools.z - .64),
    approach("Island work side", 0, 1.03),
  ];
  if (fridge) {
    const unit = relative("refrigerator");
    members.push(unit);
    approaches.push(approach("Refrigerator", unit.x, unit.z - .83));
  }
  return {
    id: fridge ? "kitchen-with-fridge" : "kitchen-island",
    name: fridge ? "Island, stools and fridge" : "Island and stools",
    use: "Pick the island centre. The stool row moves as one piece. Keep the opposite side open for food prep.",
    members, approaches,
  };
}

function studio(): Furnishing {
  const meal = dining(2);
  const offset: Point = [1.45, -1];
  return {
    id: "garage-studio", name: "Garage studio",
    use: "Use a separate furnished room beside the vehicle bay. Allow 7.4 × 5.8 m with the entrance on the −Z side. The bed is a furnishing only.",
    members: [
      onFloor("gray-house-bed", -2.15, 1.25),
      onFloor("loft13-refrigerator", 1.9, 2.2),
      onFloor("gray-house-coffee-machine", .68, 2.2),
      ...meal.members.map(m => ({ ...m, x: m.x + offset[0], z: m.z + offset[1] })),
    ],
    approaches: [
      approach("Bedside", -.58, 1.25), approach("Foot of bed", -2.15, -.42),
      approach("Refrigerator", 1.9, 1.35), approach("Coffee machine", .68, 1.35),
      ...meal.approaches.map(p => approach(p.label, p.x + offset[0], p.z + offset[1])),
      approach("Studio entrance", 0, -2.48),
    ],
  };
}

export const furnishings = [dining(2), dining(4), dining(6), kitchen(false), kitchen(true), studio()];
export const furnishingFor = (kitId: string) => furnishings.find(kit => kit.id === kitId);

export function worldApproaches(kit: Furnishing, [x, y, z]: V3, yaw: number) {
  const a = yaw * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  return kit.approaches.map(p => ({
    label: p.label, position: [x + c * p.x + s * p.z, y, z - s * p.x + c * p.z] as V3,
  }));
}
