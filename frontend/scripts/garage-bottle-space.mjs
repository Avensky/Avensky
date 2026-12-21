import { Box3, Ray, Triangle, Vector3 } from "three";

// Scene-space metres. These are discovery candidates, never automatic approvals.
// Require a roof or lid, material below the tray and uninterrupted bottle clearance.
export function inspectBottleSpace(scene, [passengerX, seatZ]) {
  scene.updateMatrixWorld(true);
  const body = new Box3().setFromObject(scene);
  const regions = [
    ["rear", body.min.z + .25, -1.05, 0],
    ["front", 1.05, body.max.z - .25, 0],
    ["bench", seatZ - .88, seatZ - .48, 0],
    ["passenger", seatZ - .2, seatZ + .2, passengerX],
  ];
  const parts = [], triangles = [];
  scene.traverse(mesh => {
    if (!mesh.isMesh) return;
    const { index, attributes: { position } } = mesh.geometry;
    const name = mesh.name + "/" + mesh.material.name;
    const points = Array.from({length:position.count}, (_, i) =>
      new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld));
    const bounds = new Box3().setFromPoints(points);
    const side = bounds.max.x < -.03 && bounds.min.x > -.85;
    const isolated = side && bounds.min.z > seatZ - .65 && bounds.max.z < seatZ + .52 &&
      bounds.max.y - bounds.min.y > .24;
    if (isolated || /seat|bucket|sparco|recaro/i.test(name)) {
      parts.push({name, isolated, bounds: [...bounds.min, ...bounds.max].map(n => +n.toFixed(3))});
    }
    const at = i => points[index ? index.getX(i) : i];
    for (let i = 0; i < (index?.count ?? position.count); i += 3) {
      const t = new Triangle(at(i), at(i+1), at(i+2));
      const box = new Box3().setFromPoints([t.a, t.b, t.c]);
      if (box.max.x < -.72 || box.min.x > .48) continue;
      triangles.push({ t, box, name });
    }
  });
  const hit = new Vector3(), ray = new Ray(new Vector3(), new Vector3(0,-1,0));
  const result = {};
  for (const [area, start, end, center] of regions) {
    const possible = [], surfaces = new Set();
    const along = area === "passenger";
    const width = along ? .095 : .25, depth = along ? .25 : .095;
    const region = triangles.filter(({box}) => box.max.z >= start-depth && box.min.z <= end+depth);
    for (let z = start; z < end; z += .025) {
      const strip = region.filter(({box}) => box.min.z <= z+depth && box.max.z >= z-depth);
      function heights(x, p) {
        ray.origin.set(x, body.max.y + .2, p);
        const hits = [];
        for (const {t,box,name} of strip) {
          if (x < box.min.x || x > box.max.x || p < box.min.z || p > box.max.z) continue;
          if (ray.intersectTriangle(t.a,t.b,t.c,false,hit)) hits.push({y:hit.y,name});
        }
        return hits;
      }
      for (const x of [center,center-.13,center+.13]) {
        const middle = heights(x,z);
        for (const {y,name} of middle) {
          if (y < body.min.y + .16 || y > body.max.y - .2) continue;
          surfaces.add(name);
          if (/undercarriage|underbody|[ /_]under$|exhaust|tyre|tire|glass|wheel/i.test(name)) continue;
          const volume = new Box3(new Vector3(x-width,y+.028,z-depth),new Vector3(x+width,y+.20,z+depth));
          if (strip.some(({box,t})=>box.intersectsBox(volume) && volume.intersectsTriangle(t))) continue;
          let spread=0, lid=Infinity;
          for (const u of [-.185,0,.185]) for (const v of [-.06,0,.06]) {
            const hits = heights(x+(along?v:u), z+(along?u:v));
            const support = Math.max(...hits.filter(h=>h.y<=y+.03).map(h=>h.y));
            spread = Math.max(spread,Math.abs(y-support));
            const above = hits.filter(h=>h.y>y+.20).map(h=>h.y-y);
            lid = Math.min(lid,above.length ? Math.min(...above) : 0);
          }
          if (spread < .0175 && lid > .20) possible.push({
            x:+x.toFixed(4), z:+z.toFixed(4), floor:+y.toFixed(5), name,
            spread:+spread.toFixed(5), lid:+lid.toFixed(4),
          });
        }
      }
    }
    possible.sort((a,b)=>Math.abs(a.x-center)-Math.abs(b.x-center) || a.spread-b.spread || b.lid-a.lid);
    result[area] = {count:possible.length, best:possible.slice(0,3), surfaces:[...surfaces].slice(0,10)};
  }
  return {parts:parts.slice(0,16), ...result};
}
