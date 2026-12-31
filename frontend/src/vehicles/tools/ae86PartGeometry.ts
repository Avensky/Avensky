import { BufferGeometry, Float32BufferAttribute, Matrix3, Vector3, type Mesh } from "three";
import { indexFingerprint } from "../damage/roadPartSlices.ts";
import type { Ae86Slot } from "../cosmetics/ae86Parts.ts";

// Original node IDs in the normalized donor files. A reduced pack retains
// these extras even when the loader renumbers every node and material.
export const ae86PartNodes = {
  pandem: { wing: [144,145], arches: [153,155,158,159], skirts: [160,161] },
  mesa: { hood: [6], fogs: [27,29,30] },
} as const;

type Part = {
  slot: Ae86Slot; node: number; material: number; vertices: number; indices: number; fingerprint: number;
  islands?: readonly number[];
};

// An island seed identifies a vertex on one continuous indexed surface.
// The rear quarter also contains the roof, gas flap, window frames and liner.
// The Mesa carbon primitive includes two lids that would cover the pop-ups.
export const ae86Surfaces: readonly Part[] = [
  {slot:"wing", node:144, material:12, vertices:2608, indices:11460, fingerprint:3108480522},
  {slot:"wing", node:145, material:11, vertices:532, indices:2304, fingerprint:2237766315},
  {slot:"arches", node:153, material:7, vertices:6795, indices:33609, fingerprint:3173067683,
    islands:[2478,4,737,3578,716,2457]},
  {slot:"arches", node:153, material:12, vertices:1140, indices:5571, fingerprint:4056500885},
  {slot:"arches", node:155, material:11, vertices:1892, indices:7872, fingerprint:1737990776},
  {slot:"arches", node:158, material:11, vertices:1796, indices:8058, fingerprint:1476954195},
  {slot:"arches", node:159, material:7, vertices:4507, indices:23916, fingerprint:1192307975,
    islands:[1418,2853,60,393,33,188,215,232]},
  {slot:"skirts", node:160, material:7, vertices:1526, indices:8208, fingerprint:506860427},
  {slot:"skirts", node:161, material:11, vertices:352, indices:1512, fingerprint:3840055279},
  {slot:"hood", node:6, material:3, vertices:870, indices:4392, fingerprint:605272962, islands:[18]},
  {slot:"fogs", node:27, material:5, vertices:4709, indices:19614, fingerprint:3126298691},
  {slot:"fogs", node:29, material:6, vertices:667, indices:3342, fingerprint:3279932040},
  {slot:"fogs", node:30, material:15, vertices:100, indices:480, fingerprint:1119158562},
];

function connectedVertices(part: Part, index: ArrayLike<number>) {
  const parent = Uint16Array.from({length: part.vertices}, (_, i) => i);
  function find(i: number) {
    while (i !== parent[i]) i = parent[i] = parent[parent[i]];
    return i;
  }
  for (let i = 0; i < index.length; i += 3) {
    const id = find(index[i]);
    parent[find(index[i+1])] = id;
    parent[find(index[i+2])] = id;
  }
  const selected = new Set(part.islands!.map(find));
  return (i: number) => selected.has(find(i));
}

function keepVertex(part: Part, i: number, point: Vector3) {
  // Two rows of flare fasteners share an atlas with the window trim.
  if (part.node === 155) return (i >= 358 && i < 504) || i >= 1370;
  if (part.node === 158) return i < 162 || (i >= 1302 && i < 1708);
  if (part.slot === "fogs") {
    // Keep the cup, bracket, reflector and yellow lens. The other lamp
    // islands on these two materials are the Mesa's original indicators.
    const x = Math.abs(point.x);
    return x > .31 && x < .49 && point.y < .33 && point.z > 1.90;
  }
  return true;
}

// All measurements are in metres. Stock AE86 body centre and axle stations
// differ from the two donor origins. Fit on the body, never move a wheel.
const centre = -.02925;
function fitPoint(part: Part, i: number, p: Vector3) {
  const {x,y,z} = p, side = Math.sign(x);
  if (part.slot === "wing") {
    p.z += .067;
    p.y += .016;
  } else if (part.slot === "fogs") {
    p.z += .071;
    p.y += .032;
  } else if (part.slot === "skirts") {
    p.x += side * .101;
    p.y += .021;
    p.z = z * 1.103 + .002;
  } else if (part.slot === "arches") {
    const front = part.node >= 158;
    // The narrower hero wheels sit farther inboard. Lift the inner liner
    // over the compressed tread, retaining its outer mounting edge.
    const liner = (part.node === 155 && i < 504) || (part.node === 158 && i < 162);
    const lift = liner ? Math.max(0, Math.min(1, (.82-Math.abs(x))/.14)) *
      Math.max(0, Math.min(1, (y-.33)/.18)) * .085 : 0;
    const sill = Math.max(0, Math.min(1, (.37-y)/.18));
    if (front) {
      p.x += side * (.033 + .060*sill - .26*Math.max(0,Math.abs(x)-.78) - .085*Math.max(0,z-1.505));
      p.y = y * 1.028 + .018 + lift;
      p.z = z * .975 + .085 - .45 * Math.max(0, z-1.465);
    } else {
      p.x += side * (.026 + .040*sill - .475*Math.max(0,Math.abs(x)-.79));
      p.y = y * .959 + .026 + lift;
      // Leave room for the stock fuel door above the rear wheel return.
      const tail = .975 + .205 * Math.max(0, Math.min(1, (y-.32)/.19));
      p.z = z < -1.24 ? tail * (z+1.24) - 1.16 : .822 * (z+1.24) - 1.16;
    }
  } else {
    // Match the donor skin to the stock crown and roll the leading edge
    // above the grille. Keep the two .375 m pop-up cutouts unobstructed.
    const t = Math.max(0, Math.min(1, (z-.85)/.88));
    const nose = Math.max(0, Math.min(1, (z-1.78)/.14));
    p.x += side * Math.max(0, Math.abs(x)-.37) * .138;
    p.z += -.011 + .061*t + .085*x*x*(1-t);
    const crown = 4*t*(1-t);
    const shoulder = Math.max(0, Math.abs(x)-.47);
    p.y += .002 + .032*t + (.037 - .025*t - .025*nose)*x*x - .20*shoulder*shoulder +
      .010*crown - .001*t - .010*nose + .018*Math.max(0,(z-1.88)/.056)**3;
  }
  p.x += centre;
}

/** Copy only the selected triangles, preserving donor UVs, normals and seams.
 * Unused roof and wheel-well vertices must not contribute to fitted bounds. */
export function fitAe86Surface(mesh: Mesh, part: Part) {
  const source = mesh.geometry;
  const {position, normal, uv} = source.attributes;
  if (!source.index || position?.count !== part.vertices || source.index.count !== part.indices ||
      normal?.count !== part.vertices || uv?.count !== part.vertices || indexFingerprint(source) !== part.fingerprint)
    throw Error("Unexpected AE86 part topology");
  const index = source.index.array;
  const island = part.islands && connectedVertices(part, index);
  const normals = new Matrix3().getNormalMatrix(mesh.matrixWorld);
  const p = new Vector3(), n = new Vector3();
  const coords: number[] = [], directions: number[] = [], texels: number[] = [], faces: number[] = [];
  const remap = new Int32Array(position.count).fill(-1);
  for (let i = 0; i < position.count; i++) {
    if (island && !island(i)) continue;
    p.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
    if (!keepVertex(part, i, p)) continue;
    fitPoint(part, i, p);
    remap[i] = coords.length / 3;
    coords.push(p.x,p.y,p.z);
    n.fromBufferAttribute(normal, i).applyNormalMatrix(normals);
    directions.push(n.x,n.y,n.z);
    texels.push(uv.getX(i),uv.getY(i));
  }
  for (let i = 0; i < index.length; i += 3) {
    const a = remap[index[i]], b = remap[index[i+1]], c = remap[index[i+2]];
    if (a >= 0 && b >= 0 && c >= 0) faces.push(a,b,c);
  }
  if (!faces.length) throw Error("Missing AE86 part");
  const geometry = new BufferGeometry();
  geometry.setAttribute("position",new Float32BufferAttribute(coords,3));
  geometry.setAttribute("normal",new Float32BufferAttribute(directions,3));
  geometry.setAttribute("uv",new Float32BufferAttribute(texels,2));
  geometry.setIndex(faces);
  return geometry;
}
