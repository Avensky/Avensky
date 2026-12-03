import { Vector3, type BufferGeometry } from "three";

/** Each outer panel was exported with a separately triangulated inner copy.
 * Keep the entire outward-facing island, including its locally reversed folds.
 * The fabric material already draws the underside of this same surface. */
export function gownOuterSurface(source: BufferGeometry, layout: "ribbon-panels" | "court-overdress") {
  const index = source.getIndex(), position = source.getAttribute("position");
  if (!index || !position) return;
  const parent = Uint32Array.from({ length: position.count }, (_, i) => i);
  function root(i: number) {
    while (i !== parent[i]) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  }
  const seams = new Map<string, number>();
  // The court silk strips touch the bodice at UV seams. Keep those patterns
  // separate so the entire strip can be removed right up to the armhole.
  if (layout === "ribbon-panels") for (let i = 0; i < position.count; i++) {
    const key = [position.getX(i), position.getY(i), position.getZ(i)].map(n => Math.round(n * 1e5)).join(",");
    const twin = seams.get(key);
    if (twin === undefined) seams.set(key, i);
    else parent[i] = twin;
  }
  for (let i = 0; i < index.count; i += 3) {
    const a = root(index.getX(i));
    parent[root(index.getX(i + 1))] = a;
    parent[root(index.getX(i + 2))] = a;
  }
  const islands = new Map<number, { faces: number[]; center: Vector3; normal: Vector3; volume: number }>();
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), center = new Vector3();
  for (let i = 0; i < index.count; i += 3) {
    const ia = index.getX(i), ib = index.getX(i + 1), ic = index.getX(i + 2);
    const key = root(ia);
    let panel = islands.get(key);
    if (!panel) {
      panel = { faces: [], center: new Vector3(), normal: new Vector3(), volume: 0 };
      islands.set(key, panel);
    }
    a.fromBufferAttribute(position, ia);
    b.fromBufferAttribute(position, ib);
    c.fromBufferAttribute(position, ic);
    center.copy(a).add(b).add(c).multiplyScalar(1 / 3);
    const normal = b.sub(a).cross(c.sub(a));
    panel.center.add(center);
    panel.normal.add(normal);
    panel.volume += center.dot(normal);
    panel.faces.push(ia, ib, ic);
  }
  const faces: number[] = [];
  let left = false, right = false;
  for (const panel of islands.values()) {
    if (layout === "court-overdress") {
      const reachesLeft = panel.faces.some(i => position.getX(i) > .23);
      const reachesRight = panel.faces.some(i => position.getX(i) < -.23);
      if (reachesLeft && reachesRight) return;
      left ||= reachesLeft;
      right ||= reachesRight;
      if (reachesLeft || reachesRight) continue;
    } else {
      const axis = panel.center.multiplyScalar(3 / panel.faces.length);
      // Cuffs wrap their own arm. Front and back skirt panels wrap the torso axis.
      if (Math.abs(axis.x) < .19) axis.set(0, axis.y, .018);
      if (panel.volume < axis.dot(panel.normal)) continue;
    }
    for (const vertex of panel.faces) faces.push(vertex);
  }
  if (!faces.length || faces.length === index.count || (layout === "court-overdress" && !(left && right))) return;
  return source.clone().setIndex(faces);
}
