// Illustrated silhouettes for directory art and preview-only releases. Deliberately
// independent of the private models, world meshes, handling and collision shapes.
import { type BufferGeometry, Box3, BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, SphereGeometry, Vector3 } from "three";
import type { StagingTestVehicle } from "../../vehicles/stagingTestVehicles.ts";

const steel = 0x899bab, dark = 0x162331, glass = 0x234561, hull = 0x325774, ice = 0xe3f2fa, gold = 0xffac27;
const accents = [0xff6b41, 0xf4b431, 0x42aecc, 0x8bcf77, 0xed6043, 0x82a8dd, 0xe7edef];
export function fleetMiniature(craft: StagingTestVehicle) {
  const root = new Group(), id = craft.id, is = (key: string) => id.includes(key);
  const seed = Array.from(id).reduce((n,c)=>(n*31+c.charCodeAt(0))>>>0,0);
  const tint = accents[seed % accents.length];
  const mats = new Map<number,MeshStandardMaterial>();
  const box = new BoxGeometry(), sphere = new SphereGeometry(.5,24,14), cylinder = new CylinderGeometry(.5,.5,1,24);
  // Local X points forward. Component dimensions are relative to a ten-unit body.
  function part(color:number, x:number, y:number, z:number, l:number, h:number, w:number, shape: BufferGeometry = box) {
    if (!mats.has(color)) mats.set(color,new MeshStandardMaterial({color,metalness:.12,roughness:.55}));
    const mesh = new Mesh(shape,mats.get(color)!);
    mesh.scale.set(l,h,w); mesh.position.set(x,y,z); root.add(mesh);
    return mesh;
  }
  function wheel(x:number,z:number,r:number) {
    for(const side of [-1,1]) {
      part(0x131b26,x,r,side*z,2*r,.4,2*r,cylinder).rotation.x=Math.PI/2;
      part(steel,x,r,side*(z+.18),1.14*r,.12,1.14*r,cylinder).rotation.x=Math.PI/2;
      part(dark,x,r,side*(z+.26),.45*r,.05,.45*r,cylinder).rotation.x=Math.PI/2;
    }
  }
  const rotors=(x:number,y:number,z:number,d:number)=>{
    part(dark,x,y,z,.15,.54,.15,cylinder);
    for(const angle of [.33,1.90])part(steel,x,y+.29,z,d,.055,.18).rotation.y=angle;
  };
  if(craft.motion==="drone") {
    part(tint,0,.76,0,3.8,1.5,2.1,sphere);
    part(glass,1.54,.42,0,1.1,1.15,1.1,sphere);
    for (const x of [-1,1]) for(const z of [-1,1]){
      part(dark,1.42*x,.8,1.42*z,4,.26,.4).rotation.y=-x*z*Math.PI/4;
      rotors(2.83*x,1,2.83*z,4.72);
      part(steel,1.8*x,.28,1.8*z,.2,.9,.22);
    }
  } else if (craft.motion==="helicopter") {
    const rescue=is("rescue"), paint=rescue?0xff6034:is("detailed")?0x718268:0x4d6057;
    part(paint,1,2,0,6,2.42,2.3,sphere);
    part(glass,2.28,2.4,0,3.05,1.98,2.1,sphere);
    part(paint,-2.95,2.28,0,6,.48,.55).rotation.z=-.14;
    part(paint,-5.57,3.33,0,.86,2,.15).rotation.z=.36;
    part(dark,-5.58,3.43,.25,2,.12,.11).rotation.z=.8;
    part(steel,.37,3.22,0,2.7,.57,1.3,sphere);
    rotors(.5,3.75,0,10);
    for(const side of [-1,1]){
      part(rescue?ice:dark,1,.39,side,4.45,.15,.15);
      for(const x of [-.35,2.3])part(steel,x,.85,side*.88,.15,1,.15);
      part(rescue?ice:steel,.45,2,side*1.12,1.28,1.08,.12);
    }
  } else if (craft.motion==="plane") {
    const liner=is("737"), body=liner?0x2879c9:is("su47")?0x506175:0xb4c3cf;
    part(body,0,1.3,0,10,1.27,1.25,sphere);
    part(glass,3,1.69,0,2,.57,1.02,sphere);
    part(liner?0xf74031:body,-3.93,2.05,0,1.12,2.02,.16).rotation.z=.48;
    for(const side of [-1,1]){
      const sweep=is("su47")?-.44:is("rafale")?.53:.34;
      part(liner?ice:body,-.52,1.22,side*2.18,liner?1.36:1.9,.16,4.45).rotation.y=-side*sweep;
      part(body,-3.75,1.43,side*.93,.99,.12,2.1).rotation.y=-side*.35;
      part(liner?0xfebd33:steel,liner?.56:-1.65,1,side*(liner?1.85:.64),liner?.8:.55,liner?1.45:3.74,liner?.8:.55,cylinder).rotation.z=Math.PI/2;
      if(liner)for(let i=0;i<16;i++)part(ice,2.78-i*.36,1.56,.59*side,.16,.15,.08);
    }
  } else if(craft.motion==="boat") {
    const small=is("kayak")||is("rib")||is("runabout")||is("console"), military=is("uss")||is("arleigh");
    const cargo=is("container"), ferry=is("celebrity"), sail=is("dinghy")||is("catamaran")||is("iolla");
    const carrier=is("nimitz")||is("enterprise"), fishing=is("fishing")||is("trawler");
    const paint=is("red-")?0xc93226:is("kayak")||is("wood")?0xbb713b:military?steel:is("fishing-boat-glb")?0x187458:is("rib")?gold:hull;
    part(paint,0,.49,0,10,1.06,2.35,sphere);
    if(is("virginia")) {
      part(dark,0,.6,0,10,1.14,1.35,sphere);part(steel,.9,1.39,0,.78,.74,.45);
    } else {
      part(paint,-.7,.66,0,8.18,.69,1.94);
      part(military?steel:ice,-.24,1,0,9.36,.16,2.17,sphere);
      part(is("kayak")?gold:0x57c4df,-.47,.76,0,8.62,.08,2.02);
      if(is("kayak")){
        for(const x of is("tandem")?[-1.64,1.44]:[0])part(dark,x,1.11,0,2.24,.18,1.41,sphere);
      }else if(sail){
        part(steel,0,5,0,.09,8,.09);
        for(const side of [-1,1])for(let i=0;i<26;i++){
          const l=(1-i/27)*(side<0?3.81:3.2);
          part(side>0?ice:is("dinghy")?0x168ecd:tint,side*(l/2+.16),1.41+i*.28,0,l,.296,.095);
        }
        if(is("catamaran"))for(const z of [-1.41,1.41])part(ice,0,.36,z,10,.81,.6,sphere);
      }else if(cargo){
        for(let x=0;x<6;x++)for(let y=0;y<3;y++)for(let z=0;z<3;z++)
          part(accents[(x*2+y+z)%7],x*1.17-2.62,1.23+y*.42,z*.6-.6,1.13,.39,.56);
        part(ice,-3.98,1.94,0,.94,1.93,1.76);part(glass,-3.98,2.66,0,1,.23,1.83);
      }else if(carrier){
        part(steel,0,1.18,0,10,.21,3.05);part(ice,0,1.3,-.4,9.82,.023,.07);
        part(hull,-.86,1.7,1.04,1.64,.92,.62);part(steel,-.8,2.26,1.04,1.11,.28,.69);
      }else{
        const decks=small?1:ferry?5:military||fishing?2:3;
        for(let n=0;n<decks;n++){
          const l=small?1.23:ferry?8.48-n*.48:fishing?2.59-n*.48:6.15-n*1.34;
          const x=fishing?1.36:small?.26:-.38;
          part(military?steel:ice,x,1.22+n*.45,0,l,.47,1.78-.18*n);
          part(glass,x,1.31+n*.45,0,l+.04,.18,1.81-.18*n);
        }
        if(!small||is("console"))part(military?steel:ice,.08,1.06+decks*.46,0,small?2.21:2.81,.14,1.67);
        if(!small)part(ferry?0xef5844:steel,-1,1.57+decks*.44,0,ferry?.72:.11,1.36,.45);
        if(fishing)part(steel,-2.66,2,0,.12,2.46,.14).rotation.z=-.36;
      }
    }
  } else if("fleetGroup" in craft && craft.fleetGroup==="car") {
    part(is("supra")?0xff7232:0xe0e7e9,0,1.12,0,10,1.42,3.92,sphere);
    part(glass,-.42,1.85,0,6.34,1.71,3.27,sphere);
    part(dark,-4,1.76,0,.77,.21,3.85);
    if(!is("supra"))part(0x329bea,-.46,2.72,0,.52,.25,1.82);
    wheel(-3,1.67,.87);wheel(3,1.67,.87);
  } else {
    const bus=is("bus"),van=is("van"), lift=is("forklift"), dig=is("excavator"), long=is("semi"), tip=is("tatra");
    const color=bus?0x41acbf:van||long?ice:dig||lift?gold:tint;
    part(dark,0,.91,0,9.6,.55,2.42);
    part(color,3.47,2.07,0,2.72,2.57,2.52);
    part(glass,3.56,2.57,0,2.65,1.07,2.56);
    part(ice,4.82,1.44,0,.06,.26,2.32);
    part(dark,4.84,1.85,0,.06,.47,1.52);
    if(lift||dig){
      part(color,-1.14,1.65,0,5.8,1.32,2.74);
      if(lift){
        part(steel,4.96,2.62,0,.26,5.04,2.15);
        for(const z of [-.81,.81])part(steel,6.32,.3,z,3,.17,.21);
      }else{
        part(color,5.32,3.86,0,5.84,.7,.71).rotation.z=.93;
        part(color,8.28,4.13,0,4.59,.6,.74).rotation.z=-.91;
        part(dark,9.53,2.08,0,1.92,1.3,1.94);
      }
    }else{
      const top=tip?2.17:bus?2.63:long?3:2.34;
      part(is("garbage")?0x74ac62:long?ice:color,-1.38,1.14+top/2,0,6.79,top,2.58);
      for(let i=0;i<7;i++)part(bus?glass:steel,1.44-i*.94,1.34+top*.56,0,bus?.83:.054,bus?1.4:top*.8,2.6);
      part(ice,-1.27,1.34,0,6.85,.13,2.62);
    }
    wheel(-3.42,1.26,.7);wheel(3.14,1.26,.7);
    if(!bus&&!lift&&!van)wheel(-1.91,1.26,.7);
  }
  for (const geometry of [box, sphere, cylinder]) {
    if(!root.children.some(child => (child as Mesh).geometry===geometry))geometry.dispose();
  }
  root.rotation.y = -Math.PI/2;
  const model = new Group();
  model.add(root);
  const size = new Box3().setFromObject(model).getSize(new Vector3());
  const [width,height,length]=craft.dimensions;
  model.scale.set(width/size.x,height/size.y,length/size.z);
  return model;
}
