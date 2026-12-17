import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Float32BufferAttribute } from "three";
import type { LayoutObject, V3 } from "../worldBuilder/document/layoutDocument.ts";
import { terrainIndices } from "../worldBuilder/document/terrainGrid.ts";
import { SECTOR_SIZE } from "./threeCityStreaming.ts";

// A single distant surface follows the actual excavations and road grades. Its
// index list omits every placement whose normal street renderer is resident.
export function cityBackdrop(objects: LayoutObject[]) {
  const positions: number[] = [], colors: number[] = [], allIndices: number[] = [];
  const spans: { item: LayoutObject; start: number; end: number; radius: number }[] = [];
  const color = new Color();
  const corners: V3[] = [[-.5,.5,-.5],[.5,.5,-.5],[-.5,.5,.5],[.5,.5,.5],
    [-.5,-.5,-.5],[.5,-.5,-.5],[-.5,-.5,.5],[.5,-.5,.5]];
  const faces = [0,2,1,1,2,3, 0,1,4,4,1,5, 2,6,3,3,6,7, 0,4,2,2,4,6, 1,3,5,5,3,7];
  for (const item of objects) {
    if (!(item.piece === "terrain-grid" || item.piece === "excavated-water" || item.piece === "road" ||
      item.piece === "excavated-road" || item.piece === "bridge-support")) continue;
    const start = allIndices.length, yaw = item.yaw*Math.PI/180, cs = Math.cos(yaw), sn = Math.sin(yaw);
    const vertex = (x: number, y: number, z: number) => {
      x *= item.size[0]; z *= item.size[2];
      positions.push(item.position[0]+x*cs+z*sn,item.position[1]+y*item.size[1],item.position[2]-x*sn+z*cs);
      colors.push(color.r,color.g,color.b);
    };
    if (item.terrain) {
      color.set(item.color);
      const offset = positions.length/3;
      for (const point of item.terrain.points) vertex(...point);
      for (const i of terrainIndices(item.terrain)) allIndices.push(offset+i);
    } else {
      for (const part of item.parts) {
        if (part.shape !== "box" || (part.solid === false && item.piece !== "excavated-water")) continue;
        color.set(part.color ?? item.color);
        const offset = positions.length/3;
        for (const [x,y,z] of corners) {
          vertex(part.position[0]+x*part.size[0],part.position[1]+y*part.size[1]+x*(part.rise??0),part.position[2]+z*part.size[2]);
        }
        for (const i of faces) allIndices.push(offset+i);
      }
    }
    if (start !== allIndices.length) spans.push({ item,start,end:allIndices.length,radius:Math.hypot(item.size[0],item.size[2])/2 });
  }
  const source = positions.length/3 > 65535 ? new Uint32Array(allIndices) : new Uint16Array(allIndices);
  const target = new BufferAttribute(source.slice(),1).setUsage(DynamicDrawUsage);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position",new Float32BufferAttribute(positions,3));
  geometry.setAttribute("color",new Float32BufferAttribute(colors,3));
  geometry.setIndex(target);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return {
    geometry,
    update(local: ReadonlySet<LayoutObject>, col: number, row: number, skyline: number) {
      let count = 0;
      const x=(col+.5)*SECTOR_SIZE, z=(row+.5)*SECTOR_SIZE;
      for (const { item,start,end,radius } of spans) {
        if (local.has(item)) continue;
        const reach=skyline+radius+SECTOR_SIZE*Math.SQRT1_2;
        if ((item.position[0]-x)**2+(item.position[2]-z)**2 > reach*reach) continue;
        target.array.set(source.subarray(start,end),count);
        count+=end-start;
      }
      target.needsUpdate = true;
      geometry.setDrawRange(0,count);
    },
  };
}
