import type { MapDocument } from "../worldBuilder/document/mapDocument.ts";
import type { LayoutObject, WorldLayout } from "../worldBuilder/document/layoutDocument.ts";
import { modelAsset, type ModelAsset } from "../worldBuilder/models/modelCatalog.ts";
import { roadAsset, type RoadAsset } from "../worldBuilder/roads/roadCatalog.ts";
import registeredAssets from "../../../avenlab-server/src/assets/models/regional-model-dependencies.json" with { type: "json" };

/** Source compatibility for the finite, primitive regional pilot.
 * Artifact input hashes remain distinct from v2 payload byte receipts.
 * map_revision is the server-owned hash of the complete admitted map. */
export const REGIONAL_CONTRACTS = {
  geometry: "authored-primitives-v1",
  collision: "rapier-authored-primitives-v1",
  navigation: "driving-lanes-v1",
  water: "authored-water-v1",
} as const;
export const REGIONAL_MODEL_CONTRACTS = {
  geometry: "authored-catalog-models-v1",
  collision: "rapier-catalog-models-v1",
  navigation: "driving-lanes-v1",
  water: "authored-water-v1",
} as const;
export type RegionalArtifactKind = keyof typeof REGIONAL_CONTRACTS;
export const MAX_REGIONAL_PAYLOAD_BYTES = 8 * 1024 * 1024;
export const MAX_REGIONAL_MODEL_BYTES = 2 * 1024 * 1024;
export type RegionalAssetDependency = {
  kind: "road" | "model";
  asset: string;
  lod: 0;
  url: string;
  sha256: string;
  size: number;
  catalog_hash: string;
};
export type RegionalPayloadDescriptor = {
  format: "avensky-regional-sector";
  version: 1 | 2;
  url: string;
  sha256: string;
  size: number;
};
export type RegionalSector = {
  id: string;
  bounds: [number, number, number, number];
  object_ids: string[];
  dependencies: string[];
  source_hash: string;
  payload?: RegionalPayloadDescriptor;
};
export type RegionalManifest = {
  format: "avensky-regional-manifest";
  version: 1 | 2 | 3;
  world_id: string;
  map_id: string;
  coordinate_frame: {
    id: string; units: "meters"; up_axis: "y";
    horizontal_scale: number; vertical_scale: number;
    origin: [number, number, number];
  };
  source_hash: string;
  sectors: RegionalSector[];
  artifacts: { sector_id: string; kind: RegionalArtifactKind; contract: string; input_hash: string }[];
  shared_features: { object_id: string; owner_sector_id: string; sector_ids: string[] }[];
  anchors: { id: string; sector_id: string; surface_id: string; deck_id: string; position: [number, number, number] }[];
  protected_object_ids: string[];
  asset_dependencies?: RegionalAssetDependency[];
};
export type RegionalManifestDraft = Omit<RegionalManifest, "format" | "version" | "map_id" | "source_hash" | "artifacts" | "sectors"> & {
  sectors: Omit<RegionalSector, "source_hash" | "payload">[];
};

type Scalar = string | number | boolean | null;
type Projection = Scalar | Projection[];
function fail(message: string): never { throw Error("Regional manifest: " + message); }
const record = (v: unknown): Record<string, unknown> => {
  if (!v || typeof v !== "object" || Array.isArray(v)) fail("expected an object");
  return v as Record<string, unknown>;
};
const id = (v: unknown): string => {
  if (typeof v !== "string" || !/^[A-Za-z0-9_-]{1,96}$/.test(v)) fail("invalid stable ID");
  return v as string;
};
const list = (v: unknown, max: number): unknown[] => {
  if (!Array.isArray(v) || v.length > max) fail("invalid or oversized list");
  return v as unknown[];
};
const ids = (v: unknown, max = 3584): string[] => {
  const values = list(v, max).map(id);
  if (new Set(values).size !== values.length) fail("duplicate reference");
  return values;
};
const tuple = (v: unknown, n: number): number[] => {
  const a = list(v, n);
  if (a.length !== n || a.some(x => typeof x !== "number" || !Number.isFinite(x) || Math.abs(x) > 1e6)) fail("invalid coordinate");
  return a as number[];
};
const digest = (v: unknown): string => {
  if (typeof v !== "string" || !/^[a-f0-9]{64}$/.test(v)) fail("invalid SHA-256");
  return v as string;
};
const sorted = <T extends { id: string }>(a: T[]) => [...a].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const assetKey = (asset: Pick<RegionalAssetDependency, "kind" | "asset" | "lod">) => `${asset.kind}/${asset.asset}/${asset.lod}`;
const assetOrder = (a: RegionalAssetDependency, b: RegionalAssetDependency) => assetKey(a) < assetKey(b) ? -1 : assetKey(a) > assetKey(b) ? 1 : 0;
const contracts = (version: RegionalManifest["version"]) => version === 3 ? REGIONAL_MODEL_CONTRACTS : REGIONAL_CONTRACTS;
const exactFields = (value: unknown, keys: string[]): Record<string, unknown> => {
  const object = record(value);
  if (Object.keys(object).length !== keys.length || keys.some(key => !Object.hasOwn(object, key))) fail("missing or unsupported model fields");
  return object;
};

function installedAsset(kind: RegionalAssetDependency["kind"], asset: string): RoadAsset | ModelAsset {
  if (!registeredAssets.some(row => row.kind === kind && row.asset === asset && row.lod === 0)) fail("unsupported regional model asset");
  const value = kind === "road" ? roadAsset(asset) : modelAsset(asset);
  if (!value) fail("regional model is missing from the installed catalog");
  return value;
}

/** Every catalog input used for normalization, bounds, collision and lanes.
 * Labels and descriptions are editor metadata. The fixed v3 renderer never
 * follows a fallbackAsset, chooses a different LOD or uses a local pack. */
export function regionalAssetCatalogProjection(kind: RegionalAssetDependency["kind"], asset: string): Projection {
  const value = installedAsset(kind, asset) as (RoadAsset & ModelAsset & { pavement?: boolean });
  const lod = value.lods.find(row => row.lod === 0);
  if (!lod) fail("regional model LOD0 is missing");
  const classification = kind === "road" ? "road-materials-v1" :
    value.category === "buildings" || value.category === "city-props" ? "building-surfaces-v1" : "garage-modules-v1";
  return ["avensky-regional-model-catalog-f32-v1", kind, value.id, classification, [lod.lod, lod.url, lod.sha256],
    value.source_scale ?? 1, value.source_yaw ?? 0, value.origin, value.size,
    [value.bounds.min, value.bounds.max], value.surface ? [value.surface.min, value.surface.max] : null,
    value.pavement ?? false, (value.paths ?? []).map(path => [path.width, path.points]),
    value.colliders.map(mesh => [mesh.role, mesh.vertices, mesh.indices])];
}

export async function regionalAssetCatalogHash(kind: RegionalAssetDependency["kind"], asset: string): Promise<string> {
  const bytes = new TextEncoder().encode(regionalCanonical(regionalAssetCatalogProjection(kind, asset)));
  const hash = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(hash)].map(n => n.toString(16).padStart(2, "0")).join("");
}

/** Generator/checker receipt. The two byte receipts are existing registered
 * objects; the catalog fingerprint is always derived from installed geometry. */
export async function currentRegionalAssetDependencies(): Promise<RegionalAssetDependency[]> {
  return Promise.all(registeredAssets.map(async row => ({ ...row, kind: row.kind as RegionalAssetDependency["kind"], lod: 0 as const,
    catalog_hash: await regionalAssetCatalogHash(row.kind as RegionalAssetDependency["kind"], row.asset) })));
}

function declaredAssets(map: MapDocument): RegionalAssetDependency[] {
  const manifest = map.regional_manifest;
  if (manifest?.version !== 3) {
    if (manifest && Object.hasOwn(manifest, "asset_dependencies")) fail("v1/v2 cannot declare model dependencies");
    return [];
  }
  const values = list(manifest.asset_dependencies, 2), seen = new Set<string>();
  let total = 0;
  const dependencies = values.map(value => {
    const row = exactFields(value, ["kind", "asset", "lod", "url", "sha256", "size", "catalog_hash"]);
    const registered = registeredAssets.find(asset => asset.kind === row.kind && asset.asset === row.asset && asset.lod === row.lod);
    if (!registered || row.lod !== 0 || Object.keys(registered).some(key => row[key] !== registered[key as keyof typeof registered]))
      fail("model dependency does not match the installed catalog receipt");
    const result = row as unknown as RegionalAssetDependency, key = assetKey(result);
    if (seen.has(key) || !Number.isSafeInteger(result.size) || result.size <= 0 || result.size > MAX_REGIONAL_MODEL_BYTES) fail("duplicate or oversized model dependency");
    digest(result.sha256); digest(result.catalog_hash); seen.add(key); total += result.size;
    return result;
  });
  if (!dependencies.length || total > MAX_REGIONAL_MODEL_BYTES) fail("invalid regional model dependency budget");
  return dependencies.sort(assetOrder);
}

function objectAsset(object: LayoutObject): Pick<RegionalAssetDependency, "kind" | "asset" | "lod"> | undefined {
  if (object.model && object.road) fail("a regional object has one asset type");
  if (object.model) {
    const model = exactFields(object.model, ["asset", "source_sha256", "visible", "collision"]);
    const visible = exactFields(model.visible, ["floor", "walls", "roof", "details"]);
    const collision = exactFields(model.collision, ["floor", "walls", "roof"]);
    const asset = installedAsset("model", String(model.asset));
    if (Object.values(visible).some(value => typeof value !== "boolean") || Object.values(collision).some(value => typeof value !== "boolean") ||
        object.piece !== `prefab-${model.asset}` || object.parts.length || object.terrain || model.source_sha256 !== asset.lods[0].sha256)
      fail("invalid regional model placement");
    return { kind: "model", asset: model.asset as string, lod: 0 };
  }
  if (object.road) {
    const road = exactFields(object.road, ["asset", "source_sha256", "variant", "collision", "lod"]);
    const variant = exactFields(road.variant, ["left", "right", "nw", "ne", "sw", "se", "markings", "details", "flow"]);
    const collision = exactFields(road.collision, ["surface", "curbs", "paving"]);
    const asset = installedAsset("road", String(road.asset));
    if (Object.entries(variant).some(([key, value]) => key !== "flow" && typeof value !== "boolean") ||
        !["source", "one-way-forward", "one-way-reverse", "two-way"].includes(String(variant.flow)) ||
        Object.values(collision).some(value => typeof value !== "boolean") || road.lod !== 0 ||
        object.piece !== `glb-${road.asset}` || object.parts.length || object.terrain || road.source_sha256 !== asset.lods[0].sha256)
      fail("invalid regional road placement or LOD");
    return { kind: "road", asset: road.asset as string, lod: 0 };
  }
  return undefined;
}

/** Derive dependencies from the actual prepared records, never from a sector's
 * promises alone. The payload verifier checks their complete semantic hash
 * before the renderer can retain these exact installed descriptors. */
export function regionalAssetsForObjects(map: MapDocument, objects: readonly LayoutObject[]): RegionalAssetDependency[] {
  const declared = declaredAssets(map), selected = new Map<string, RegionalAssetDependency>();
  for (const object of objects) {
    const asset = objectAsset(object);
    if (object.vehicle || object.destruction || (!asset && !["terrain-grid", "coastal-water-visual", "building"].includes(object.piece)))
      fail("unsupported regional prepared object");
    if (!asset) continue;
    const dependency = declared.find(row => assetKey(row) === assetKey(asset));
    if (!dependency) fail("undeclared regional model dependency");
    selected.set(assetKey(dependency), dependency);
  }
  return [...selected.values()].sort(assetOrder);
}
const f64Token = (n: number): string => {
  if (!Number.isFinite(n)) fail("invalid frame coordinate");
  const bytes = new DataView(new ArrayBuffer(8));
  bytes.setFloat64(0, n === 0 ? 0 : n, false);
  return "d" + bytes.getBigUint64(0, false).toString(16).padStart(16, "0");
};
const objectBounds = (o: LayoutObject) => {
  const angle = o.yaw * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
  const asset = o.model ? installedAsset("model", o.model.asset) : o.road ? installedAsset("road", o.road.asset) : undefined;
  const base = asset ? [asset.bounds.min[0] / asset.size[0], asset.bounds.min[2] / asset.size[2],
    asset.bounds.max[0] / asset.size[0], asset.bounds.max[2] / asset.size[2]] : [-.5, -.5, .5, .5];
  const extents = [base, ...o.parts.map(p => [p.position[0] - p.size[0] / 2,
    p.position[2] - p.size[2] / 2, p.position[0] + p.size[0] / 2, p.position[2] + p.size[2] / 2])];
  const points = extents.flatMap(([minX, minZ, maxX, maxZ]) => [[minX, minZ], [minX, maxZ], [maxX, minZ], [maxX, maxZ]])
    .map(([x, z]) => [o.position[0] + c * x * o.size[0] + s * z * o.size[2], o.position[2] - s * x * o.size[0] + c * z * o.size[2]]);
  return [Math.min(...points.map(p => p[0])), Math.min(...points.map(p => p[1])),
    Math.max(...points.map(p => p[0])), Math.max(...points.map(p => p[1]))];
};
export const regionalObjectBounds = objectBounds;
const overlaps = (a: number[], b: number[]) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

/** A content-addressed logical path inside the existing asset release gate. */
export function regionalPayloadUrl(worldId: string, sectorId: string, sha256: string): string {
  return `/models/regional/${id(worldId)}/${id(sectorId)}.${digest(sha256)}.bin`;
}

function validatePayloadDescriptor(value: unknown, worldId: string, sectorId: string, version: 1 | 2): void {
  const payload = record(value);
  const keys = ["format", "version", "url", "sha256", "size"];
  if (Object.keys(payload).length !== keys.length || Object.keys(payload).some(key => !keys.includes(key)) ||
      payload.format !== "avensky-regional-sector" || payload.version !== version ||
      !Number.isSafeInteger(payload.size) || Number(payload.size) <= 0 || Number(payload.size) > MAX_REGIONAL_PAYLOAD_BYTES ||
      payload.url !== regionalPayloadUrl(worldId, sectorId, digest(payload.sha256))) fail("invalid or unsupported sector payload descriptor");
}

function primitiveLayout(map: MapDocument): WorldLayout {
  const layout = map.authored_layout as WorldLayout | undefined;
  if (!layout || layout.base !== "replace" || layout.repeat !== false || map.layout.kind !== "fixed_grid" ||
      JSON.stringify(map.layout.origin) !== "[0,0]" || JSON.stringify(map.layout.size) !== "[1,1]") fail("v1 requires one finite authored tile");
  if (map.visuals.length || map.roads.length || map.buildings.length) fail("v1 requires authored primitive geometry only");
  // Other piece tags can expand to intrinsic colliders/destruction on install.
  // Opt them in only with an explicit versioned derivation contract.
  const models = map.regional_manifest?.version === 3;
  if (layout.tornadoRoute || layout.objects.some(o => o.vehicle || o.destruction ||
      (models && (o.road || o.model) ? !objectAsset(o) : Boolean(o.road || o.model) ||
        !["terrain-grid", "coastal-water-visual", "building"].includes(o.piece)))) {
    fail("v1 supports only static terrain, water and building primitive contracts");
  }
  return layout;
}

/** Fixed positional projection shared with world/regional_manifest.rs.
 * Optional defaults match Rust deserialization; object order is not identity.
 * All geometry numbers use the authoritative f32 representation when hashed. */
export function regionalObjectProjection(o: LayoutObject, models = Boolean(o.road || o.model)): Projection {
  const projected: Projection[] = [
    o.id, o.name, o.piece, o.position, o.size, o.yaw, o.color, o.locked, o.solid,
    o.parts.map(p => [p.shape, p.rise ?? null, p.position, p.size, p.color ?? null, p.solid ?? true]),
    o.terrain ? [o.terrain.columns, o.terrain.points, o.terrain.surface ?? null, o.terrain.trail ?? null, o.terrain.traffic ?? null] : null,
  ];
  if (models) projected.push(
    o.road ? [o.road.asset, o.road.source_sha256,
      [o.road.variant.left, o.road.variant.right, o.road.variant.nw, o.road.variant.ne, o.road.variant.sw,
        o.road.variant.se, o.road.variant.markings, o.road.variant.details, o.road.variant.flow],
      [o.road.collision.surface, o.road.collision.curbs, o.road.collision.paving], o.road.lod] : null,
    o.model ? [o.model.asset, o.model.source_sha256,
      [o.model.visible.floor, o.model.visible.walls, o.model.visible.roof, o.model.visible.details],
      [o.model.collision.floor, o.model.collision.walls, o.model.collision.roof]] : null,
  );
  return projected;
}

export function regionalAssetProjection(asset: RegionalAssetDependency): Projection {
  // Byte counts are exact integers, not geometric f32 coordinates.
  return [asset.kind, asset.asset, asset.lod, asset.url, asset.sha256, String(asset.size), asset.catalog_hash];
}

/** Emit exact representable geometry values in v3 source and payload JSON.
 * This avoids decimal-to-f32 tie differences between JS and Rust parsers;
 * ordinary authoring may continue to use natural catalog dimensions. */
export function regionalF32Object(object: LayoutObject): LayoutObject {
  const result = structuredClone(object);
  const vector = (value: number[]) => value.map(Math.fround) as [number, number, number];
  result.position = vector(result.position); result.size = vector(result.size); result.yaw = Math.fround(result.yaw);
  for (const part of result.parts) {
    part.position = vector(part.position); part.size = vector(part.size);
    if (part.rise !== undefined) part.rise = Math.fround(part.rise);
  }
  if (result.terrain) result.terrain.points = result.terrain.points.map(vector);
  return result;
}

function normalizeModelSource(map: MapDocument, draft: RegionalManifestDraft): void {
  map.cell = map.cell.map(Math.fround) as [number, number];
  map.surface.road_y = Math.fround(map.surface.road_y);
  const layout = map.authored_layout as WorldLayout;
  layout.objects = layout.objects.map(regionalF32Object);
  const teams = map.team_spawns as { red?: { local: number[]; yaw?: number; surface_y?: number }[];
    blue?: { local: number[]; yaw?: number; surface_y?: number }[] } | undefined;
  for (const team of [teams?.red, teams?.blue]) for (const point of team ?? []) {
    point.local = point.local.map(Math.fround);
    if (point.yaw !== undefined) point.yaw = Math.fround(point.yaw);
    if (point.surface_y !== undefined) point.surface_y = Math.fround(point.surface_y);
  }
  for (const sector of draft.sectors) sector.bounds = sector.bounds.map(Math.fround) as RegionalSector["bounds"];
  for (const anchor of draft.anchors) anchor.position = anchor.position.map(Math.fround) as [number, number, number];
}

export function regionalSourceProjection(map: MapDocument, objectIds?: string[]): Projection {
  const layout = primitiveLayout(map);
  const identity = map.regional_manifest as RegionalManifest | undefined;
  if (!identity?.coordinate_frame) fail("source hash requires a regional identity");
  const frame = identity.coordinate_frame;
  const selected = objectIds ? new Set(objectIds) : null;
  const objects = sorted(layout.objects.filter(o => !selected || selected.has(o.id)));
  if (selected && objects.length !== selected.size) fail("unknown source object");
  const teams = map.team_spawns as { red?: { chunk: number[]; local: number[]; yaw?: number; surface_y?: number }[]; blue?: { chunk: number[]; local: number[]; yaw?: number; surface_y?: number }[] } | undefined;
  const spawns = (team: "red" | "blue"): Projection => (teams?.[team] ?? []).map(p => [p.chunk, p.local, p.yaw ?? 0, p.surface_y ?? null]);
  const models = identity.version === 3;
  const projected: Projection[] = [
    models ? "avensky-regional-source-f32-v2" : "avensky-regional-source-f32-v1",
    [identity.world_id, [frame.id, frame.units, frame.up_axis, f64Token(frame.horizontal_scale), f64Token(frame.vertical_scale), frame.origin.map(f64Token)]],
    map.map_id,
    [map.coordinate_system.units, map.coordinate_system.up_axis, map.coordinate_system.forward_axis],
    map.cell, map.surface.road_y, ["fixed_grid", [0, 0], [1, 1]],
    (map.sky as string | undefined) ?? "starry_night", spawns("red"), spawns("blue"),
    [layout.format, layout.version, layout.map_id, layout.base, layout.ground ?? true, layout.repeat ?? true,
      objects.map(object => regionalObjectProjection(object, models))],
  ];
  if (models) projected.push(regionalAssetsForObjects(map, objects).map(regionalAssetProjection));
  return projected;
}

/** Compact typed tokens: JSON strings/bools/null/arrays; fXXXXXXXX numbers.
 * f32 bits are lowercase, big-endian hex; both signs of zero become f00000000.
 * This avoids JS decimal versus Rust f32 JSON serialization differences. */
export function regionalCanonical(value: Projection): string {
  if (Array.isArray(value)) return "[" + value.map(regionalCanonical).join(",") + "]";
  if (typeof value !== "number") return JSON.stringify(value);
  const n = Math.fround(value);
  if (!Number.isFinite(n)) fail("non-finite source coordinate");
  const bytes = new DataView(new ArrayBuffer(4));
  bytes.setFloat32(0, n === 0 ? 0 : n, false);
  return "f" + bytes.getUint32(0, false).toString(16).padStart(8, "0");
}

export async function regionalSourceHash(map: MapDocument, objectIds?: string[]): Promise<string> {
  if (map.regional_manifest?.version === 3) {
    const selected = objectIds && new Set(objectIds);
    const objects = (map.authored_layout as WorldLayout).objects.filter(object => !selected || selected.has(object.id));
    for (const asset of regionalAssetsForObjects(map, objects)) {
      if (await regionalAssetCatalogHash(asset.kind, asset.asset) !== asset.catalog_hash) fail("installed model catalog fingerprint mismatch");
    }
  }
  const bytes = new TextEncoder().encode(regionalCanonical(regionalSourceProjection(map, objectIds)));
  const hash = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(hash)].map(n => n.toString(16).padStart(2, "0")).join("");
}

/** Synchronous structure/reference gate for imports. Actual source digests are
 * verified by verifyRegionalManifest and the authoritative server admission. */
export function validateRegionalManifestStructure(map: MapDocument): RegionalManifest | undefined {
  if (map.regional_manifest === undefined) return undefined;
  const m = record(map.regional_manifest);
  if (m.format !== "avensky-regional-manifest" || (m.version !== 1 && m.version !== 2 && m.version !== 3) || m.map_id !== map.map_id) fail("unsupported version or map identity");
  id(m.world_id); id(m.map_id); digest(m.source_hash);
  const frame = record(m.coordinate_frame);
  id(frame.id); tuple(frame.origin, 3);
  if (frame.units !== "meters" || frame.up_axis !== "y" || [frame.horizontal_scale, frame.vertical_scale].some(v => typeof v !== "number" || !Number.isFinite(v) || v <= 0 || v > 1)) fail("invalid coordinate frame");
  const layout = primitiveLayout(map);
  const assets = declaredAssets(map);
  if (regionalAssetsForObjects(map, layout.objects).length !== assets.length) fail("unused regional model dependency");
  const objects = new Map(layout.objects.map(o => [o.id, o]));
  const sectors = new Map<string, RegionalSector>();
  const owners = new Map<string, string>();
  let memberships = 0;
  for (const v of list(m.sectors, 64)) {
    const s = record(v), key = id(s.id), bounds = tuple(s.bounds, 4);
    if (sectors.has(key) || bounds[0] >= bounds[2] || bounds[1] >= bounds[3]) fail("duplicate sector or invalid bounds");
    const owned = ids(s.object_ids), dependencies = ids(s.dependencies);
    memberships += owned.length + dependencies.length;
    digest(s.source_hash);
    if (m.version === 1) {
      if (Object.hasOwn(s, "payload")) fail("v1 cannot declare sector payloads");
    } else {
      if (!Object.hasOwn(s, "payload")) fail("v2 requires every sector payload");
      validatePayloadDescriptor(s.payload, m.world_id as string, key, m.version === 3 ? 2 : 1);
    }
    for (const name of owned) {
      if (!objects.has(name) || owners.has(name)) fail("missing object or duplicate ownership");
      owners.set(name, key);
    }
    for (const name of dependencies) if (!objects.has(name) || owned.includes(name)) fail("invalid dependency");
    sectors.set(key, s as unknown as RegionalSector);
  }
  if (!sectors.size || owners.size !== objects.size || memberships > 8192) fail("incomplete or oversized sector ownership");
  const sectorValues = [...sectors.values()];
  for (let i = 0; i < sectorValues.length; i++) for (let j = i + 1; j < sectorValues.length; j++) {
    if (overlaps(sectorValues[i].bounds, sectorValues[j].bounds)) fail("sector interiors overlap");
  }
  const shared = new Map<string, Set<string>>();
  for (const v of list(m.shared_features, 3584)) {
    const f = record(v), name = id(f.object_id), owner = id(f.owner_sector_id), members = ids(f.sector_ids, 64);
    if (shared.has(name) || owners.get(name) !== owner || members.length < 2 || !members.includes(owner)) fail("invalid shared owner");
    for (const key of members) {
      const sector = sectors.get(key);
      if (!sector || !(key === owner ? sector.object_ids : sector.dependencies).includes(name)) fail("incomplete shared dependency");
    }
    shared.set(name, new Set(members));
  }
  for (const s of sectors.values()) for (const name of s.dependencies) if (!shared.get(name)?.has(s.id)) fail("undeclared shared dependency");
  for (const o of objects.values()) {
    const bounds = objectBounds(o), owner = sectors.get(owners.get(o.id)!)!;
    if (!overlaps(bounds, owner.bounds)) fail("object does not overlap its owner sector");
    if (!shared.has(o.id) && (bounds[0] < owner.bounds[0] - .02 || bounds[1] < owner.bounds[1] - .02 ||
        bounds[2] > owner.bounds[2] + .02 || bounds[3] > owner.bounds[3] + .02)) fail("spanning object requires shared dependencies");
    for (const sector of sectors.values()) {
      const declared = sector.object_ids.includes(o.id) || sector.dependencies.includes(o.id);
      if (overlaps(bounds, sector.bounds) !== declared) fail("sector coverage disagrees with object bounds");
    }
  }
  const artifactIds = new Set<string>();
  for (const v of list(m.artifacts, 256)) {
    const a = record(v), sector = sectors.get(id(a.sector_id)), kind = a.kind as RegionalArtifactKind;
    const key = String(a.sector_id) + "/" + String(kind);
    const supported = contracts(m.version as RegionalManifest["version"]);
    if (!sector || !Object.hasOwn(supported, kind) || a.contract !== supported[kind] ||
        digest(a.input_hash) !== sector.source_hash || artifactIds.has(key)) fail("incompatible or duplicate artifact input");
    artifactIds.add(key);
  }
  if (artifactIds.size !== sectors.size * 4) fail("missing required artifact");
  const anchors = new Set<string>();
  for (const v of list(m.anchors, 256)) {
    const a = record(v), key = id(a.id), s = sectors.get(id(a.sector_id)), surface = objects.get(id(a.surface_id));
    if (id(a.deck_id) !== a.surface_id) fail("v1 deck ID must equal its surface object ID");
    const p = tuple(a.position, 3);
    if (anchors.has(key) || !s || !surface || !surface.solid ||
        ![...s.object_ids, ...s.dependencies].includes(surface.id) || p[0] < s.bounds[0] || p[0] > s.bounds[2] || p[2] < s.bounds[1] || p[2] > s.bounds[3]) fail("invalid supported anchor reference");
    const angle = surface.yaw * Math.PI / 180, dx = p[0] - surface.position[0], dz = p[2] - surface.position[2];
    const asset = surface.model ? installedAsset("model", surface.model.asset) : surface.road ? installedAsset("road", surface.road.asset) : undefined;
    const localX = Math.cos(angle) * dx - Math.sin(angle) * dz, localZ = Math.sin(angle) * dx + Math.cos(angle) * dz;
    const minX = asset ? asset.bounds.min[0] * surface.size[0] / asset.size[0] : -surface.size[0] / 2;
    const maxX = asset ? asset.bounds.max[0] * surface.size[0] / asset.size[0] : surface.size[0] / 2;
    const minZ = asset ? asset.bounds.min[2] * surface.size[2] / asset.size[2] : -surface.size[2] / 2;
    const maxZ = asset ? asset.bounds.max[2] * surface.size[2] / asset.size[2] : surface.size[2] / 2;
    if (localX < minX - .02 || localX > maxX + .02 || localZ < minZ - .02 || localZ > maxZ + .02) fail("anchor outside surface footprint");
    anchors.add(key);
  }
  for (const name of ids(m.protected_object_ids)) if (!objects.get(name)?.locked) fail("protected object must exist and be locked");
  return m as unknown as RegionalManifest;
}

export async function verifyRegionalManifest(map: MapDocument): Promise<RegionalManifest | undefined> {
  const manifest = validateRegionalManifestStructure(map);
  if (!manifest) return undefined;
  if (await regionalSourceHash(map) !== manifest.source_hash) fail("source hash mismatch");
  for (const sector of manifest.sectors) {
    if (await regionalSourceHash(map, [...sector.object_ids, ...sector.dependencies]) !== sector.source_hash) fail("sector source hash mismatch: " + sector.id);
  }
  return manifest;
}

export async function sealRegionalMap(map: MapDocument, draft: RegionalManifestDraft, version: 1 | 3 = 1): Promise<MapDocument> {
  const result = structuredClone(map);
  draft = structuredClone(draft);
  if (version === 3) normalizeModelSource(result, draft);
  // Identity is part of every input digest. The placeholders are not hashed.
  const pendingPayload = (sectorId: string) => version === 3 ? { payload: { format: "avensky-regional-sector" as const, version: 2 as const,
    url: regionalPayloadUrl(draft.world_id, sectorId, "0".repeat(64)), sha256: "0".repeat(64), size: 1 } } : {};
  result.regional_manifest = { ...structuredClone(draft), format: "avensky-regional-manifest", version,
    map_id: result.map_id, source_hash: "0".repeat(64), artifacts: [],
    sectors: draft.sectors.map(s => ({ ...structuredClone(s), source_hash: "0".repeat(64), ...pendingPayload(s.id) })) };
  const sectors = await Promise.all(draft.sectors.map(async s => ({ ...s, source_hash: await regionalSourceHash(result, [...s.object_ids, ...s.dependencies]), ...pendingPayload(s.id) })));
  const supported = contracts(version);
  result.regional_manifest = {
    ...structuredClone(draft), format: "avensky-regional-manifest", version, map_id: result.map_id,
    source_hash: await regionalSourceHash(result), sectors,
    artifacts: sectors.flatMap(s => (Object.keys(supported) as RegionalArtifactKind[]).map(kind => ({
      sector_id: s.id, kind, contract: supported[kind], input_hash: s.source_hash,
    }))),
  } satisfies RegionalManifest;
  validateRegionalManifestStructure(result);
  return result;
}
