import type {
  LayoutGroup, LayoutGroupKind, LayoutObject, LayoutScopeBounds, V3, WorldLayout,
} from "./layoutDocument.ts";
import { localBounds, objectCorners } from "../roads/layoutSnapping.ts";

export const MAX_LAYOUT_GROUPS = 512;
const identifier = (value: unknown): value is string => typeof value === "string" && /^[\w-]{1,96}$/.test(value);
const record = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw Error("Invalid geographic group");
  return value as Record<string, unknown>;
};
const parentKind: Record<LayoutGroupKind, LayoutGroupKind | null> = {
  district: null, block: "district", building: "block",
};

/** Reject damaged imports instead of silently adopting orphaned objects/groups.
 * Membership is direct and exclusive; ancestors include it only when queried. */
export function validateLayoutGroups(value: unknown, objectIds: ReadonlySet<string>): asserts value is LayoutGroup[] {
  if (!Array.isArray(value) || value.length > MAX_LAYOUT_GROUPS)
    throw Error(`Layout limit: ${MAX_LAYOUT_GROUPS} geographic groups`);
  const groups = new Map<string, LayoutGroup>();
  const members = new Set<string>();
  for (const entry of value) {
    const group = record(entry);
    if (!identifier(group.id) || groups.has(group.id)) throw Error("Invalid or duplicate geographic group ID");
    if (typeof group.name !== "string" || !group.name.trim() || group.name.length > 80)
      throw Error("Use a geographic group name of 1–80 characters");
    if (typeof group.kind !== "string" || !Object.hasOwn(parentKind, group.kind)) throw Error("Invalid geographic group kind");
    if (group.parentId !== null && !identifier(group.parentId)) throw Error("Invalid geographic group parent");
    if (!Array.isArray(group.objectIds) || group.objectIds.length > objectIds.size)
      throw Error("Invalid geographic group members");
    for (const id of group.objectIds) {
      if (!identifier(id) || !objectIds.has(id)) throw Error("Geographic group references a missing object");
      if (members.has(id)) throw Error("An object can belong to only one geographic group");
      members.add(id);
    }
    if (group.bounds !== undefined) {
      const bounds = record(group.bounds);
      const valid = (v: unknown): v is V3 => Array.isArray(v) && v.length === 3 &&
        v.every(n => typeof n === "number" && Number.isFinite(n) && Math.abs(n) <= 100000);
      if (!valid(bounds.min) || !valid(bounds.max) || bounds.min.some((n, i) => n > (bounds.max as V3)[i]) ||
          bounds.min[0] === bounds.max[0] || bounds.min[2] === bounds.max[2])
        throw Error("Invalid geographic group bounds");
    }
    groups.set(group.id, group as LayoutGroup);
  }
  for (const group of groups.values()) {
    const visited = new Set([group.id]);
    let parentId = group.parentId;
    while (parentId !== null) {
      if (visited.has(parentId)) throw Error("Geographic groups cannot form a cycle");
      visited.add(parentId);
      const parent = groups.get(parentId);
      if (!parent) throw Error("Geographic group references a missing parent");
      parentId = parent.parentId;
    }
    const expected = parentKind[group.kind];
    if (expected === null ? group.parentId !== null : groups.get(group.parentId ?? "")?.kind !== expected)
      throw Error("Geographic hierarchy must be world → district → block → building");
  }
}

function requiredGroup(doc: WorldLayout, id: string): LayoutGroup {
  const group = doc.groups?.find(group => group.id === id);
  if (!group) throw Error("Choose an existing geographic group");
  return group;
}
function descendantIds(doc: WorldLayout, id: string | null): Set<string> {
  if (id === null) return new Set(doc.groups?.map(group => group.id));
  requiredGroup(doc, id);
  const ids = new Set([id]);
  for (const parent of ids) {
    for (const group of doc.groups ?? []) if (group.parentId === parent) ids.add(group.id);
  }
  return ids;
}
function withGroups(doc: WorldLayout, groups: LayoutGroup[]): WorldLayout {
  validateLayoutGroups(groups, new Set(doc.objects.map(object => object.id)));
  return { ...doc, groups };
}

export function scopeChildren(doc: WorldLayout, id: string | null): LayoutGroup[] {
  if (id !== null) requiredGroup(doc, id);
  return (doc.groups ?? []).filter(group => group.parentId === id);
}
export function scopeParent(doc: WorldLayout, id: string | null): string | null {
  return id === null ? null : requiredGroup(doc, id).parentId;
}
export function scopePath(doc: WorldLayout, id: string | null): LayoutGroup[] {
  const path: LayoutGroup[] = [];
  while (id !== null) {
    if (path.some(group => group.id === id)) throw Error("Geographic groups cannot form a cycle");
    const group = requiredGroup(doc, id);
    path.unshift(group);
    id = group.parentId;
  }
  return path;
}
export function scopeChildKind(doc: WorldLayout, id: string | null): LayoutGroupKind | null {
  if (id === null) return "district";
  const kind = requiredGroup(doc, id).kind;
  return kind === "district" ? "block" : kind === "block" ? "building" : null;
}
export function scopeObjects(doc: WorldLayout, id: string | null, options: { recursive?: boolean } = {}): LayoutObject[] {
  if (id === null && options.recursive) return doc.objects;
  if (id === null) {
    const assigned = new Set(doc.groups?.flatMap(group => group.objectIds));
    return doc.objects.filter(object => !assigned.has(object.id));
  }
  const groupIds = options.recursive ? descendantIds(doc, id) : new Set([requiredGroup(doc, id).id]);
  const members = new Set(doc.groups?.filter(group => groupIds.has(group.id)).flatMap(group => group.objectIds));
  return doc.objects.filter(object => members.has(object.id));
}

function mergeBounds(bounds: LayoutScopeBounds[]): LayoutScopeBounds | null {
  if (!bounds.length) return null;
  return {
    min: [0, 1, 2].map(i => Math.min(...bounds.map(bound => bound.min[i]))) as V3,
    max: [0, 1, 2].map(i => Math.max(...bounds.map(bound => bound.max[i]))) as V3,
  };
}
/** Same measured asset extents and base-height convention as the editor camera. */
export function selectionBounds(doc: WorldLayout, objectIds: readonly string[]): LayoutScopeBounds | null {
  const selected = new Set(objectIds);
  return mergeBounds(doc.objects.filter(object => selected.has(object.id)).map(object => {
    const corners = objectCorners(object), local = localBounds(object);
    return {
      min: [Math.min(...corners.map(p => p[0])), object.position[1] + local.min[1], Math.min(...corners.map(p => p[1]))] as V3,
      max: [Math.max(...corners.map(p => p[0])), object.position[1] + local.max[1], Math.max(...corners.map(p => p[1]))] as V3,
    };
  }));
}
/** Fit all actual descendants, plus authored extents for empty planned areas. */
export function scopeBounds(doc: WorldLayout, id: string | null): LayoutScopeBounds | null {
  const ids = descendantIds(doc, id);
  const bounds = (doc.groups ?? []).filter(group => ids.has(group.id) && group.bounds).map(group => group.bounds!);
  const objects = selectionBounds(doc, scopeObjects(doc, id, { recursive: true }).map(object => object.id));
  return mergeBounds(objects ? [...bounds, objects] : bounds);
}

type NewScope = Omit<LayoutGroup, "id" | "objectIds"> & { id?: string; objectIds?: string[] };
export function createScope(doc: WorldLayout, input: NewScope): WorldLayout {
  const groups = doc.groups ?? [];
  let n = 1;
  while (groups.some(group => group.id === `${input.kind}-${n}`)) n++;
  const group: LayoutGroup = { ...structuredClone(input), id: input.id ?? `${input.kind}-${n}`, objectIds: [...(input.objectIds ?? [])] };
  // Explicitly moving chosen members is separate from preserving old flat data.
  const chosen = new Set(group.objectIds);
  return withGroups(doc, [...groups.map(existing => ({ ...existing, objectIds: existing.objectIds.filter(id => !chosen.has(id)) })), group]);
}
export function renameScope(doc: WorldLayout, id: string, name: string): WorldLayout {
  requiredGroup(doc, id);
  return withGroups(doc, (doc.groups ?? []).map(group => group.id === id ? { ...group, name } : group));
}
/** Transfer these objects to this direct owner; null moves them to world level. */
export function addScopeMembers(doc: WorldLayout, id: string | null, objectIds: readonly string[]): WorldLayout {
  if (id !== null) requiredGroup(doc, id);
  const ids = new Set(objectIds), existing = new Set(doc.objects.map(object => object.id));
  if ([...ids].some(member => !existing.has(member))) throw Error("Geographic group references a missing object");
  if (!doc.groups && id === null) return doc;
  return withGroups(doc, (doc.groups ?? []).map(group => ({ ...group,
    objectIds: [...group.objectIds.filter(member => !ids.has(member)), ...(group.id === id ? ids : [])],
  })));
}
export function removeScopeMembers(doc: WorldLayout, id: string, objectIds: readonly string[]): WorldLayout {
  requiredGroup(doc, id);
  const ids = new Set(objectIds);
  return withGroups(doc, (doc.groups ?? []).map(group => group.id === id
    ? { ...group, objectIds: group.objectIds.filter(member => !ids.has(member)) } : group));
}
/** Default removal dissolves the selected subtree's grouping, preserving every
 * physical object at world level. Destruction must be requested explicitly. */
export function deleteScope(doc: WorldLayout, id: string, options: { deleteObjects?: boolean } = {}): WorldLayout {
  const ids = descendantIds(doc, id);
  const members = new Set(scopeObjects(doc, id, { recursive: true }).map(object => object.id));
  if (options.deleteObjects && doc.objects.some(object => members.has(object.id) && object.locked))
    throw Error("Unlock every object in this group before deleting its contents");
  return withGroups({ ...doc,
    ...(options.deleteObjects && doc.tornadoRoute && members.has(doc.tornadoRoute.objectId) ? { tornadoRoute: undefined } : {}),
    objects: options.deleteObjects ? doc.objects.filter(object => !members.has(object.id)) : doc.objects },
    (doc.groups ?? []).filter(group => !ids.has(group.id)));
}
