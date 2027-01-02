import { MeshStandardMaterial, type Material, type Mesh, type Texture } from "three";
import { cropIndex, cropShader, printFrame } from "./printCrop.ts";
import type { WorkPanel } from "./workPanel.ts";

// Project onto the selected material itself. A depth gate prevents printing
// through a thin shell, and the original mesh carries moving equipment.
export function applyWorkPrint(panels:WorkPanel[], texture:Texture, id:string, crop:string) {
  const undo: Array<()=>void> = [];
  const shape=cropIndex(crop);
  if (!shape) return () => {};
  for(const mesh of new Set(panels.map(p=>p.mesh))){
    const original:Mesh["material"]=mesh.material;
    const clone=(source:Material)=>{
      if (!(source instanceof MeshStandardMaterial)) return source;
      const matches=panels.filter(p=>p.mesh===mesh && p.material===source);
      if(!matches.length)return source;
      const material=source.clone();
      material.customProgramCacheKey=()=>source.customProgramCacheKey()+"|work-print-"+matches.length;
      material.onBeforeCompile=function(shader,renderer){
        source.onBeforeCompile.call(this,shader,renderer);
        shader.uniforms.workMatrix={value:matches[0].local};
        shader.uniforms.workFrame={value:printFrame(id,crop)};
        shader.uniforms.workShape={value:shape};
        shader.uniforms.workSides={value:[matches[0].side,matches[1]?.side ?? 0]};
        shader.uniforms.workTexture={value:texture};
        shader.vertexShader="uniform mat4 workMatrix; varying vec3 workPoint;\n"+shader.vertexShader.replace(
          "#include <begin_vertex>","#include <begin_vertex>\nworkPoint=(workMatrix*vec4(position,1.0)).xyz;");
        let declarations=cropShader("workCrop")+`
          varying vec3 workPoint;
          uniform vec4 workFrame;
          uniform vec2 workSides;
          uniform float workShape;
          uniform sampler2D workTexture;
        `;
        let print="";
        matches.forEach(({center,width,height},i)=>{
          const radius=.46*Math.min(height,width*(shape === 1 ? .48 : 1));
          shader.uniforms["workPatch"+i]={value:[...center.toArray(),radius]};
          declarations+=`uniform vec4 workPatch${i};\n`;
          print+=`{
            vec3 p = workPoint-workPatch${i}.xyz;
            vec4 art = workCrop(workTexture, vec2(-p.z,p.y)/workPatch${i}.w, workFrame, workShape);
            float mask = art.a*(1.0-smoothstep(.035,.05,abs(p.x)));
            if (workFacing*workSides[${i}] <= 0.0) mask = 0.0;
            diffuseColor.rgb=mix(diffuseColor.rgb,art.rgb,mask);
          }`;
        });
        // A second skin can face inward and still pass both the depth and front-face tests.
        // Use the visible face direction in vehicle space to select the exterior side.
        print="float workFacing=cross(dFdx(workPoint),dFdy(workPoint)).x;\n"+print;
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
