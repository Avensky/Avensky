import { isShopId, MAX_GARAGE_EXTRAS, shopModel, shopModels, type GarageShopId } from "./garageShop.ts";
import { GARAGE_BAY_DOORS } from "./garageDoorLayout.ts";
import { garageFixture } from "./garageFixtureModels.ts";

export const GARAGE_PROP_IDS = ["lockers", "desk", "shelf", "toolbox", "jack", "crane"] as const;
export type GaragePropId = typeof GARAGE_PROP_IDS[number];
export type GaragePropPose = { x: number; z: number; yaw: number };
export type GarageObjectId = GaragePropId | GarageShopId;
export type GarageRoomLayout = Record<GaragePropId, GaragePropPose> & {
  extras?: Partial<Record<GarageShopId, GaragePropPose>>;
};
export const GARAGE_PROP_LABELS: Record<GaragePropId, string> = {
  lockers: "Lockers", desk: "Map desk", shelf: "Tire shelf", toolbox: "Tool chest", jack: "Floor jack", crane: "Engine hoist",
};
export const GARAGE_FLOOR_BOUNDS = { minX: -6.64, maxX: 8.50, minZ: -6.18, maxZ: 8.75 };
export const CRANE_SCALE = .85;
const point = (x: number, z: number, yaw = 0): GaragePropPose => ({ x, z, yaw });
export const DEFAULT_GARAGE_LAYOUT: GarageRoomLayout = {
  lockers: point(-4.97, -5.72),
  desk: point(6.75, -3.98, -Math.PI / 2),
  shelf: point(8.12, -1.95, -Math.PI / 2),
  toolbox: point(8.02, -.35, -Math.PI / 2),
  jack: point(8.07, 1.02, 0),
  crane: point(-5.55, 4.64, Math.PI / 2),
};

export function floorPlacement({ x, z, yaw }: GaragePropPose) {
  return { position: [x, 0, z] as [number, number, number], yaw };
}
export const GARAGE_PARKING = floorPlacement(point(GARAGE_BAY_DOORS[0].position[0] + .10, .80));
export type GarageParkingObstacle = GaragePropPose & { halfWidth: number; halfLength: number };
function box(x: number, z: number, width: number, depth: number, yaw = 0): GarageParkingObstacle {
  return { x, z, halfWidth: width / 2, halfLength: depth / 2, yaw };
}

// Width, depth and the local center of each rendered group. Pivot offsets turn
// with the model when the player rotates the desk, locker bank or tire shelf.
const localFootprints: Record<GaragePropId, GarageParkingObstacle> = {
  lockers: box(.70, .08, 2.55, 1.07),
  desk: box(.03, -.48, 2.05, 2.22),
  shelf: box(0, .025, 1.18, .59),
  toolbox: box(0, -.06, .90, .66),
  jack: box(0, 0, .26, .84),
  crane: box(0, 0, 1.372 * CRANE_SCALE, 2.383 * CRANE_SCALE),
};
export function garageObjectIds(layout: GarageRoomLayout): GarageObjectId[] {
  return [...GARAGE_PROP_IDS, ...Object.keys(layout.extras ?? {}).filter(isShopId).sort()];
}
export function garageLabel(id: GarageObjectId) {
  return isShopId(id) ? shopModel(id).label + " · " + id.split("-")[2] :
    garageFixture(id)?.model.label ?? GARAGE_PROP_LABELS[id];
}
export function garagePose(layout: GarageRoomLayout, id: GarageObjectId) {
  return isShopId(id) ? layout.extras?.[id] : layout[id];
}
export function placeGarageObject(layout: GarageRoomLayout, id: GarageObjectId, pose: GaragePropPose): GarageRoomLayout {
  return isShopId(id) ? { ...layout, extras: { ...layout.extras, [id]: pose } } : { ...layout, [id]: pose };
}
export function removeGarageObject(layout: GarageRoomLayout, id: GarageShopId): GarageRoomLayout {
  const { extras, ...stations } = layout;
  const remaining = { ...extras };
  delete remaining[id];
  return Object.keys(remaining).length ? { ...stations, extras: remaining } : stations;
}
export function garagePropFootprint(id: GarageObjectId, pose: GaragePropPose): GarageParkingObstacle {
  if (isShopId(id)) {
    const [width, , depth] = shopModel(id).size;
    return box(pose.x, pose.z, Math.max(width, .18), Math.max(depth, .18), pose.yaw);
  }
  const fixture = garageFixture(id);
  const local = fixture ? box(fixture.x, fixture.z, fixture.model.size[0], fixture.model.size[2]) : localFootprints[id];
  const c = Math.cos(pose.yaw), s = Math.sin(pose.yaw);
  return { ...local, x: pose.x + c * local.x + s * local.z, z: pose.z - s * local.x + c * local.z, yaw: pose.yaw };
}

export const GARAGE_FIXED_OBSTACLES = [
  box(-5.26, 0, 1.60, 7.60), box(3.47, -4.15, 1.45, 1.58),
  box(-6.33, -6.12, 1.54, 1.54), box(6.46, -6.12, 1.54, 1.54), box(-6.33, 6.39, 1.54, 1.54),
];
export function garageParkingObstacles(layout: GarageRoomLayout): readonly GarageParkingObstacle[] {
  return [...GARAGE_FIXED_OBSTACLES, ...garageObjectIds(layout).map(id => garagePropFootprint(id, garagePose(layout, id)!))];
}
export const GARAGE_PARKING_OBSTACLES = garageParkingObstacles(DEFAULT_GARAGE_LAYOUT);

// Compare both pairs of local axes. This permits close-packed wall placement
// without blocking an adjacent aisle because of an oversize world-aligned box.
export function garageFootprintsOverlap(x: number, z: number, yaw: number, w: number, l: number, b: GarageParkingObstacle) {
  const dx = x - b.x, dz = z - b.z;
  const c = Math.cos(yaw), s = Math.sin(yaw), cb = Math.cos(b.yaw), sb = Math.sin(b.yaw);
  const cc = Math.abs(c * cb + s * sb), ss = Math.abs(s * cb - c * sb);
  return Math.abs(dx * c - dz * s) < w + b.halfWidth * cc + b.halfLength * ss &&
    Math.abs(dx * s + dz * c) < l + b.halfWidth * ss + b.halfLength * cc &&
    Math.abs(dx * cb - dz * sb) < b.halfWidth + w * cc + l * ss &&
    Math.abs(dx * sb + dz * cb) < b.halfLength + w * ss + l * cc;
}

const stallX = GARAGE_PARKING.position[0];
export const GARAGE_RESERVED_AREAS = [
  // The widest pickup can always leave the home stall on the left. Keep a
  // walkway from the standing actor to either side of the driver's cabin.
  box(stallX, 3.42, 2.54, 11.25), box(-1.09, .38, 2.76, 2.02),
  // Keep the door sills and personnel exits accessible.
  box(.93, 8.03, 15.14, 1.44),
];
function overlaps(a: GarageParkingObstacle, b: GarageParkingObstacle) {
  return garageFootprintsOverlap(a.x, a.z, a.yaw, a.halfWidth, a.halfLength, b);
}
function obstruction(prop: GarageParkingObstacle, placed: GarageParkingObstacle[], name: string) {
  const c = Math.abs(Math.cos(prop.yaw)), s = Math.abs(Math.sin(prop.yaw));
  const dx = c * prop.halfWidth + s * prop.halfLength, dz = s * prop.halfWidth + c * prop.halfLength;
  const { minX, maxX, minZ, maxZ } = GARAGE_FLOOR_BOUNDS;
  if (prop.x - dx < minX || prop.x + dx > maxX || prop.z - dz < minZ || prop.z + dz > maxZ)
    return `Keep ${name.toLowerCase()} inside the room.`;
  if (GARAGE_FIXED_OBSTACLES.some(b => overlaps(prop, b))) return "A wall fixture occupies that space.";
  if (GARAGE_RESERVED_AREAS.some(b => overlaps(prop, b))) return "Keep the doors and departure path clear.";
  if (placed.some(b => overlaps(prop, b))) return "Leave space between furnishings.";
}
export function garagePlacementError(layout: GarageRoomLayout): string | undefined {
  if ("extras" in layout && (!layout.extras || typeof layout.extras !== "object" || Array.isArray(layout.extras) ||
      Object.keys(layout.extras).length > MAX_GARAGE_EXTRAS || !Object.keys(layout.extras).every(isShopId)))
    return "Invalid garage object list.";
  const placed: GarageParkingObstacle[] = [];
  for (const id of garageObjectIds(layout)) {
    const pose = garagePose(layout, id);
    if (!pose || Object.keys(pose).length !== 3 || !Number.isFinite(pose.x) || !Number.isFinite(pose.z) ||
        !Number.isFinite(pose.yaw) || Math.abs(pose.yaw) > 2 * Math.PI) return "Choose a valid floor position.";
    const prop = garagePropFootprint(id, pose);
    const problem = obstruction(prop, placed, garageLabel(id));
    if (problem) return problem;
    placed.push(prop);
  }
}

// Sweep the usable floor from the free workshop wall, staying near its open end first.
const scanColumns = Array.from({ length: 60 }, (_, i) => 8.25 - i * .25)
  .sort((a, b) => Math.abs(a - 7) - Math.abs(b - 7));
const scanRows = Array.from({ length: 54 }, (_, i) => i * .25 - 6)
  .sort((a, b) => Math.abs(a - 3.5) - Math.abs(b - 3.5));

export function findGarageSpace(layout: GarageRoomLayout, code: number,
  parked: (id: GarageObjectId, pose: GaragePropPose) => boolean) {
  const model = shopModels.get(code);
  if (!model || Object.keys(layout.extras ?? {}).length >= MAX_GARAGE_EXTRAS) return;
  let copy = 1;
  while (layout.extras?.[`shop-${code}-${copy}`]) copy++;
  const id: GarageShopId = `shop-${code}-${copy}`;
  const placed = garageObjectIds(layout).map(key => garagePropFootprint(key, garagePose(layout, key)!));
  // Try the free workshop wall first. Leave room to nudge or rotate the initial placement.
  for (const yaw of [0, -Math.PI / 2]) {
    for (const x of scanColumns) {
      for (const z of scanRows) {
        const pose = point(x, z, yaw);
        if (!obstruction(garagePropFootprint(id, pose), placed, model.label) && !parked(id, pose))
          return { id, layout: placeGarageObject(layout, id, pose) };
      }
    }
  }
}
export function validateGarageRoomLayout(value: unknown): value is GarageRoomLayout {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).length !== GARAGE_PROP_IDS.length + Number(Object.hasOwn(value, "extras")) ||
      !GARAGE_PROP_IDS.every(id => Object.hasOwn(value, id))) return false;
  return !garagePlacementError(value as GarageRoomLayout);
}
