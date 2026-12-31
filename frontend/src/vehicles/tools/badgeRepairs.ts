import { BufferGeometry, MeshStandardMaterial, Vector2, Vector3, type Mesh } from "three";

// Half-open triangle spans in the released shells. On the A90 the painted
// rim must retain its original damage fingerprint. On the A91
// and Palomar R the badge itself covers a through-hole in the painted skin.
type Detail = {
  start: number; end: number; anchor: number; point: [number, number, number];
  // A socket starts on its inside lip. Two bevels lead to intact bodywork.
  skin?: boolean;
  opening?: [seed: number, insideEdges: number, outsideEdges: number];
};
type Shell = {
  prefix: string; material: string; vertices: number; indices: number; details: Detail[];
};
const shells: Record<string, Shell[]> = {
  supra: [
    { prefix: "tKit6_Coloured_", material: "t:Toyota_GRSupraTNR6_2020Coloured_Material1", vertices: 23661, indices: 83676, details: [
      { start: 17601, end: 17841, anchor: 16068, point: [-.054986,-2.089118,-.857686] },
      { start: 25937, end: 26177, anchor: 22187, point: [.055489,2.121892,-.627895] },
    ] },
    { prefix: "tKit6_Paint_", material: "t:Toyota_GRSupraTNR6_2020PaintTNR_Material1", vertices: 26183, indices: 110085, details: [
      { start: 10973, end: 11053, skin: true, anchor: 7343, point: [0,2.158153,-.596825] },
    ] },
    { prefix: "tWing6a_Paint_", material: "t:Toyota_GRSupraTNR6_2020PaintTNR_Material1", vertices: 3452, indices: 15789, details: [
      { start: 4885, end: 4965, skin: true, anchor: 3136, point: [0,-2.076166,-.808905] },
    ] },
  ],
  "review-gr-supra-a91-cf": [
    { prefix: "SupraKit0_Coloured_", material: "Supra:Toyota_GRSupraV2TNR0_2021Coloured_Material1", vertices: 32283, indices: 132912, details: [
      { start: 17508, end: 17612, anchor: 12689, point: [0,2.147229,-.571347] },
      { start: 42280, end: 42384, anchor: 30679, point: [-.006739,-2.09165,-.824049] },
    ] },
    { prefix: "SupraKit0_Paint_", material: "Supra:Toyota_GRSupraV2TNR0_2021PaintTNR_Material1", vertices: 23723, indices: 105732, details: [
      { start: 28127, end: 28359, anchor: 19014, point: [.043277,2.089224,-.616515], opening: [19018,40,46] },
    ] },
    { prefix: "SupraWing0a_Paint_", material: "Supra:Toyota_GRSupraV2TNR0_2021PaintTNR_Material1", vertices: 1174, indices: 6246, details: [
      { start: 1814, end: 2082, anchor: 1022, point: [-.046856,-2.097489,-.900115], opening: [1029,52,52] },
    ] },
  ],
  "review-bmw-m3-e46-gtr-2005": [
    { prefix: "mSM_RearKit_", material: "m:MAT_Carpaint_Blue1", vertices: 5679, indices: 28392, details: [
      { start: 8501, end: 8628, anchor: 5131, point: [.01213,-2.062679,-.739235], opening: [5137,24,24] },
    ] },
    { prefix: "mSM_Hood_", material: "m:MAT_Carpaint_Blue1", vertices: 2641, indices: 11841, details: [
      { start: 2416, end: 2543, anchor: 1396, point: [-.023814,2.229629,-.562553], opening: [1406,24,24] },
    ] },
  ],
  "review-bmw-m3-e46-m2-motoring": [
    { prefix: "bBoot6_", material: "b:M_CarPaint_Max1", vertices: 591, indices: 2538, details: [
      { start: 814, end: 846, anchor: 561, point: [.034261,-2.167748,-.831418] },
    ] },
    { prefix: "Mesh102_1", material: "b:M_CarPaint_Max1", vertices: 1413, indices: 7200, details: [
      { start: 1558, end: 1590, anchor: 939, point: [.030539,2.07996,-.603885] },
    ] },
  ],
};

// Cancel opposite edges once to obtain the panel's directed boundaries.
function socketBoundary(geometry: BufferGeometry, start: number, end: number) {
  const indices = geometry.index!.array, position = geometry.attributes.position;
  const edges = new Map<number, number>();
  for (let i = start * 3; i < end * 3; i += 3) {
    for (let j = 0; j < 3; j++) {
      const a = indices[i+j], b = indices[i+(j+1)%3];
      if (!edges.delete(b * position.count + a)) edges.set(a * position.count + b, b);
    }
  }
  const next = new Map<number, number>();
  for (const [key, b] of edges) next.set(Math.floor(key / position.count), b);
  return next;
}

function takeLoop(next: Map<number,number>, start: number) {
  const loop = new Set<number>();
  let id = start;
  do {
    loop.add(id);
    const dest = next.get(id);
    if (dest === undefined) return;
    next.delete(id);
    id = dest;
  } while (id !== start);
  return loop;
}

// Fold the A90's detached inner rail into a paint fan. Keep every index:
// road damage and wrap fitting identify this shell by its index fingerprint.
function skinRing(geometry: BufferGeometry, {start,end,point}: Detail) {
  const {position,normal,uv} = geometry.attributes, indices = geometry.index!.array;
  if (!normal || !uv) return false;
  const next = socketBoundary(geometry,start,end);
  const first = takeLoop(next, next.keys().next().value!);
  if (first?.size !== 40 || next.size !== 40) return false;
  const second = takeLoop(next, next.keys().next().value!);
  if (second?.size !== 40) return false;

  const read = (v:number) => new Vector3().fromBufferAttribute(position,v);
  function area(loop: Set<number>) {
    const ids = Array.from(loop), p = read(ids[0]), n = new Vector3();
    for (let j = 1; j < ids.length-1; j++)
      n.add(read(ids[j]).sub(p).cross(read(ids[j+1]).sub(p)));
    return n;
  }
  const outward = new Vector3(0,Math.sign(point[1]),-.5);
  const [rim,lip] = area(first).dot(outward) > 0 ? [first,second] : [second,first];
  const n = area(rim).normalize(), p = new Vector3(), tex = new Vector2();
  if (n.dot(outward) <= 0 || area(lip).dot(outward) >= 0) return false;
  for (let i = 0; i < indices.length; i++)
    if ((i < start*3 || i >= end*3) && lip.has(indices[i])) return false;
  for (const v of rim) p.add(read(v));
  p.divideScalar(rim.size);

  // The export splits the badge strip off the body at a hard shading seam.
  // Recover the actual painted side, including coincident vertices with a
  // different index. Reject the underside and neighbouring folded panels.
  const skin = [];
  const sample = new Vector3();
  for (let i = 0; i < position.count; i++) {
    if (rim.has(i) || lip.has(i) || sample.fromBufferAttribute(position,i).distanceToSquared(p) > .15**2) continue;
    const dir = new Vector3().fromBufferAttribute(normal,i);
    if (dir.dot(n) > .5) skin.push({id:i, at:sample.clone(), dir, distance:0});
  }
  const mean = new Vector3();
  for (const v of rim) {
    const at = read(v);
    for (const q of skin) q.distance = q.at.distanceToSquared(at);
    skin.sort((a,b) => a.distance - b.distance);
    const nearest = skin[0];
    if (nearest && nearest.distance <= .00025**2) {
      normal.setXYZ(v,nearest.dir.x,nearest.dir.y,nearest.dir.z);
      uv.setXY(v,uv.getX(nearest.id),uv.getY(nearest.id));
    } else if (nearest && nearest.distance <= .05**2) {
      // For a retessellated edge, blend nearby samples on the same panel.
      const dir = new Vector3(), coord = new Vector2();
      let total = 0;
      for (const q of skin.slice(0,4)) {
        if (q.distance > .05**2) break;
        const weight = 1 / q.distance;
        dir.addScaledVector(q.dir,weight);
        coord.x += weight * uv.getX(q.id);
        coord.y += weight * uv.getY(q.id);
        total += weight;
      }
      dir.normalize();
      normal.setXYZ(v,dir.x,dir.y,dir.z);
      uv.setXY(v,coord.x / total,coord.y / total);
    } else normal.setXYZ(v,n.x,n.y,n.z);
    mean.add(sample.fromBufferAttribute(normal,v));
    tex.add(new Vector2(uv.getX(v),uv.getY(v)));
  }
  mean.normalize();
  tex.divideScalar(rim.size);
  // Fit the crown from the rim tangents. Each tangent on a quadratic
  // panel predicts twice the height from the rim to the centre.
  let crown = 0;
  for (const v of rim) {
    sample.fromBufferAttribute(normal,v);
    crown += sample.dot(read(v).sub(p)) / Math.max(.5,sample.dot(mean));
  }
  p.addScaledVector(mean,crown / (2 * rim.size));
  for (const v of lip) {
    position.setXYZ(v,p.x,p.y,p.z);
    normal.setXYZ(v,mean.x,mean.y,mean.z);
    uv.setXY(v,tex.x,tex.y);
  }
  return true;
}

// Trace the hole by canceling opposed edges. Only follow the cycle through
// the measured seed: the search window can also cross unrelated panel seams.
function closeSocket(geometry: BufferGeometry, {start, end, opening}: Detail) {
  const { position, normal, uv } = geometry.attributes;
  if (!normal || !uv || !opening) return false;
  const [center, size, perimeter] = opening;
  const indices = geometry.index!.array;
  const lip = takeLoop(socketBoundary(geometry,start,end),center);
  if (lip?.size !== size) return false;

  const bevel = new Set(lip), faces: number[] = [];
  const vertices = (i: number) => [indices[i], indices[i+1], indices[i+2]];
  for (let i = start * 3; i < end * 3; i += 3) {
    const ids = vertices(i);
    if (ids.some(v => lip.has(v))) for (const v of ids) bevel.add(v);
  }
  const border = new Map<number,number>();
  for (let i = start * 3; i < end * 3; i += 3) {
    const ids = vertices(i);
    if (!ids.some(v => bevel.has(v))) continue;
    faces.push(i);
    for (let j = 0; j < 3; j++) {
      const a = ids[j], b = ids[(j+1)%3];
      if (!bevel.has(a) && !bevel.has(b)) border.set(a, b);
    }
  }
  if (border.size !== perimeter || faces.length < perimeter || new Set(border.values()).size !== perimeter) return false;
  for (let i = 0; i < indices.length; i++)
    if ((i < start*3 || i >= end*3) && indices[i] === center) return false;

  // Reuse one redundant lip vertex. Interpolate the paint atlas, shading
  // normal and crown from the undisturbed perimeter of the actual panel.
  const p = new Vector3(), n = new Vector3(), tex = new Vector2();
  for (const [a,b] of border) {
    if (!border.has(b)) return false;
    p.add(new Vector3().fromBufferAttribute(position,a));
    n.add(new Vector3().fromBufferAttribute(normal,a));
    tex.add(new Vector2(uv.getX(a),uv.getY(a)));
  }
  p.multiplyScalar(1 / perimeter);
  n.normalize();
  tex.multiplyScalar(1 / perimeter);
  let crown = 0;
  for (const a of border.keys()) {
    const tangent = new Vector3().fromBufferAttribute(normal,a);
    crown += tangent.dot(new Vector3().fromBufferAttribute(position,a).sub(p));
  }
  p.addScaledVector(n, crown / (2*perimeter));
  position.setXYZ(center,p.x,p.y,p.z);
  normal.setXYZ(center,n.x,n.y,n.z);
  uv.setXY(center,tex.x,tex.y);
  for (const i of faces) indices.fill(center,i,i+3);
  let cursor = 0;
  for (const edge of border) indices.set(edge,faces[cursor++]);
  return true;
}

export function repairBadgeSockets(model: string, mesh: Mesh) {
  if (!(mesh.material instanceof MeshStandardMaterial) || !mesh.visible) return;
  const source: BufferGeometry = mesh.geometry;
  const index = source.index, p = source.attributes.position;
  if (!index || !p || source.groups.length || source.drawRange.start || source.drawRange.count < index.count) return;
  const slot = mesh.material.name;
  const fit = shells[model]?.find(s => mesh.name.startsWith(s.prefix) && slot === s.material &&
    p.count === s.vertices && index.count === s.indices);
  if (!fit || !fit.details.every(({start,anchor,point}) => index.getX(3*start) === anchor &&
    point.every((v,i) => Math.abs(p.getComponent(anchor,i) - v) < .00005))) return;
  // Preserve the indexed layout used by road damage, plate fits and door
  // masks. Only the recessed sockets require owned vertex buffers.
  const copy = fit.details.some(d => d.opening || d.skin) ? source.clone() : new BufferGeometry();
  if (!copy.index) {
    for (const [name, attr] of Object.entries(source.attributes)) copy.setAttribute(name, attr);
    copy.setIndex(index);
    copy.setAttribute("position", p.clone());
  }
  for (const detail of fit.details) {
    if (detail.skin) {
      if (!skinRing(copy,detail)) { copy.dispose(); return; }
    } else if (detail.opening) {
      if (!closeSocket(copy,detail)) { copy.dispose(); return; }
    } else {
      // Collapse only the detached ring. The continuous painted panel
      // below stays untouched, including its original normals and UVs.
      const { anchor } = detail;
      const move = copy.attributes.position;
      for (let i = detail.start*3; i < detail.end*3; i++) {
        move.setXYZ(index.getX(i), p.getX(anchor), p.getY(anchor), p.getZ(anchor));
      }
    }
  }
  mesh.geometry = copy;
  return () => {
    if (mesh.geometry === copy) mesh.geometry = source;
    copy.dispose();
  };
}
