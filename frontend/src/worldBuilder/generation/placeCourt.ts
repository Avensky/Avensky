import { degrees, layoutShapeCount, MAX_LAYOUT_PARTS, parseLayoutText,
  type V3, type WorldLayout } from "../document/layoutDocument.ts";
import { scopeChildKind } from "../document/layoutScopes.ts";
import { modelSolid } from "../models/modelCatalog.ts";
import { SHOPPING_MALL_ID, shoppingMallAssets } from "../models/shoppingMallCatalog.ts";
import type { courtTemplate } from "./courtGeometry.ts";

type Template = ReturnType<typeof courtTemplate>;

export function courtCapacity(base: WorldLayout, court: Template) {
  // Hydrated colliders are already counted. Before hydration each installed
  // galleria reserves one group per enabled floor, walls and roof mask.
  let reserved = 0;
  if (!shoppingMallAssets[0]?.colliders.length) {
    for (const { model } of base.objects) if (model?.asset === SHOPPING_MALL_ID) {
      for (const role of ["floor", "walls", "roof"] as const) if (modelSolid(role, model)) reserved++;
    }
  }
  const free = MAX_LAYOUT_PARTS - layoutShapeCount(base.objects) - reserved;
  const needed = layoutShapeCount(court.objects);
  return { free, needed, fits: needed <= free };
}

// Keep the inspector usable when the destination cannot accept a whole court.
// Apply through the same reviewed document and undo path as other scene kits.
export function placeCourt(base: WorldLayout, court: Template, parentId: string | null,
  origin: V3, yaw: number) {
  if (origin.length !== 3 || !origin.every(Number.isFinite) || !Number.isFinite(yaw)) throw Error("Enter a finite position and rotation.");
  if (!courtCapacity(base, court).fits) throw Error("This court exceeds the available shape budget.");
  const groups = base.groups ?? [];
  const kind = scopeChildKind(base, parentId);
  const used = new Set([...groups.map(g => g.id), ...base.objects.map(o => o.id)]);
  let id = court.prefix;
  for (let i = 2; used.has(id) || court.objects.some(o => used.has(id + "-" + o.id)); i++) {
    id = court.prefix + "-" + i;
  }
  const angle = degrees(yaw) * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
  const objects = court.objects.map(o => {
    const [x, y, z] = o.position;
    const position: V3 = [origin[0] + c * x + s * z, origin[1] + y, origin[2] - s * x + c * z];
    return { ...o, id: id + "-" + o.id, position, yaw: degrees(o.yaw + yaw) };
  });
  const objectIds = objects.map(o => o.id);
  const next = kind ? [...groups, { id, name: court.name, kind, parentId, objectIds }]
    : groups.map(g => g.id === parentId ? { ...g, objectIds: [...g.objectIds, ...objectIds] } : g);
  const layout = parseLayoutText(JSON.stringify({ ...base, groups: next, objects: [...base.objects, ...objects] }), base.map_id);
  return { layout, groupId: kind ? id : parentId!, origin, yaw };
}
