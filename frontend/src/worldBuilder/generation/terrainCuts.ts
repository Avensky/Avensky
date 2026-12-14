import type { LayoutObject, V3 } from "../document/layoutDocument.ts";
import { terrainIndices } from "../document/terrainGrid.ts";

// Clip a triangle against the *finite*, overlapping road slab in its own
// frame. Relative Y is height over the inclined deck, including at the ends.
function clip(poly: V3[], axis: 0 | 2, edge: number, side: number) {
  const result: V3[] = [];
  let a = poly.at(-1)!;
  for (const b of poly) {
    const from = side * (a[axis] - edge), to = side * (b[axis] - edge);
    if ((from < 0) !== (to < 0)) {
      const t = from / (from - to);
      result.push(a.map((v, i) => v + t * (b[i] - v)) as V3);
    }
    if (to >= 0) result.push(b);
    a = b;
  }
  return result;
}

/** Keep the portion of a local-space triangle inside a rectangular footprint. */
export function clipFootprint(triangle: V3[], x0: number, x1: number, z0: number, z1: number) {
  let polygon = clip(triangle, 0, x0, 1);
  polygon = clip(polygon, 0, x1, -1);
  polygon = clip(polygon, 2, z0, 1);
  return clip(polygon, 2, z1, -1);
}

function slab(a: V3, b: V3, half: number, overlap: number) {
  const length = Math.hypot(b[0]-a[0], b[2]-a[2]);
  const dx = (b[0]-a[0])/length, dz = (b[2]-a[2])/length;
  const grade = (b[1]-a[1])/length;
  const floor = (d: number) => a[1] + d*grade;
  const local = ([x,y,z]: V3): V3 => {
    const d = (x-a[0])*dx + (z-a[2])*dz;
    return [(x-a[0])*dz - (z-a[2])*dx, y-floor(d), d];
  };
  const margin = half + overlap;
  return {
    left: Math.min(a[0],b[0])-margin, right: Math.max(a[0],b[0])+margin,
    near: Math.min(a[2],b[2])-margin, far: Math.max(a[2],b[2])+margin,
    intersection(triangle: V3[]) {
      return clipFootprint(triangle.map(local), -half, half, -overlap, length + overlap);
    },
    floor,
    overlaps(o: LayoutObject, clearance: number) {
      const [x,y,z] = local(o.position), r = Math.max(o.size[0],o.size[2])/2;
      return Math.abs(x)<half+r && z>-overlap-r && z<length+overlap+r &&
        y<clearance+Math.abs(grade)*r && y+o.size[1]>-Math.abs(grade)*r;
    },
  };
}

type Vertex = { point: V3; height: number };

// Independent patches round normalized coordinates to seven places. Weld
// only coincident samples in 3D, keeping stacked surfaces separate.
function sharedVertices() {
  const buckets = new Map<string, Vertex[]>();
  return (point: V3) => {
    const [x,y,z] = point;
    for (const i of new Set([Math.floor(x-.0001),Math.floor(x+.0001)]))
      for (const j of new Set([Math.floor(z-.0001),Math.floor(z+.0001)])) {
        const match = buckets.get(i+","+j)?.find(({point:p}) =>
          Math.abs(x-p[0])<.0001 && Math.abs(y-p[1])<.0001 && Math.abs(z-p[2])<.0001);
        if (match) return match;
      }
    const key = Math.floor(x)+","+Math.floor(z);
    const group = buckets.get(key) ?? [], vertex = {point,height:y};
    group.push(vertex);
    buckets.set(key,group);
    return vertex;
  };
}

function reshape(o: LayoutObject, vertices: Vertex[]): LayoutObject {
  if (!vertices.some(v => v.height < v.point[1])) return o;
  if (o.locked) throw Error(`The cut reaches locked terrain at ${o.name}. Unlock it or move the road.`);
  if (o.piece !== "terrain-grid" || /(?:^|-)(?:mountain-cover|aster-ridge)$/.test(o.id))
    throw Error(`The cut reaches an existing tunnel at ${o.name}. Move the road clear of its cover and lining.`);
  const heights = vertices.map(v => v.height);
  const low = Math.min(...heights), span = Math.max(.02, Math.max(...heights)-low);
  const points = o.terrain!.points.map(([x,,z],i):V3 =>
    [x, Number(((heights[i]-low)/span).toFixed(7)), z]);
  return {...o, position:[o.position[0],low,o.position[2]], size:[o.size[0],span,o.size[2]],
    terrain:{...o.terrain!,points}};
}

// Preserve the original embed depth of scenery on the shoulders. The
// height check prevents an edit to one surface moving a prop on another.
function reseat(o: LayoutObject, faces: Vertex[][]): LayoutObject {
  const [x,y,z] = o.position;
  for (const [a,b,c] of faces) {
    const [ax,ay,az] = a.point, [bx,by,bz] = b.point, [cx,cy,cz] = c.point;
    const det = (bx-ax)*(cz-az) - (cx-ax)*(bz-az);
    if (Math.abs(det)<1e-9) continue;
    const v = ((x-ax)*(cz-az) - (cx-ax)*(z-az))/det;
    const w = ((bx-ax)*(z-az) - (x-ax)*(bz-az))/det, u = 1-v-w;
    if (Math.min(u,v,w)<-1e-5) continue;
    const embed = u*ay + v*by + w*cy - y;
    if (embed<-.05 || embed>o.size[1]/2) continue;
    return {...o,position:[x,u*a.height+v*b.height+w*c.height-embed,z]};
  }
  return o;
}

/** Open cuts lower all three vertices of each intersecting face below its
 * lowest deck contact. A covered run may pass below an intact grid, but
 * cutting portals into a single sheet would require a change of topology. */
export function cutRoadTerrain(objects: LayoutObject[], points: V3[], half: number, overlap: number, clearance: number, covered: boolean) {
  const grids = objects.filter(o => o.solid && o.terrain);
  const edits = new Map<LayoutObject, LayoutObject>();
  const removed = new Set<LayoutObject>();
  if (!grids.length) return {edits,removed,changed:0};
  const slabs = points.slice(1).map((b,i) => slab(points[i],b,half,overlap));
  const weld = sharedVertices();
  const patches = grids.map(o => {
    const angle = o.yaw*Math.PI/180, c = Math.cos(angle), s = Math.sin(angle);
    const vertices = o.terrain!.points.map(([x,y,z]) => weld([
      o.position[0]+c*x*o.size[0]+s*z*o.size[2], o.position[1]+y*o.size[1],
      o.position[2]-s*x*o.size[0]+c*z*o.size[2],
    ]));
    const indices = terrainIndices(o.terrain!);
    for (let i=0; i<indices.length; i+=3) {
      const face = [vertices[indices[i]],vertices[indices[i+1]],vertices[indices[i+2]]];
      const [a,b,c] = face.map(v => v.point);
      const left = Math.min(a[0],b[0],c[0]), right = Math.max(a[0],b[0],c[0]);
      const near = Math.min(a[2],b[2],c[2]), far = Math.max(a[2],b[2],c[2]);
      for (const run of slabs) {
        if (left>run.right || right<run.left || near>run.far || far<run.near) continue;
        const poly = run.intersection([a,b,c]);
        if (!poly.some(p => p[1]>-.05)) continue;
        if (covered) {
          if (poly.some(p => p[1]<clearance+.6))
            throw Error(`The tunnel crosses the surface of ${o.name}. Use an open road cut or move the bore below the terrain.`);
          continue;
        }
        const target = Math.min(...poly.map(p => run.floor(p[2]))) - .25;
        for (const v of face) v.height = Math.min(v.height,target);
      }
    }
    return {o,vertices,indices};
  });
  const affected: Vertex[][] = [];
  for (const {o,vertices,indices} of patches) {
    const next = reshape(o,vertices);
    if (next === o) continue;
    edits.set(o,next);
    // Include adjacent faces sharing just one lowered vertex.
    for (let i=0; i<indices.length; i+=3) {
      const face = [vertices[indices[i]],vertices[indices[i+1]],vertices[indices[i+2]]];
      if (face.some(v=>v.height<v.point[1])) affected.push(face);
    }
  }
  const changed = edits.size;
  if (!covered) for (const o of objects) {
    if (o.solid || o.locked || (o.piece!=="scenic-pine" && o.piece!=="scenic-rock" && o.piece!=="street-tree")) continue;
    const next = reseat(o,affected);
    if (slabs.some(run => run.overlaps(next,clearance))) removed.add(o);
    else if (next !== o) edits.set(o,next);
  }
  return {edits,removed,changed};
}
