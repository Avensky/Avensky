// Illustrated silhouettes for directory art and preview-only releases. Deliberately
// independent of the private models, world meshes, handling and collision shapes.
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { BufferGeometry, DoubleSide, Float32BufferAttribute, Box3, BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, SphereGeometry, Vector3 } from "three";
import type { StagingTestVehicle } from "../../vehicles/stagingTestVehicles.ts";

const redLamp=0xbd272a, steel = 0x899bab, dark = 0x162331, glass = 0x234561, hull = 0x325774, ice = 0xe3f2fa, gold = 0xffac27;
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
  // Sweep an eight-sided profile along the body. A narrow bow, a stepped
  // windshield or a raised aft deck should remain visible at card size.
  type Section = [x:number, bottom:number, top:number, halfWidth:number];
  function shell(color:number, sections:Section[], keel=false) {
    const points:number[] = [], indices:number[] = [];
    for (const [x,low,high,w] of sections) {
      const bottom = keel ? w*.35 : w*.86, top = keel ? w*.96 : w*.78;
      const shoulder = low+(high-low)*.76, chine = low+(high-low)*.21;
      const base = points.length / 3;
      points.push(x,low,-bottom, x,low,bottom, x,chine,w*.86, x,shoulder,w,
        x,high,top, x,high,-top, x,shoulder,-w, x,chine,-w*.86);
      if (base) for (let j=0;j<8;j++) {
        const a=base+j,b=base+(j+1)%8;
        indices.push(a-8,a,b, a-8,b,b-8);
      }
    }
    const last=points.length/3-8;
    for (let i=1;i<7;i++) indices.push(0,i+1,i,last,last+i,last+i+1);
    const geo=new BufferGeometry();
    geo.setAttribute("position",new Float32BufferAttribute(points,3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return part(color,0,0,0,1,1,1,geo);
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
    const kayak=is("kayak"), wood=is("wood")||is("runabout")||is("fbx");
    const small=kayak||is("rib")||is("runabout")||is("console"), naval=is("uss")||is("arleigh");
    const cargo=is("container"), liner=is("celebrity"), sail=is("dinghy")||is("catamaran")||is("iolla");
    const carrier=is("nimitz")||is("enterprise"), fishing=is("fishing")||is("trawler");
    const red=0xc62f31, teak=0xa96834, foam=0xfaf4de;
    const paint=is("red-")?red:wood?teak:naval?0x5c7281:is("fishing-boat-glb")?0x08764f:is("rib")?gold:
      is("trawler")?0x184058:is("frickies")?0x793431:is("dinghy")?0x177bc6:0x103c56;
    const deck=kayak||wood?0xe4a963:naval?steel:foam;
    const hullShape: Section[] = [[-5,.24,.87,kayak?.08:.84],[-3.6,.06,.9,1.08],[-1,0,.91,1.15],
      [1.9,.05,.94,1.11],[3.7,.18,1.01,.76],[4.79,.61,1.12,.17],[5,.91,1.14,.025]];
    const deckShape=hullShape.map(([x,,top,w]):Section=>[x,top-.06,top+.055,w]);
    if(is("virginia")){
      part(dark,0,.6,0,10,1.14,1.35,sphere);
      part(steel,.9,1.39,0,.78,.74,.45);
    } else {
      shell(paint,hullShape,true);
      shell(deck,deckShape);
      if(kayak){
        for(const x of is("tandem")?[-1.64,1.44]:[0]){
          part(0x552815,x,1.04,0,2.5,.14,1.48,sphere);
          part(dark,x,1.12,0,2.12,.12,1.21,sphere);
          part(0x79482f,x-.67,1.24,0,.28,.36,1.02);
        }
        for(const x of [-3.2,3.2])for(const sign of [-1,1])part(dark,x,1.07,0,.054,.05,1.34).rotation.y=sign*.57;
      } else if(sail){
        part(steel,0,5,0,.081,8,.081,cylinder);
        for(const side of [-1,1]) {
          const width=side<0?3.82:3.28;
          const color=side>0?foam:is("dinghy")?0x0873c0:is("iolla")?0xba5033:0x38a2bd;
          // A cambered triangular sail with a contrasting band along its foot.
          for(const [a,b,cloth] of [[0,.08,foam],[.08,.11,paint],[.11,1,color]]) {
            const geo=new BufferGeometry();
            geo.setAttribute("position",new Float32BufferAttribute([a,b].flatMap(t=>[0,.5,1].flatMap(u=>
              [side*(.11+width*u*(1-t)),1.49+7.3*t+.16*u*(1-t),Math.sin(u*Math.PI)*.4*(1-t)])),3));
            geo.setIndex([0,1,3,1,4,3,1,2,4,2,5,4]);
            geo.computeVertexNormals();
            part(cloth,0,0,0,1,1,1,geo);
          }
        }
        part(glass,-.82,1.17,0,2.61,.39,1.51);
        part(ice,-.83,1.4,0,2.66,.14,1.55);
        if(is("catamaran"))for(const z of [-1.41,1.41])part(ice,0,.36,z,10,.81,.6,sphere);
      } else if(cargo) {
        for(let x=0;x<6;x++)for(let y=0;y<3;y++)for(let z=0;z<3;z++)
          part(accents[(x*2+y+z)%7],x*1.17-2.62,1.16+y*.42,z*.6-.6,1.13,.39,.56);
        part(ice,-3.98,1.94,0,.94,1.93,1.76);
        part(glass,-3.98,2.66,0,1,.23,1.83);
        part(red,-4.56,2.6,0,.27,1.1,.57);
      } else if(carrier){
        part(steel,0,1.09,0,10,.21,3.05);
        for(const z of [-1.2,-.5,.24])part(ice,0,1.21,z,9.82,.023,.055);
        part(hull,-.86,1.65,1.04,1.64,.92,.62);
        part(steel,-.8,2.23,1.04,1.11,.28,.69);
      } else if(small) {
        part(wood?teak:0xb3c1cb,-.85,1,0,6.9,.11,1.72);
        part(foam,-3.27,1.23,0,.78,.52,1.68);
        if(is("console")) {
          part(foam,.18,1.63,0,1.09,1.38,.85);
          for(const z of [-.52,.52])for(const x of [-.76,.62])part(steel,x,2.03,z,.08,2.03,.08);
          part(red,-.22,3.07,0,2.44,.13,1.68);
        } else {
          part(glass,1.35,1.46,0,.1,1,1.72).rotation.z=.48;
          for(const z of [-.41,.41])part(foam,-.59,1.33,z,.56,.76,.51);
        }
        if(!wood)part(dark,-5.1,.94,0,.7,1.52,.69);
      } else {
        const decks=liner?6:naval?is("zumwalt")?2:is("perry")?3:4:fishing?2:is("stepped")?4:is("flybridge")?2:3;
        const hullLength=liner?8.9:fishing?is("trawler")?4.1:3.05:naval?5.05:is("frickies")?7.54:6.86;
        for(let n=0;n<decks;n++){
          const l=hullLength*(1-n/(decks+.25)*.8);
          const x=fishing?1.55:liner?-.36:naval?.32:-.7+n*.12;
          const y=1.03+n*.52, w=1.02-n*.095;
          const stern=x-l/2, bow=x+l/2;
          shell(naval?steel:ice,[[stern,y-.12,y+.31,w*.96],[bow-.61,y-.12,y+.35,w],[bow,y-.12,y+.02,w*.91]]);
          part(glass,x-.12,y+.25,0,l-.29,.21,w*2+.02);
          part(naval?steel:ice,x-.25,y+.41,0,l+.08,.119,w*2+.05);
          const windows=Math.ceil(l/(liner?.28:.82));
          for(let i=1;i<windows;i++)part(naval?steel:ice,stern+i*l/windows,y+.24,0,.054,.25,w*2+.06);
        }
        for (let i=0;i<9;i++)part(ice,-3.5+i*.66,.69,0,.19,.07,2.24);
        const top=1.4+decks*.52;
        if(liner) {
          part(red,-2.17,top,0,.86,1.03,.72).rotation.z=.23;
          part(dark,-2.27,top+.5,0,.93,.2,.8);
          for (const [x, height] of [[-3, 2.44], [-1, .53], [2, 1.78]]) {
            part(steel,x,top-height*.5-.14,0,.13,height+.2,.13,cylinder);
            part(ice,x,top-.16,0,.42,.45,.5,sphere);
          }
        } else {
          part(steel,.06,top-.08,0,.08,1.5,.08,cylinder);
          if(!naval)part(ice,.06,top+.45,0,.42,.25,.28,sphere);
        }
        if(fishing){
          part(steel,-2.66,2,0,.12,2.46,.14).rotation.z=-.36;
          part(steel,-2.29,3.17,0,.14,.14,1.68);
          for(const z of [-.7,.7])part(wood?teak:gold,-3.06,1.24,z,1.64,.5,.53);
        }
      }
    }
  } else if("fleetGroup" in craft && craft.fleetGroup==="car") {
    shell(is("supra")?redLamp:ice,[[-5,.6,1.69,1.67],[-3.65,.36,1.93,2],[-1,.38,1.68,1.96],[3.37,.37,1.65,2],[4.91,.49,1.31,1.79]]);
    shell(0x133248,[[-3.6,1.61,1.92,1.63],[-1.67,1.68,2.74,1.7],[.59,1.67,2.68,1.71],[2.55,1.62,1.73,1.66]]);
    part(dark,-1.42,2.03,0,2.74,1.32,3.34);
    part(dark,4.92,.94,0,.13,.56,2.69);
    part(dark,-4.33,2.06,0,.55,.1,3.94);
    for(const z of [-1.46,1.46]){
      part(ice,4.88,1.23,z,.15,.23,.58);
      part(redLamp,-4.97,1.39,z,.085,.24,.54);
      part(dark,-4.38,1.84,z,.14,.43,.12);
      part(dark,-.4,2.27,z,.11,1.02,.17);
    }
    part(0x329bea,-.46,2.82,.41,.52,.25,.82);
    part(redLamp,-.46,2.82,-.41,.52,.25,.82);
    wheel(-3,1.79,.87);wheel(3.05,1.79,.87);
  } else if (is("ambulance")) {
    // Original, dimensionally fitted directory illustration; no private model
    // geometry or textures. The authenticated garage uses the actual GLB.
    part(dark,0,.9,0,9.7,.48,2.72);
    shell(ice,[[.65,.92,2.85,1.24],[2.7,.92,2.85,1.25],[3.55,.92,1.94,1.25],[4.92,.92,1.91,1.2]]);
    part(glass,3.08,2.38,0,.12,.75,2.3).rotation.z=.58;
    part(ice,-2.05,2.19,0,5.48,2.72,2.96);
    part(redLamp,-2.05,1.63,0,5.5,.24,3.0);
    part(steel,-4.86,.93,0,.22,.22,2.95);
    part(steel,4.96,.99,0,.18,.28,2.48);
    for (const side of [-1,1]) {
      part(glass,1.93,2.38,side*1.25,1.2,.63,.06);
      part(glass,-.72,2.62,side*1.5,.95,.46,.06);
      part(dark,-4.88,2.18,side*.73,.06,1.55,1.32);
      part(ice,4.94,1.53,side*.86,.08,.26,.5);
      part(redLamp,-4.85,3.25,side*1.17,.08,.24,.42);
      part(redLamp,.73,3.37,side*1.02,.12,.23,.6);
    }
    wheel(-3.05,1.37,.72);wheel(3.13,1.25,.72);
  } else {
    const bus=is("bus"),van=is("van"), lift=is("forklift"), dig=is("excavator"), long=is("semi"), tip=is("tatra");
    const refuse=is("garbage"), service=lift||dig, tractor=long||is("01");
    const color=bus?0x12879b:van||long?ice:service?gold:tip?0xb9421f:refuse?0xc5ddcb:is("01")?0x2561a0:is("02")?0xbb3433:is("03")?0x276454:0xdf711d;
    const cab=tractor?3.76:3.48, height=van?2.96:tractor?3.53:3.28;
    part(dark,0,.93,0,9.6,.55,2.42);
    if(service){
      part(color,-1.06,1.41,0,7.72,1.26,2.76);
      const x=lift?.56:1.19;
      part(glass,x,2.86,0,2.77,2.39,2.03);
      for(const dx of [-1.38,1.38])for(const z of [-1,1])part(dark,x+dx,2.96,z,.16,2.57,.14);
      part(color,x,4.25,0,3.02,.19,2.29);
      part(dark,-3.22,2.3,0,1.44,.56,2.61);
      if(lift){
        for(const z of [-.91,.91]){
          part(steel,3.46,2.68,z,.23,5.06,.19);
          part(dark,3.73,1.82,z,.22,3.48,.2);
          part(dark,5.72,.19,z,4.28,.16,.27);
        }
        for(const y of [1,3.18,5.1])part(dark,3.48,y,0,.18,.17,2);
        wheel(-3.57,1.26,.77);wheel(2.16,1.28,1);
      }else{
        for(const z of [-1.14,1.14]){
          part(dark,-.28,.74,z,8.25,1.46,.77);
          for(let i=0;i<6;i++)part(steel,-3.74+i*1.39,.69,z,1.12,.84,1.12,cylinder).rotation.x=Math.PI/2;
        }
        part(color,4.7,4.83,0,6.54,.86,.72).rotation.z=.94;
        part(color,8.06,4.76,0,5.36,.63,.8).rotation.z=-1.05;
        part(dark,9.49,2.08,0,1.96,1.36,2.33);
        part(steel,5.23,4.2,.44,.25,5.46,.2).rotation.z=-.55;
      }
    }else{
      const back=tractor?2.72:2.04;
      shell(color,[[back,1,height,1.26],[4.1,1,height,1.27],[4.79,1,van?1.94:height-.1,1.25],[4.91,1,1.63,1.17]]);
      part(glass,cab,height-.84,0,tractor?1.38:1.97,1.02,2.55);
      part(glass,van?4.48:4.79,height-.91,0,.11,1.07,2.33).rotation.z=van?.59:.055;
      part(steel,4.86,1.09,0,.19,.21,2.52);
      part(dark,4.91,1.57,0,.093,.65,1.37);
      for(let i=0;i<4;i++)part(steel,4.973,1.37+.13*i,0,.06,.033,1.24);
      for(const z of [-1,1]){
        part(ice,4.9,1.32,z,.1,.21,.4);
        part(dark,4.25,height-.63,z*1.44,.23,.41,.16);
        part(dark,3.96,height-.7,z*1.37,.53,.08,.21);
        part(steel,2.93,height-1.52,z*1.27,.29,.06,.07);
        part(redLamp,-4.86,1.18,z,.12,.22,.36);
      }
      const top=tip?2.43:bus||van?height:tractor?3.95:refuse?3.57:is("02")?3.05:3.64;
      const paint=refuse?0x477a38:tip?0xd68133:tractor||is("02")?ice:color;
      const end=tractor?2.42:2.08, width=end+4.83;
      part(paint,end-width/2,1.14+(top-1.14)/2,0,width,top-1.14,2.58);
      part(steel,end-width/2,1.17,0,width,.12,2.62);
      if(bus||van){
        const panes=bus?7:3;
        for(let i=0;i<panes;i++)part(glass,1.44-i*.94,top-.84,0,.84,.98,2.61);
        part(bus?gold:0x477bb7,-.29,1.62,0,8.91,.16,2.62);
        if(bus)part(ice,-.41,top+.14,0,2.76,.28,2.28);
      }else{
        for(let i=0;i<(tractor?15:6);i++)
          part(tip?gold:steel,end-.06-i*(width-.14)/(tractor?14:5),1.14+(top-1.14)/2,0,.048,top-1.14,2.62);
        if(tractor||is("02"))part(color,-1.16,1.9,0,width-.14,.35,2.66);
        if(tip)part(dark,-1.36,top,0,width-.23,.08,2.33);
        if(refuse)part(paint,-4.98,1.79,0,.9,1.68,2.41).rotation.z=.4;
      }
      wheel(-3.42,1.26,.7);wheel(3.14,1.26,.7);
      if(!bus&&!van&&!is("medium"))wheel(-1.91,1.26,.7);
      if(tractor)wheel(1.43,1.26,.65);
    }
  }
  // Bake the fixed positions and paint into a single indexed mesh. The hologram
  // swaps its material once, regardless of the number of windows or wheels.
  const shapes=root.children.map(child=>{
    const mesh=child as Mesh<BufferGeometry,MeshStandardMaterial>;
    mesh.updateMatrix();
    const geo=mesh.geometry.clone().applyMatrix4(mesh.matrix);
    geo.deleteAttribute("uv");
    const count=geo.getAttribute("position").count;
    const colors=new Float32BufferAttribute(new Float32Array(count*3),3);
    const {r,g,b}=mesh.material.color;
    for(let i=0;i<count;i++)colors.setXYZ(i,r,g,b);
    geo.setAttribute("color",colors);
    return geo;
  });
  const merged=mergeGeometries(shapes);
  const originals=new Set([box,sphere,cylinder,...root.children.map(child=>(child as Mesh).geometry)]);
  for(const geo of [...originals,...shapes])geo.dispose();
  for(const mat of mats.values())mat.dispose();
  root.clear();
  root.add(new Mesh(merged,new MeshStandardMaterial({vertexColors:true,side:DoubleSide,metalness:.18,roughness:.46})));
  root.rotation.y = -Math.PI/2;
  const model = new Group();
  model.add(root);
  const size = new Box3().setFromObject(model).getSize(new Vector3());
  const [width,height,length]=craft.dimensions;
  model.scale.set(width/size.x,height/size.y,length/size.z);
  return model;
}
