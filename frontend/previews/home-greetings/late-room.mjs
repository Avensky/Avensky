import { Box3, Float32BufferAttribute, Color, CylinderGeometry, DoubleSide, Group, Mesh, MeshStandardMaterial, PlaneGeometry, SphereGeometry, Vector3 } from "three";
import { createSofaProps } from "./sofa-props.mjs";
import { sofaDepth } from "./sofa-motion.mjs";
import { bedTrack, chairTrack, seatZ, tableEnd } from "./late-motion.mjs";

const { PI, sin, cos, exp, abs }=Math;
function item(parent,geo,color,x,y,z) {
  const m=new Mesh(geo,new MeshStandardMaterial({color,roughness:.69}));
  m.position.set(x,y,z);
  m.receiveShadow=m.castShadow=true;
  parent.add(m);
  return m;
}
function disc(g,r,h,color,x,y,z) {
  return item(g,new CylinderGeometry(r,r,h,48),color,x,y,z);
}

function setTable(root,n,box) {
  const group=new Group(), end=tableEnd(n), chairs=[];
  root.add(group);
  const timber=0x965837, steel=0x242c2c;
  const add=(g,s,p,c)=>box(s,p,c,g);
  for(const [h,y,w,c] of [[.041,.767,.431,steel],[.013,.74,.411,0xb78454]]) {
    if(n===2) disc(group,w,h,c,0,y,0);
    else {
      add(group,[2*w,h,2*end+.66],[0,y,0],c);
      for(const z of [-end-.33,end+.33]) disc(group,w,h*.995,c,0,y-.0004,z);
    }
  }
  for(const z of n===2?[0]:[-end,end]) {
    disc(group,.071,.712,steel,0,.381,z);
    disc(group,.246,.034,steel,0,.017,z);
    disc(group,.102,.04,0xad7b4a,0,.072,z);
  }
  for(let i=0;i<n;i++){
    const sign=i%2?1:-1, z=seatZ(n,Math.floor(i/2));
    const g=new Group();
    g.position.set(sign*.958,0,z);
    g.rotation.y=sign===1?0:PI;
    group.add(g);
    chairs.push(g);
    add(g,[.456,.08,.488],[0,.415,0],0x295553);
    add(g,[.443,.034,.469],[0,.36,0],timber);
    for(const dx of [-.168,.191])for(const dz of [-.205,.205])
      add(g,[.038,dx>0?.945:.359,.033],[dx,dx>0?.4725:.1795,dz],timber);
    add(g,[.047,.059,.483],[.193,.927,0],timber);
    add(g,[.036,.178,.406],[.185,.745,0],0x27514d);
    const x=.271*sign;
    disc(group,.122,.012,0xb68b55,x,.794,z);
    disc(group,.114,.016,0xf6e9cd,x,.803,z);
    disc(group,.094,.004,0xddccaf,x,.812,z);
    add(group,[.105,.009,.049],[x,.819,z],0x5d968a);
  }
  disc(group,.057,.103,0x9d5336,0,.841,0);
  for(let i=0;i<9;i++) {
    const v=item(group,new SphereGeometry(1,12,8),i%2?0x879453:0x567451,.036*sin(i*2.4),.923,.036*cos(i*2.4));
    v.scale.set(.022,.064,.018);
    v.rotation.z=.8*sin(i*2.4);
    v.rotation.x=-.8*cos(i*2.4);
  }
  return {group, chairs};
}

// The sheet follows the two contacts, then drops over the knees and
// feet. Sample in bed coordinates so seeking never depends on frame rate.
function bedding(parent,role) {
  const geo=new PlaneGeometry(1,1,40,56);
  const m=item(parent,geo,role?0x567f79:0x456b6a,0,0,0);
  m.material.side=DoubleSide;
  m.material.vertexColors=true;
  const threads=[];
  for(let j=0;j<geo.attributes.uv.count;j++){
    const v=geo.attributes.uv.getY(j);
    threads.push(...(v<.054 ? [1.7,1.57,1.46] : v<.073||v>.963 ? [.49,.65,.62] : [1.1,1.15,1.18]));
  }
  geo.setAttribute("color",new Float32BufferAttribute(threads,3));
  m.frustumCulled=false;
  const {position,uv}=geo.attributes;
  return p=>{
    const k=p.cover, c=p.side*(role?.467:-.467);
    const edge=role?.277-.69*k+.635*(1-p.clutch)*(1-k):-.464;
    for(let j=0;j<position.count;j++) {
      const u=2*uv.getX(j)-1, v=uv.getY(j);
      const a=abs(u), x=c+.465*u;
      const z=edge+(1.16-edge)*v+.015*sin(8*u)*(1-v);
      const fall=Math.max(0,(a-.52)/.48);
      const tucked=1-Math.min(1,Math.max(0,(z-.04)/.7));
      const toes=.201*exp(-(((z-(role?.75:.812))*6.96)**2));
      const shape=(.18+.155*tucked+toes)*(1-.94*fall);
      const endDrop=.158*Math.max(0,(z-.98)/.18);
      const folds=.012*sin(19*u+3*v)+.006*sin(37*u+8*v)+.007*cos(v*24);
      const height=.58+shape+folds-endDrop+.015*sin(p.t*2.09+role)*tucked;
      const grab=.824+.094*sin(PI*k)+.051*k-.06*Math.max(0,a-.5);
      const top=height+(grab-height)*p.clutch*exp(-v*13);
      const folded=.644+.008*cos(v*22)+.012*cos(u*11)-.014*a-.145*Math.max(0,(z-1.054)/.106);
      const y=role?folded+(top-folded)*Math.max(k,p.clutch):top;
      position.setXYZ(j,x,y,z);
    }
    position.needsUpdate=true;
    geo.computeVertexNormals();
  };
}

export function lateRoom(room,box) {
  const dining=new Group(), bed=new Group(), table=new Map();
  room.add(dining,bed);
  const laundry=[bedding(bed,0),bedding(bed,1)];
  const shades=[];
  const holder=new Group();
  bed.add(holder);
  const display=createSofaProps(holder);
  for(const sign of [1,-1]){
    const x=1.207*sign;
    box([.422,.12,.442],[x,.728,-.683],0x875132,bed);
    box([.374,.08,.03],[x,.722,-.455],0xbb8252,bed);
    box([.077,.014,.018],[x,.737,-.435],0x39372c,bed);
    for(const dx of [-.17,.17]) for(const dz of [-.176,.176])
      box([.032,.68,.032],[x+dx,.34,-.683+dz],0x513025,bed);
    disc(bed,.077,.025,0x8c6847,x,.803,-.81);
    disc(bed,.016,.251,0xbc9459,x,.93,-.81);
    const shade=item(bed,new CylinderGeometry(.077,.123,.155,32),0xffdfad,x,1.064,-.81);
    shade.material.emissive=new Color(0x634424);
    shades.push(shade.material);
  }
  let installed;
  function install(model) {
    if (installed) return;
    installed=model;
    model.traverse(m=>{
      if(!m.isMesh)return;
      const name=m.material.name.trim().toLowerCase();
      m.castShadow=m.receiveShadow=true;
      if(["blanket","shawl","pillow_pattern","cylinder pillow"].includes(name))m.visible=false;
      if(name==="pillow bed"){
        const b=new Box3().setFromObject(m,true);
        m.scale.y*=.39;
        m.position.y+=b.min.y*.61;
        m.position.z+=.037;
      }
    });
    bed.add(model);
  }
  function draw(id,t,take,dim) {
    dining.visible=id==="supper";
    bed.visible=id==="bedside"||id==="sleep";
    if(dining.visible) {
      if(!table.has(take.places))table.set(take.places,setTable(dining,take.places,box));
      for(const [n,scene] of table) {
        scene.group.visible=n===take.places;
        if(!scene.group.visible)continue;
        for(let i=1;i<n;i+=2)scene.chairs[i].position.x=i===take.slot?chairTrack(t).chair:.958;
      }
    }
    if(bed.visible) {
      for(const material of shades) material.emissiveIntensity=1-dim;
      const p=bedTrack(id,t,1,take.side);
      laundry[0](bedTrack(id,t,0,take.side));
      laundry[1](p);
      const side=take.side;
      holder.rotation.y=side*PI/2;
      holder.position.set(side*(.814-sofaDepth),0,-.173);
      const s=p.phone?.phone||bedTrack("bedside",11,1,side).phone.phone;
      holder.traverse(m=>{
        if(m.material?.isMeshBasicMaterial)m.material.color.setScalar(id==="sleep"?.01:Math.min(1,Math.max(.01,10.83-t)));
      });
      display({...s,center:[-side*s.center[0],s.center[1],s.center[2]],yaw:-side*s.yaw});
    }
  }
  return {install,draw};
}

export function lateCamera(id,t,take,view) {
  const full=view===4||view===3, detail=view===1;
  if(id==="supper"){
    const end=tableEnd(take.places), p=chairTrack(t);
    if(detail)return [p.gap-.21,.978,take.entry*(end-p.offset-.205),.426,.635];
    return [.12,.836,.11*take.entry,full?1.28+end*.72:1.11+end*.481,1.92+.45*end];
  }
  const p=bedTrack(id,t,1,take.side);
  if(detail)return [take.side*(p.phone?1.16:p.x),.907,p.phone?-.39:p.z+.33-.62*p.cover,.447,.67];
  return [take.side*.18,.842,-.112,full?1.72:id==="sleep"?1.218:1.19,1.84];
}
