import type { LayoutObject, V3 } from "../document/layoutDocument.ts";
import { accessId, districtSite } from "./dealerLocations.ts";

// Clip the paint to the same two triangles per cell as the collision surface.
// No duplicate pavement body, flattening of relief or GPS lane is introduced.
type Face = V3[];
function clip(face: Face, axis: 0 | 2, bound: number, sign: number) {
  const result: Face = [];
  for (let i=0; i<face.length; i++) {
    const a=face[i], b=face[(i+1)%face.length];
    const u=(a[axis]-bound)*sign, v=(b[axis]-bound)*sign;
    if (u<=0) result.push(a);
    if ((u<=0)!==(v<=0)) result.push(a.map((x,k)=>x+(b[k]-x)*u/(u-v)) as V3);
  }
  return result;
}

export function dealerPaint(land: LayoutObject[], item: LayoutObject) {
  const access=item.id===accessId;
  const site=districtSite(item.id);
  const batches = new Map<string,number[]>();
  if (!access && !site) return batches;
  // The access spine follows the actual low ground up to the buried
  // start of the ramp. The ramp itself already has an asphalt material.
  const [x,,z]=access ? [548,0,365] : item.position;
  const angle=(access ? 0 : item.yaw)*Math.PI/180, c=Math.cos(angle), s=Math.sin(angle);
  const triangles: Face[]=[];
  for (const tile of land) {
    if (!tile.terrain || !tile.id.startsWith("binational-land-")) continue;
    const [ox,oy,oz]=tile.position, [w,h,d]=tile.size, radius=access?235:54;
    if (Math.abs(ox-x)>w/2+radius || Math.abs(oz-z)>d/2+radius) continue;
    const theta=tile.yaw*Math.PI/180, ca=Math.cos(theta), sa=Math.sin(theta);
    const columns=tile.terrain.columns;
    const pts=tile.terrain.points.map(([u,y,v]):V3=>{
      const dx=ox+w*u*ca+d*v*sa-x, dz=oz-w*u*sa+d*v*ca-z;
      return [dx*c-dz*s,oy+y*h,dx*s+dz*c];
    });
    for (let i=0;i+columns+1<pts.length;i++) {
      if ((i+1)%columns===0) continue;
      const q=i+columns;
      triangles.push([pts[i],pts[q],pts[i+1]],[pts[i+1],pts[q],pts[q+1]]);
    }
  }
  function paint(cx:number,cz:number,w:number,d:number,color:string,dy=.04) {
    const vertices=batches.get(color) ?? [];
    for (const tri of triangles) {
      let f=clip(tri,0,cx-w/2,-1);
      f=clip(f,0,cx+w/2,1);
      f=clip(f,2,cz-d/2,-1);
      f=clip(f,2,cz+d/2,1);
      for (let i=1;i<f.length-1;i++) for (const [u,y,v] of [f[0],f[i],f[i+1]]) {
        vertices.push(x+u*c+v*s,y+dy,z-u*s+v*c);
      }
    }
    if (vertices.length) batches.set(color,vertices);
  }
  const chalk="#eee5ce", gold="#ffc040";
  if (access) {
    paint(0,0,14,408,"#465059",.015);
    paint(3,195,23,32,"#465059",.016);
    for (let i=-197;i<=185;i+=9) paint(0,i,.16,4,gold);
    for (const u of [-6.5,6.5]) paint(u,-10,.15,385, chalk);
  } else if (site) {
    const front=site.area.includes("Mile of Cars") ? 35 : 24;
    paint(0,(front-18)/2,55,front+18,"#545e62",.02);
    for (const sign of [-1,1]) {
      paint(sign*9.3,0,.16,21,gold);
      paint(sign*5.6,10.45,7.5,.16,gold);
      for (const u of [10.5,15.5,20.5]) paint(sign*u,3,.14,7, chalk);
      paint(sign*15.5,-.5,10,.13,chalk);
      paint(sign*24,5,.14,30, chalk);
    }
    paint(0,-9.75,18.5,.23,gold);
    paint(0,-9.2,18.5,.11,gold);
    for (let i=0;i<5;i++) paint(0,13+i*2,.22,1.1,chalk);
  }
  return batches;
}
