import type { LayoutObject, V3, WorldLayout } from "../document/layoutDocument.ts";

type Bounds = {min: V3; max: V3};
type Rect = [left: number, right: number, near: number, far: number];

function rectangle(item: LayoutObject): Rect {
  const [x,,z] = item.position, [w,,d] = item.size;
  return [x - w / 2, x + w / 2, z - d / 2, z + d / 2];
}

// Keep the ambient harbor ocean outside the authored coast. Water queries and
// rendering both need a single surface through the sheltered and open regions.
export function fitWaterfrontOcean(base: WorldLayout, ground: Bounds, shift: V3, district: string) {
  const [x0, x1, z0, z1]: Rect = [ground.min[0] + shift[0], ground.max[0] + shift[0],
    ground.min[2] + shift[2], ground.max[2] + shift[2]];
  const byId = new Map(base.objects.map(o => [o.id, o]));
  const replacements = new Map<string, LayoutObject[]>();
  let level: number | undefined, serial = 0;
  const resize = (item: LayoutObject, id: string, [l,r,n,f]: Rect): LayoutObject => ({
    ...item, id, position:[(l + r) / 2, item.position[1], (n + f) / 2], size:[r - l, item.size[1], f - n],
  });
  for (const tile of base.objects) {
    if (tile.piece !== "coastal-water-visual" || !tile.id.startsWith("sea-") || tile.yaw !== 0) continue;
    const [l,r,n,f] = rectangle(tile);
    const left = Math.max(l,x0), right = Math.min(r,x1), near = Math.max(n,z0), far = Math.min(f,z1);
    if (left >= right || near >= far) continue;
    const surface = tile.position[1] + tile.size[1];
    if (level !== undefined && Math.abs(surface - level) > .02)
      throw Error("This site spans different harbor water levels. Choose another side.");
    level = surface;
    const parts: Rect[] = [[l,left,n,f],[right,r,n,f],[left,right,n,near],[left,right,far,f]];
    const waters: LayoutObject[] = [], beds: LayoutObject[] = [];
    const bed = byId.get("bed-" + tile.id);
    const paired = bed?.piece === "harbor-seabed" && bed.yaw === 0 &&
      rectangle(bed).every((v,i) => Math.abs(v - [l,r,n,f][i]) < .001);
    for (const part of parts) {
      if (part[1] - part[0] < .02 || part[3] - part[2] < .02) continue;
      let id = tile.id;
      if (waters.length) {
        do { id = "sea-" + district + "-edge-" + ++serial; } while (byId.has(id) || byId.has("bed-" + id));
      }
      waters.push(resize(tile, id, part));
      if (paired) beds.push(resize(bed, "bed-" + id, part));
    }
    replacements.set(tile.id, waters);
    if (paired) replacements.set(bed.id, beds);
  }
  if (level === undefined) return {host:base, level};
  const objects = base.objects.flatMap(o => replacements.get(o.id) ?? [o]);
  const groups = base.groups?.map(group => ({...group, objectIds:group.objectIds.flatMap(id =>
    replacements.get(id)?.map(o => o.id) ?? [id])}));
  return {host:{...base, objects, ...(groups && {groups})}, level};
}
