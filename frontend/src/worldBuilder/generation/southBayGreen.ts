import sourceJson from "./southBayGreenSource.json" with { type: "json" };
import bindingJson from "./southBayGreenPlacements.json" with { type: "json" };
import { partTransform, type LayoutObject, type V3 } from "../document/layoutDocument.ts";
import { stagingSceneryFor, type StagingScenery } from "../props/stagingScenery.ts";
import { landSurvey } from "./landSurvey.ts";

type TreeRow = [model: number, x: number, y: number, z: number, height: number, yaw: number,
  tint: string, canopy: number, lowBranchRadius: number];
type ShrubRow = [species: number, x: number, y: number, z: number, height: number,
  radius: number, yaw: number, tint: string];
type ModelFrame = { piece: string; tier: number; sourceMinY: number; rootFloorMinY: number;
  rawSize: V3; leafBottom: number; radius: number; branchProfile: [number, number][] };
export type SouthBayGreenSource = {
  format: string; sourceRegionSha256: string; sourceVegetationSha256: string;
  bounds: [number, number, number, number]; models: ModelFrame[]; trees: TreeRow[]; shrubs: ShrubRow[];
  shrubSpecies: string[]; limits: { trees: number; shrubs: number; canopyClearance: number };
  destinationReservations?: { id: string; bounds: [number, number, number, number]; margin: number }[];
  visibilityExclusions?: { id: string; position: V3; radius: number; kind: string }[];
  canopyRuns?: { id: string; treeIndices: number[] }[];
};
export type SouthBayGreenBinding = [sourceIndex: number, ownerIndex: number, localX: number, localZ: number];
export type SouthBayGreenBindings = {
  format: "avensky-south-bay-green-bindings-v1"; sourceVegetationSha256: string; nativeMapSha256: string | null;
  sourceDataKey: string;
  owners: { id: string; geometryKey: string }[]; trees: SouthBayGreenBinding[]; shrubs: SouthBayGreenBinding[];
  counts: { trees: number; shrubs: number; suppressed: number; [key: string]: number };
};
export type SouthBayShrub = { id: string; species: "chamise" | "laurel-sumac";
  position: V3; size: V3; yaw: number; color: string; radius: number };
export type SouthBayGreenOwner = { ownerId: string; geometryKey: string; trees: LayoutObject[];
  shrubs: SouthBayShrub[]; sourceTreeIndices: number[] };
export const southBayGreenSource = sourceJson as unknown as SouthBayGreenSource;
export const southBayGreenBindings = bindingJson as unknown as SouthBayGreenBindings;

// The reviewed frame uses the original source root, not the center of its
// asymmetric crown. Catalog URLs/materials/LOD resolution remain native.
const definitions = new Map<number, StagingScenery>();
export function southBayTreeDefinition(index: number, source = southBayGreenSource) {
  if (source === southBayGreenSource && definitions.has(index)) return definitions.get(index);
  const frame = source.models[index], catalog = frame && stagingSceneryFor(frame.piece);
  if (!catalog || catalog.kind !== "tree") return;
  const definition: StagingScenery = { ...catalog,
    // A different installed shade-tree file has unreviewed branch bounds. Use
    // the exact registered species URLs or the native photographed-leaf fallback.
    id: "south-bay-" + catalog.id + "-tier-" + frame.tier,
    origin: [0, frame.rootFloorMinY, 0], rawSize: [...frame.rawSize],
  };
  if (source === southBayGreenSource) definitions.set(index, definition);
  return definition;
}

export function southBayTreeForItem(item: LayoutObject) {
  const index = Number(item.id.match(/^scene-south-bay-tree-(\d+)-/)?.[1]);
  return Number.isInteger(index) ? southBayTreeDefinition(index) : undefined;
}

function contentKey(value: string) {
  let hash = 2166136261;
  for (const c of value) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619);
  return (hash >>> 0).toString(16).padStart(8, "0");
}
const defaultSourceKey=contentKey(JSON.stringify(southBayGreenSource));
const sourceKey=(source:SouthBayGreenSource)=>source===southBayGreenSource?defaultSourceKey:contentKey(JSON.stringify(source));
export function southBaySurfaceKey(item: LayoutObject) {
  return contentKey(JSON.stringify([item.piece,item.position,item.size,item.yaw,item.solid,item.terrain]));
}

const suitable = (item: LayoutObject) => item.solid && item.piece === "terrain-grid" && item.terrain &&
  ["grass", "dirt", "sand"].includes(item.terrain.surface ?? "") && !item.terrain.trail && !item.terrain.traffic;
const paving = (item: LayoutObject) => item.solid && item.terrain &&
  (item.terrain.surface === "firm" || item.terrain.traffic || item.terrain.trail);
function approved(x: number, z: number, source: SouthBayGreenSource) {
  const [west, north, east, south] = source.bounds;
  return x >= west && x <= east && z >= north && z <= south;
}
function protectedRoot(x: number, z: number, radius: number, source: SouthBayGreenSource) {
  return source.destinationReservations?.some(({ bounds: [west,north,east,south], margin }) =>
    Math.hypot(Math.max(west-x,0,x-east),Math.max(north-z,0,z-south)) < radius + margin) ||
    source.visibilityExclusions?.some(gap => Math.hypot(x-gap.position[0],z-gap.position[2]) < radius + gap.radius);
}
function structureMasks(objects: LayoutObject[]) {
  type Mask = { x:number; z:number; low:number; high:number; hx:number; hz:number; c:number; s:number; water:boolean };
  const cells = new Map<string,Mask[]>(), cell = (n:number) => Math.floor(n/96);
  const add = (position:V3,size:V3,yaw:number,water=false) => {
    const c=Math.cos(yaw),s=Math.sin(yaw),mask:Mask={x:position[0],z:position[2],low:position[1]-size[1]/2,
      high:position[1]+size[1]/2,hx:size[0]/2,hz:size[2]/2,c,s,water};
    const rx=Math.abs(c)*mask.hx+Math.abs(s)*mask.hz+64,rz=Math.abs(s)*mask.hx+Math.abs(c)*mask.hz+64;
    for(let x=cell(mask.x-rx);x<=cell(mask.x+rx);x++)for(let z=cell(mask.z-rz);z<=cell(mask.z+rz);z++) {
      const key=x+","+z,list=cells.get(key)??[];list.push(mask);cells.set(key,list);
    }
  };
  for(const item of objects) {
    if(item.piece==="coastal-water-visual" || item.piece==="excavated-water") {
      add([item.position[0],item.position[1]+item.size[1]/2,item.position[2]],item.size,item.yaw*Math.PI/180,true);
    } else if(!item.terrain && (item.solid || item.model || item.road || item.vehicle)) {
      if(item.parts.length && !item.model && !item.road && !item.vehicle) {
        for(const part of item.parts.filter(part=>part.solid!==false)) { const p=partTransform(item,part);add(p.position,p.size,p.yaw); }
      } else add([item.position[0],item.position[1]+item.size[1]/2,item.position[2]],item.size,item.yaw*Math.PI/180);
    }
  }
  return ([x,y,z]:V3,height:number,radius:number) => (cells.get(cell(x)+","+cell(z))??[]).some(mask=>{
    const dx=x-mask.x,dz=z-mask.z,margin=mask.water?0:radius+.5;
    if(Math.abs(mask.c*dx-mask.s*dz)>=mask.hx+margin || Math.abs(mask.s*dx+mask.c*dz)>=mask.hz+margin)return false;
    return mask.water ? y<mask.high+.12 : y<mask.high+.1 && y+height>mask.low-.1;
  });
}
function localPoint(item: LayoutObject, x: number, z: number) {
  const a = item.yaw * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  const dx = x - item.position[0], dz = z - item.position[2];
  return [(c * dx - s * dz) / item.size[0], (s * dx + c * dz) / item.size[2]] as [number, number];
}
function worldPoint(item: LayoutObject, x: number, z: number) {
  const a = item.yaw * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  return [item.position[0] + c * x * item.size[0] + s * z * item.size[2],
    item.position[2] - s * x * item.size[0] + c * z * item.size[2]] as [number, number];
}
function uniqueOwners(objects: LayoutObject[], allowed: ReadonlySet<string>) {
  const result = new Map<string, LayoutObject>(), conflicts = new Set<string>();
  for (const item of objects) {
    if (!allowed.has(item.id) || !suitable(item) || conflicts.has(item.id)) continue;
    const old = result.get(item.id);
    if (old && southBaySurfaceKey(old) !== southBaySurfaceKey(item)) {
      result.delete(item.id); conflicts.add(item.id);
    } else result.set(item.id, item);
  }
  return [...result.values()].sort((a, b) => a.id.localeCompare(b.id));
}

/** Build-time only. Bind to the highest actual native surface once; a missing
 * bank cannot later move its plants onto a lower, unrelated resident tile. */
export function bindSouthBayGreen(objects: LayoutObject[], ownerIds: ReadonlySet<string>, source = southBayGreenSource): SouthBayGreenBindings {
  const owners = uniqueOwners(objects, ownerIds), samples = owners.map(item => landSurvey([item]));
  let maximumRootDelta = 0, maximumCanopyRootDelta = 0;
  const deltas: number[] = [];
  const bind = (rows: (TreeRow | ShrubRow)[], trees = false) => rows.flatMap((plant, sourceIndex): SouthBayGreenBinding[] => {
    const [, x, oldY, z] = plant;
    if (!approved(x, z, source)) return [];
    let high = -Infinity, index = -1, local: [number, number] | undefined;
    owners.forEach((item, i) => {
      const point = localPoint(item, x, z);
      if (Math.abs(point[0]) > .50001 || Math.abs(point[1]) > .50001) return;
      const y = samples[i](x, z);
      if (y !== undefined && y > high) { high = y; index = i; local = point; }
    });
    const canopy = trees && Boolean(plant[7]), delta = Math.abs(high - oldY);
    if (index < 0 || !local || (canopy && delta > 1)) return [];
    maximumRootDelta = Math.max(maximumRootDelta, delta); deltas.push(delta);
    if (canopy) maximumCanopyRootDelta = Math.max(maximumCanopyRootDelta, delta);
    return [[sourceIndex, index, ...local]];
  });
  const trees = bind(source.trees, true), shrubs = bind(source.shrubs);
  deltas.sort((a, b) => a - b);
  return { format: "avensky-south-bay-green-bindings-v1", sourceVegetationSha256: source.sourceVegetationSha256,
    sourceDataKey:sourceKey(source), nativeMapSha256: null, owners: owners.map(item => ({ id: item.id, geometryKey: southBaySurfaceKey(item) })), trees, shrubs,
    counts: { trees: trees.length, shrubs: shrubs.length, suppressed: source.trees.length + source.shrubs.length - trees.length - shrubs.length,
      maximumSourceRootDifferenceM: maximumRootDelta, maximumCanopyRootDifferenceM: maximumCanopyRootDelta,
      medianSourceRootDifferenceM: deltas[Math.floor(deltas.length / 2)] ?? 0,
      sourceRootDifferenceP90M: deltas[Math.floor(deltas.length * .9)] ?? 0 } };
}

export function southBayNativeTree(row: TreeRow, index: number, position: V3, ownerYaw = 0, source = southBayGreenSource): LayoutObject {
  const [model, , , , height, yaw, color] = row, frame = source.models[model];
  const factor = height / frame.rawSize[1];
  return { id: `scene-south-bay-tree-${model}-${index}`, name: "South Bay " + frame.piece.replace("stage-tree-", ""),
    piece: frame.piece, position, size: frame.rawSize.map(value => value * factor) as V3,
    yaw: yaw * 180 / Math.PI + ownerYaw, color, solid: false, locked: true, parts: [] };
}

function treeClears(row: TreeRow, position: V3, roads: ReturnType<typeof landSurvey>, source: SouthBayGreenSource) {
  const frame = source.models[row[0]], height = row[4], [x, y, z] = position;
  const embed = (frame.rootFloorMinY - frame.sourceMinY) * height / frame.rawSize[1];
  const radius = frame.radius * height;
  const maximumWind = .18 * height;
  const pavement = roads.footprint(x, z, 2 * (radius + maximumWind), 2 * (radius + maximumWind), 0);
  if (!pavement) return true;
  if (!row[7]) return false;
  // Includes native worst-case horizontal shear and rain-loaded vertical sag.
  const vertical = Math.sqrt(1 - .18 ** 2) - .029;
  if (y + (frame.leafBottom * height - embed) * vertical - pavement.high < source.limits.canopyClearance) return false;
  const clearance = (pavement.high + source.limits.canopyClearance - y) / vertical;
  const fraction = (clearance + embed) / height;
  const profile = frame.branchProfile.find(([h]) => h >= fraction) ?? frame.branchProfile.at(-1)!;
  const lowRadius = profile[1] * height + .18 * Math.max(0, clearance) + .1;
  return !roads.footprint(x, z, lowRadius * 2, lowRadius * 2, 0);
}

/** Inputs are resident renderer records only. The source data supplies approved
 * root locations, never a hidden copy of the physical world. */
export function southBayGreenOwners(objects: LayoutObject[], options: {
  exclude?: string | null; lowDetail?: boolean; bindings?: SouthBayGreenBindings; source?: SouthBayGreenSource;
} = {}): SouthBayGreenOwner[] {
  const source = options.source ?? southBayGreenSource, binding = options.bindings ?? southBayGreenBindings;
  if (binding.sourceVegetationSha256 !== source.sourceVegetationSha256 || binding.sourceDataKey !== sourceKey(source)) return [];
  const allowed = new Set(binding.owners.filter(o => o.id !== options.exclude).map(o => o.id));
  const resident = uniqueOwners(objects, allowed), byId = new Map(resident.map(item => [item.id, item]));
  if (!resident.length) return [];
  const expected = new Map(binding.owners.map(o => [o.id, o.geometryKey]));
  const actual = new Map(resident.map(item => [item.id, southBaySurfaceKey(item)]));
  const samples = new Map(resident.map(item => [item.id, landSurvey([item])]));
  const roads = landSurvey(objects.filter(paving)), owners = new Map<string, SouthBayGreenOwner>();
  const blockedByStructure = structureMasks(objects);
  function placement(record: SouthBayGreenBinding, row: TreeRow | ShrubRow, canopy = false) {
    const [, ownerIndex, lx, lz] = record, id = binding.owners[ownerIndex]?.id;
    if (!id) return;
    const item = byId.get(id);
    // An edited or replaced physical owner requires an explicit source rebind.
    // Retaining an old ID does not authorize floating or relocated vegetation.
    if (!item || actual.get(id) !== expected.get(id)) return;
    const [x, z] = worldPoint(item, lx, lz), y = samples.get(id)!(x, z);
    if (y === undefined || !approved(x, z, source) || (canopy && Math.abs(y - row[2]) > 1)) return;
    let owner = owners.get(id);
    if (!owner) owners.set(id, owner = { ownerId: id, geometryKey: expected.get(id)!, trees: [], shrubs: [], sourceTreeIndices: [] });
    return { item, owner, position: [x, y, z] as V3 };
  }
  for (const record of binding.trees) {
    const index = record[0], row = source.trees[index];
    if (!row || (options.lowDetail && !row[7] && index % 3)) continue;
    const p = placement(record, row, Boolean(row[7]));
    const radius=source.models[row[0]].radius*row[4];
    if (!p || protectedRoot(p.position[0],p.position[2],radius,source) ||
        blockedByStructure(p.position,row[4],radius+.18*row[4]) || !treeClears(row, p.position, roads, source)) continue;
    p.owner.trees.push(southBayNativeTree(row, index, p.position, 0, source)); p.owner.sourceTreeIndices.push(index);
  }
  for (const record of binding.shrubs) {
    const index = record[0], row = source.shrubs[index];
    if (!row || (options.lowDetail && index % 3)) continue;
    const p = placement(record, row);
    if (!p || protectedRoot(p.position[0],p.position[2],row[5],source) || blockedByStructure(p.position,row[4],row[5]) ||
        roads.footprint(p.position[0], p.position[2], row[5] * 2 + 1, row[5] * 2 + 1, 0)) continue;
    const width = Math.SQRT2 * row[5];
    p.owner.shrubs.push({ id: "south-bay-shrub-" + index,
      species: source.shrubSpecies[row[0]] as SouthBayShrub["species"], position: p.position,
      size: [width, row[4], width], yaw: row[6], color: row[7], radius: row[5] });
  }
  return [...owners.values()].filter(owner => owner.trees.length || owner.shrubs.length).sort((a, b) => a.ownerId.localeCompare(b.ownerId));
}
