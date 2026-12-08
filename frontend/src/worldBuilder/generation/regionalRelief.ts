import { MAX_LAYOUT_PARTS, type LayoutObject, type V3 } from "../document/layoutDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { landSurvey } from "./landSurvey.ts";
import { colliderBox } from "./excavation.ts";

type Rect = { x0:number; x1:number; z0:number; z1:number };
type Corridor = { points: V3[]; width:number; elevated:boolean };
type ReliefOptions = {
  bounds:Rect; prefix:string; xCuts:number[]; zCuts:number[]; openings:Rect[];
  detail?: Rect & { spacing:number };
  tidalShore?: Rect;
  mergeFlatSeabed?: boolean;
  waterFromShoreTiles?: boolean;
  spacing?: { x: number; z: number; water: number };
  roads:Corridor[]; elevation:(x:number,z:number)=>number; water:(x:number,z:number)=>boolean;
};

// Breaks pin shore districts, excavations and lot boundaries to the collision grid.
export function reliefAxis(lo:number, hi:number, spacing:number, breaks:number[] = []) {
  const anchors = [...new Set([lo, ...breaks.filter(x => x>lo && x<hi), hi])].sort((a,b)=>a-b);
  const result = [lo];
  for(let i=1;i<anchors.length;i++){
    const a=anchors[i-1], b=anchors[i], n=Math.ceil((b-a)/spacing);
    for(let j=1;j<=n;j++) result.push(a+(b-a)*j/n);
  }
  return result;
}

function interval(a:number, b:number, lo:number, hi:number): [number,number] {
  if(a===b) return a>=lo && a<=hi ? [0,1] : [1,0];
  const t=(lo-a)/(b-a), u=(hi-a)/(b-a);
  return [Math.min(t,u),Math.max(t,u)];
}

// Clip against the full road corridor, including both shoulders. Lowering all four
// corners guarantees that neither collision triangle can rise through the paved cell.
function carve(xs:number[], zs:number[], rows:V3[][], roads:Corridor[]) {
  for(const road of roads) {
    if(road.elevated) continue;
    const r=road.width/2+.5;
    for(let s=1;s<road.points.length;s++){
      const a=road.points[s-1], b=road.points[s];
      for(let j=0;j<zs.length-1;j++){
        const [v,w]=interval(a[2],b[2],zs[j]-r,zs[j+1]+r);
        if(w<0 || v>1 || v>w) continue;
        for(let i=0;i<xs.length-1;i++){
          const [t,u]=interval(a[0],b[0],xs[i]-r,xs[i+1]+r);
          const start=Math.max(0,t,v), end=Math.min(1,u,w);
          if(start>end) continue;
          const cap=a[1]+Math.min((b[1]-a[1])*start,(b[1]-a[1])*end)-.28;
          for(const p of [rows[j][i],rows[j][i+1],rows[j+1][i],rows[j+1][i+1]]) p[1]=Math.min(p[1],cap);
        }
      }
    }
  }
}

function gridIndex(axis: number[], value: number) {
  let lo = 0, hi = axis.length-1;
  while (lo < hi) {
    const mid = Math.ceil((lo+hi)/2);
    if (axis[mid] <= value) lo = mid;
    else hi = mid-1;
  }
  return lo;
}

function bands(axis:number[], forced:number[]) {
  const spans:[number,number][]=[];
  let start=0;
  for(let end=1;end<axis.length;end++){
    if(end===axis.length-1 || forced.some(v=>Math.abs(v-axis[end])<1e-6) ||
       axis[end+1]-axis[start]>500 || end-start>=62) {
      spans.push([start,end]); start=end;
    }
  }
  return spans;
}

// Three consecutive equal underwater cross-sections describe an extrusion.
// Removing the middle line preserves each plane and its collision surface.
export function compactShelf(rows: V3[][]) {
  const keep = (a: V3, b: V3, c: V3) => b[1] >= 0 || a[1] !== b[1] || c[1] !== b[1];
  const retained = rows.filter((row,j) => j === 0 || j === rows.length-1 ||
    row.some((v,i) => keep(rows[j-1][i],v,rows[j+1][i])));
  const columns = retained[0].map((_,i) => i).filter(i => i === 0 || i === retained[0].length-1 ||
    retained.some(row => keep(row[i-1],row[i],row[i+1])));
  return retained.map(row => columns.map(i => row[i]));
}

/** Coalesce full-edge neighbors on a constant-depth shelf. Only two-triangle
 * rectangles of exactly equal elevation qualify, so shore and road geometry
 * retain their original vertices. Keep the first tile's authored identifier. */
export function mergeFlatSeabed(land: LayoutObject[]) {
  const shelf=land.filter(o => o.yaw===0 && o.position[1]<0 && o.terrain?.columns===2 &&
    o.terrain.points.length===4 && o.terrain.points.every(([x,y,z],i)=>
      y===0 && x===(i%2 ? .5 : -.5) && z===(i<2 ? -.5 : .5)));
  const removed=new Set<LayoutObject>();
  for (const tile of shelf) {
    if (removed.has(tile)) continue;
    for (;;) {
      const shared=shelf.find(next => {
        if (tile===next || removed.has(next) || tile.position[1]!==next.position[1] ||
            tile.terrain?.surface!==next.terrain?.surface) return false;
        return ([0,2] as const).some(axis=>{
          const cross=axis===0?2:0, span=tile.size[axis]+next.size[axis];
          return span <= 512 && Math.abs(tile.position[cross]-next.position[cross])<1e-7 &&
            Math.abs(tile.size[cross]-next.size[cross])<1e-7 &&
            Math.abs(Math.abs(tile.position[axis]-next.position[axis])-span/2)<1e-7;
        });
      });
      if (!shared) break;
      const axis=Math.abs(tile.position[0]-shared.position[0]) > 1e-7 ? 0 : 2;
      const start=Math.min(tile.position[axis]-tile.size[axis]/2,shared.position[axis]-shared.size[axis]/2);
      tile.size[axis]+=shared.size[axis];
      tile.position[axis]=start+tile.size[axis]/2;
      removed.add(shared);
    }
  }
  return land.filter(tile=>!removed.has(tile));
}

export function regionalRelief(o:ReliefOptions) {
  const {bounds:b,openings}=o;
  const ex=openings.flatMap(c=>[c.x0,c.x1]), ez=openings.flatMap(c=>[c.z0,c.z1]);
  const xs=reliefAxis(b.x0,b.x1,o.spacing?.x ?? 124,[...o.xCuts,...ex]),zs=reliefAxis(b.z0,b.z1,o.spacing?.z ?? 109,[...o.zCuts,...ez]);
  const rows=zs.map(z=>xs.map(x=>[x,o.elevation(x,z),z] as V3));
  carve(xs,zs,rows,o.roads);
  const land:LayoutObject[]=[];
  const detail = o.detail;
  if (detail && (!Number.isFinite(detail.spacing) || detail.spacing <= 0 ||
      detail.x0 >= detail.x1 || detail.z0 >= detail.z1 ||
      detail.x0 < b.x0 || detail.x1 > b.x1 || detail.z0 < b.z0 || detail.z1 > b.z1 ||
      ![detail.x0, detail.x1, detail.z0, detail.z1].every(Number.isFinite))) {
    throw Error("Choose a finite detail area inside the regional footprint and a positive spacing");
  }
  // Use existing coarse lines for the boundary so the detailed area shares actual
  // vertices with the surrounding collision mesh.
  const bounds = (axis:number[], lo:number, hi:number) => [
    axis[gridIndex(axis, lo)], axis[axis.findIndex(n => n >= hi)],
  ] as const;
  const xEdges = detail ? bounds(xs, detail.x0, detail.x1) : [];
  const zEdges = detail ? bounds(zs, detail.z0, detail.z1) : [];
  function emit(xAxis:number[], zAxis:number[], grid:V3[][], fine:boolean) {
    for(const [j,k] of bands(zAxis,[...ez,...zEdges])) for(const [i,l] of bands(xAxis,[...ex,...xEdges])){
      const x=(xAxis[i]+xAxis[l])/2,z=(zAxis[j]+zAxis[k])/2;
      if (!fine && detail && x>xEdges[0]&&x<xEdges[1]&&z>zEdges[0]&&z<zEdges[1]) continue;
      if(openings.some(c=>x>c.x0&&x<c.x1&&z>c.z0&&z<c.z1)) continue;
      let patch=grid.slice(j,k+1).map(row=>row.slice(i,l+1));
      const depth=patch[0][0][1];
      if(depth<0 && patch.every(row=>row.every(p=>p[1]===depth))) {
        patch=[[grid[j][i],grid[j][l]],[grid[k][i],grid[k][l]]];
      }
      const id = o.prefix + "-land-" + (fine ? "detail-" : "") + i + "-" + j;
      land.push(terrainPatch(id,"Regional relief",compactShelf(patch),"#838466","terrain-grid","grass"));
    }
  }
  emit(xs,zs,rows,false);
  if (detail) {
    const [left,right] = xEdges, [near,far] = zEdges;
    const cells = (axis: number[], lo: number, hi: number) => {
      const i = axis.indexOf(lo), end = axis.indexOf(hi);
      let total = 0;
      for (let j = i; j < end; j++) total += Math.ceil((axis[j+1] - axis[j]) / detail.spacing);
      return total;
    };
    if (2 * cells(xs, left, right) * cells(zs, near, far) > MAX_LAYOUT_PARTS)
      throw Error("The detail area exceeds the regional terrain triangle budget");
    const xx = reliefAxis(left,right,detail.spacing,xs);
    const zz = reliefAxis(near,far,detail.spacing,zs);
    const dense = zz.map(z => xx.map(x => [x,o.elevation(x,z),z] as V3));
    carve(xx,zz,dense,o.roads);
    // Interpolate the coarse boundary including its road cuts, preserving the
    // height along the full seam. Ease the next row into the higher resolution.
    for (const row of dense) for (const p of row) {
      const [x,y,z] = p;
      const gap = Math.min(x-left,right-x,z-near,far-z);
      if (gap >= detail.spacing) continue;
      const i=Math.min(xs.length-2,gridIndex(xs, x));
      const j=Math.min(zs.length-2,gridIndex(zs, z));
      const u=(x-xs[i])/(xs[i+1]-xs[i]), v=(z-zs[j])/(zs[j+1]-zs[j]);
      const a=rows[j][i][1], e=rows[j][i+1][1], c=rows[j+1][i][1], f=rows[j+1][i+1][1];
      const coarse = u+v<=1 ? a+(e-a)*u+(c-a)*v : f+(c-f)*(1-u)+(e-f)*(1-v);
      const weight = gap/detail.spacing;
      p[1]=coarse+(y-coarse)*weight;
    }
    emit(xx,zz,dense,true);
  }
  // On a broad regional survey the DEM already holds an ocean-connected shelf.
  // Cut each water plane at the land triangles in the renderer. Adjacent tiles
  // meet at shared edges and dry ground occludes their inland portion.
  if (o.waterFromShoreTiles) {
    const waters = land.filter(tile => tile.position[1] < 0).map((tile,i) =>
      colliderBox(o.prefix+"-water-"+i, "coastal-water-visual",
        [tile.position[0],-.12,tile.position[2]], [tile.size[0],.12,tile.size[2]], "#256477",0,false));
    return { land, waters };
  }
  // Merge like-sized water runs on consecutive rows, within the engine's 512 m part limit.
  const wx=reliefAxis(b.x0,b.x1,o.spacing?.water ?? 26), wz=reliefAxis(b.z0,b.z1,o.spacing?.water ?? 26), rects:Rect[]=[];
  let active=new Map<string,Rect>();
  for(let j=0;j<wz.length-1;j++){
    const next=new Map<string,Rect>();
    for(let i=0;i<wx.length-1;){
      const wet=(col:number)=>o.water((wx[col]+wx[col+1])/2,(wz[j]+wz[j+1])/2);
      if(!wet(i)){i++;continue;}
      const start=i++;
      while(i<wx.length-1 && wx[i+1]-wx[start]<=500 && wet(i)) i++;
      const key=start+"/"+i, prev=active.get(key);
      if(prev && wz[j+1]-prev.z0<=500){prev.z1=wz[j+1]; next.set(key,prev);}
      else {const rec={x0:wx[start],x1:wx[i],z0:wz[j],z1:wz[j+1]};rects.push(rec);next.set(key,rec);}
    }
    active=next;
  }
  // A shore cell can have a dry centre and a submerged corner. Where a
  // walkable tidal shore is requested, let the actual triangles cut the water
  // plane at the beach. Append the edge cells to preserve existing water IDs.
  const shore = o.tidalShore;
  if (shore) {
    const sample = landSurvey(land);
    for (let i=1; i<wx.length; i++) {
      const x=(wx[i-1]+wx[i])/2, width=wx[i]-wx[i-1];
      if (x < shore.x0 || x > shore.x1) continue;
      for (let j=1; j<wz.length; j++) {
        const z=(wz[j-1]+wz[j])/2, depth=wz[j]-wz[j-1];
        if (z < shore.z0 || z > shore.z1 || o.water(x,z)) continue;
        // The physical coast can lie a full cell inland of the source mask.
        // Keep depressed inland pockets separate from the adjoining sea.
        if (![-1,0,1].some(dx => [-1,0,1].some(dz => o.water(x+dx*width,z+dz*depth)))) continue;
        const heights = sample.footprint(x,z,width,depth,0);
        if (heights && heights.low < 0) rects.push({x0:wx[i-1],x1:wx[i],z0:wz[j-1],z1:wz[j]});
      }
    }
  }
  const waters=rects.map((r,i)=>colliderBox(o.prefix+"-water-"+i,"coastal-water-visual",[(r.x0+r.x1)/2,-.12,(r.z0+r.z1)/2],[r.x1-r.x0,.12,r.z1-r.z0],"#256477",0,false));
  return {land:o.mergeFlatSeabed ? mergeFlatSeabed(land) : land,waters};
}
