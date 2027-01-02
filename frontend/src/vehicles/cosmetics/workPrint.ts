import { MeshStandardMaterial, type Material, type Mesh, type Texture } from "three";
import { cropIndex, cropShader, printFrame } from "./printCrop.ts";
import { serviceAspect, type WorkService } from "./workServices.ts";
import type { WorkPanel } from "./workPanel.ts";

// On curved cargo skins the default flat artwork patch falls on a door or
// near the roof. These measured fields stay on the stationary body panel.
// Slope is the lateral change in metres per metre of height.
export function servicePatch({mesh,side,width,height,center}:WorkPanel) {
  const count=mesh.geometry.attributes.position.count;
  if(mesh.name==="Van01_Van01_0" && count===3826)
    return {center:center.clone().set(.958*side,1.64,-1.79),span:1.24*side,slope:-.264*side};
  if(mesh.name==="Carrosserie" && count===7319)
    return {center:center.clone().set(.905*side,1.80,-1.90),span:1.40*side,slope:-.14*side};
  if(mesh.name==="GarbageTruck01_GarbageTruck01_0" && count===6258)
    return {center:center.clone().set(1.176*side,2.165,-1.53),span:2.38*side,slope:0};
  return {center,span:side*.93*Math.min(width,serviceAspect*height),slope:0};
}

// Project onto the selected material itself. A depth gate prevents printing
// through a thin shell, and the original mesh carries moving equipment.
export function applyWorkPrint(panels:WorkPanel[], texture:Texture, id:string, crop:string, service?:WorkService) {
  const undo: Array<()=>void> = [];
  const shape=cropIndex(crop);
  if (service ? panels.length!==2 || panels[0].side===panels[1].side : !shape) return () => {};
  for(const mesh of new Set(panels.map(p=>p.mesh))){
    const original:Mesh["material"]=mesh.material;
    const clone=(source:Material)=>{
      if (!(source instanceof MeshStandardMaterial)) return source;
      const matches=panels.filter(p=>p.mesh===mesh && p.material===source);
      if(!matches.length)return source;
      const material=source.clone();
      material.customProgramCacheKey=()=>source.customProgramCacheKey()+"|work-print-"+matches.length+(service?"-service":"");
      material.onBeforeCompile=function(shader,renderer){
        source.onBeforeCompile.call(this,shader,renderer);
        shader.uniforms.workMatrix={value:matches[0].local};
        shader.uniforms.workFrame={value:printFrame(id,crop)};
        shader.uniforms.workShape={value:shape};
        shader.uniforms.workTexture={value:texture};
        shader.vertexShader="uniform mat4 workMatrix; varying vec3 workPoint;\n"+shader.vertexShader.replace(
          "#include <begin_vertex>","#include <begin_vertex>\nworkPoint=(workMatrix*vec4(position,1.0)).xyz;");
        let declarations=cropShader("workCrop")+`
          varying vec3 workPoint;
          uniform vec4 workFrame;
          uniform float workShape;
          uniform sampler2D workTexture;
        `;
        let print="";
        matches.forEach((panel,i)=>{
          const {width,height}=panel;
          const radius=.46*Math.min(height,width*(shape === 1 ? .48 : 1));
          // Screen right points towards -Z from +X and +Z from -X. A signed
          // width keeps lettering upright on both sides of the same draw.
          const {center,span,slope}=service ? servicePatch(panel) : {center:panel.center,span:radius,slope:0};
          shader.uniforms["workPatch"+i]={value:[...center.toArray(),span]};
          declarations+=`uniform vec4 workPatch${i};\n`;
          if(service){
            shader.uniforms["workSlope"+i]={value:slope};
            declarations+=`uniform float workSlope${i};\n`;
          }
          const sample=service ? `
            p.x-=workSlope${i}*p.y;
            vec2 uv=vec2(-p.z/workPatch${i}.w,p.y*${serviceAspect}/abs(workPatch${i}.w))+0.5;
            vec4 art=texture2D(workTexture,uv);
            art.a*=step(0.0,min(uv.x,uv.y))*step(max(uv.x,uv.y),1.0);` :
            `vec4 art = workCrop(workTexture, vec2(-p.z,p.y)/workPatch${i}.w, workFrame, workShape);`;
          print+=`{
            vec3 p = workPoint-workPatch${i}.xyz;
            ${sample}
            float mask = art.a*(1.0-smoothstep(.035,.05,abs(p.x)));
            diffuseColor.rgb=mix(diffuseColor.rgb,art.rgb,mask);
          }`;
        });
        shader.fragmentShader=declarations+shader.fragmentShader.replace("#include <color_fragment>",
          "#include <color_fragment>\n"+print);
      };
      undo.push(()=>material.dispose());
      return material;
    };
    const next=Array.isArray(original)?original.map(clone):clone(original);
    mesh.material=next;
    undo.push(()=>{if(mesh.material===next)mesh.material=original;});
  }
  return ()=>undo.splice(0).reverse().forEach(f=>f());
}
