import { footprint, type LayoutObject, type WorldLayout } from "../document/layoutDocument.ts";
type Area = {
  x: number;
  z: number;
  width: number;
  depth: number;
  yaw: number;
};

function corners(a: Area) {
  const c = Math.cos(a.yaw), s = Math.sin(a.yaw);
  return [-1, 1].flatMap(i => [-1, 1].map(j => ({ x: a.x + i * a.width * c / 2 + j * a.depth * s / 2, z: a.z - i * a.width * s / 2 + j * a.depth * c / 2 })));
}

function contains(a: Area, x: number, z: number) {
  const dx = x - a.x, dz = z - a.z, c = Math.cos(a.yaw), s = Math.sin(a.yaw);
  return Math.abs(c * dx - s * dz) <= a.width / 2 && Math.abs(s * dx + c * dz) <= a.depth / 2;
}
const land = (o: LayoutObject) => o.piece === "coastal-land";

function bounds(o: LayoutObject) {
  const pts = footprint(o);
  return { minX: Math.min(...pts.map(p => p[0])), maxX: Math.max(...pts.map(p => p[0])),
    minZ: Math.min(...pts.map(p => p[1])), maxZ: Math.max(...pts.map(p => p[1])) };
}
/** Preview lots only on supported street frontage. Reserve the footprint of
 * authored infrastructure at every height, even when a tunnel is out of view. */

export function streetFrontage(doc: WorldLayout, reserveFirst: boolean): LayoutObject[] {
  const lots: LayoutObject[] = [], taken = new Set(doc.objects.map(o => o.id));
  const ground = doc.objects.filter(land);
  const blocked = doc.objects.filter(o => !land(o) && !["coastal-water-visual", "harbor-seabed"].includes(o.piece) &&
    (o.solid || o.piece === "housing-plot" || o.vehicle || o.piece.includes("rail"))).map(bounds);
  for (const spawn of doc.spawns ?? []) {
    const [x, , z] = spawn.position;
    blocked.push({ minX: x - 3, maxX: x + 3, minZ: z - 3, maxZ: z + 3 });
  }
  const reserveHome = reserveFirst && !doc.objects.some(o => o.piece === "housing-plot");
  for (const road of doc.objects) {
    if (!road.solid || !["coastal-road", "road"].includes(road.piece))
      continue;
    const [x, y, z] = road.position, [w, h, d] = road.size;
    if (Math.abs(y + h) > .5)
      continue;
    const alongX = road.piece === "coastal-road" && w > d, length = alongX ? w : d, width = alongX ? d : w;
    const yaw = (road.yaw + (alongX ? 90 : 0)) * Math.PI / 180, c = Math.cos(yaw), s = Math.sin(yaw);
    for (let bay = 0; bay < Math.floor(length / 26); bay++)
      for (const side of [-1, 1]) {
        const id = "lot-" + road.id + "-" + bay + "-" + (side < 0 ? "l" : "r");
        if (taken.has(id) || id.length > 96)
          continue;
        const station = (bay + .5) * 26 - length / 2, shoulder = side * (width / 2 + 10);
        const lot: Area = { x: x + station * s + shoulder * c, z: z + station * c - shoulder * s, width: 12, depth: 15, yaw };
        const pts = corners(lot);
        const a = { minX: Math.min(...pts.map(p => p.x)), maxX: Math.max(...pts.map(p => p.x)),
          minZ: Math.min(...pts.map(p => p.z)), maxZ: Math.max(...pts.map(p => p.z)) };
        if (blocked.some(b => a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ))
          continue;
        let floor = 0;
        if (doc.ground === false || doc.base !== "replace" || ground.length) {
          const bank = ground.find(g => Math.abs(g.position[1] + g.size[1] - y - h) < .5 &&
            pts.every(p => contains({ x: g.position[0], z: g.position[2], yaw: g.yaw * Math.PI / 180, width: g.size[0], depth: g.size[2] }, p.x, p.z)));
          if (!bank)
            continue;
          floor = bank.position[1] + bank.size[1];
        }
        const reserved = reserveHome && !lots.length;
        const height = reserved ? .08 : 5 + bay % 3 * 2;
        lots.push({ id, piece: reserved ? "housing-plot" : "coastal-building", name: reserved ? "Reserved home plot" : "Quayside residence",
          position: [lot.x, floor, lot.z], size: [10, height, 13], yaw: yaw * 180 / Math.PI, locked: false, solid: !reserved,
          color: reserved ? "#b6a57c" : ["#967e67", "#776e68", "#867c70"][bay % 3],
          parts: [{ shape: "box", position: [0, .5, 0], size: [1, 1, 1] }] });
        taken.add(id);
        blocked.push(a);
        if (lots.length === 16)
          return lots;
      }
  }
  return lots;
}
