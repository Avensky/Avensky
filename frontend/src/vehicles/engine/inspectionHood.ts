import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, Vector3, type Material, type Object3D } from "three";
import type {enginePose} from "./enginePose.ts";

// Owned by a single workshop preview. Fused shells get a reversible aperture
// in vehicle coordinates. No triangle edits or clipping on the driving model.
export function inspectionHood(root:Object3D,pose:ReturnType<typeof enginePose>){
  const parts=new Group();
  parts.name="Hood support";
  parts.position.copy(pose.center);
  parts.scale.setScalar(pose.scale);
  if(pose.rear)parts.rotation.y=Math.PI;
  const restore:(()=>void)[]=[];
  const seen=new Set<Material>();
  if(pose.mount==="cutaway"){
    root.traverse(node=>{
      if(!(node instanceof Mesh))return;
      for(const m of (Array.isArray(node.material)?node.material:[node.material]) as Material[]){
        if(seen.has(m) || m.userData.cabinWindow || m.userData.mirrorFace || m.userData.passiveReflector ||
            /window|windscreen|windshield|mirror|seat|roll[ _.-]?cage/i.test(m.name))continue;
        seen.add(m);
        const before=m.onBeforeCompile,key=m.customProgramCacheKey,id=key.call(m);
        m.customProgramCacheKey=()=>id+"-open-bay";
        m.onBeforeCompile=function(shader,renderer){
          before.call(this,shader,renderer);
          shader.uniforms.bayFrame={value:parts.matrixWorld};
          shader.vertexShader="uniform mat4 bayFrame; varying vec3 bayPoint;\n"+shader.vertexShader.replace("#include <project_vertex>",`
            bayPoint=(inverse(bayFrame)*modelMatrix*vec4(transformed,1.)).xyz;
            #include <project_vertex>`);
          shader.fragmentShader="varying vec3 bayPoint;\n"+shader.fragmentShader.replace("#include <clipping_planes_fragment>",`
            #include <clipping_planes_fragment>
            if(abs(bayPoint.x)<.626 && bayPoint.z>-.556 && bayPoint.z<.51 && bayPoint.y>-.27) discard;`);
        };
        m.needsUpdate=true;
        restore.push(()=>{m.onBeforeCompile=before;m.customProgramCacheKey=key;m.needsUpdate=true;});
      }
    });
  }
  const steel=new MeshStandardMaterial({color:0xaebbc6,metalness:.72,roughness:.29});
  const liner=new MeshStandardMaterial({color:0x252932,metalness:.32,roughness:.61});
  const safety=new MeshStandardMaterial({color:0xf2a42e,roughness:.45});
  const box=(parent:Group,x:number,y:number,z:number,w:number,h:number,d:number,m=liner)=>{
    const item=new Mesh(new BoxGeometry(w,h,d),m);
    item.position.set(x,y,z);parent.add(item);return item;
  };
  if(pose.mount==="cutaway"){
    const lid=new Group();
    lid.position.set(0,.27,-.553);
    lid.rotation.x=-1.10;
    parts.add(lid);
    box(lid,0,0,.54,1.25,.035,1.08);
    box(lid,0,-.025,.53,1.03,.025,.81,new MeshStandardMaterial({color:0x101319,roughness:.94}));
    for(const side of [-1,1]){
      box(lid,side*.56,-.04,.53,.035,.045,.92);
      box(lid,side*.265,-.052,.52,.033,.024,.94).rotation.y=side*.48;
      box(lid,side*.045,-.052,1.025,.012,.068,.012,steel);
      box(parts,side*.627,.08,-.022,.028,.49,1.07,liner);
    }
    box(lid,0,-.084,1.025,.1,.012,.012,steel);
    box(parts,0,.12,.51,.19,.036,.055,steel);
    box(parts,.055,.151,.518,.077,.024,.032,safety);
  }
  const a=new Vector3(-.573,.12,.32), b=new Vector3(-.56,.995,-.145);
  const rod=new Mesh(new CylinderGeometry(.009,.009,a.distanceTo(b),10),steel);
  rod.position.lerpVectors(a,b,.5);
  rod.quaternion.setFromUnitVectors(new Vector3(0,1,0),b.clone().sub(a).normalize());
  parts.add(rod);
  box(parts,a.x,a.y,a.z,.044,.052,.045,safety);
  root.add(parts);
  return ()=>{
    parts.removeFromParent();
    restore.reverse().forEach(fn=>fn());
    const materials=new Set<Material>([liner,steel,safety]);
    parts.traverse(node=>{if(node instanceof Mesh){node.geometry.dispose();materials.add(node.material);}});
    materials.forEach(m=>m.dispose());
  };
}
