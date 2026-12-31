import { clothSize, spill, wipeCup, wipeState } from "./wipe-motion.mjs";
import { BoxGeometry, SphereGeometry, CylinderGeometry, DoubleSide, Group, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { guestFill, tableTakes, guestSeat, refillTake, refillState, cupSeat, pourState, reservePour, spoutTip, stirSeat, stirState } from "./pour-motion.mjs";

export function pourRoom(room, cafeTable) {
  const setting=new Group(), jug=new Group(), cup=new Group(), table=new Group();
  setting.visible=false;
  room.add(setting);
  setting.add(table,jug,cup);
  cafeTable(table,true,.79);
  const brass=0xd5aa67, porcelain=0xf5e5c8, jade=0x26706b, tea=0x9c4620;
  function piece(parent,top,bottom,h,y,color,open=false) {
    const geometry=new CylinderGeometry(top,bottom,h,48,1,open);
    const material=new MeshStandardMaterial({color,roughness:.32,side:DoubleSide});
    const mesh=new Mesh(geometry,material);
    mesh.position.y=y;
    mesh.castShadow=mesh.receiveShadow=true;
    parent.add(mesh);
    return mesh;
  }
  cup.position.set(...cupSeat);
  const coasters=[cupSeat,stirSeat].map(([x,,z])=>{
    const coaster=piece(table,.063,.062,.007,.7935,0x78492f);
    coaster.position.set(x,.7935,z);
    return coaster;
  });
  const wall=piece(cup,.042,.036,.09,.045,porcelain,true);
  piece(cup,.036,.036,.005,.0025,porcelain);
  piece(cup,.042,.042,.002,.091,brass,true);
  const drink=piece(cup,.041,.036,.08,.045,tea);
  const vessel=piece(jug,.042,.037,.092,0,jade);
  piece(jug,.031,.03,.012,-.052,brass);
  piece(jug,.032,.033,.014,.053,brass);
  piece(jug,.013,.019,.01,.065,jade);
  const root=new Vector3(-.026,.06,0), tip=new Vector3(...spoutTip);
  const neck=piece(jug,.006,.01,root.distanceTo(tip),0,brass);
  neck.position.copy(root).lerp(tip,.5);
  neck.quaternion.setFromUnitVectors(new Vector3(0,1,0),tip.clone().sub(root).normalize());
  const flow=piece(setting,1,1,1,0,tea);
  flow.castShadow=false;
  const spoon=new Group(), sugar=new Group();
  setting.add(spoon,sugar);
  const handle=piece(spoon,.0068,.0068,.11,0,jade);
  const stem=piece(spoon,.003,.003,.078,-.094,brass);
  const bowl=new Mesh(new SphereGeometry(1,24,16),stem.material);
  bowl.scale.set(.009,.0135,.003);
  bowl.position.y=-.146;
  spoon.add(bowl);
  const up=new Vector3(0,1,0), axis=new Vector3();
  sugar.position.set(stirSeat[0],stirSeat[1]+.005+.08*.84,stirSeat[2]);
  for(let i=0;i<14;i++){
    const grain=piece(sugar,.0016,.0019,.002,0,0xfff4d7);
    const angle=2.4*i, r=.002+.00053*i;
    grain.position.set(r*Math.cos(angle),0,r*Math.sin(angle));
  }
  const pair=new Group();
  cafeTable(pair,false,.79);
  setting.add(pair,...coasters);
  const cloth=new Group(), wet=new Group();
  setting.add(cloth,wet);
  const [length,height,width]=clothSize;
  const linen=new MeshStandardMaterial({color:0x72aaa7,roughness:1});
  const towel=new Mesh(new BoxGeometry(length,height,width),linen);
  towel.castShadow=towel.receiveShadow=true;
  cloth.add(towel);
  const trim=new MeshStandardMaterial({color:0xffebc4,roughness:1});
  for(const x of [-.08,-.072,.072,.08]){
    const stripe=new Mesh(new BoxGeometry(.004,height+.0004,width+.0004),trim);
    stripe.position.x=x;
    cloth.add(stripe);
  }
  const drops=spill.map(({x,z,r})=>{
    const drop=piece(wet,r,r,.0006,.7904,tea);
    drop.position.set(x,.7904,z);
    drop.castShadow=false;
    return drop;
  });
  const occupied=new Map();
  function reserve(id,owner) {
    const paired=id==="refill", wiping=id==="wipe";
    let answered=false;
    const available=()=>({
      jug:jug.parent===setting && vessel.parent===jug && neck.parent===jug,
      cup:cup.parent===setting && wall.parent===cup && drink.parent===cup && coasters[id==="stir"?1:0].parent===setting,
      seat:(paired?pair:table).parent===setting && setting.parent===room,
      guest:pair.parent===setting,
      spoon:spoon.parent===setting && handle.parent===spoon && stem.parent===spoon && bowl.parent===spoon,
      sugar:sugar.parent===setting && sugar.children.length>0,
      cloth:cloth.parent===setting && towel.parent===cloth,
      spill:wet.parent===setting && drops.every(drop=>drop.parent===wet),
      fill:wiping ? .35 : paired ? guestFill : id==="stir" ? .84 : id==="milk" ? .68 : 0,
    });
    const ticket=reservePour(id,owner,occupied,available());
    if(!ticket)return null;
    setting.rotation.y=owner==="Dorian"?Math.PI:0;
    const stirring=id==="stir";
    pair.visible=paired;
    table.visible=!paired;
    const seat=wiping?wipeCup:paired?guestSeat:cupSeat;
    cup.position.set(...(stirring?stirSeat:seat));
    coasters[0].position.x=seat[0];
    coasters[0].position.z=seat[2];
    cloth.visible=wet.visible=wiping;
    coasters[1].visible=!wiping;
    coasters[0].visible=!stirring;
    jug.visible=!stirring && !wiping;
    spoon.visible=sugar.visible=stirring;
    setting.visible=true;
    draw(id,0);
    return {answer(take,time,reply){
      if(!paired || answered || occupied.get("tea")!==ticket || time!==take.duration || !refillState(take,time).waiting ||
        !["accept","decline"].includes(reply))return null;
      const {jug,cup,seat,guest}=available();
      if(!jug || !cup || !seat || !guest || drink.scale.y!==guestFill)return null;
      answered=true;
      return refillTake(reply);
    },release(){
      if(occupied.get("tea")!==ticket)return;
      ticket.release();
      setting.visible=flow.visible=false;
    }};
  }
  function draw(id,time,take=tableTakes[id]) {
    if(!setting.visible)return;
    if(id==="wipe"){
      const q=wipeState(time);
      cloth.position.set(q.x,.79+height/2,q.z);
      drops.forEach((drop,i)=>{drop.visible=q.t<spill[i].clearedAt;});
      setFill(.35,false,0);
      flow.visible=false;
      return;
    }
    if(id==="stir"){
      const q=stirState(time);
      spoon.position.set(...q.handle);
      spoon.quaternion.setFromUnitVectors(up,axis.set(...q.axis));
      sugar.visible=q.sugar>0;
      sugar.rotation.y=-q.phase*.7;
      for(const grain of sugar.children)grain.scale.setScalar(q.sugar);
      setFill(.84,true,1);
      flow.visible=false;
      return;
    }
    const q=id==="refill" ? refillState(take,time) : pourState(id,time);
    const [x,y,z,angle]=q.jug, milk=id==="milk";
    jug.position.set(x,y,z);
    jug.rotation.z=angle;
    vessel.material.color.setHex(milk?porcelain:jade);
    setFill(q.fill,milk,q.progress);
    flow.visible=q.stream>0;
    if(flow.visible){
      const [u,v,w]=q.outlet, radius=q.stream*(milk ? .002 : .0034);
      flow.material.color.setHex(milk?porcelain:tea);
      flow.position.set(u,(v+q.surface)/2,w);
      flow.scale.set(radius,v-q.surface,radius);
    }
  }
  function setFill(fill,milk,progress) {
    drink.visible=fill>0;
    const radius=.036+.006*(.005+.08*fill)/.09;
    drink.scale.set(radius/.041,fill,radius/.041);
    drink.position.y=.005+.04*fill;
    drink.material.color.setHex(tea);
    if(milk)drink.material.color.lerp(wall.material.color,.55*progress);
  }
  return {draw,reserve};
}
