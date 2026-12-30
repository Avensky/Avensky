import { BufferGeometry, Float32BufferAttribute, Mesh, ShapeUtils, Vector2, Vector3, type Object3D } from "three";
import { fitTrxLivery } from "./trxLivery.ts";

// Workshop 09 cut the crew cab at z = -216 mm. Retain the actual edge
// of its roof, rain channels, window seals, beltline and rocker panel.
const cut = -.216, radius = .032, inset = .046, steps = 10;
const sill = [158, 1157, 766, 6748];
// These paired inner door edges are nearly coplanar with the black trim.
const post = [29,31,38,41,48,49,182,187,188,189,1227,1228,1229,1230,1236,1237,1238,1272,
  6624,6776,6632,6635,6642,6643,6773,6800,6802,6803,464,465,466,467,474,475,476,478];
// Leave the painted return just inside the rocker and window seal, including
// both halves of each split normal on the factory skin.
const reveal = [156,157,159,160,161,162,1155,1156,1158,1159,1162,1163,632,6752,
  6823,413,6751,412,6750,765,6749,437,6746,438,860,6745,6821,30,6625,6778,1226,463,862];
// The near-edge-on inner lip behind the front windows projects to needle
// triangles. Give it a shallow bevel without moving the outside seal.
const fold = [892,901,903,905,907,909,911,913,254,280,256,258,260,262,264,266,268];
const lowerHem = [1042,1043,629,630,631,1161,183,6753,6825];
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

// Follow the exposed perimeter of the factory door surround. At either end
// it runs straight to the saw cut, between those points it follows the pillar.
const pillar = [7410, 7409, 7411, 7412, 7413, 7414, 7415];
const opposite = [51, 50, 52, 53, 54, 55, 56];

function panel() {
  const xyz: number[] = [], normals: number[] = [], indices: number[] = [];
  function point(p: Vector3, n: Vector3) {
    xyz.push(p.x, p.y, p.z);
    normals.push(n.x, n.y, n.z);
    return xyz.length / 3 - 1;
  }
  function join(a: number[], b: number[], side: number) {
    // Fan into the last point of a shorter row so we do not split a
    // factory edge where the pillar meets a single long seal triangle.
    const [u, v] = side > 0 ? [a, b] : [b, a];
    for (let i = 1; i < Math.max(u.length, v.length); i++) {
      const previous = v[Math.min(i-1, v.length-1)];
      if (i < u.length) indices.push(u[i-1], previous, u[i]);
      if (i < v.length) indices.push(u[Math.min(i, u.length-1)], previous, v[i]);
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

function closeCab(body: BufferGeometry, trim: BufferGeometry, glass: BufferGeometry) {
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
    const sealEnd = edge.length - 1;
    const tp = trim.attributes.position;
    const rim = (side > 0 ? pillar : opposite).map(i => {
      const p = new Vector3().fromBufferAttribute(tp, i);
      p.x = center + side*(p.x-center);
      return p;
    });
    const foot = new Vector3().fromBufferAttribute(tp, side > 0 ? 17812 : 17789);
    foot.x = center + side*(foot.x-center);
    if (side < 0) edge[sealEnd].x = 2*center - tp.getX(17796);
    if (foot.z !== Math.fround(cut) || rim.some((v, i) => v.z < -.090 || v.z > -.082 ||
      (i && v.y >= rim[i-1].y))) return;
    const topNormal = new Vector3();
    let last: number[] = [];
    for (const [j, p] of rim.entries()) {
      const a = rim[Math.max(0, j-1)], b = rim[Math.min(j+1, rim.length-1)];
      const normal = new Vector3(side*(a.y-b.y), b.x-a.x, 0).normalize();
      if (!j) topNormal.copy(normal);
      const start = j === 0 ? edge[sealEnd] : j === rim.length-1 ? foot : p;
      // The two end rows are the original straight seal edges. Round only
      // the exposed middle of the post into the trim, without a hidden flap.
      const lip = j === 0 || j === rim.length-1 ? 0 : .004;
      if (j) edge.push({x: start.x+lip, y: start.y, normal, dark: false});
      const row = (lip ? [0,.8,.92,.975,1] : [0,1]).map(t => {
        const x = start.x + t*(p.x-start.x) + lip*(1-Math.pow(t, 12));
        const n = normal.clone();
        n.z = 12 * lip * Math.pow(t,11) / (p.z-cut);
        return paint.point(new Vector3(center + side*(x-center), start.y+t*(p.y-start.y), cut+t*(p.z-cut)), n.normalize());
      });
      if (last.length) paint.join(last, row, -side);
      last = row;
    }
    if (!section(trim, lowerSeal) || !section(body, flank) || !section(trim, rocker)) return;

    // Carry the roof grooves and window seals round the corner as adjoining
    // surfaces. Blend the sideways and vertical inset by height to keep
    // each returning lip clear of its neighbour, even at the beltline.
    // The underside of the rocker turns back up onto the step. It needs
    // two normals along that crease, one on each side of the return.
    const crease = edge.length - rocker.length + rocker.indexOf(17927);
    const half: Vector2[] = [];
    const rings = edge.map(({x,y,normal}) => {
      const dx = side * (x-center);
      const shoulder = Math.max(0, Math.min(1, (y-1.34)/.04));
      const crown = Math.max(.23*shoulder, Math.min(1, (y-1.854)/.105));
      const rx = dx*(1-.85*crown)*inset, ry = crown*inset;
      half.push(new Vector2(center + dx-rx, y-ry));
      return Array.from({length: steps+1}, (_, k) => {
        const t = k*Math.PI/(2*steps), roll = 1-Math.cos(t);
        const p = new Vector3(center + dx-rx*roll, y-ry*roll, cut-radius*Math.sin(t));
        const n = normal.clone().multiplyScalar(Math.cos(t)).addScaledVector(rear, Math.sin(t)).normalize();
        return {p,n};
      });
    });
    if (side === 1) outline.push(...half);
    else outline.unshift(...half.slice(1).reverse());
    let previous: number[] = [], owner;
    for (let j = 1; j < edge.length; j++) {
      const target = edge[j].dark ? black : paint;
      if (owner !== target || j === crease) {
        previous = rings[j-1].map(({p,n}, i) => {
          // Do not shade the painted pillar with the underside of the rubber seal.
          if (j === sealEnd+1) {
            const t = i*Math.PI/(2*steps);
            n = topNormal.clone().multiplyScalar(Math.cos(t)).addScaledVector(rear, Math.sin(t));
          }
          return target.point(p, j === crease ? rings[j][i].n : n);
        });
      }
      const next = rings[j].map(({p,n}) => target.point(p,n));
      target.join(previous, next, side);
      owner = target;
      previous = next;
    }
  }
  // A single mitered gasket joins the sheet metal directly to the four
  // corners of the retained pane. Each bevel shares the previous ring.
  const pane = [0,3,2,1].map(i => new Vector3().fromBufferAttribute(glass.attributes.position, i));
  if (pane.some((p,i) => Math.abs(p.x-center - (i === 0 || i === 3 ? -.57 : .57)) > .0001 ||
    Math.abs(p.y - (i < 2 ? 1.41 : 1.842)) > .0001 || Math.abs(p.z+.242) > .0001)) return;
  const opening = pane.map(p => new Vector2(p.x+Math.sign(p.x-center)*.013, p.y+Math.sign(p.y-1.626)*.013));
  const faces = ShapeUtils.triangulateShape(outline, [opening]);
  const vertices = [...outline, ...opening].map(p => paint.point(new Vector3(p.x,p.y,cut-radius), rear));
  for (const [a,b,c] of faces) paint.indices.push(vertices[c],vertices[b],vertices[a]);
  let outer: number[] = [];
  for (const [width, depth, slope] of [[.013,-.248,0],[.010,-.251,.35],[.004,-.251,-.4],[.001,-.248,-1],[0,-.242,-4]]) {
    const band = pane.map(p => {
      const x = Math.sign(p.x-center), y = Math.sign(p.y-1.626);
      const n = new Vector3(x*slope, y*slope, -1).normalize();
      return black.point(new Vector3(p.x+width*x,p.y+width*y,depth), n);
    });
    band.push(band[0]);
    if (outer.length) black.join(outer, band, 1);
    outer = band;
  }
  // Continue the factory rubber and rocker swatches onto the returns.
  // Sampling a single swatch per strip avoids crossing atlas islands.
  const seals = black.finish(), positions = seals.attributes.position;
  const palette = trim.attributes.uv;
  const uv = new Float32BufferAttribute(new Float32Array(positions.count*2), 2);
  for (let i = 0; i < positions.count; i++) {
    const anchor = positions.getY(i) > 1 ? upperSeal[0] : rocker[0];
    uv.setXY(i, palette.getX(anchor), palette.getY(anchor));
  }
  seals.setAttribute("uv", uv);
  return [paint.finish(), seals];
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
  if (trim.geometry.attributes.uv?.count !== 18011 || trim.geometry.attributes.uv.itemSize !== 2 ||
      trim.material.name !== "RAM_1500TRX_2021Coloured_Material") return;
  const oldMaterial = backing.material;
  const source = body.geometry, oldShell = shell.geometry, oldBacking = backing.geometry;
  const pos = source.attributes.position;
  if (!sill.every(i => Math.abs(pos.getY(i)-.6036623) < .00001 && Math.abs(pos.getZ(i)-.0435577) < .00001)) return;
  if (!post.every(i => pos.getY(i) > 1.375 && pos.getY(i) < 1.86 &&
      Math.abs(pos.getZ(i) - (.034 - (pos.getY(i) - 1.375) * .082)) < .004)) return;
  if (!reveal.every(i => pos.getY(i) > .515 && pos.getY(i) < 1.38 &&
      pos.getZ(i) > .032 && pos.getZ(i) < .051)) return;
  if (!fold.every(i => pos.getY(i) > 1.376 && pos.getY(i) < 1.834 &&
      pos.getZ(i) > .037 && pos.getZ(i) < .102)) return;
  if (!lowerHem.every(i => pos.getY(i) > .511 && pos.getY(i) < .517 &&
      pos.getZ(i) > .033 && pos.getZ(i) < .599)) return;
  const parts = closeCab(source, trim.geometry, glass.geometry);
  if (!parts) return;
  const skin = source.clone(), p = skin.attributes.position;
  // Two coincident vertices at each door seam protrude through the rocker.
  for (const i of sill) p.setX(i, p.getX(i) - Math.sign(p.getX(i)) * .002);
  for (const i of post) p.setX(i, p.getX(i) - Math.sign(p.getX(i)) * .002);
  for (const i of reveal) p.setX(i, p.getX(i) - Math.sign(p.getX(i)) * .001);
  for (const i of fold) p.setZ(i, p.getZ(i) + .0042);
  // Tuck the lower paint edge behind the sill seam without moving the rocker.
  for (const i of lowerHem) {
    p.setX(i, p.getX(i) - Math.sign(p.getX(i)) * .00065);
    p.setY(i, p.getY(i) + .00045);
  }
  body.geometry = skin;
  [shell.geometry, backing.geometry] = parts;
  backing.material = trim.material;
  const restoreLivery = fitTrxLivery(cab, skin);
  let done = false;
  return () => {
    if (done) return;
    done = true;
    restoreLivery?.();
    if (body.geometry === skin) body.geometry = source;
    if (shell.geometry === parts[0]) shell.geometry = oldShell;
    if (backing.geometry === parts[1]) backing.geometry = oldBacking;
    if (backing.material === trim.material) backing.material = oldMaterial;
    for (const g of [skin, ...parts]) g.dispose();
  };
}
