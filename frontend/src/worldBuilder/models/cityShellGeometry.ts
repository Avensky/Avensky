import { BufferGeometry, Float32BufferAttribute, Matrix4, Mesh, Vector3, type Object3D } from "three";
import type { ModelAsset } from "./modelCatalog.ts";

export type CityShell = { positions: Float32Array; indices: Uint16Array };

// Cluster in normalized building space so a narrow tower keeps its footprint.
// Work directly on the decoded index streams without copying source textures.
export function cityShells(root: Object3D, asset: Pick<ModelAsset, "size" | "origin" | "source_scale">) {
  const normalize = new Matrix4().makeScale(1 / asset.size[0], 1 / asset.size[1], 1 / asset.size[2])
    .multiply(new Matrix4().makeTranslation(-asset.origin[0], -asset.origin[1], -asset.origin[2]))
    .multiply(new Matrix4().makeScale(asset.source_scale, asset.source_scale, asset.source_scale));
  const transform = new Matrix4(), p = new Vector3();
  const levels = [5, 14].map(grid => ({
    grid, clusters: new Map<number, number>(), points: [] as number[], counts: [] as number[],
    triangles: new Set<number>(), indices: [] as number[],
  }));
  root.updateMatrixWorld(true);
  root.traverseVisible(node => {
    if (!(node instanceof Mesh)) return;
    const geometry = node.geometry, position = geometry.getAttribute("position");
    const index = geometry.index;
    transform.multiplyMatrices(normalize, node.matrixWorld);
    for (const level of levels) {
      const { grid, clusters, points, counts, triangles, indices } = level;
      const lookup = new Uint16Array(position.count);
      const bin = (n: number) => Math.min(grid, Math.max(0, Math.round(n * grid)));
      for (let i = 0; i < position.count; i++) {
        p.fromBufferAttribute(position, i).applyMatrix4(transform);
        const key = bin(p.x + .5) + (grid + 1) * (bin(p.y) + (grid + 1) * bin(p.z + .5));
        let id = clusters.get(key);
        if (id === undefined) {
          id = counts.length;
          clusters.set(key, id);
          counts.push(0); points.push(0, 0, 0);
        }
        lookup[i] = id;
        counts[id]++;
        points[3 * id] += p.x; points[3 * id + 1] += p.y; points[3 * id + 2] += p.z;
      }
      for (let i = 0, count = index?.count ?? position.count; i + 2 < count; i += 3) {
        const a = lookup[index ? index.getX(i) : i], b = lookup[index ? index.getX(i + 1) : i + 1];
        const c = lookup[index ? index.getX(i + 2) : i + 2];
        if (a === b || a === c || b === c) continue;
        const small = Math.min(a, b, c), large = Math.max(a, b, c);
        const key = small + 4096 * ((a + b + c - small - large) + 4096 * large);
        if (!triangles.has(key)) { triangles.add(key); indices.push(a, b, c); }
      }
    }
  });
  return levels.map(({ points, counts, indices }) => ({
    positions: Float32Array.from(points, (v, i) => v / counts[Math.floor(i / 3)]),
    indices: new Uint16Array(indices),
  }));
}

// Cameras look straight at +Z, +X, -Z, -X and the roof. Each projection spans
// a normalized metre-wide box. The unused atlas cell and texel gutters protect mip edges.
export const CITY_ATLAS_CELL = 132;
export const CITY_ATLAS_FACE = 128;
export const CITY_VIEWS = [[0,0,1], [1,0,0], [0,0,-1], [-1,0,0], [0,1,0]] as const;
export function cityShellGeometry(shell: CityShell) {
  const positions: number[] = [], uv: number[] = [];
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), normal = new Vector3(), edge = new Vector3();
  for (let i = 0; i < shell.indices.length; i += 3) {
    a.fromArray(shell.positions, shell.indices[i] * 3);
    b.fromArray(shell.positions, shell.indices[i + 1] * 3);
    c.fromArray(shell.positions, shell.indices[i + 2] * 3);
    normal.crossVectors(edge.subVectors(b, a), normal.subVectors(c, a));
    const side = Math.abs(normal.x) > Math.abs(normal.z);
    const face = normal.y > Math.max(Math.abs(normal.x), Math.abs(normal.z)) ? 4
      : side ? normal.x > 0 ? 1 : 3 : normal.z > 0 ? 0 : 2;
    for (const p of [a,b,c]) {
      const u = (face === 0 || face === 4 ? p.x : face === 1 ? -p.z : face === 2 ? -p.x : p.z) + .5;
      const v = face === 4 ? .5 - p.z : p.y;
      const atlas = (n: number) => (2.5 + Math.min(1, Math.max(0, n)) * (CITY_ATLAS_FACE - 1)) / CITY_ATLAS_CELL;
      uv.push((face % 3 + atlas(u)) / 3, 1 - (Math.floor(face / 3) + 1 - atlas(v)) / 2);
      positions.push(p.x,p.y,p.z);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(positions,3));
  g.setAttribute("uv", new Float32BufferAttribute(uv,2));
  g.computeVertexNormals(); g.computeBoundingSphere();
  return g;
}
