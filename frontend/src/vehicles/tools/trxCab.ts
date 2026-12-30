import { BufferGeometry, Float32BufferAttribute, Mesh, ShapeUtils, Vector2, Vector3, type Object3D } from "three";
import { fitTrxLivery } from "./trxLivery.ts";

// Workshop 09 cut the crew cab at z = -216 mm. Retain the actual edge
// of its roof, rain channels, window seals, beltline and rocker panel.
const cut = -.216, radius = .032;
const sill = [158, 1157, 766, 6748];
// These paired inner door edges are nearly coplanar with the black trim.
const post = [29,31,38,41,48,49,182,187,188,189,1227,1228,1229,1230,1236,1237,1238,1272,
  6624,6776,6632,6635,6642,6643,6773,6800,6802,6803,464,465,466,467,474,475,476,478];
const ridge = [12366, 12412, 12371, 12373, 12376, 12404, 12381, 12386, 12384,
  12407, 12388, 12393, 12396, 12409, 12401, 12422, 12421, 12459, 12457,
  12424, 12430, 12428, 12427, 12426, 12434];
const channel = [17931, 17933, 17934, 17937];
const rail = [12291, 12301, 12303, 12304, 12296, 12295, 12293, 12499, 12502, 12498];
const upperSeal = [17810, 17808, 17807, 17821];
const lowerSeal = [17811, 17814, 17803, 17809, 17801];
const flank = [12505, 12506, 12494, 12469, 12470, 12472, 12474, 12476,
  12478, 12480, 12482, 12485, 12487, 12489, 12491, 12492];
const rocker = [17830, 17829, 17825, 17826, 17824, 17823, 17836, 17927,
  17913, 17917, 17920, 17919, 17923, 17916, 17915];

// Closed return between the factory black post and the back window.
// Samples follow the curvature of the original post (height, outboard x).
const jamb = [[1.8458, .7456], [1.82, .764], [1.76, .793], [1.70, .819],
  [1.64, .842], [1.58, .864], [1.52, .882], [1.46, .899], [1.4, .914], [1.390, .920]];

function panel() {
  const xyz: number[] = [], normals: number[] = [], indices: number[] = [];
  function point(p: Vector3, n: Vector3) {
    xyz.push(p.x, p.y, p.z);
    normals.push(n.x, n.y, n.z);
    return xyz.length / 3 - 1;
  }
  function join(a: number[], b: number[], side: number) {
    for (let i = 1; i < a.length; i++) {
      const [u, v] = side > 0 ? [a, b] : [b, a];
      indices.push(u[i-1], v[i-1], u[i], u[i], v[i-1], v[i]);
    }
  }
  function finish() {
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(xyz, 3));
    g.setAttribute("normal", new Float32BufferAttribute(normals, 3));
    g.setIndex(indices);
    return g;
  }
  return { point, join, indices, finish };
}

function closeCab(body: BufferGeometry, trim: BufferGeometry, gasket: BufferGeometry) {
  const paint = panel(), black = panel(), rear = new Vector3(0, 0, -1);
  const center = body.attributes.position.getX(ridge[0]);
  const outline: Vector2[] = [];
  for (const side of [1, -1]) {
    const edge: {x: number; y: number; normal: Vector3; dark: boolean}[] = [];
    function section(source: BufferGeometry, row: number[]) {
      for (const i of row) {
        const {position, normal} = source.attributes;
        if (position.getZ(i) !== Math.fround(cut)) return false;
        const n = new Vector3().fromBufferAttribute(normal, i);
        n.x *= side;
        edge.push({ x: position.getX(i), y: position.getY(i), normal: n, dark: source === trim });
      }
      return true;
    }
    if (!section(body, ridge) || !section(trim, channel) || !section(body, rail) || !section(trim, upperSeal)) return;
    let last: number[] = [];
    for (let j = 0; j < jamb.length; j++) {
      const [y, x] = jamb[j], a = jamb[Math.max(0,j-1)], b = jamb[Math.min(j+1,jamb.length-1)];
      const normal = new Vector3(side*(a[0]-b[0]), b[1]-a[1], 0).normalize();
      edge.push({x, y, normal, dark: false});
      const row = [[cut, 0, 0], [-.091, 0, 0], [-.084, .002, .45],
        [-.08, .007, 1], [-.072, .024, 1.4], [-.059, .035, 1.5]].map(([z, inset, angle]) => {
        const n = normal.clone().multiplyScalar(Math.cos(angle));
        n.z = Math.sin(angle);
        return paint.point(new Vector3(center + side*(x-center-inset), y, z), n);
      });
      if (last.length) paint.join(last, row, -side);
      last = row;
    }
    if (!section(trim, lowerSeal) || !section(body, flank) || !section(trim, rocker)) return;

    // Roll each section into a flat rear wall. A common inset field keeps
    // even the two edges of the narrow rain channels from crossing.
    const half: Vector2[] = [];
    const rings = edge.map(({x,y,normal}) => {
      const dx = side * (x-center);
      const crown = Math.max(0, Math.min(1, (y-1.79)/.12));
      const rx = dx * (1-.85*crown) * radius, ry = crown * radius;
      half.push(new Vector2(center + dx-rx, y-ry));
      return Array.from({length: 7}, (_, k) => {
        const t = k*Math.PI/12;
        const p = new Vector3(center + dx-rx*(1-Math.cos(t)), y-ry*(1-Math.cos(t)), cut-radius*Math.sin(t));
        const n = normal.clone().multiplyScalar(Math.cos(t)).addScaledVector(rear, Math.sin(t)).normalize();
        return {p,n};
      });
    });
    if (side === 1) outline.push(...half);
    else outline.unshift(...half.slice(1).reverse());
    let previous: number[] = [], owner;
    for (let j = 1; j < edge.length; j++) {
      const target = edge[j].dark ? black : paint;
      if (owner !== target) previous = rings[j-1].map(({p,n}) => target.point(p,n));
      const next = rings[j].map(({p,n}) => target.point(p,n));
      target.join(previous, next, side);
      owner = target;
      previous = next;
    }
  }
  const window = [[-.57,1.41],[.57,1.41],[.57,1.842],[-.57,1.842]].map(([x,y]) => new Vector2(center+x,y));
  const faces = ShapeUtils.triangulateShape(outline, [window]);
  const vertices = [...outline, ...window].map(p => paint.point(new Vector3(p.x,p.y,cut-radius), rear));
  for (const [a,b,c] of faces) paint.indices.push(vertices[c],vertices[b],vertices[a]);

  // Retain each of the four rear glass seals once. The original cap
  // duplicated both horizontal seals and laid flat strips over the posts.
  for (const start of [52,76,100,176]) {
    for (let i = start; i < start + 24; i += 4) {
      const row = [i,i+1,i+2,i+3].map(j => black.point(
        new Vector3().fromBufferAttribute(gasket.attributes.position, j),
        new Vector3().fromBufferAttribute(gasket.attributes.normal, j)));
      black.indices.push(row[0],row[1],row[2],row[0],row[2],row[3]);
    }
  }
  return [paint.finish(), black.finish()];
}

export function fitTrxCab(root: Object3D) {
  const cab = root.getObjectByName("RAM09_Cab"), cap = cab?.getObjectByName("RAM09_Bulkhead");
  if (!cab || !cap || cap.children.length !== 3) return;
  const [shell, glass, backing] = cap.children;
  const body = cab.getObjectByName("RAM09_3_Mesh021"), trim = cab.getObjectByName("RAM09_6_Mesh003");
  if (!(body instanceof Mesh && trim instanceof Mesh && shell instanceof Mesh &&
      glass instanceof Mesh && backing instanceof Mesh)) return;
  for (const [mesh, count, indices] of [[body,12650,55500],[trim,18011,75771],
    [shell,384,576],[glass,4,6],[backing,248,372]] as const) {
    const g = mesh.geometry;
    if (g.attributes.position?.count !== count || g.attributes.normal?.count !== count ||
        g.index?.count !== indices || g.groups.length) return;
  }
  if (shell.material.name !== "R09 | Candy rescue red" || backing.material.name !== "R09 | Charcoal backing") return;
  const source = body.geometry, oldShell = shell.geometry, oldBacking = backing.geometry;
  const pos = source.attributes.position;
  if (!sill.every(i => Math.abs(pos.getY(i)-.6036623) < .00001 && Math.abs(pos.getZ(i)-.0435577) < .00001)) return;
  if (!post.every(i => pos.getY(i) > 1.375 && pos.getY(i) < 1.86 &&
      Math.abs(pos.getZ(i) - (.034 - (pos.getY(i) - 1.375) * .082)) < .004)) return;
  const parts = closeCab(source, trim.geometry, oldBacking);
  if (!parts) return;
  const skin = source.clone(), p = skin.attributes.position;
  // Two coincident vertices at each door seam protrude through the rocker.
  for (const i of sill) p.setX(i, p.getX(i) - Math.sign(p.getX(i)) * .002);
  for (const i of post) p.setX(i, p.getX(i) - Math.sign(p.getX(i)) * .0015);
  body.geometry = skin;
  [shell.geometry, backing.geometry] = parts;
  const restoreLivery = fitTrxLivery(cab, skin);
  let done = false;
  return () => {
    if (done) return;
    done = true;
    restoreLivery?.();
    if (body.geometry === skin) body.geometry = source;
    if (shell.geometry === parts[0]) shell.geometry = oldShell;
    if (backing.geometry === parts[1]) backing.geometry = oldBacking;
    for (const g of [skin, ...parts]) g.dispose();
  };
}
