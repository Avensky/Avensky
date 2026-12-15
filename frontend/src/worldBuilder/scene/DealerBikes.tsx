import { useMemo } from "react";
import { BoxGeometry, Color, CylinderGeometry, SphereGeometry, TorusGeometry, Quaternion, Vector3, type BufferGeometry } from "three";
import type { LayoutObject } from "../document/layoutDocument";
import { authoredSurfaceHeight } from "../generation/authoredSurfaceHeight";

// Original static display bikes, combined into one mesh per dealer. There
// is deliberately no vehicle ID, driving preset, inventory or purchase hook.
function bikeDisplay(item: LayoutObject, land: LayoutObject[], annex: boolean) {
  const vertices: number[]=[], colors: number[]=[], normals: number[]=[];
  const a=item.yaw*Math.PI/180, c=Math.cos(a), s=Math.sin(a);
  const black="#141d23", metal="#b5c2c5", hub="#48545b";
  const paint=["#dd5536","#e5b644","#5189ae","#e1e4df"];
  const stands=annex ? [-20,-17,-14] : [-21,-18,-15,-12,12,15,18,21];
  for (const [index,u] of stands.entries()) {
    const v=annex ? -5 : 3;
    const x=item.position[0]+c*u+s*v, z=item.position[2]-s*u+c*v;
    const yaw=a+(u < 0 ? .96 : -.96), dx=Math.sin(yaw)*.7, dz=Math.cos(yaw)*.7;
    const front=authoredSurfaceHeight(land,x+dx,z+dz), back=authoredSurfaceHeight(land,x-dx,z-dz);
    if (front===undefined || back===undefined) continue;
    const angle=-Math.atan2(front-back,1.4), tint=paint[index%4], trail=index%2===1;
    function add(g:BufferGeometry, color:string) {
      g.rotateX(angle).rotateY(yaw).translate(x,(front!+back!)/2+.035,z);
      const rgb=new Color(color), pos=g.getAttribute("position"), normal=g.getAttribute("normal");
      for(let i=0;i<(g.index?.count ?? pos.count);i++){
        const j=g.index?.getX(i) ?? i;
        vertices.push(pos.getX(j),pos.getY(j),pos.getZ(j));
        normals.push(normal.getX(j),normal.getY(j),normal.getZ(j));
        colors.push(rgb.r,rgb.g,rgb.b);
      }
      g.dispose();
    }
    function tube(from:number[],to:number[],r:number,color:string) {
      const p=new Vector3(...from), q=new Vector3(...to), axis=q.clone().sub(p);
      const g=new CylinderGeometry(r,r,axis.length(),7);
      g.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0,1,0),axis.normalize()));
      const m=p.lerp(q,.5);
      add(g.translate(m.x,m.y,m.z),color);
    }
    for(const at of [-.7,.7]){
      const wheel=(g:BufferGeometry,color:string)=>add(g.rotateY(Math.PI/2).translate(0,.33,at),color);
      wheel(new TorusGeometry(.26,.07,7,22),black);
      wheel(new TorusGeometry(.202,.019,5,20),trail?metal:tint);
      wheel(new CylinderGeometry(.1,.1,.13,12).rotateX(Math.PI/2),hub);
      for(let i=0;i<6;i++){
        const ang=i*Math.PI/3;
        tube([0,.33,at],[0,.33+.205*Math.sin(ang),at+.205*Math.cos(ang)],.013,metal);
      }
    }
    for(const side of [-.08,.08]){
      tube([side,.33,.7],[side,1.02,.39],.028,metal);
      tube([side,.33,-.7],[side,.41,.06],.038,hub);
      tube([side,.39,.03],[side,.92,.39],.04,black);
      tube([side,.41,.03],[side,.83,-.59],.034,tint);
    }
    tube([-.36,1.04,.4],[.36,1.04,.4],.026,black);
    tube([.2,.3,-.25],[.2,.45,-.82],.062,metal);
    add(new BoxGeometry(.38,.38,.44).translate(0,.52,0),hub);
    add(new SphereGeometry(1,14,8).scale(.23,.19,.32).translate(0,.82,.14),tint);
    add(new BoxGeometry(.36,.107,.63).rotateX(.12).translate(0,.81,-.42),black);
    add(new BoxGeometry(.28,.1,.14).translate(0,.86,-.72),"#ac2215");
    add(new SphereGeometry(.115,10,6).translate(0,.91,.51),"#fff1c4");
    add(new BoxGeometry(.32,trail ? .32 : .18,.055).rotateX(-.36).translate(0,trail?1.12:1.05,.47),"#344b58");
    if(trail) for(const side of [-.23,.23]) add(new BoxGeometry(.16,.25,.34).translate(side,.67,-.55),metal);
    tube([0,.45,0],[-.26,0,-.08],.02,black);
  }
  return [vertices,normals,colors].map(values=>new Float32Array(values));
}

export function DealerBikes({item,land,annex}:{item:LayoutObject;land:LayoutObject[];annex:boolean}) {
  const [position,normal,color]=useMemo(()=>bikeDisplay(item,land,annex),[item,land,annex]);
  if(!position.length) return null;
  return <mesh name="Static motorcycle exhibit">
    <bufferGeometry>
      <bufferAttribute attach="attributes-position" args={[position,3]}/>
      <bufferAttribute attach="attributes-normal" args={[normal,3]}/>
      <bufferAttribute attach="attributes-color" args={[color,3]}/>
    </bufferGeometry>
    <meshStandardMaterial vertexColors roughness={.51} metalness={.26}/>
  </mesh>;
}
