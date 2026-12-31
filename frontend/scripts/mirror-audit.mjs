import { Box3, Vector3 } from "three";

const coords = v => v.toArray().map(n => +n.toFixed(5));

// Measurement only. Search for complete trim islands on either side of
// the cabin. Do not turn a candidate into a mirror without a reviewed fit.
export function inspectMirrorDraws(id, scene) {
  scene.updateMatrixWorld(true);
  const box = new Box3().setFromObject(scene, true);
  const size = box.getSize(new Vector3()), mid = box.getCenter(new Vector3());
  const high = size.y, wide = size.x, long = size.z;
  const detail = id.includes("civic");
  const found = [];
  const slots = new Set();
  scene.traverseVisible(m => {
    if (!m.isMesh || Array.isArray(m.material)) return;
    const g = m.geometry, p = g.attributes.position, ix = g.index;
    if (!p || !p.count) return;
    const slot = m.material.name;
    const tag = [slot, m.material.userData.avenlab?.id, p.count, ix?.count ?? 0];
    const named = /mirror/i.test(slot + " " + m.name);
    if (named) slots.add(JSON.stringify([...tag,m.name]));
    if (!g.boundingBox) g.computeBoundingBox();
    const body = m.isSkinnedMesh ? new Box3().setFromObject(m,true) : g.boundingBox.clone().applyMatrix4(m.matrixWorld);
    const far = Math.max(Math.abs(body.min.x - mid.x),Math.abs(body.max.x - mid.x));
    if (!named && (far < wide*.32 || body.max.y < box.min.y+high*.36 ||
        body.min.y > box.min.y+high*.93 || body.min.z > mid.z+long*.34 || body.max.z < mid.z-long*.32)) return;
    const parent = Int32Array.from({length:p.count},(_,i)=>i);
    const vertex = i => ix ? ix.getX(i) : i;
    const count = ix?.count ?? p.count;
    function root(i) {
      while (i !== parent[i]) { parent[i] = parent[parent[i]]; i = parent[i]; }
      return i;
    }
    for (let i=0; i<count; i+=3) {
      const a = root(vertex(i));
      parent[root(vertex(i+1))] = parent[root(vertex(i+2))] = a;
    }
    const point = new Vector3(), islands = new Map();
    for (let i=0; i<count; i+=3) {
      const key = root(vertex(i));
      let item = islands.get(key);
      if (!item) {
        item = { bounds:new Box3(), ranges:[], n:0 };
        islands.set(key,item);
      }
      for (let j=i;j<i+3;j++) item.bounds.expandByPoint(m.getVertexPosition(vertex(j),point).applyMatrix4(m.matrixWorld));
      const end = item.ranges.at(-1);
      if (end && end[1]===i/3) end[1]++;
      else item.ranges.push([i/3, i/3+1]);
      item.n++;
    }
    for (const {bounds,ranges,n} of islands.values()) {
      const c = bounds.getCenter(new Vector3()), v = bounds.getSize(new Vector3());
      if (Math.abs(c.x-mid.x) < .32*wide || c.y < box.min.y+.36*high || c.y > box.min.y+.93*high ||
          Math.abs(c.z-mid.z) > .34*long || v.x<.035*wide || v.x>.18*wide ||
          v.y<.023*high || v.y>.2*high || v.z>.05*long || n<2) continue;
      const start = vertex(3*ranges[0][0]);
      const score = (named?5:0) + Math.abs(c.x-mid.x)/wide - v.z/Math.max(v.x,v.y);
      found.push({score,side:c.x<mid.x?"-x":"+x",data:[...tag,m.name,n,coords(c),coords(v),start,
        coords(point.fromBufferAttribute(p,start)),ranges.length<=18 ? ranges : [ranges[0],ranges.length]]});
    }
  });
  found.sort((a,b)=>b.score-a.score);
  const two = ["-x","+x"].map(side=>found.filter(o=>o.side===side).slice(0,detail?18:3).map(o=>o.data));
  console.log("mirror",id,JSON.stringify({size:coords(size),named:[...slots].slice(0,12).map(x=>JSON.parse(x)),sides:two}));
}
