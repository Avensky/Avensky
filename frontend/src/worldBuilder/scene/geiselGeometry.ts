import { BufferGeometry, Color, Float32BufferAttribute } from "three";
import { geiselSize, libraryFloors } from "../generation/geiselLibrary.ts";
import type { V3 } from "../document/layoutDocument.ts";

const concrete="#c4beae", shade="#968e7f", lip="#d7d0bf", steel="#4d5e60";
type Plan=[number,number];
const outline:Plan[]=[];
for(let side=0;side<4;side++){
  const a=side*Math.PI/2, c=Math.cos(a),s=Math.sin(a);
  for(const [x,z] of [[1,-.39],[1,.39],[.77,.39],[.77,.77],[.39,.77]])
    outline.push([x*c-z*s,x*s+z*c]);
}

/** A compact original interpretation of the stepped, four-sided reading rooms
 * and outward-raking concrete legs. All faces share one material and draw. */
export function geiselGeometry(){
  const xyz:number[]=[],colors:number[]=[],indices:number[]=[],paint=new Color();
  function vertex(p:V3,tone:string){
    xyz.push(...p);paint.set(tone);colors.push(paint.r,paint.g,paint.b);
    return xyz.length/3-1;
  }
  function quad(a:V3,b:V3,c:V3,d:V3,tone:string,upper=tone){
    const i=vertex(a,tone);vertex(b,tone);vertex(c,upper);vertex(d,upper);
    indices.push(i,i+1,i+2,i,i+2,i+3);
  }
  function slab(radius:number,y:number,h:number){
    const at=(i:number,level:number):V3=>[outline[i][0]*radius,level,outline[i][1]*radius];
    const cap=vertex([0,y+h,0],concrete), soffit=vertex([0,y,0],shade);
    for(let i=0;i<outline.length;i++){
      const j=(i+1)%outline.length;
      const u=at(i,y),v=at(j,y),top=at(j,y+h),back=at(i,y+h);
      quad(u,v,top,back,"#a9a193",lip);
      indices.push(cap,vertex(back,concrete),vertex(top,concrete),soffit,vertex(v,shade),vertex(u,shade));
    }
  }
  function glazing(radius:number,base:number,height:number,floor:number){
    const r=radius-.23;
    for(let i=0;i<outline.length;i++){
      const [ax,az]=outline[i], [bx,bz]=outline[(i+1)%outline.length];
      const length=Math.hypot(ax-bx,az-bz)*r, bays=Math.max(1,Math.round(length/1.15));
      const at=(t:number,y:number):V3=>[(ax+(bx-ax)*t)*r,y,(az+(bz-az)*t)*r];
      for(let n=0;n<bays;n++){
        const start=n/bays, end=(n+1)/bays;
        const bottom=base+.13, top=base+height-.12, m=Math.min(.028/length,(end-start)/8);
        const warm=(i*13+n*19+floor)%31===0;
        quad(at(start+m,bottom),at(end-m,bottom),at(end-m,top),at(start+m,top),
          warm ? "#9b8969" : ["#526772","#4c636d","#617780"][(i+n+floor)%3],
          warm ? "#ac9c7f" : ["#91a7ab","#809ba4","#8a9ea4"][(i+floor)%3]);
        quad(at(end-m,bottom),at(end,bottom),at(end,top),at(end-m,top),steel);
        quad(at(start,bottom-.13),at(end,bottom-.13),at(end,bottom),at(start,bottom),steel);
        quad(at(start,top),at(end,top),at(end,top+.12),at(start,top+.12),steel);
      }
    }
  }
  slab(5.42,.07,.28);
  glazing(4.21,.35,3.70,0);
  slab(5.13,4.05,.32);
  libraryFloors.forEach(({base,radius},i)=>{
    slab(radius,base,.24);
    glazing(radius,base+.24,1.88,i+1);
  });
  slab(libraryFloors[libraryFloors.length-1].radius,18.62,.32);
  // Tapered square-section piers open a shaded gap beneath the cantilever. Their
  // endpoints follow the third and fourth slab outlines on every elevation.
  for(let side=0;side<4;side++){
    const a=side*Math.PI/2,c=Math.cos(a),s=Math.sin(a);
    const at=(u:number,y:number,v:number):V3=>[u*c+v*s,y,-u*s+v*c];
    for(const lane of [-1.5,-.5,.5,1.5]){
      const ring=(u:number,y:number,v:number,w:number,t:number):V3[]=>[
        at(u-w,y,v-t),at(u+w,y,v-t),at(u+w,y,v+t),at(u-w,y,v+t)];
      const foot=ring(lane*2.16,.09,3.97,.40,.48);
      const elbow=ring(lane*2.48,4.7,6.85,.38,.47);
      const head=ring(lane*2.75,10.23,11.10,.35,.49);
      for(const [lower,upper] of [[foot,elbow],[elbow,head]]){
        for(let k=0;k<4;k++){
          const j=(k+1)%4;quad(lower[k],lower[j],upper[j],upper[k],k%2 ? "#afa797" : "#c9c0aa");
        }
      }
    }
  }
  const g=new BufferGeometry();
  g.setAttribute("position",new Float32BufferAttribute(xyz,3));
  g.setAttribute("color",new Float32BufferAttribute(colors,3));
  g.setIndex(indices);g.computeVertexNormals();
  g.scale(1/geiselSize[0],1/geiselSize[1],1/geiselSize[2]);g.computeBoundingSphere();
  return g;
}
