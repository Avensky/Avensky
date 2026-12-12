import type { LayoutObject, V3 } from "../document/layoutDocument.ts";
import { terrainIndices } from "../document/terrainGrid.ts";
import { clipFootprint } from "./terrainCuts.ts";

export function* terrainFaces(objects: LayoutObject[]) {
  for (const o of objects) {
    if (!o.solid || !o.terrain || o.piece !== "terrain-grid") continue;
    const angle = o.yaw * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
    const vertices = o.terrain.points.map(([x,y,z]): V3 => [
      o.position[0] + c*x*o.size[0] + s*z*o.size[2], o.position[1] + y*o.size[1],
      o.position[2] - s*x*o.size[0] + c*z*o.size[2],
    ]);
    const indices = terrainIndices(o.terrain);
    for (let i=0; i<indices.length; i+=3) {
      yield [vertices[indices[i]],vertices[indices[i+1]],vertices[indices[i+2]]];
    }
  }
}

// Intersect horizontal planes with each physical triangle. Half-open edge
// intervals keep a contour that falls exactly on a row from doubling back.
export function elevationLines(objects: LayoutObject[]) {
  let lines="";
  for (const face of terrainFaces(objects)) {
    const ys=face.map(p=>p[1]), low=Math.min(...ys), high=Math.max(...ys);
    for (let y=5*Math.ceil(low/5);y<high;y+=5) {
      let segment="";
      for (let i=0;i<3;i++) {
        const a=face[i],b=face[(i+1)%3];
        if ((a[1]>y)===(b[1]>y)) continue;
        const t=(y-a[1])/(b[1]-a[1]);
        segment+=(segment?"L":"M")+(a[0]+t*(b[0]-a[0])).toFixed(2)+","+(a[2]+t*(b[2]-a[2])).toFixed(2);
      }
      lines+=segment;
    }
  }
  return lines;
}

// Keep lookups local even when the road planner and grass brush need thousands
// of samples. Both use the collision diagonal, including on rotated grids.
export function landSurvey(objects: LayoutObject[]) {
  type Face = { minX:number; maxX:number; minZ:number; maxZ:number; points: V3[]; height: (x: number, z: number) => number | undefined };
  const cells = new Map<string, Face[]>();
  const cell = (n: number) => Math.floor(n / 32);
  for (const points of terrainFaces(objects)) {
    const [[ax,ay,az],[bx,by,bz],[cx,cy,cz]] = points;
    const det = (bx-ax)*(cz-az) - (cx-ax)*(bz-az);
    if (Math.abs(det)<1e-9) continue;
    const face: Face = { points, minX:Math.min(ax,bx,cx), maxX:Math.max(ax,bx,cx),
      minZ:Math.min(az,bz,cz), maxZ:Math.max(az,bz,cz), height(x,z) {
      const v = ((x-ax)*(cz-az)-(z-az)*(cx-ax))/det;
      const w = ((z-az)*(bx-ax)-(x-ax)*(bz-az))/det;
      if (Math.min(v,w,1-v-w)>=-1e-7) return ay + (by-ay)*v + (cy-ay)*w;
    } };
    for (let x=cell(Math.min(ax,bx,cx)); x<=cell(Math.max(ax,bx,cx)); x++)
      for (let z=cell(Math.min(az,bz,cz)); z<=cell(Math.max(az,bz,cz)); z++) {
        const key = x+","+z, faces = cells.get(key) ?? [];
        faces.push(face);
        cells.set(key,faces);
      }
  }
  function at(x: number,z: number,ground?: number) {
    let top = ground;
    for (const face of cells.get(cell(x)+","+cell(z)) ?? []) {
      const height = face.height(x,z);
      if (height !== undefined && (top === undefined || height>top)) top = height;
    }
    return top;
  }

  // Extrema of a linear triangle occur at vertices of its intersection with the lot.
  // Including the clipped edges finds road-bank crests between building corners.
  function footprint(x: number, z: number, width: number, depth: number, yaw: number) {
    const a = yaw * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    const hx = (Math.abs(c) * width + Math.abs(s) * depth) / 2;
    const hz = (Math.abs(s) * width + Math.abs(c) * depth) / 2;
    const faces = new Set<Face>();
    for (let i = cell(x - hx); i <= cell(x + hx); i++) {
      for (let j = cell(z - hz); j <= cell(z + hz); j++) {
        for (const face of cells.get(i + "," + j) ?? []) {
          // Skip distant triangles before clipping each individual tuft or lot.
          if(face.minX<=x+hx && face.maxX>=x-hx && face.minZ<=z+hz && face.maxZ>=z-hz)faces.add(face);
        }
      }
    }
    let high = -Infinity, low = Infinity;
    for (const face of faces) {
      const local = face.points.map(([px, y, pz]): V3 => [
        (px - x) * c - (pz - z) * s, y, (px - x) * s + (pz - z) * c,
      ]);
      for (const [, y] of clipFootprint(local, -width / 2, width / 2, -depth / 2, depth / 2)) {
        high = Math.max(high, y);
        low = Math.min(low, y);
      }
    }
    return Number.isFinite(high) ? { high, low } : undefined;
  }
  return Object.assign(at, { footprint });
}
