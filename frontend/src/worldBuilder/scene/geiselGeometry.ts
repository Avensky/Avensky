import { BufferGeometry, Color, Float32BufferAttribute } from "three";
import { coastalPlantGeometry } from "../../world/coastalPlantGeometry.ts";
import type { CoastalPlant } from "../generation/coastalPlanting.ts";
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
  // Paver joints, seat walls and two planted pockets belong to the existing
  // pedestrian podium. Keep the centre open between the sign and the lobby.
  const pavers=["#c5bdad","#c9c1b2","#c2baac","#cdc5b6","#c7bead"];
  for(let row=0;row<14;row++){
    const z0=-14.04+row*2.0, z1=z0+1.965, stagger=row%2*1.50;
    for(let col=-1;col<10;col++){
      const x0=Math.max(-14.04,-14.04+col*3+stagger), x1=Math.min(14.04,-14.04+(col+1)*3+stagger-.032);
      if(x1<=x0+.025) continue;
      const tone=pavers[Math.abs(row*7+col*3)%pavers.length];
      quad([x0,.025,z0],[x0,.025,z1],[x1,.025,z1],[x1,.025,z0],tone);
    }
  }
  function box(x:number,y:number,z:number,w:number,h:number,d:number,tone:string){
    const x0=x-w/2,x1=x+w/2,z0=z-d/2,z1=z+d/2,top=y+h;
    const foot:V3[]=[[x0,y,z0],[x0,y,z1],[x1,y,z1],[x1,y,z0]];
    const cap=foot.map(([u,,v]):V3=>[u,top,v]);
    for(let k=0;k<4;k++){const j=(k+1)%4;quad(foot[k],foot[j],cap[j],cap[k],tone);}
    quad(cap[0],cap[1],cap[2],cap[3],tone);
  }
  function bed(x:number,z:number,w:number,d:number){
    const ring=(inset:number,y:number):V3[]=>{
      const a=w/2-inset,b=d/2-inset,e=.33;
      return [[-a+e,-b],[a-e,-b],[a,-b+e],[a,b-e],[a-e,b],[-a+e,b],[-a,b-e],[-a,-b+e]]
        .map(([u,v])=>[x+u,y,z+v]);
    };
    const bottom=ring(0,.035), rim=ring(0,.40), inner=ring(.19,.40), soil=ring(.19,.31);
    const center=vertex([x,.31,z],"#7b6651");
    for(let k=0;k<8;k++){
      const j=(k+1)%8;quad(bottom[k],bottom[j],rim[j],rim[k],"#a99a80","#c3af91");
      quad(rim[k],rim[j],inner[j],inner[k],"#d0bd9c");
      quad(inner[k],inner[j],soil[j],soil[k],"#9a866a");
      indices.push(center,vertex(soil[j],"#75644c"),vertex(soil[k],"#6c5a43"));
    }
  }
  bed(-10.15,7.88,5.8,3.10);
  bed(8.56,9.12,6.55,3.18);
  const flora=new Map<CoastalPlant,BufferGeometry>();
  function plant(kind:CoastalPlant,x:number,z:number,scale:number,yaw:number){
    const source=flora.get(kind) ?? coastalPlantGeometry(kind);flora.set(kind,source);
    const p=source.getAttribute("position"), tint=source.getAttribute("color"), first=xyz.length/3;
    const c=Math.cos(yaw),s=Math.sin(yaw);
    for(let i=0;i<p.count;i++){
      xyz.push(x+scale*(c*p.getX(i)+s*p.getZ(i)),.33+scale*p.getY(i),z+scale*(-s*p.getX(i)+c*p.getZ(i)));
      colors.push(tint.getX(i),tint.getY(i),tint.getZ(i));
    }
    for(const i of source.index!.array) indices.push(first+i);
  }
  plant("agave",-11.60,7.35,1.42,.5);plant("buckwheat",-9.92,8.45,1.28,2.6);
  plant("sage",-8.39,7.39,1.30,1.4);plant("rush",-11.92,8.65,1.07,.6);
  plant("poppy",-9.72,7.06,1.28,4.3);plant("poppy",-8.44,8.77,1.18,2.8);
  plant("agave",6.31,9.31,1.36,2.9);plant("sage",8.15,8.66,1.56,.4);
  plant("rush",9.35,9.89,1.15,1.9);plant("agave",10.61,8.87,1.28,.2);
  plant("poppy",7.63,9.86,1.18,3.7);plant("poppy",9.39,8.46,1.34,5.1);
  for(const source of flora.values()) source.dispose();
  function bench(x:number,z:number,face:number){
    for(const side of [-1,1]){
      box(x+side*.83,.028,z,.21,.362,.53,"#968e7d");
      box(x+side*.83,.37,z-.19*face,.085,.51,.077,"#5b655a");
    }
    for(let i=0;i<4;i++) box(x,.39,z+(i-1.5)*.132,2.30,.072,.099,"#a48157");
    for(let i=0;i<2;i++) box(x,.62+i*.136,z-.21*face,2.30,.108,.057,"#ad8a63");
  }
  bench(-10.25,5.88,-1);
  bench(8.65,6.94,-1);
  box(-3.1,.025,12.62,8.88,.135,.55,"#9e9686");
  const g=new BufferGeometry();
  g.setAttribute("position",new Float32BufferAttribute(xyz,3));
  g.setAttribute("color",new Float32BufferAttribute(colors,3));
  g.setIndex(indices);g.computeVertexNormals();
  g.scale(1/geiselSize[0],1/geiselSize[1],1/geiselSize[2]);g.computeBoundingSphere();
  return g;
}
