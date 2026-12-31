import { isShopId, MAX_GARAGE_EXTRAS, shopModel, shopModels, type GarageShopId } from "./garageShop.ts";
import { GARAGE_ENTRY_BAY } from "./garageDoorLayout.ts";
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
// One floor anchor for the live bay. Face the middle shutter and keep the
// entire disk between the rear and side lifts in the furnished workshop.
export const GARAGE_BAY_LIMIT = { width: 3.2, length: 6.5, height: 3 } as const;
export const GARAGE_PARKING = {
  ...floorPlacement(point(GARAGE_ENTRY_BAY.position[0], 3.42)),
  radius: 3.1,
};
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

const [stallX, , stallZ] = GARAGE_PARKING.position;
const shutterZ = GARAGE_ENTRY_BAY.position[2];
const rearZ = stallZ - GARAGE_BAY_LIMIT.length / 2 - .04;
export const GARAGE_RESERVED_AREAS = [
  // Preserve a straight route for the longest and widest admitted pickups.
  box(stallX, (rearZ + shutterZ) / 2, GARAGE_BAY_LIMIT.width + .08, shutterZ - rearZ),
  box((GARAGE_FLOOR_BOUNDS.minX + GARAGE_FLOOR_BOUNDS.maxX) / 2, shutterZ - .72,
    GARAGE_FLOOR_BOUNDS.maxX - GARAGE_FLOOR_BOUNDS.minX, 1.44),
];

function blocksBay(prop: GarageParkingObstacle) {
  // Distance to the nearest point on a rotated furnishing, not its pivot.
  const dx = stallX - prop.x, dz = stallZ - prop.z;
  const c = Math.cos(prop.yaw), s = Math.sin(prop.yaw);
  return Math.hypot(Math.max(0, Math.abs(dx*c - dz*s) - prop.halfWidth),
    Math.max(0, Math.abs(dx*s + dz*c) - prop.halfLength)) < GARAGE_PARKING.radius ||
    GARAGE_RESERVED_AREAS.some(b => overlaps(prop, b));
}
function overlaps(a: GarageParkingObstacle, b: GarageParkingObstacle) {
  return garageFootprintsOverlap(a.x, a.z, a.yaw, a.halfWidth, a.halfLength, b);
}
const blockedBay = "Keep the platform, doors and departure path clear.";
function validPose(pose: GaragePropPose | undefined): pose is GaragePropPose {
  return !!pose && Object.keys(pose).length === 3 && Number.isFinite(pose.x) && Number.isFinite(pose.z) &&
    Number.isFinite(pose.yaw) && Math.abs(pose.yaw) <= 2 * Math.PI;
}
function obstruction(prop: GarageParkingObstacle, placed: GarageParkingObstacle[], name: string) {
  const c = Math.abs(Math.cos(prop.yaw)), s = Math.abs(Math.sin(prop.yaw));
  const dx = c * prop.halfWidth + s * prop.halfLength, dz = s * prop.halfWidth + c * prop.halfLength;
  const { minX, maxX, minZ, maxZ } = GARAGE_FLOOR_BOUNDS;
  if (prop.x - dx < minX || prop.x + dx > maxX || prop.z - dz < minZ || prop.z + dz > maxZ)
    return `Keep ${name.toLowerCase()} inside the room.`;
  if (GARAGE_FIXED_OBSTACLES.some(b => overlaps(prop, b))) return "A wall fixture occupies that space.";
  if (blocksBay(prop)) return blockedBay;
  if (placed.some(b => overlaps(prop, b))) return "Leave space between furnishings.";
}
export function garagePlacementError(layout: GarageRoomLayout): string | undefined {
  if ("extras" in layout && (!layout.extras || typeof layout.extras !== "object" || Array.isArray(layout.extras) ||
      Object.keys(layout.extras).length > MAX_GARAGE_EXTRAS || !Object.keys(layout.extras).every(isShopId)))
    return "Invalid garage object list.";
  const placed: GarageParkingObstacle[] = [];
  for (const id of garageObjectIds(layout)) {
    const pose = garagePose(layout, id);
    if (!validPose(pose)) return "Choose a valid floor position.";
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
  const pose = availablePose(id, placed, [0, -Math.PI / 2], parked);
  if (pose) return { id, layout: placeGarageObject(layout, id, pose) };
}

function availablePose(id: GarageObjectId, placed: GarageParkingObstacle[], angles: number[],
  parked?: (id: GarageObjectId, pose: GaragePropPose) => boolean) {
  const label = garageLabel(id);
  for (const yaw of angles) {
    for (const x of scanColumns) {
      for (const z of scanRows) {
        const pose = point(x, z, yaw);
        if (!obstruction(garagePropFootprint(id, pose), placed, label) && !parked?.(id, pose)) return pose;
      }
    }
  }
}
function hasRoomKeys(value: unknown): value is GarageRoomLayout {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).length !== GARAGE_PROP_IDS.length + Number(Object.hasOwn(value, "extras")) ||
      !GARAGE_PROP_IDS.every(id => Object.hasOwn(value, id))) return false;
  return true;
}
export function validateGarageRoomLayout(value: unknown): value is GarageRoomLayout {
  return hasRoomKeys(value) && !garagePlacementError(value);
}

// Older rooms could place furniture in the new centre aisle. Use the editor's
// existing placement search only for obstructing props. Never issue a save.
export function clearSavedBay(value: unknown): GarageRoomLayout | undefined {
  if (!hasRoomKeys(value) || garagePlacementError(value) !== blockedBay) return;
  let layout = value;
  const movable: GarageObjectId[] = [];
  const placed: GarageParkingObstacle[] = [];
  for (const id of garageObjectIds(value)) {
    const pose = garagePose(value, id);
    if (!validPose(pose)) return;
    const prop = garagePropFootprint(id, pose);
    const problem = obstruction(prop, placed, garageLabel(id));
    if (problem === blockedBay) movable.push(id);
    else if (problem) return;
    else placed.push(prop);
  }
  for (const id of movable) {
    const pose = availablePose(id, placed, [garagePose(value, id)!.yaw, 0, -Math.PI / 2]);
    if (!pose) return;
    layout = placeGarageObject(layout, id, pose);
    placed.push(garagePropFootprint(id, pose));
  }
  return validateGarageRoomLayout(layout) ? layout : undefined;
}
