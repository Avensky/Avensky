import { useEffect,useMemo } from 'react';
import { BoxGeometry,BufferGeometry,CanvasTexture,Color,DoubleSide,Float32BufferAttribute,
  Group,InstancedMesh,Matrix4,Mesh,MeshBasicMaterial,MeshStandardMaterial,SRGBColorSpace,Vector3 } from 'three';
import type { LayoutObject } from '../document/layoutDocument';
import { southBayRoadside,type Roadside } from './southBayRoadsideGeometry';

const ignore=()=>{};

// Four opaque faces share one atlas, including the sign on the descending
// SR-54 connector. Traffic approaching the rear sees only the steel backing.
function roadAtlas(){
  const canvas=document.createElement('canvas');
  canvas.width=1024;canvas.height=1536;
  const ctx=canvas.getContext('2d')!;
  for(let face=0;face<4;face++){
    ctx.save();ctx.translate(0,face*384);
    ctx.fillStyle='#096047';ctx.fillRect(0,0,1024,384);
    ctx.fillStyle=ctx.strokeStyle='#fffdf3';ctx.lineWidth=8;
    ctx.beginPath();ctx.roundRect(13,13,998,358,23);ctx.stroke();
    ctx.textAlign='center';
    ctx.font='bold 55px Arial, sans-serif';
    if(face)ctx.fillText(['','EXIT 9','EXIT 8B','EXIT 1A'][face],820,82);
    if(face===2){
      ctx.font='bold 133px Arial, sans-serif';
      ctx.fillText('E Street',510,216);
    }else{
      const east=face===1;
      ctx.beginPath();
      ctx.moveTo(157,79);ctx.lineTo(339,79);ctx.lineTo(347,134);
      ctx.quadraticCurveTo(347,215,248,244);ctx.quadraticCurveTo(149,215,149,134);ctx.closePath();
      ctx.fillStyle=east?'#0c7653':'#1b5687';ctx.fill();ctx.stroke();
      if(!east){ctx.fillStyle='#b3383a';ctx.fillRect(161,85,174,32)}
      ctx.fillStyle='#fffdf3';ctx.font='bold 113px Arial, sans-serif';ctx.fillText(east?'54':'5',248,213);
      ctx.font='bold 103px Arial, sans-serif';ctx.fillText(east?'EAST':'SOUTH',620,210);
    }
    for(const x of face===1 || face===2?[502]:[258,766]){
      ctx.save();ctx.translate(x,299);
      if(face===1 || face===2)ctx.rotate(-Math.PI*.75);
      ctx.fillRect(-12,-46,24,56);
      ctx.beginPath();ctx.moveTo(-64,-4);ctx.lineTo(64,-4);ctx.lineTo(0,46);ctx.closePath();ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }
  const map=new CanvasTexture(canvas);
  map.colorSpace=SRGBColorSpace;map.anisotropy=4;
  return map;
}

function framing(parts:Roadside['beams']) {
  const mesh=new InstancedMesh(new BoxGeometry(),new MeshStandardMaterial({roughness:.79}),parts.length);
  const matrix=new Matrix4(),color=new Color(), x=new Vector3(),y=new Vector3(),z=new Vector3();
  parts.forEach(({a,b,h,w,color:paint},i)=>{
    x.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]);
    const length=x.length();
    x.normalize();
    if(Math.abs(x.y)>.9999)z.set(0,0,1);
    else z.set(-x.z,0,x.x).normalize();
    y.crossVectors(z,x);
    matrix.makeBasis(x.multiplyScalar(length),y.multiplyScalar(h),z.multiplyScalar(w));
    matrix.setPosition((a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2);
    mesh.setMatrixAt(i,matrix);
    mesh.setColorAt(i,color.set(paint));
  });
  mesh.raycast=ignore;mesh.receiveShadow=true;
  mesh.computeBoundingSphere();
  return mesh;
}

function panels(list:Roadside['boards']|Roadside['mesh']){
  const xyz:number[]=[],uv:number[]=[],indices:number[]=[];
  for(const panel of list){
    const i=xyz.length/3,{a,b}=panel;
    const h='height' in panel ? panel.height : 1.25;
    xyz.push(...a,...b,b[0],b[1]+h,b[2],a[0],a[1]+h,a[2]);
    if('tile' in panel){
      const top=1-panel.tile/4;
      uv.push(.002,top-.248,.998,top-.248,.998,top-.002,.002,top-.002);
    }else{
      const s=panel.station,e=s+Math.hypot(b[0]-a[0],b[2]-a[2]);
      uv.push(s,0,e,0,e,h,s,h);
    }
    indices.push(i,i+1,i+2,i,i+2,i+3);
  }
  const result=new BufferGeometry();
  result.setAttribute('position',new Float32BufferAttribute(xyz,3));
  result.setAttribute('uv',new Float32BufferAttribute(uv,2));
  result.setIndex(indices);result.computeVertexNormals();result.computeBoundingSphere();
  return result;
}

function linkMaterial(){
  const mat=new MeshStandardMaterial({color:'#205b47',roughness:.72,side:DoubleSide,transparent:true,depthWrite:false});
  mat.forceSinglePass=true;
  mat.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 vChain;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n vChain=uv;');
    shader.fragmentShader='varying vec2 vChain;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      vec2 strands=vec2(vChain.x+vChain.y,vChain.x-vChain.y)/.086;
      vec2 footprint=fwidth(strands);
      vec2 mark=abs(fract(strands+.5)-.5);
      vec2 grid=1.-smoothstep(vec2(.016),vec2(.023)+footprint,mark);
      float fill=mix(max(grid.x,grid.y),.18,smoothstep(.018,.6,max(footprint.x,footprint.y)));
      diffuseColor.a*=fill*(1.-smoothstep(65.,160.,length(vViewPosition)));`);
  };
  return mat;
}

// Sector residency bounds the number of instances. All gantries, barriers
// and bike fences in the loaded region take at most three additional draws.
export function SouthBayRoadside({objects,low}:{objects:LayoutObject[];low:boolean}) {
  const parts=useMemo(()=>southBayRoadside(objects,low),[objects,low]);
  const hasSigns=parts.boards.length>0;
  const atlas=useMemo(()=>hasSigns?roadAtlas():null,[hasSigns]);
  useEffect(()=>()=>atlas?.dispose(),[atlas]);
  const batch=useMemo(()=>{
    if(!parts.beams.length)return;
    const root=new Group(),frame=framing(low?parts.beams:parts.beams.concat(parts.fine));
    root.add(frame);
    const faces=atlas?new Mesh(panels(parts.boards),
      new MeshBasicMaterial({map:atlas})):null;
    const links=parts.mesh.length?new Mesh(panels(parts.mesh),linkMaterial()):null;
    if(faces){faces.raycast=ignore;root.add(faces)}
    if(links){links.raycast=ignore;root.add(links)}
    return {root,release(){
      frame.dispose();frame.geometry.dispose();frame.material.dispose();
      faces?.material.dispose();faces?.geometry.dispose();
      links?.material.dispose();links?.geometry.dispose();
    }};
  },[parts,low,atlas]);
  useEffect(()=>()=>batch?.release(),[batch]);
  return batch?<primitive object={batch.root} dispose={null}/>:null;
}
