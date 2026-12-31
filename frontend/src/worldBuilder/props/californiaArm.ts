import { BufferGeometry, Float32BufferAttribute } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// The two sweeps are independent. Create one continuous tapered tube per
// sweep with rings perpendicular to its tangent, without joints at the bends.
export function sweep(length:number, elevation:(x:number)=>number, start:number, end:number, z=0) {
  const xyz:number[]=[],indices:number[]=[];
  const rings=18, sides=10;
  for(let i=0;i<=rings;i++){
    const t=i/rings,x=t*length,r=start+(end-start)*t;
    const slope=(elevation(x+.001)-elevation(x-.001))/.002;
    for(let j=0;j<sides;j++){
      const a=2*Math.PI*j/sides, y=r*Math.cos(a)/Math.hypot(1,slope);
      xyz.push(x-slope*y,elevation(x)+y,z+r*Math.sin(a));
      if(i===rings)continue;
      const u=i*sides+j,v=i*sides+(j+1)%sides;
      indices.push(u,v,u+sides,v,v+sides,u+sides);
    }
  }
  const geo=new BufferGeometry();
  geo.setAttribute("position",new Float32BufferAttribute(xyz,3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function combine(parts:BufferGeometry[]) {
  const flat=parts.map(part=>{
    const g=part.index?part.toNonIndexed():part;
    if(g!==part)part.dispose();
    g.deleteAttribute("uv");
    return g;
  });
  const merged=mergeGeometries(flat);
  flat.forEach(g=>g.dispose());
  return merged;
}
