import { BufferGeometry, Color, Float32BufferAttribute, Vector3 } from "three";
import type { CoastalPlant } from "../worldBuilder/generation/coastalPlanting.ts";

const tau = Math.PI * 2;
const goldenAngle = 2.399963;
const point = (x: number, y: number, z: number) => new Vector3(x,y,z);

// Shared, opaque specimens. Longitudinal folds give the glaucous leaves a
// highlight in grazing light; poppy petals open around a recessed golden eye.
export function coastalPlantGeometry(species: CoastalPlant) {
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  const paint = new Color();
  function vertex(v: Vector3, hex: string, light = 1) {
    positions.push(v.x, v.y, v.z);
    paint.set(hex).multiplyScalar(light);
    colors.push(paint.r,paint.g,paint.b);
    return positions.length/3-1;
  }
  function leaf(root: Vector3, a: number, reach: number, lift: number, width: number, arch: number, tone: string) {
    const c=Math.cos(a), s=Math.sin(a);
    const tip=root.clone().add(point(c*reach,lift,s*reach));
    const mid=root.clone().lerp(tip,.53);
    mid.y+=arch;
    const base=vertex(root,tone,.52);
    const left=vertex(mid.clone().add(point(-s*width,-width*.30,c*width)),tone,.82);
    const fold=vertex(mid,tone,1.16);
    const right=vertex(mid.clone().add(point(s*width,-width*.30,-c*width)),tone,.97);
    const end=vertex(tip,tone,1.04);
    indices.push(base,left,fold,base,fold,right,left,end,fold,fold,end,right);
  }
  function stem(a: Vector3,b: Vector3,r: number,tone: string) {
    const side=new Vector3().subVectors(b,a).normalize();
    const u=side.clone().cross(point(1,0,0)).normalize(), v=side.clone().cross(u);
    const base=positions.length/3;
    for (const [j,p] of [a,b].entries()) for (let i=0;i<3;i++) {
      const t=tau*i/3, radius=r*(j ? .65 : 1);
      vertex(p.clone().addScaledVector(u,Math.cos(t)*radius).addScaledVector(v,Math.sin(t)*radius),tone,.76+.12*i);
    }
    for(let i=0;i<3;i++) {const j=(i+1)%3;indices.push(base+i,base+j,base+3+i,base+3+i,base+j,base+3+j);}
  }
  function cluster(center: Vector3,r: number,h: number,tone: string) {
    const base=vertex(center.clone().add(point(0,-h*.25,0)),tone,.68);
    const cap=vertex(center.clone().add(point(0,h,0)),tone,1.17);
    for (let i=0;i<5;i++) {
      const a=tau*i/5;
      vertex(center.clone().add(point(Math.cos(a)*r,0,Math.sin(a)*r)),tone,.85+i*.07);
    }
    for (let i=0;i<5;i++) {const k=base+2+i,n=base+2+(i+1)%5;indices.push(base,n,k,k,n,cap);}
  }
  // A low woody shrub carries many overlapping silver-green leaves below
  // its flowering stalks. Two scalloped rings preserve the dense habit in silhouette.
  function foliage(center: Vector3, radius: number, height: number, angle: number, tone: string) {
    const top=vertex(center.clone().add(point(0,height,0)),tone,1.14);
    for (let ring=0;ring<2;ring++) for (let i=0;i<8;i++) {
      const a=angle+tau*i/8+ring*.18;
      const r=radius*(ring ? 1 : .66)*(i%2 ? .88 : 1.05);
      vertex(center.clone().add(point(Math.cos(a)*r,height*(ring ? -.25 : .55)+(i%3)*.013,Math.sin(a)*r)),
        tone, (ring ? .70 : .93)+i%3*.07);
    }
    for (let i=0;i<8;i++) {
      const u=top+1+i, v=top+1+(i+1)%8;
      indices.push(top,v,u,u,v,v+8,u,v+8,u+8);
    }
  }
  const root=point(0,-.04,0);
  if (species==="agave") {
    for(let i=0;i<23;i++){
      const t=i/22, a=i*goldenAngle;
      leaf(root,a,.66-.49*t,.26+.51*t,.088-.039*t,.13,["#729985","#8eaea0","#799d95"][i%3]);
    }
  } else if (species==="rush") {
    for(let i=0;i<29;i++){
      const a=i*goldenAngle, size=.65+.35*Math.sin(i*17.9);
      const foot=point(.085*Math.cos(a),-.035,.085*Math.sin(a));
      leaf(foot,a,.29*size,.22+.49*size,.014,.1,["#81934c","#a89d58","#667c50"][i%3]);
      if(i%9===0) {
        const head=point(.16*Math.cos(a),.76*size,.16*Math.sin(a));
        stem(foot,head,.007,"#88935a");
        cluster(head,.018,.047,"#966c40");
      }
    }
  } else if (species==="poppy") {
    for(let i=0;i<18;i++) leaf(root,i*goldenAngle,.23,.11+(i%3)*.035,.015,.10,"#739a7c");
    for(let i=0;i<5;i++){
      const a=i*goldenAngle, head=point(.23*Math.cos(a),.34+i%3*.085,.23*Math.sin(a));
      stem(root,head,.009,"#748e61");
      for(let j=0;j<4;j++) leaf(head,a+j*tau/4,.073,.065,.043,-.009,["#ffae2e","#ff941d","#ffbb36"][i%3]);
      cluster(head.clone().add(point(0,.021,0)),.024,.016,"#eaa021");
    }
  } else {
    const sage=species==="sage", twig=sage ? "#71836e" : "#795f43";
    for(let i=0;i<8;i++){
      const a=i*goldenAngle, reach=(sage ? .36 : .34)*(.5+.5*((i*7)%13)/12);
      const h=(sage ? .56 : .38)+i%4*.066, head=point(reach*Math.cos(a),h,reach*Math.sin(a));
      const joint=root.clone().lerp(head,.48);
      stem(root,head,sage ? .013 : .011,twig);
      const canopy=root.clone().lerp(head,.54);
      foliage(canopy,.125+(i%3)*.026,.125+(i%2)*.04,a,
        sage ? ["#94aa93","#a4b8a2","#a4af94"][i%3] : ["#859567","#91a875","#a1ad83"][i%3]);
      for(let j=0;j<5;j++) {
        const axis=a+j*goldenAngle, foot=root.clone().lerp(head,.22+.09*j);
        leaf(foot,axis,sage ? .16 : .13,.045,sage ? .041 : .027,.027,sage ? "#a4b8a0" : "#8eaa76");
      }
      if(sage){
        for(let j=0;j<3;j++) {
          const whorl=joint.clone().lerp(head,.44+j*.27);
          cluster(whorl,.058-j*.010,.041,["#957caf","#b296c8","#c4a8cf"][j]);
        }
      } else {
        for(let j=0;j<2;j++) {
          const axis=a+j*tau/2, bud=head.clone().add(point(.09*Math.cos(axis),.02+j*.015,.09*Math.sin(axis)));
          stem(joint,bud,.007,twig);
          cluster(bud,.073,.060,["#dfc2aa","#eaddc7"][j]);
        }
      }
    }
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute("position",new Float32BufferAttribute(positions,3));
  geometry.setAttribute("color",new Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}
