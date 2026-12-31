import {
  BoxGeometry, BufferGeometry, Color, CylinderGeometry, DataTexture, Float32BufferAttribute,
  LinearFilter, LinearMipmapLinearFilter, Object3D, RepeatWrapping, Vector3,
} from "three";

// Build in hinge space, +X toward mid-channel. Bake repeated steel sections
// into single indexed draws so no React objects or world matrices are needed
// per rivet, stringer or truss member.
export function basculeGeometry(detail=true,lanes:2|4=4) {
  const box=new BoxGeometry(), drum=new CylinderGeometry(.5,.5,1,detail?16:8);
  const frame=new Object3D(), p=new Vector3(), tint=new Color();
  const xyz:number[]=[], normals:number[]=[], colors:number[]=[], indices:number[]=[];
  function part(color:string,x:number,y:number,z:number,w:number,h:number,d:number,
    roll=0,yaw=0,pitch=0,shape:BufferGeometry=box) {
    frame.position.set(x,y,z);
    frame.rotation.set(pitch,yaw,roll);
    frame.scale.set(w,h,d);
    frame.updateMatrix();
    tint.set(color);
    const start=xyz.length/3, {position,normal}=shape.attributes;
    for(let i=0;i<position.count;i++){
      p.fromBufferAttribute(position,i).applyMatrix4(frame.matrix);
      xyz.push(p.x,p.y,p.z);
      // Unit boxes have axial normals and every drum has a circular section.
      p.fromBufferAttribute(normal,i).applyQuaternion(frame.quaternion);
      normals.push(p.x,p.y,p.z);
      colors.push(tint.r,tint.g,tint.b);
    }
    const index=shape.index!;
    for(let i=0;i<index.count;i++)indices.push(start+index.getX(i));
  }
  function pack(){
    const geometry=new BufferGeometry();
    geometry.setAttribute("position",new Float32BufferAttribute(xyz,3));
    geometry.setAttribute("normal",new Float32BufferAttribute(normals,3));
    geometry.setAttribute("color",new Float32BufferAttribute(colors,3));
    geometry.setIndex(indices);
    xyz.length=normals.length=colors.length=indices.length=0;
    return geometry;
  }
  function beam(color:string,x:number,y:number,u:number,v:number,z:number,h:number,w:number){
    part(color,(x+u)/2,(y+v)/2,z,Math.hypot(u-x,v-y),h,w,Math.atan2(v-y,u-x));
  }
  const enamel="#236679",steel="#344e55",cap="#5b959e",iron="#243439",silver="#aebabb";
  const concrete="#a1a198", ochre="#eea72d", white="#f2ede0", black="#151f24";
  // The underside never hangs below the physical 0.6 m leaf. The outer
  // chords and their heel weights stay clear of the painted carriageway.
  for(let i=0;i<=8;i++){
    const x=.15+i*3.96;
    part(steel,x,-.36,0,.18,.39,19.96);
    if(detail)part(cap,x,-.56,0,.33,.07,19.96);
  }
  for(const z of [-9.65,-6,-2,2,6,9.65]){
    part(iron,16,-.35,z,31.98,.38,.18);
    if(detail)part(enamel,16,-.53,z,31.98,.07,.33);
  }
  // Continue the approach lane widths over the expansion joints.
  for(const x of [.11,31.89]){
    part(iron,x,.008,0,.20,.016,16.3);
    if(detail)part(silver,x,.019,0,.053,.008,16.3);
  }
  for(const s of [-1,1]){
    const z=s*9.13;
    part(ochre,16,.006,.12*s,31.55,.012,.12);
    part(white,16,.006,(lanes===2?4.3:7.8)*s,31.55,.012,.12);
    if(lanes===4){
      for(let i=0;i<4;i++)part(white,4+8*i,.006,3.97*s,3.28,.012,.135);
    }else{
      // Hatched shoulder where the two-lane road enters the wider span.
      for(let i=0;i<8;i++)part(white,2+4*i,.006,6.24*s,4.26,.012,.17,0,s*.76);
    }
    part(concrete,16,.068,9.05*s,31.98,.136,1.86);
    part(steel,16,.255,z,31.95,.47,.46);
    part(cap,16,.51,z,31.95,.058,.58);
    part(enamel,16,.88,8.39*s,31.94,.13,.14);
    for(let i=0;i<16;i++){
      const x=1+2*i;
      part(steel,x,.52,8.39*s,.093,.8,.094);
      if(detail){
        part(white,x,.886,8.30*s,.19,.079,.04);
        part(i%2?ochre:iron,x,.079,8.108*s,1.99,.11,.052);
      }
    }
    // The deep heel tapers to the centre lock. Each diagonal terminates at
    // a panel joint, and all of these parts rotate with the deck.
    const top=(x:number)=>4.07-x*.088;
    for(let i=0;i<8;i++){
      const x=.25+i*3.92, u=x+3.92;
      beam(enamel,x,top(x),u,top(u),z,.32,.35);
      beam(cap,x,top(x)+.18,u,top(u)+.18,z,.05,.43);
      beam(enamel,x,.42,x,top(x),z,.185,.26);
      beam(enamel,x,i%2?.4:top(x),u,i%2?top(u):.4,z,.19,.21);
      for(const y of [.43,top(x)]){
        part(steel,x,y,z,.51,.45,.39);
        if(detail)for(const dy of [-.12,.12])for(const dx of [-.143,.143])
          part(silver,x+dx,y+dy,z,.058,.058,.442);
      }
    }
    part(enamel,31.61,.87,z,.19,1.15,.34);
    beam(enamel,-4.5,2.97,.25,top(.25),z,.42,.47);
    beam(steel,-4.5,1.66,0,0,z,.34,.36);
    part(steel,-3.7,2.16,z,2.32,2.23,.81);
    for(let i=0;i<4;i++)part(i===3?ochre:concrete,-3.7,1.44+.46*i,z,2.38,.435,.87);
    for(const [r,w,color] of [[1.62,1.10,iron],[1.38,1.23,cap],[.88,1.33,enamel],[.46,1.45,silver]] as const)
      part(color,0,0,z,r,w,r,0,0,Math.PI/2,drum);
    if(detail)for(let i=0;i<12;i++){
      const a=i*Math.PI/6;
      part(iron,.57*Math.cos(a),.57*Math.sin(a),z,.078,.078,1.27);
    }
  }
  const span=pack();

  // These abutments, fenders and approach lights stay on the bank. Keep
  // the switch stand at local (-1, 0, ±10) accessible from either side.
  for(const s of [-1,1]){
    const z=11.67*s;
    part(concrete,-1.62,-5.16,z,3.28,10.33,2.29);
    part("#596962",-1.6,-8.32,z,3.35,2.75,2.34);
    part("#c7c6bc",-1.6,.14,z,3.48,.37,2.56);
    part(steel,-1.48,.94,z,2.72,1.26,1.79);
    part(cap,-1.48,1.62,z,2.84,.12,1.91);
    if(detail){
      for(let j=0;j<6;j++)part(iron,-1.48,.66+j*.124,10.756*s,1.62,.046,.028);
      for(const offset of [-.66,.66])part(iron,.112,-5.63,z+offset,.23,7.44,.32);
      for(let i=0;i<6;i++)part(i%2?ochre:black,.145,-.58-i*.23,z,.13,.226,2.28);
    }
    // Recess in the approach for the heel's downward swing.
    part(black,-3.12,.037,9.13*s,5.8,.064,1.21);
    for(const offset of [-.65,.65])part(steel,-3.12,.084,9.13*s+offset,5.8,.093,.1);
    const edge=8.62*s;
    part(iron,-6.76,.29,edge,.41,.58,.41);
    part(silver,-6.76,2.09,edge,.154,3.42,.154);
    part(ochre,-6.76,3.79,edge,.35,1.48,.82);
    part(black,-6.953,3.79,edge,.12,1.33,.68);
    for(const y of [3.49,4.09]){
      part("#354247",-7.023,y,edge,.47,.06,.47,Math.PI/2,0,0,drum);
      part(iron,-7.144,y+.234,edge,.31,.054,.46);
    }
  }
  const bank=pack();
  // One pair of lit lenses shares a material. Shift between the two sockets
  // without altering the fixed head or the bridge's physical pose.
  for(const s of [-1,1])part(white,-7.075,0,8.62*s,.375,.06,.375,Math.PI/2,0,0,drum);
  const lenses=pack();
  const surface=new BoxGeometry(32,.18,20).translate(16,-.09,0);
  const uv=surface.attributes.uv;
  for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*8,uv.getY(i)*5);
  box.dispose();
  drum.dispose();
  return {span,bank,lenses,surface};
}

export function deckGrain(){
  const size=256,pixels=new Uint8Array(size*size*4);
  let seed=211;
  for(let i=0;i<pixels.length;i+=4){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    pixels[i]=pixels[i+1]=pixels[i+2]=128+(seed>>>25);
    pixels[i+3]=255;
  }
  const map=new DataTexture(pixels,size,size);
  map.wrapS=map.wrapT=RepeatWrapping;
  map.magFilter=LinearFilter;
  map.minFilter=LinearMipmapLinearFilter;
  map.generateMipmaps=true;
  map.needsUpdate=true;
  return map;
}
