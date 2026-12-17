import { validateTerrain } from "../worldBuilder/document/terrainGrid.ts";
import type { MapSnapshot } from "../store/world/worldStore";
import type { LayoutObject } from "../worldBuilder/document/layoutDocument";

export type LandWindow = { start: number; count: number; total?: number; sequence: number };
type ModelSource = { source: number; id: string };
export type ModelWindow = { sources: number[]; order: string[]; catalog?: ModelSource[]; sequence: number };
type ModelPayload = { source: number; object: LayoutObject };
type Delta = {
  world_id: number; map_revision: string; sequence: number; order: string[]; added: LayoutObject[];
  regional_models?: ModelWindow & { added?: ModelPayload[] };
};

function withoutModel(object: LayoutObject): LayoutObject {
  return { ...object, model: undefined };
}
const hasLandId = (o: LayoutObject) => typeof o?.id === "string" && o.id.startsWith("binational-land-");

const vector = (v: number[]) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);

// The installed stream computes coverage from unrotated bounds. Validate
// newly received grids once, before replacing any retained tile references.
function incomingTile(o: LayoutObject) {
  if (!hasLandId(o) || o.piece !== "terrain-grid" || o.yaw !== 0 || !vector(o.position) || !vector(o.size) ||
      o.size.some(n => n <= 0)) return false;
  try {
    validateTerrain(o.terrain);
    return true;
  } catch {
    return false;
  }
}

function indexWindow(objects: LayoutObject[], {start, count, total}: LandWindow, admitting: boolean, nextOrder?: string[]) {
  if (!Array.isArray(objects) || !Number.isSafeInteger(start) || start < 0 ||
      !Number.isSafeInteger(count) || count < 0 || start + count > objects.length) return null;
  if (total !== undefined && (!Number.isSafeInteger(total) || total < count ||
      !Number.isSafeInteger(total + (objects.length - count)))) return null;
  // The server replaces one contiguous run. A tile outside it would survive
  // every splice and could appear twice when the driver returns.
  const available = new Map<string, LayoutObject>();
  const globalTileIds = new Set<string>();
  for (const [index, object] of objects.entries()) {
    const retained = index >= start && index < start + count;
    const landId = hasLandId(object);
    if ((landId && object.piece === "terrain-grid") !== retained) return null;
    if (!retained) {
      // Globals survive the splice. A different piece can still own the same ID.
      if (landId) globalTileIds.add(object.id);
      continue;
    }
    if (!Array.isArray(object.terrain?.points) || available.has(object.id) ||
        (admitting && !incomingTile(object))) return null;
    available.set(object.id, object);
  }
  for (const id of globalTileIds) if (available.has(id)) return null;
  if (globalTileIds.size && nextOrder?.some(id => globalTileIds.has(id))) return null;
  return available;
}

function sourceLocalIndex(source: number, land: LandWindow) {
  if (land.total === undefined) return source;
  if (source < land.start) return source;
  if (source >= land.start + land.total) return source - (land.total - land.count);
  return -1;
}

function validModelWindow(objects: LayoutObject[], window: ModelWindow | undefined, sequence: number,
  land: LandWindow, preparing = false) {
  if (!window || window.sequence !== sequence || !Array.isArray(window.sources) ||
      !Array.isArray(window.order) || window.sources.length !== window.order.length ||
      window.sources.length > 2048) return false;
  const legacyIds = land.total === undefined
    ? new Set(objects.filter(object => object.model).map(object => object.id))
    : undefined;
  const ids = new Set<string>();
  const selected = new Set(window.sources);
  let previous = -1;
  for (let index = 0; index < window.sources.length; index++) {
    const source: number = window.sources[index];
    const id = window.order[index];
    if (!Number.isSafeInteger(source) || source < 0 || source <= previous ||
        typeof id !== "string" || !id || ids.has(id)) return false;
    if (land.total !== undefined) {
      // Only the contiguous terrain run was compacted in this snapshot.
      if (source >= land.start && source < land.start + land.total) return false;
      const local = sourceLocalIndex(source, land);
      if (objects[local]?.id !== id || (!objects[local]?.model && (!preparing || !window.catalog))) return false;
    } else if (!legacyIds?.has(id)) return false;
    previous = source;
    ids.add(id);
  }
  if (window.catalog !== undefined) {
    if (!Array.isArray(window.catalog) || window.catalog.length > 2048) return false;
    let previousSource = -1;
    const catalogIds = new Set<string>();
    for (const entry of window.catalog) {
      if (!entry || !Number.isSafeInteger(entry.source) || entry.source <= previousSource ||
          typeof entry.id !== "string" || !entry.id || catalogIds.has(entry.id)) return false;
      const local = sourceLocalIndex(entry.source, land);
      const object = local >= 0 ? objects[local] : undefined;
      if (!object || object.id !== entry.id || (!preparing && !!object.model !== selected.has(entry.source))) return false;
      previousSource = entry.source;
      catalogIds.add(entry.id);
    }
    if (window.sources.some(source => !window.catalog!.some(entry => entry.source === source))) return false;
  }
  return true;
}

function validModelPayloads(objects: LayoutObject[], current: ModelWindow, next: ModelWindow & { added?: ModelPayload[] }, land: LandWindow) {
  if (!Array.isArray(next.added)) return false;
  const retained = new Set(current.sources);
  const expected = next.sources.filter(source => !retained.has(source));
  if (next.added.length !== expected.length) return false;
  for (let index = 0; index < expected.length; index++) {
    const source = expected[index], payload = next.added[index];
    if (!payload || payload.source !== source) return false;
    const target = next.sources.indexOf(source);
    if (target < 0 || payload.object?.id !== next.order[target] || !payload.object.model) return false;
    if (land.total === undefined) return false;
    const local = sourceLocalIndex(source, land);
    const authored = objects[local];
    if (next.catalog) {
      const catalog = next.catalog.find(entry => entry.source === source);
      if (!catalog || catalog.id !== payload.object.id || !authored || authored.id !== catalog.id || authored.model) return false;
      if (JSON.stringify(withoutModel(payload.object)) !== JSON.stringify(withoutModel(authored))) return false;
    } else if (!authored?.model || JSON.stringify(payload.object) !== JSON.stringify(authored)) return false;
  }
  return true;
}

function commitModelPayloads(objects: LayoutObject[], next: ModelWindow & { added?: ModelPayload[] }, land: LandWindow) {
  if (!next.catalog) return objects;
  const prepared = [...objects];
  const selected = new Set(next.sources);
  const added = new Map(next.added!.map(payload => [payload.source, payload.object]));
  for (const entry of next.catalog) {
    const local = sourceLocalIndex(entry.source, land);
    if (selected.has(entry.source)) {
      if (added.has(entry.source)) prepared[local] = added.get(entry.source)!;
    } else if (prepared[local]?.model) {
      prepared[local] = withoutModel(prepared[local]);
    }
  }
  return prepared;
}

function sameModelCatalog(a: ModelSource[] | undefined, b: ModelSource[] | undefined) {
  if (a === undefined || b === undefined) return a === b;
  return a.length === b.length && a.every((entry, index) =>
    entry.source === b[index]?.source && entry.id === b[index]?.id);
}

// A replacement socket can receive a complete map before negotiating a
// regional window. Check that first window before exposing it to the store.
export function validRegionalAdmission(map: MapSnapshot): boolean {
  const window = map.regionalLand;
  if (window === undefined) return true;
  if (!window || window.sequence !== 0 || map.map_id !== "binational_practice" ||
      !Number.isSafeInteger(map.combat_world_id) || typeof map.map_revision !== "string" ||
      !map.map_revision || !map.authored_layout) return false;
  return indexWindow(map.authored_layout.objects, window, true) !== null &&
    (map.regionalModels === undefined || validModelWindow(map.authored_layout.objects, map.regionalModels, 0, window));
}

/** Ordered, reliable socket. Ignore stale deliveries. A missing dependency
 * requires a fresh admission before replacing any part of the existing map. */
export function applyRegionalLand(map: MapSnapshot | null, delta: Delta): MapSnapshot | null {
  const window = map?.regionalLand, layout = map?.authored_layout;
  if (!map || !window || !layout || map.map_id !== "binational_practice" ||
      map.combat_world_id !== delta.world_id || !map.map_revision || map.map_revision !== delta.map_revision) return map;
  const { start, count, sequence } = window;
  if (!Number.isSafeInteger(sequence) || sequence < 0 ||
      !Number.isSafeInteger(delta.sequence) || delta.sequence < 0) return null;
  if (delta.sequence <= sequence) return map;
  if (delta.sequence !== sequence + 1 ||
      !Array.isArray(delta.order) || !Array.isArray(delta.added) ||
      delta.order.length > 2048 || delta.added.length > delta.order.length) return null;
  const available = indexWindow(layout.objects, window, false, delta.order);
  if (!available) return null;
  for (const o of delta.added) {
    if (!incomingTile(o) || available.has(o.id)) return null;
    available.set(o.id, o);
  }
  const next: LayoutObject[] = [];
  for (const id of delta.order) {
    const object = available.get(id);
    if (!object) return null;
    next.push(object);
    available.delete(id);
  }
  if (delta.added.some(o => available.has(o.id))) return null;
  const objects = [...layout.objects.slice(0, start), ...next, ...layout.objects.slice(start + count)];
  const nextWindow = { ...window, count: next.length, sequence: delta.sequence };
  if (window.total !== undefined && next.length > window.total) return null;
  if ((map.regionalModels === undefined) !== (delta.regional_models === undefined)) return null;
  let nextModels = delta.regional_models;
  if (nextModels !== undefined) {
    const admittedCatalog = map.regionalModels!.catalog;
    if (nextModels.catalog !== undefined && !sameModelCatalog(nextModels.catalog, admittedCatalog)) return null;
    // The complete source/ID catalog is immutable admission metadata. Reuse it
    // locally so ordinary movement packets scale with the active model window,
    // not the total authored world.
    nextModels = admittedCatalog === undefined ? { ...nextModels } : { ...nextModels, catalog: admittedCatalog };
    if (!validModelWindow(objects, nextModels, delta.sequence, nextWindow, true) ||
        !validModelPayloads(objects, map.regionalModels!, nextModels, nextWindow)) return null;
  }
  const prepared = nextModels === undefined ? objects : commitModelPayloads(objects, nextModels, nextWindow);
  if (nextModels && !validModelWindow(prepared, nextModels, delta.sequence, nextWindow)) return null;
  return { ...map, regionalLand: nextWindow,
    regionalModels: nextModels, authored_layout: { ...layout, objects: prepared } };
}
