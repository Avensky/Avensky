import { useEffect,useMemo } from 'react';
import { BoxGeometry,BufferGeometry,CanvasTexture,Color,DoubleSide,Float32BufferAttribute,
  Group,InstancedMesh,Matrix4,Mesh,MeshBasicMaterial,MeshStandardMaterial,SRGBColorSpace,Vector3 } from 'three';
import type { LayoutObject } from '../document/layoutDocument';
import { southBayRoadside,type Roadside } from './southBayRoadsideGeometry';
import {southBayExitGuides} from './southBayExitGuides';

const ignore=()=>{};

// The same batched roadside renderer now draws graph-derived guide faces.
// The fixed atlas dimensions/indices do not change with sector residency.
const tileW=512,tileH=384,atlasColumns=7,
  atlasRows=Math.ceil(southBayExitGuides.faces.length/atlasColumns);
function roadAtlas(){
  const canvas=document.createElement('canvas');
  canvas.width=tileW*atlasColumns;canvas.height=tileH*atlasRows;
  const ctx=canvas.getContext('2d')!;
  const arrow=(x:number,y:number,turn:number,scale=1)=>{
    ctx.save();ctx.translate(x,y);ctx.rotate(turn);ctx.scale(scale,scale);
    ctx.fillRect(-11,-38,22,49);
    ctx.beginPath();ctx.moveTo(-34,2);ctx.lineTo(34,2);ctx.lineTo(0,34);ctx.closePath();ctx.fill();ctx.restore();
  };
  for(const f of southBayExitGuides.faces){
    ctx.save();ctx.translate(f.tile%atlasColumns*tileW,Math.floor(f.tile/atlasColumns)*tileH);
    const small=f.stage==='confirmation';
    // Draw with a physical aspect ratio, then pack to a uniform tile.
    // This prevents stretched lettering on wide multi-lane panels.
    const width=f.mount==='shoulder'?(small?458:563):(f.displayLanes.length*3.65-.25)/2.44*tileH;
    ctx.scale(tileW/width,1);
    ctx.fillStyle='#096047';ctx.fillRect(0,0,width,tileH);
    ctx.fillStyle=ctx.strokeStyle='#fffdf3';ctx.lineWidth=6;
    ctx.beginPath();ctx.roundRect(11,11,width-22,tileH-22,18);ctx.stroke();
    ctx.textAlign='center';ctx.textBaseline='middle';
    const {route,direction,destination,exit}=f.label;
    const plaque=exit?`${f.arrow==='left'?'LEFT ':''}EXIT ${exit}`:'';
    if(plaque){
      const pw=Math.max(132,plaque.length*20+24),px=f.arrow==='left'?15:width-pw-15;
      ctx.strokeRect(px,15,pw,55);
      ctx.font='bold 35px Arial, sans-serif';
      ctx.fillText(plaque,px+pw/2,43,pw-10);
    }
    if(f.stage==='advance'){
      ctx.font='bold 32px Arial, sans-serif';
      ctx.fillText('AHEAD',f.arrow==='left'?width-Math.min(95,width*.23):Math.min(95,width*.23),45);
    }
    if(route){
      const shieldX=width/2-Math.min(105,width*.22),shieldY=145;
      ctx.beginPath();ctx.moveTo(shieldX-63,shieldY-55);ctx.lineTo(shieldX+63,shieldY-55);
      ctx.lineTo(shieldX+68,shieldY-22);
      ctx.quadraticCurveTo(shieldX+68,shieldY+37,shieldX,shieldY+63);
      ctx.quadraticCurveTo(shieldX-68,shieldY+37,shieldX-68,shieldY-22);ctx.closePath();
      ctx.fillStyle=route==='SR-54'?'#0c7653':'#1b5687';ctx.fill();ctx.stroke();
      if(route!=='SR-54'){ctx.fillStyle='#b3383a';ctx.fillRect(shieldX-60,shieldY-50,120,20);}
      ctx.fillStyle='#fffdf3';ctx.font='bold 73px Arial, sans-serif';
      ctx.fillText(route.split('-')[1],shieldX,shieldY+8,116);
      ctx.font='bold 61px Arial, sans-serif';
      ctx.fillText(direction??'',width/2+Math.min(81,width*.18),shieldY+4,width*.49);
      if(destination){ctx.font='bold 41px Arial, sans-serif';ctx.fillText(destination,width/2,235,width-45);}
    }else{
      ctx.font='bold 74px Arial, sans-serif';ctx.fillText(destination??'',width/2,157,width-50);
    }
    const yellow=f.exitOnly&&!small;
    if(yellow){
      ctx.fillStyle='#f8cc30';ctx.fillRect(15,263,width-30,106);
      ctx.fillStyle='#161810';ctx.font='bold 34px Arial, sans-serif';ctx.fillText('EXIT ONLY',width/2,282);
    }
    const turns=f.arrow==='left'?Math.PI*.75:f.arrow==='right'?-Math.PI*.75:0;
    const arrows=small?1:f.displayLanes.length;
    for(let i=0;i<arrows;i++)arrow((i+.5)*width/arrows,yellow?334:305,turns,yellow?.74:1.06);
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
      const column=panel.tile%atlasColumns,row=Math.floor(panel.tile/atlasColumns);
      const left=(column+.003)/atlasColumns,right=(column+.997)/atlasColumns;
      const top=1-(row+.003)/atlasRows,bottom=1-(row+.997)/atlasRows;
      uv.push(left,bottom,right,bottom,right,top,left,top);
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
