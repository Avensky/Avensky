import type { MapSnapshot } from "../../store/world/worldStore.ts";
import type { WorldLayout, V3 } from "../../worldBuilder/document/layoutDocument.ts";
import { isFence } from "../../worldBuilder/fences/catalog.ts";
import { tileDamage } from "../../worldBuilder/fences/railRuns.ts";
import { fittedLayout } from "../../world/fittedLayout.ts";

type Gap = { id: string; x: number; y: number; z: number };
const positions = new WeakMap<WorldLayout, Map<string, V3>>();

// Resolve damage only when the snapshot's destroyed set or streamed map changes.
// Share fitted geometry with the renderer, including legacy standalone rails.
export function railGaps(world: MapSnapshot | null, keys: string): Gap[] {
  const layout = world?.authored_layout;
  if (!world || !layout || !keys) return [];
  let index = positions.get(layout);
  if (!index) {
    index = new Map();
    for (const o of fittedLayout(layout).objects)
      if (o.solid && isFence(o.piece)) index.set(o.id, o.position);
    positions.set(layout, index);
  }
  const result: Gap[] = [];
  function collect(ids: string, prefix: string, [x,y,z]: V3) {
    if (!ids) return;
    for (const id of ids.split("|")) {
      const p = index?.get(id);
      if (p) result.push({ id: prefix + id, x: x+p[0], y: y+p[1], z: z+p[2] });
    }
  }
  if (layout.repeat !== false) {
    for (const {x,z,origin} of world.chunks)
      collect(tileDamage(keys, true, x, z), `${x},${z}/`, origin);
  } else {
    const [x,z] = world.layout?.kind === "fixed_grid" ? world.layout.origin : [0,0];
    collect(keys, "", [x*world.cell[0], 0, z*world.cell[1]]);
  }
  return result;
}

// Keep the map readable when several adjacent panels break together.
export function nearbyGaps(gaps: Gap[], x: number | null, y: number | null, z: number | null, range: number) {
  if (!gaps.length || x === null || y === null || z === null) return [];
  const radius = Math.min(180, range * .45);
  const distance = (p: Gap) => (p.x-x)**2 + (p.z-z)**2;
  const nearby = gaps.filter(p => Math.abs(p.y-y) <= 3 && distance(p) <= radius**2);
  nearby.sort((a,b) => distance(a)-distance(b));
  const shown: Gap[] = [];
  for (const p of nearby) {
    if (shown.every(q => Math.hypot(p.x-q.x, p.z-q.z) > range / 16)) shown.push(p);
    if (shown.length === 6) break;
  }
  return shown;
}
