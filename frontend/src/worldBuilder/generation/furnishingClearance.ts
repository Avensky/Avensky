import type { LayoutObject, V3 } from "../document/layoutDocument.ts";
import { modelAsset, modelSolid } from "../models/modelCatalog.ts";
import { localBounds } from "../roads/layoutSnapping.ts";
import { worldApproaches, type Furnishing } from "./furnishing.ts";

type Bounds = { min: V3; max: V3 };
type Volume = { name: string; bottom: number; top: number; corners: V3[] };
const tolerance = .001;
const standingSpace: Bounds = { min: [-.32, .02, -.32], max: [.32, 1.7, .32] };

function transform(origin: V3, yaw: number) {
  const a = yaw * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  return ([x, y, z]: V3): V3 => [origin[0] + x*c + z*s, origin[1] + y, origin[2] + z*c - x*s];
}

function box(name: string, position: V3, yaw: number, { min, max }: Bounds): Volume {
  const move = transform(position, yaw);
  return { name, bottom: position[1] + min[1], top: position[1] + max[1],
    corners: [move([min[0], 0, min[2]]), move([max[0], 0, min[2]]),
      move([max[0], 0, max[2]]), move([min[0], 0, max[2]])] };
}

// Separating axes in XZ let a rotated chair fit beside a diagonal wall.
// Projected triangles can be lines. Test interval separation, not area.
function separated(a: V3[], b: V3[]) {
  for (let i = 0; i < a.length; i++) {
    const p = a[i], q = a[(i + 1) % a.length];
    const x = q[2] - p[2], z = p[0] - q[0], length = Math.hypot(x,z);
    if (length < 1e-9) continue;
    const project = (v: V3) => (x*v[0] + z*v[2]) / length;
    const u = a.map(project), v = b.map(project);
    if (Math.max(...u) <= Math.min(...v) + tolerance || Math.max(...v) <= Math.min(...u) + tolerance) return true;
  }
  return false;
}
function overlaps(a: Volume, b: Volume) {
  return a.top > b.bottom + tolerance && b.top > a.bottom + tolerance &&
    !separated(a.corners, b.corners) && !separated(b.corners, a.corners);
}

function itemBox(item: LayoutObject) {
  return box(item.name, item.position, item.yaw, localBounds(item));
}

// Keep the individual wall and floor triangles of a shell. A whole-building
// box would reject every interior placement. Slopes use conservative extents.
function obstruction(item: LayoutObject, queries: Volume[]) {
  if (item.terrain || item.road) return;
  const move = transform(item.position, item.yaw);
  if (item.model) {
    const envelope = itemBox(item);
    const near = queries.filter(q => overlaps(q, envelope));
    if (!near.length) return;
    const asset = modelAsset(item.model.asset)!;
    if (!item.solid || !asset.colliders.length) return near[0];
    const scale = item.size.map((n,i) => n / asset.size[i]);
    for (const shape of asset.colliders) {
      if (!modelSolid(shape.role, item.model)) continue;
      const points = shape.vertices.map(([x,y,z]) => move([x*scale[0],y*scale[1],z*scale[2]]));
      for (const [i,j,k] of shape.indices) {
        const corners = [points[i],points[j],points[k]];
        const bottom = Math.min(points[i][1],points[j][1],points[k][1]);
        const top = Math.max(points[i][1],points[j][1],points[k][1]);
        const hit = near.find(q => overlaps(q, { name: item.name, bottom, top, corners }));
        if (hit) return hit;
      }
    }
    return;
  }
  if (!item.parts.length) {
    const bounds = itemBox(item);
    return queries.find(q => overlaps(q, bounds));
  }
  for (const part of item.parts) {
    if (!item.solid || part.solid === false) continue;
    const center = move(part.position.map((n,i) => n * item.size[i]) as V3);
    const half = part.size.map((n,i) => n * item.size[i] / 2) as V3;
    const bounds = box(item.name, center, item.yaw, { min: half.map(n => -n) as V3, max: half });
    const hit = queries.find(q => overlaps(q, bounds));
    if (hit) return hit;
  }
}

export function furnishingConflict(kit: Furnishing, members: LayoutObject[], existing: LayoutObject[], origin: V3, yaw: number) {
  const footprints = members.map(itemBox);
  const access = worldApproaches(kit, origin, yaw).map(p => box(p.label, p.position, yaw, standingSpace));
  for (const [i, a] of footprints.entries()) {
    const clash = footprints.slice(i + 1).find(b => overlaps(a,b)) ?? access.find(b => overlaps(a,b));
    if (clash) return a.name + " overlaps " + clash.name + ".";
  }
  const required = [...footprints, ...access];
  for (const other of existing) {
    const blocked = obstruction(other, required);
    if (blocked) return other.name + " blocks " + blocked.name + ". Move or rotate the group.";
  }
  return null;
}
