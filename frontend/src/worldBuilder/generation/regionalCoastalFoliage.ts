import { partTransform, type LayoutObject, type V3 } from "../document/layoutDocument.ts";
import { landSurvey, terrainFaces } from "./landSurvey.ts";
import { coastalHabitatForObject, coastalHabitatSectorId, type CoastalHabitat } from "./regionalCoastalHabitats.ts";

export type CoastalFoliageSpecies = "marsh-reed" | "meadow-grass" | "dune-grass" | "sage" | "buckwheat" |
  "inland-broadleaf" | "inland-pine";
export type CoastalFoliagePlant = {
  id: string; species: CoastalFoliageSpecies; x: number; y: number; z: number;
  size: V3; yaw: number; color: string; radiusM: number;
};
export type CoastalFoliageOwner = {
  ownerId: string; sectorId: string; habitat: CoastalHabitat; geometryKey: string; plants: CoastalFoliagePlant[];
};
export const COASTAL_FOLIAGE_LIMITS = { lowPlantsPerSector: 1200, treesPerSector: 36, shrubsPerOwner: 48 };
export const isCoastalFoliageTree = (species: CoastalFoliageSpecies) => species.startsWith("inland-");
export const coastalPavementClearance = (plant: CoastalFoliagePlant) => plant.radiusM +
  (isCoastalFoliageTree(plant.species) ? 4 : 1.2);

function hash(value: string) {
  let seed = 2166136261;
  for (const char of value) seed = Math.imul(seed ^ char.charCodeAt(0), 16777619);
  return seed >>> 0;
}
function sampler(key: string) {
  let seed = hash(key);
  return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
}
const water = (item: LayoutObject) => item.piece === "coastal-water-visual" || item.piece === "excavated-water";
type Mask = { x: number; z: number; halfX: number; halfZ: number; c: number; s: number; waterY?: number };
function inside(mask: Mask, x: number, z: number, margin: number) {
  const dx = x - mask.x, dz = z - mask.z;
  return Math.abs(mask.c * dx - mask.s * dz) < mask.halfX + margin &&
    Math.abs(mask.s * dx + mask.c * dz) < mask.halfZ + margin;
}
function waterHeight(masks: Mask[], x: number, z: number) {
  return masks.reduce((height, mask) => mask.waterY !== undefined && inside(mask, x, z, 0) ?
    Math.max(height, mask.waterY) : height, -Infinity);
}

/** Full physical pavement and structure footprints are independent of habitat
 * identity. Water only excludes a root when its actual mean surface covers it. */
function plantingContext(objects: LayoutObject[]) {
  const paving = landSurvey(objects.filter(item => item.terrain &&
    (item.terrain.surface === "firm" || item.terrain.traffic || item.terrain.trail || item.id === "u4-coastal-protected-plot")));
  const surface = landSurvey(objects);
  const cells = new Map<string, Mask[]>(), cell = (n: number) => Math.floor(n / 32);
  const add = (position: V3, size: V3, yaw: number, waterY?: number) => {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const mask: Mask = { x: position[0], z: position[2], halfX: size[0] / 2, halfZ: size[2] / 2, c, s, waterY };
    const rx = Math.abs(c) * mask.halfX + Math.abs(s) * mask.halfZ + 16;
    const rz = Math.abs(s) * mask.halfX + Math.abs(c) * mask.halfZ + 16;
    for (let i = cell(mask.x - rx); i <= cell(mask.x + rx); i++) for (let j = cell(mask.z - rz); j <= cell(mask.z + rz); j++) {
      const key = i + "," + j, bucket = cells.get(key) ?? [];
      bucket.push(mask);
      cells.set(key, bucket);
    }
  };
  for (const item of objects) {
    if (water(item)) add(item.position, item.size, item.yaw * Math.PI / 180, item.position[1] + item.size[1]);
    else if (!item.terrain && (item.solid || item.road || item.model || item.vehicle)) {
      if (item.parts.length && !item.road && !item.model && !item.vehicle) {
        for (const part of item.parts) {
          const transform = partTransform(item, part);
          add(transform.position, transform.size, transform.yaw);
        }
      } else add(item.position, item.size, item.yaw * Math.PI / 180);
    }
  }
  return { surface, paving,
    nearby: (x: number, z: number) => cells.get(cell(x) + "," + cell(z)) ?? [],
  };
}

function lowBudget(item: LayoutObject, habitat: CoastalHabitat) {
  if (item.id.startsWith("u4-coastal-inland-toe-")) return 60;
  if (habitat === "inland") return 180;
  if (habitat === "marsh") return 660;
  if (habitat === "dune") return 240;
  return item.id.startsWith("u4-coastal-field-") ? 420 : 90;
}
function specimen(habitat: CoastalHabitat, tree: boolean, shoulder: boolean, random: () => number) {
  const choice = random(), stretch = random(), breadth = random(), shade = random();
  let species: CoastalFoliageSpecies, width: number, height: number, color: string;
  if (tree) {
    species = choice < .7 ? "inland-broadleaf" : "inland-pine";
    width = 3.6 + breadth * 3.4;
    height = species === "inland-pine" ? 6 + stretch * 5 : 4.8 + stretch * 4.4;
    color = ["#59764a", "#6b8252", "#4e6e45"][Math.floor(shade * 3)];
  } else if (habitat === "marsh") {
    species = choice < .73 ? "marsh-reed" : "meadow-grass";
    width = species === "marsh-reed" ? .9 + breadth * .55 : 1.3 + breadth * .9;
    height = species === "marsh-reed" ? 1.6 + stretch * .85 : .44 + stretch * .45;
    color = ["#b3c688", "#8ca669", "#a6b87a"][Math.floor(shade * 3)];
  } else if (choice < (shoulder ? .06 : .14)) {
    species = choice < (shoulder ? .03 : .07) ? "sage" : "buckwheat";
    width = .8 + breadth * .65;
    height = .65 + stretch * .55;
    color = habitat === "dune" ? "#e0d4aa" : "#c6d1b4";
  } else {
    species = habitat === "dune" ? "dune-grass" : "meadow-grass";
    width = 1.2 + breadth * 1.05;
    height = (shoulder ? .32 : habitat === "dune" ? .5 : .6) + stretch * (shoulder ? .2 : .35);
    color = habitat === "dune" ? ["#e4d8a0", "#c6bc85", "#d3cc95"][Math.floor(shade * 3)] :
      ["#b9c78b", "#9ebc7d", "#aebd82"][Math.floor(shade * 3)];
  }
  const size: V3 = [width, height, width * (.88 + random() * .24)];
  // Radius includes the bounded shader sway, so a gust cannot enter pavement.
  const radiusM = (tree ? .58 : species === "sage" ? .56 : species === "buckwheat" ? .53 : .42) *
    Math.max(size[0], size[2]) + .12 * Math.max(size[0], size[2]);
  return { species, size, color, radiusM };
}

function plantOwner(item: LayoutObject, habitat: CoastalHabitat, context: ReturnType<typeof plantingContext>) {
  const sample = landSurvey([item]), faces = [...terrainFaces([item])];
  const area = faces.reduce((sum, [a, b, c]) => sum + Math.abs((b[0] - a[0]) * (c[2] - a[2]) -
    (b[2] - a[2]) * (c[0] - a[0])) / 2, 0);
  const angle = item.yaw * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
  const localPoint = (x: number, z: number) => [item.position[0] + c * x + s * z,
    item.position[2] - s * x + c * z];
  const result: CoastalFoliagePlant[] = [];
  const shoulder = item.id.startsWith("u4-coastal-land-");
  const highInland = habitat === "inland" && !item.id.startsWith("u4-coastal-inland-toe-");
  for (const tree of highInland ? [false, true] : [false]) {
    const limit = tree ? Math.min(36, Math.ceil(area / 380)) :
      Math.min(lowBudget(item, habitat), Math.ceil(area * (habitat === "marsh" ? .6 : habitat === "inland" ? .035 : .22)));
    const random = sampler(item.id + (tree ? "-trees" : "-ground"));
    const clusters: [number, number][] = [];
    const wanted = Math.max(3, Math.ceil(limit / (tree ? 5 : 26)));
    for (let i = 0; i < wanted * 16 && clusters.length < wanted; i++) {
      const x = (random() - .5) * item.size[0] * .94, z = (random() - .5) * item.size[2] * .94;
      const [px, pz] = localPoint(x, z);
      const y = sample(px, pz), waterY = waterHeight(context.nearby(px, pz), px, pz);
      // A cove owner also contains its seabed. Choose viable cluster centers
      // before scattering so submerged sand cannot consume the dune budget.
      if (y !== undefined && y >= waterY + (habitat === "marsh" ? -.65 : .12)) clusters.push([x, z]);
    }
    if (!clusters.length) continue;
    const roots = new Map<string, CoastalFoliagePlant[]>(), cell = (n: number) => Math.floor(n / (tree ? 12 : 3));
    let count = 0, shrubs = 0;
    for (let i = 0; i < limit * 10 && count < limit; i++) {
      const center = clusters[i % clusters.length], theta = random() * Math.PI * 2;
      const scatter = Math.sqrt(random()) * (tree ? 15 : habitat === "marsh" ? 7 : habitat === "dune" ? 5.4 : 8.5);
      const [x, z] = localPoint(center[0] + Math.cos(theta) * scatter, center[1] + Math.sin(theta) * scatter);
      const plant = { id: item.id + (tree ? ":tree:" : ":plant:") + i, ...specimen(habitat, tree, shoulder, random),
        x, y: 0, z, yaw: random() * Math.PI * 2 + angle };
      const y = sample(x, z), isShrub = plant.species === "sage" || plant.species === "buckwheat";
      if (y === undefined || (context.surface(x, z) ?? y) > y + .12 ||
          (isShrub && shrubs >= COASTAL_FOLIAGE_LIMITS.shrubsPerOwner)) continue;
      plant.y = y;
      const clearance = coastalPavementClearance(plant);
      if (context.paving.footprint(x, z, clearance * 2, clearance * 2, 0)) continue;
      const masks = context.nearby(x, z);
      if (masks.some(mask => mask.waterY === undefined && inside(mask, x, z, plant.radiusM + .6))) continue;
      const waterY = waterHeight(masks, x, z);
      // Reeds tolerate the shallow channel; grass and trees require dry roots.
      if (y < waterY + (plant.species === "marsh-reed" ? -.65 : .12)) continue;
      const rootRadius = tree ? .8 : Math.min(.55, plant.radiusM * .55);
      if ([[rootRadius, 0], [-rootRadius, 0], [0, rootRadius], [0, -rootRadius]].some(([dx, dz]) => {
        const height = sample(x + dx, z + dz);
        return height === undefined || Math.abs(height - y) > rootRadius * (habitat === "marsh" ? .8 : 1.05);
      })) continue;
      let crowded = false;
      for (let ix = cell(x) - 1; ix <= cell(x) + 1 && !crowded; ix++) for (let iz = cell(z) - 1; iz <= cell(z) + 1; iz++) {
        if (roots.get(ix + "," + iz)?.some(other => Math.hypot(x - other.x, z - other.z) <
            (tree ? .52 : .29) * (plant.radiusM + other.radiusM))) crowded = true;
      }
      if (crowded) continue;
      const key = cell(x) + "," + cell(z), bucket = roots.get(key) ?? [];
      bucket.push(plant);
      roots.set(key, bucket);
      result.push(plant);
      count++;
      if (isShrub) shrubs++;
    }
  }
  return result;
}

/** Inputs are the renderer's resident records, never the complete admitted
 * manifest. One keyed owner survives shared-sector copies and disappears when
 * its terrain leaves residency. No decorative object enters saved collision. */
export function coastalFoliageOwners(objects: LayoutObject[], options: { lowDetail?: boolean; exclude?: string | null } = {}) {
  const unique = [...new Map(objects.map(item => [item.id, item])).values()].sort((a, b) => a.id.localeCompare(b.id));
  const owners = unique.filter(item => item.id !== options.exclude && coastalHabitatForObject(item));
  if (!owners.length) return [];
  const context = plantingContext(unique), sectors = new Map<string, { low: number; trees: number }>();
  return owners.map(item => {
    const habitat = coastalHabitatForObject(item)!, sectorId = coastalHabitatSectorId(item);
    const used = sectors.get(sectorId) ?? { low: 0, trees: 0 };
    const candidates = plantOwner(item, habitat, context).filter(plant => {
      const tree = isCoastalFoliageTree(plant.species), key = tree ? "trees" : "low";
      if (used[key] >= (tree ? COASTAL_FOLIAGE_LIMITS.treesPerSector : COASTAL_FOLIAGE_LIMITS.lowPlantsPerSector)) return false;
      used[key]++;
      return true;
    });
    sectors.set(sectorId, used);
    const plants = options.lowDetail ? candidates.filter((plant, i) => i % (isCoastalFoliageTree(plant.species) ? 2 : 3) === 0) : candidates;
    const geometryKey = hash(JSON.stringify([item.id, item.position, item.size, item.yaw, item.terrain])).toString(16);
    return { ownerId: item.id, sectorId, habitat, geometryKey, plants } satisfies CoastalFoliageOwner;
  });
}
