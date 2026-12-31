import {Color,CylinderGeometry,Float32BufferAttribute,Group,Matrix4,Mesh,MeshStandardMaterial,SphereGeometry,Vector3} from "three";
import {napkinState,napkinPlate,napkinHalf,napkinTake} from "./napkin-motion.mjs";
// Single folded linen fixture, reserved for one seated actor. No world mutation.
export function napkinRoom(scene,cafeTable,claims=new Map()){
  const root=new Group(),table=new Group();root.name="napkin setting";root.visible=false;
  scene.add(root);root.add(table);cafeTable(table,false,.79);
  function mesh(parent,name,geo,color,xyz,roughness=.86){
    const m=new Mesh(geo,new MeshStandardMaterial({color,roughness}));m.name=name;
    m.position.set(...xyz);m.castShadow=m.receiveShadow=true;parent.add(m);return m;
  }
  const plate=new Group();plate.name="personal plate";root.add(plate);
  plate.position.set(napkinPlate[0],0,napkinPlate[2]);
  mesh(plate,"base",new CylinderGeometry(.094,.088,.012,48),0xe4dfd1,[0,.796,0]);
  mesh(plate,"rim",new CylinderGeometry(.106,.094,.012,48,1,true),0xe4dfd1,[0,.808,0]);
  const cloth=new Group();cloth.name="personal napkin";root.add(cloth);
  // A soft-edged folded rectangle with shallow horizontal creases. Shape is
  // consistent with the support point used by the motion; not a rigid box.
  const geo=new SphereGeometry(1,64,48),pos=geo.attributes.position,colors=[];
  const linen=new Color(0xa4c4bf),hem=new Color(0x739b97),crease=new Color(0x638983);
  const soften=v=>Math.sign(v)*Math.pow(Math.abs(v),.42);
  for(let i=0;i<pos.count;i++){
    const x=soften(pos.getX(i)),y=soften(pos.getY(i)),z=soften(pos.getZ(i));
    const side=Math.max(Math.abs(x),Math.abs(z)),fold=1-.045*(1+Math.cos(y*6*Math.PI))*.5*Math.pow(side,2);
    pos.setXYZ(i,x*napkinHalf[0]*fold,y*napkinHalf[1],z*napkinHalf[2]*fold);
    // Cloth hems and the exposed layers of the fold, not a food-like
    // smooth surface. Slight weave variation is deterministic.
    const band=Math.exp(-Math.pow((side-.89)/.024,2))*Math.pow(Math.abs(y),2);
    const seam=Math.exp(-Math.pow((y+.23)/.075,2))*Math.pow(side,5);
    const c=linen.clone().lerp(hem,band*.75).lerp(crease,seam*.55).multiplyScalar(.97+.03*Math.cos(17*x)*Math.cos(19*z));
    colors.push(c.r,c.g,c.b);
  }
  pos.needsUpdate=true;geo.computeVertexNormals();
  geo.setAttribute("color",new Float32BufferAttribute(colors,3));
  mesh(cloth,"folded fabric",geo,0xffffff,[0,0,0],1).material.vertexColors=true;
  const fixed=[];
  for(const obj of [table,plate])obj.traverse(o=>fixed.push([o,o.parent,o.position.clone(),o.quaternion.clone(),o.scale.clone()]));
  const fabric=cloth.children[0],fabricTransform=[fabric.position.clone(),fabric.quaternion.clone(),fabric.scale.clone()];
  const keys=["table","personal plate","personal napkin","portion seat"];
  const unit=new Vector3(1,1,1),matrix=new Matrix4(),axes=[new Vector3(),new Vector3(),new Vector3()];
  let active=null,last=null,rot=null;
  function reserve(take,hero,conditions={}){
    if(!["Dorian","Vesper"].includes(hero)||active)return null;
    const spec=napkinTake(),role=hero==="Vesper"?1:0;
    const available=()=>conditions.available!==false&&!conditions.occupiedSeat&&!conditions.rightBusy&&!conditions.leftBusy&&conditions.actorAvailable!==false
      &&!conditions.plateOccupied&&!conditions.napkinOccupied&&root.parent===scene&&cloth.parent===root&&cloth.visible
      &&fabric.parent===cloth&&fabric.visible&&fabric.position.equals(fabricTransform[0])&&fabric.quaternion.equals(fabricTransform[1])&&fabric.scale.equals(fabricTransform[2])
      &&root.position.lengthSq()===0&&root.scale.equals(unit)&&root.rotation.x===0&&root.rotation.z===0&&cloth.scale.equals(unit)&&fixed.every(([o,parent,pos,rot,scale])=>o.parent===parent&&o.visible&&o.position.equals(pos)&&o.quaternion.equals(rot)&&o.scale.equals(scale))
      &&!(conditions.obstacles??[]).some(({x,z,radius})=>Math.hypot(Math.max(0,Math.abs(x-.33)-.24),Math.max(0,Math.abs(z+.09)-.23))<=radius);
    if(!available()||keys.some(k=>claims.has(k)))return null;
    root.rotation.y=hero==="Dorian"?Math.PI:0;root.visible=true;
    const position=t=>{
      const q=napkinState(t,role,spec);
      cloth.position.set(...q.center);q.basis.forEach((axis,i)=>axes[i].set(...axis));
      cloth.quaternion.setFromRotationMatrix(matrix.makeBasis(...axes));rot=cloth.quaternion.clone();
      cloth.userData.owner=q.owner;last=q;
    };
    position(0);
    const ticket={hero,draw(t){
      if(active!==ticket)return false;
      if(!available()||!cloth.position.equals(new Vector3(...last.center))||!cloth.quaternion.equals(rot)||cloth.userData.owner!==last.owner||!root.visible||root.rotation.y!==(hero==="Dorian"?Math.PI:0)||keys.some(k=>claims.get(k)!==ticket)){
        ticket.release();return false;
      }
      position(t);return true;
    },release(){
      if(active!==ticket)return;
      active=null;for(const k of keys)if(claims.get(k)===ticket)claims.delete(k);
      position(0);root.visible=false;
    }};
    active=ticket;for(const k of keys)claims.set(k,ticket);return ticket;
  }
  return {reserve};
}
