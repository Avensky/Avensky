import { practiceMirror } from "./practice-mirror.mjs";
import { brushProp, rinseWater } from "./motion.mjs";
import { Group, SphereGeometry, Matrix4, Vector3, CylinderGeometry, Mesh, MeshStandardMaterial } from "three";
import { basinStation, basinTakes, basinPose, brushLength, brushDock, brushFrame, rimHeight, towelTop, spout } from "./basin-motion.mjs";

export function basinRoom(room,box) {
  const group=new Group(), tap=new Group(), towel=new Group();
  room.add(group);
  group.add(tap,towel);
  const stone=0xede6d8, oak=0x825339, linen=0x5d9997;
  function slab(x,y,z,w,h,d,c,parent=group){
    box([w,h,d],[-x,y,z],c,parent);
  }
  function rod(parent,x,y,z,r,h,c,metalness=.65){
    const m=new Mesh(new CylinderGeometry(r,r,h,32),new MeshStandardMaterial({color:c,metalness,roughness:.32}));
    m.position.set(-x,y,z);
    parent.add(m);
    return m;
  }
  const h=rimHeight;
  slab(.53,.412,0,.47,.68,.88,oak);
  for(const z of [-.212,.212]){
    slab(.285,.414,z,.026,.637,.415,0xab7854);
    slab(.263,.64,z,.021,.018,.193,0xd6b773);
  }
  slab(.528,h-.109,0,.54,.064,.94,stone);
  for(const z of [-.393,.393])slab(.528,h-.04,z,.54,.08,.154,stone);
  slab(.29,h-.04,0,.064,.08,.632,stone);
  slab(.702,h-.04,0,.192,.08,.632,stone);
  rod(group,.472,h-.076,0,.037,.003,0x445558);
  rod(tap,.69,1.053,0,.019,.395,0xdcb980);
  rod(tap,(spout+.69)/2,1.238,0,.016,.69-spout,0xdcb980).rotation.z=Math.PI/2;
  rod(tap,spout,1.215,0,.016,.055,0xcaa26b);
  const water=rod(tap,spout,1,0,.009,1,0x8bd8e6,0);
  water.material.transparent=true;
  water.material.opacity=.68;
  const pool=new Mesh(new SphereGeometry(1,20,12),water.material);
  const drain=rod(tap,0,0,0,.004,1,0x8bd8e6,0);
  drain.material.transparent=true;
  drain.material.opacity=.58;
  tap.add(pool);
  // Stagger the drops on each side. Sample from the take clock so a
  // paused or rewound splash stays in sync with the hands.
  const drops=Array.from({length:8},(_,i)=>{
    const mesh=new Mesh(pool.geometry,water.material);
    mesh.scale.set(.004,.009,.004);
    tap.add(mesh);
    return mesh;
  });
  function splash(t,role){
    drops.forEach((mesh,i)=>{
      const drip=i>=4, side=i%2?1:-1;
      const dt=t-(drip?6.02:3.3)-.036*(i%4);
      const y=(drip?.994:role?1.37:1.467)-4.905*dt*dt;
      mesh.visible=dt>=0 && y>h-.074;
      if(!mesh.visible)return;
      const x=drip?.391:(role?.309:.351)+dt*.19;
      mesh.position.set(-x,y,side*((drip?.14:.079)+.006*(i%4)+dt*.12));
    });
  }
  slab(.48,h+.012,0,.442,.024,.7,stone,towel);
  slab(.469,towelTop-.0475,0,.397,.095,.552,linen,towel);
  for(const z of [-.232,-.22,.22,.232])slab(.469,towelTop,z,.397,.002,.006,stone,towel);
  const kit=new Group(), brush=new Group();
  group.add(kit);
  kit.add(brush);
  const [dx,dy,dz]=brushFrame(brushDock).center;
  const stand=rod(kit,dx,(h+dy-.082)/2,-dz,.043,dy-.082-h,linen,0);
  const socket=rod(kit,dx,dy-.081,-dz,.013,.003,0x294f4d,0);
  const handle=rod(brush,0,-.012,0,.011,.16,0x15877e,0);
  rod(brush,0,.09,0,.005,.066,stone,0);
  slab(0,brushLength,0,.009,.032,.013,stone,brush);
  for(let row=-2;row<=2;row++){
    slab(-.009,brushLength+row*.005,0,.012,.004,.011,row%2?0xa0e6db:0xf9faf3,brush);
  }
  const local=([x,y,z])=>new Vector3(-x,y,-z);
  const station=basinStation();
  const mirror=practiceMirror(group,box);
  function draw(id,t,hero){
    mirror.hide();
    for(const mesh of drops)mesh.visible=false;
    pool.visible=water.visible=drain.visible=false;
    group.visible=!!basinTakes[id];
    if(!group.visible)return;
    group.rotation.y=hero==="Dorian"?Math.PI:0;
    tap.visible=id!=="dry";
    kit.visible=id==="brush";
    if(kit.visible){
      const {center,shaft,bristles}=brushProp(t,hero==="Dorian"?0:1);
      const x=local(bristles),y=local(shaft);
      brush.position.copy(local(center));
      brush.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(x,y,x.clone().cross(y)));
    }
    towel.visible=id==="dry";
    const p=basinPose(id,t,hero==="Dorian"?0:1);
    const {flow}=p;
    if(id==="facewash")splash(p.t,p.role);
    pool.visible=p.pool>0;
    drain.visible=p.leading>p.trailing;
    if(id==="rinse" || id==="facewash"){
      const {center,lip,leading,trailing}=rinseWater(p);
      pool.position.copy(local(center));
      pool.scale.set(.036*p.pool,.012*p.pool,.046*p.pool);
      // Keep the release between the front lip and the nozzle.
      const fall=lip[1]-h+.074;
      drain.scale.y=fall*(leading-trailing);
      drain.position.set(-lip[0],lip[1]-fall*(leading+trailing)/2,0);
    }
    water.visible=flow>0;
    water.scale.y=(id==="rinse" || id==="facewash" ? .13 : .4)*flow;
    water.position.y=1.19-water.scale.y/2;
  }
  function reserve(id,hero) {
    const parts=new Set();
    if(mirror.available())parts.add("mirror");
    if(group.parent===room)parts.add("basin");
    if(tap.parent===group && water.parent===tap)parts.add("tap");
    if(towel.parent===group)parts.add("towel");
    if(kit.parent===group && brush.parent===kit && handle.parent===brush &&
       stand.parent===kit && socket.parent===kit)parts.add("brush");
    return station.reserve(id,hero,parts);
  }
  return {draw,reserve,reflect:mirror.reflect};
}
