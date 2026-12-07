import { BufferGeometry, Color, Float32BufferAttribute } from "three";
import { ground } from "../worldBuilder/generation/miniSanDiegoGeo.ts";
import type { LayoutObject } from "../worldBuilder/document/layoutDocument.ts";
import { coastalWaterSegments } from "./coastalWaves.ts";

type Vertex = [number, number, number];
type Knot = [number, number];
type Bed = { x: number; z: number; across: number; along: number; plants: number; seed: number };

// Authored Pacific habitat patches, in the same compressed coordinates as the shore.
// The outer coast and the cove are deliberately disjoint from the harbor approach.
export const laJollaKelpBeds: readonly Bed[] = [
  { x: -1173, z: -1883, across: 8, along: 3.4, plants: 11, seed: 822 },
  { x: -1175, z: -1900, across: 7, along: 3.7, plants: 8, seed: 341 },
  { x: -1203, z: -1880, across: 12, along: 6, plants: 14, seed: 967 },
  { x: -1425, z: -1722, across: 20, along: 10, plants: 20, seed: 567 },
];

export function buildKelpBed(bed: Bed, water: LayoutObject[]) {
  const { x, z } = bed;
  const nearby = water.filter(tile => Math.abs(tile.position[0] - x) < tile.size[0] / 2 + bed.across + 9 &&
    Math.abs(tile.position[2] - z) < tile.size[2] / 2 + bed.along + 9);
  const segments = coastalWaterSegments(water.length);
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  const grid: number[] = [], weights: number[] = [], knots: Knot[] = [], knotIds = new Map<string, number>();
  const color = new Color();
  let seed = bed.seed;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const tileAt = (px: number, pz: number) => nearby.find(tile => Math.abs(tile.position[0] - px) <= tile.size[0]/2 &&
    Math.abs(tile.position[2] - pz) <= tile.size[2]/2);

  function knot(tile: LayoutObject, i: number, j: number) {
    const key = tile.id + "/" + i + "/" + j;
    let id = knotIds.get(key);
    if (id === undefined) {
      id = knots.length;
      knots.push([tile.position[0] + (i/segments - .5) * tile.size[0],
        tile.position[2] + (j/segments - .5) * tile.size[2]]);
      knotIds.set(key, id);
    }
    return id;
  }
  function vertex(p: Vertex, tint: Color, movement: number) {
    const id = positions.length/3;
    const tile = tileAt(p[0], p[2])!;
    // Match the actual triangle of the water mesh, even across differently sized
    // tiles. Sampling the analytic swell at a leaf tip can put it under the mesh.
    const u = ((p[0] - tile.position[0])/tile.size[0] + .5) * segments;
    const v = ((p[2] - tile.position[2])/tile.size[2] + .5) * segments;
    const i = Math.min(segments-1, Math.floor(u)), j = Math.min(segments-1, Math.floor(v));
    const a = u-i, b = v-j;
    if (a+b <= 1) {
      grid.push(knot(tile,i,j), knot(tile,i+1,j), knot(tile,i,j+1));
      weights.push((1-a-b)*movement, a*movement, b*movement);
    } else {
      grid.push(knot(tile,i+1,j+1), knot(tile,i+1,j), knot(tile,i,j+1));
      weights.push((a+b-1)*movement, (1-b)*movement, (1-a)*movement);
    }
    positions.push(p[0]-x, p[1] + tile.position[1] + tile.size[1], p[2]-z);
    colors.push(tint.r,tint.g,tint.b);
    return id;
  }

  // A ribbon with a low central ridge catches the sun on one side of each blade.
  function ribbon(rows: { p: Vertex; width: number; roll: number; movement: number }[], angle: number, base: Color) {
    const dx = -Math.sin(angle), dz = Math.cos(angle);
    // An edited shoreline can cut a notch out of the original water footprint.
    if (rows.some(({p,width}) => !tileAt(p[0]-width*dx,p[2]-width*dz) ||
      !tileAt(p[0],p[2]) || !tileAt(p[0]+width*dx,p[2]+width*dz))) return;
    let last = 0;
    for (const [i, {p,width,roll,movement}] of rows.entries()) {
      const side = vertex([p[0]-width*dx,p[1]-roll,p[2]-width*dz],color.copy(base).multiplyScalar(.78),movement);
      vertex([p[0],p[1]+width*.18,p[2]],color.copy(base).multiplyScalar(1.23),movement);
      vertex([p[0]+width*dx,p[1]+roll,p[2]+width*dz],base,movement);
      if (i) indices.push(last,side,last+1, last+1,side,side+1, last+1,side+1,last+2, last+2,side+1,side+2);
      last = side;
    }
  }

  const roots: Knot[] = [];
  for (let n=0; n<bed.plants; n++) {
    const theta = random()*2*Math.PI, radius = Math.sqrt(random());
    const px = x + Math.cos(theta)*radius*bed.across, pz = z + Math.sin(theta)*radius*bed.along;
    const bottom = ground(px,pz);
    if (bottom > -1.5 || ![-6,0,6].every(dx => [-6,0,6].every(dz => tileAt(px+dx,pz+dz)))) continue;
    roots.push([px,pz]);
    const fronds = 3 + Math.floor(random()*3);
    for (let f=0; f<fronds; f++) {
      const angle = .53 + (random()-.5)*1.8, length = 2.1 + random()*2.4, bend = (random()-.5)*1.8;
      const lean = .45 + .22*f;
      const crownX = px + Math.cos(angle + f)*lean, crownZ = pz + Math.sin(angle + f)*lean;
      const upright = (t: number): Vertex => [
        px + (crownX-px)*t + .16*Math.sin(t*Math.PI)*Math.cos(f),
        bottom*(1-t), pz + (crownZ-pz)*t + .18*Math.sin(t*Math.PI)*Math.sin(f)];
      const stem = (t: number): Vertex => [
        crownX + Math.cos(angle)*t*length - Math.sin(angle)*Math.sin(t*Math.PI)*bend,
        .028 + .026*Math.sin(t*8+f),
        crownZ + Math.sin(angle)*t*length + Math.cos(angle)*Math.sin(t*Math.PI)*bend];
      const amber = new Color().setHSL(.106+random()*.05,.46+random()*.25,.11+random()*.09);
      const stalkRows = [0,.33,.68].map(t => ({p:upright(t),width:.047-.016*t,roll:0,movement:t}));
      for (let i=0; i<=7; i++) stalkRows.push({p:stem(i/7),width:.031,roll:.009,movement:1});
      ribbon(stalkRows,angle,amber);
      // Three lower blades hang from the upright stipe. The other blades
      // fan along the surface frond, with buoyant, thicker bases.
      for (let l=-2; l<=8; l++) {
        const tier = (l+3)/4;
        const submerged = l <= 0;
        const origin: Vertex = submerged ? upright(tier) : stem(l/9);
        const side = Math.abs(l)%2 === 0 ? 1 : -1;
        const direction = angle + side*(.48+random()*.78);
        const span = .48+random()*.58, width = .10+random()*.11;
        const curl = (random()-.5)*.3;
        const rows = [0,.17,.43,.69,.87,1].map(t => {
          const arch = Math.sin(Math.PI*t), bow = curl*arch;
          const bladder = t === .17 ? 1 : 0;
          const p: Vertex = [origin[0]+Math.cos(direction)*span*t-Math.sin(direction)*bow,
            origin[1]+arch*.055 + bladder*.042 + (submerged ? .18*t : 0),
            origin[2]+Math.sin(direction)*span*t+Math.cos(direction)*bow];
          return {p,width:.004+width*arch*(1.2-.55*t)+.028*bladder,roll:Math.sin(t*7+f)*arch*.036,
            movement: submerged ? tier : 1};
        });
        ribbon(rows,direction,amber);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position",new Float32BufferAttribute(positions,3));
  geometry.setAttribute("color",new Float32BufferAttribute(colors,3));
  geometry.setAttribute("kelpKnots",new Float32BufferAttribute(grid,3));
  geometry.setAttribute("kelpWeights",new Float32BufferAttribute(weights,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  if (geometry.boundingSphere) geometry.boundingSphere.radius += 2;
  return {geometry, knots, roots};
}
