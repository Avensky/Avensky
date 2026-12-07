import { BufferGeometry, Color, Float32BufferAttribute } from "three";
import type { V3 } from "../document/layoutDocument.ts";

/** Original entrance glazing and bronze whale-and-calf garden, in the same local
 * frame as the physical galleria. Builder transforms carry the entire facade. */
export function birchAquariumGeometry() {
  const positions:number[]=[],colors:number[]=[],indices:number[]=[];
  const color=new Color();
  const vertex=(x:number,y:number,z:number,tone:string)=>{
    positions.push(x/27,y/8.4,z/21);color.set(tone);colors.push(color.r,color.g,color.b);
    return positions.length/3-1;
  };
  function panel(x0:number,y0:number,x1:number,y1:number,z:number,tone:string) {
    const a=vertex(x0,y0,z,tone);
    vertex(x1,y0,z,tone);vertex(x1,y1,z,tone);vertex(x0,y1,z,tone);
    indices.push(a,a+1,a+2,a,a+2,a+3);
  }
  const metal="#526c67", lintel="#e1d5b8", glass="#446776";
  const gable=vertex(-6.24,6.72,3.615,lintel);
  vertex(6.24,6.72,3.615,lintel); vertex(0,7.77,3.615,"#e6dabd");
  indices.push(gable,gable+1,gable+2);
  for(const x of [-3.86,0,3.86]) {
    const r=1.30, shoulder=2.94;
    panel(x-r-.13,.12,x+r+.13,shoulder,3.633,lintel);
    panel(x-r,.12,x+r,shoulder,3.65,glass);
    panel(x-r,.89,x+r,1.90,3.658,"#587575");
    panel(x-r,1.93,x+r,2.92,3.658,"#627d81");
    const center=vertex(x,shoulder,3.656,"#628494");
    let edge=-1,rim=-1;
    for(let i=0;i<=24;i++) {
      const a=Math.PI*i/24, c=Math.cos(a), s=Math.sin(a);
      const v=vertex(x+r*c,shoulder+r*s,3.656,i%4<2 ? "#64868b" : "#516e76");
      const w=vertex(x+(r+.13)*c,shoulder+(r+.13)*s,3.655,lintel);
      if(i) indices.push(center,edge,v,edge,rim,v,rim,w,v);
      edge=v;rim=w;
    }
    for(const dx of [-.63,0,.63]){
      const top=shoulder+Math.sqrt(r*r-dx*dx);
      panel(x+dx-.035,.12,x+dx+.035,top,3.683,metal);
    }
    for(const y of [.87,1.91,2.93]) panel(x-r,y-.043,x+r,y+.043,3.689,metal);
    panel(x-.34,.13,x-.30,1.85,3.694,"#c6c2ad");
  }

  // A low circular basin sets the figures away from the entrance doors.
  const water=vertex(.3,.325,7.32,"#507d84");
  let prev=-1,outer=-1;
  for(let i=0;i<=44;i++) {
    const a=i*Math.PI/22,c=Math.cos(a),s=Math.sin(a);
    const v=vertex(.3+2.38*c,.325,7.32+1.65*s,"#638d8d");
    const w=vertex(.3+2.58*c,.397,7.32+1.86*s,"#ad9980");
    if(i) indices.push(water,v,prev,prev,v,w,prev,w,outer);
    prev=v;outer=w;
  }

  function whale(origin:V3, scale:number, pitch:number, yaw:number) {
    const cp=Math.cos(pitch),sp=Math.sin(pitch),cy=Math.cos(yaw),sy=Math.sin(yaw);
    const bronze="#56786e", pale="#78948a";
    function point(x:number,y:number,z:number,tone:string) {
      const u=scale*(x*cp-y*sp), v=scale*(x*sp+y*cp), w=scale*z;
      return vertex(origin[0]+u*cy+w*sy,origin[1]+v,origin[2]-u*sy+w*cy,tone);
    }
    const rings=[[0,.08,.15],[.38,.13,.14],[.92,.25,.26],[1.55,.46,.42],[2.22,.55,.50],
      [2.86,.51,.47],[3.23,.39,.37],[3.45,.22,.26],[3.55,.055,.10]];
    const first=positions.length/3, sides=16;
    for (const [j,[x,ry,rz]] of rings.entries()) {
      for(let k=0;k<sides;k++){
        const a=k*Math.PI/8, s=Math.sin(a);
        point(x,Math.cos(a)*ry-.045*x*x+.11*x,s*rz,s>.65 ? pale : k%4 ? bronze : "#66867a");
        if(j) {
          const here=first+j*sides+k,next=first+j*sides+(k+1)%sides;
          indices.push(here-sides,here,next,next-sides,here-sides,next);
        }
      }
    }
    function flipper(root:V3,leading:V3,tip:V3,trailing:V3){
      const a=point(...root,bronze),b=point(...leading,pale),c=point(...tip,bronze),d=point(...trailing,"#426459");
      indices.push(a,b,c,a,c,d);
    }
    for(const side of [-1,1]){
      flipper([2.1,-.08,side*.35],[2.15,-.12,side*.63],[1.58,-.40,side*.97],[1.76,-.23,side*.48]);
      flipper([.10,0,0],[.25,.04,side*.38],[-.10,-.06,side*.80],[-.12,-.02,side*.28]);
      const eye=point(2.88,-.092,side*.477,"#354c44");
      point(2.93,-.051,side*.477,"#354c44");point(2.98,-.098,side*.46,"#354c44");
      point(2.93,-.137,side*.476,"#354c44");indices.push(eye,eye+1,eye+2,eye,eye+2,eye+3);
    }
  }
  whale([-.63,.36,7.46],1.18,1.00,-.36);
  whale([-.97,.37,7.11],.72,.98,2.63);
  const geometry=new BufferGeometry();
  geometry.setAttribute("position",new Float32BufferAttribute(positions,3));
  geometry.setAttribute("color",new Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();geometry.computeBoundingSphere();
  return geometry;
}
