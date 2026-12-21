import {CylinderGeometry,CircleGeometry,Group,Mesh,MeshStandardMaterial,SphereGeometry,DoubleSide} from "three";
import {bitePlate} from "./bite-motion.mjs";
import {mealTalkTake,mealTalkState,mealHeroes,mealFoods} from "./meal-talk-motion.mjs";

// A private replay fixture. The game server still owns actual meals,
// participant consent, consumption, hand occupancy and interruption.
export function mealTalkRoom(scene,cafeTable,claims=new Map()){
  const root=new Group(),table=new Group();
  root.name="meal conversation setting";root.visible=false;scene.add(root);root.add(table);cafeTable(table,false,.79);
  const mesh=(parent,name,geo,color,x,y,z)=>{
    const m=new Mesh(geo,new MeshStandardMaterial({color,roughness:.68}));m.name=name;
    m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;parent.add(m);return m;
  };
  const seats=mealHeroes.map((hero,role)=>{
    const side=role?1:-1,setting=new Group(),plate=new Group(),food=new Group();
    setting.name=hero+" place";setting.rotation.y=role?0:Math.PI;root.add(setting);
    plate.name=hero+" personal plate";food.name=hero+" food";setting.add(plate,food);
    const [x,y,z]=bitePlate,r=.106;plate.position.set(x,0,z);
    mesh(plate,"base",new CylinderGeometry(r*.89,r*.83,y-.79,48),0xe4dfd1,0,(y+.79)/2,0);
    // A shallow flared lip clears Dorian's fingertips on set-down;
    // the base and fitted food anchor stay at their original height.
    mesh(plate,"rim",new CylinderGeometry(r,r*.89,.003,48,1,true),0xe4dfd1,0,y+.0015,0).material.side=DoubleSide;
    const kind=mealFoods[role],fruit=kind==="fruit",radius=fruit?.035:.039,h=fruit?.035:.029,
      color=fruit?0x9c3020:0xbb7739,inside=fruit?0xf2d9a2:0xeace97;
    const whole=mesh(food,kind+" whole",new SphereGeometry(1,32,24),color,0,0,0);whole.scale.set(radius,h,radius);
    const cut=.45,geo=new SphereGeometry(1,40,28),pos=geo.attributes.position;
    for(let i=0;i<pos.count;i++)if(pos.getX(i)>cut)pos.setX(i,cut);
    pos.needsUpdate=true;geo.computeVertexNormals();
    const bitten=new Group();bitten.name=kind+" bitten";food.add(bitten);
    const shell=mesh(bitten,"remaining food",geo,color,0,0,0);shell.scale.set(radius,h,radius);
    const cap=mesh(bitten,"exposed interior",new CircleGeometry(Math.sqrt(1-cut*cut),40),inside,radius*cut+.0001,0,0);
    cap.rotation.y=Math.PI/2;cap.scale.set(radius,h,1);bitten.visible=false;
    return {hero,role,side,setting,plate,food,whole,bitten};
  });
  const fixed=[];
  const snapshot=(o,visible=true)=>fixed.push([o,o.parent,o.position.clone(),o.quaternion.clone(),o.scale.clone(),visible]);
  snapshot(root,false);table.traverse(o=>snapshot(o));
  for(const s of seats){snapshot(s.setting);s.plate.traverse(o=>snapshot(o));s.food.traverse(o=>{if(o!==s.food)snapshot(o,o!==s.whole&&o!==s.bitten);});}
  const keys=["table","personal plate","bite food","portion seat",...mealHeroes.map(h=>"mealTalk:actor:"+h)];
  let pending=null,active=null,last=null;
  const q0=mealTalkState(0);
  function position(q){
    for(const s of seats){
      const f=q.people[s.role].food;
      s.food.position.set(...f.center);s.food.userData.owner=s.hero+":"+f.owner;s.food.userData.bitten=f.bitten;
      s.whole.visible=!f.bitten;s.bitten.visible=f.bitten;
    }
    last=q;
  }
  position(q0);
  function intact(){
    return fixed.every(([o,parent,pos,rot,scale,visible])=>o.parent===parent&&o.position.equals(pos)&&o.quaternion.equals(rot)&&o.scale.equals(scale)&&(!visible||o.visible))&&
      seats.every(s=>{
        const f=last.people[s.role].food;
        return s.food.parent===s.setting&&s.food.visible&&s.food.position.toArray().every((v,i)=>v===f.center[i])&&
          s.food.rotation.x===0&&s.food.rotation.y===0&&s.food.rotation.z===0&&s.food.scale.x===1&&s.food.scale.y===1&&s.food.scale.z===1&&
          s.food.userData.owner===s.hero+":"+f.owner&&s.food.userData.bitten===f.bitten&&s.whole.visible===!f.bitten&&s.bitten.visible===f.bitten;
      });
  }
  function offer(take,conditions={}){
    if(pending||active)return null;
    const {lead}=mealTalkTake(take.lead,take.reply),receiver=mealHeroes[1-lead];
    const available=()=>conditions.available!==false&&intact()&&
      seats.every(({hero,role,side})=>{
        const c=conditions[hero]??{};
        return c.available!==false&&!c.occupiedSeat&&!c.rightBusy&&!c.leftBusy&&!c.emptyPlate&&!c.plateOccupied&&!conditions.blockedSeats?.has(role)&&
          !(conditions.obstacles??[]).some(({x,z,radius})=>Math.hypot(Math.max(0,Math.abs(x-.33*side)-.24),Math.max(0,Math.abs(z)-.17))<=radius);
      });
    if(!available()||keys.some(k=>claims.has(k)))return null;
    function respond(name,reply){
      if(pending!==invite||name!==receiver)return null;
      pending=null;
      if(!available()||keys.some(k=>claims.has(k)))return null;
      const spec=mealTalkTake(lead,reply);
      // Both seats are occupied for the social even if conversation is
      // declined; do not let another fixture start food use during decline.
      root.visible=true;position(mealTalkState(0,spec));
      const ticket={take:spec,draw(t){
        if(active!==ticket)return false;
        if(!available()||!root.visible||keys.some(k=>claims.get(k)!==ticket)){ticket.release();return false;}
        position(mealTalkState(t,spec));return true;
      },release(){
        if(active!==ticket)return;
        active=null;
        for(const k of keys)if(claims.get(k)===ticket)claims.delete(k);
        // Do not overwrite an external displacement or stale owner.
        if(intact())position(q0);
        root.visible=false;
      }};
      active=ticket;for(const k of keys)claims.set(k,ticket);return ticket;
    }
    const invite={accept:name=>respond(name,"accept"),decline:name=>respond(name,"decline"),cancel(){if(pending===invite)pending=null;}};
    pending=invite;return invite;
  }
  return {offer};
}
