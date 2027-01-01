import {
  Box3, DirectionalLight, HemisphereLight, Mesh, MeshStandardMaterial, OrthographicCamera, Scene, SRGBColorSpace,
  Vector3, WebGLRenderTarget, type Material, type Object3D, type WebGLRenderer,
} from 'three';
import { patrolId, usePatrolPortrait } from './patrolPortraitStore.ts';
import { AMBULANCE_ID } from '../../vehicles/emergency/emergencyLenses.ts';

export function fleetPortraitReady({id,inspecting,painted,illustrated,view,existing}:{
  id:string; inspecting:boolean; painted:boolean; illustrated:boolean; view:string; existing:boolean;
}) {
  return painted && !illustrated && view==="Exterior" &&
    (id===AMBULANCE_ID || (inspecting && existing));
}

// On the ambulance, snapshot the loaded factory PBR materials instead of the
// showroom hologram shader. Keep static lenses unpowered, share geometry and
// textures, and dispose only the temporary materials.
export function portraitModel(model:Object3D,id:string) {
  const clone=model.clone(true), owned=new Map<Material,Material>();
  clone.traverse(node=>{
    if(!(node instanceof Mesh))return;
    const copy=(source:Material)=>{
      // A tagged registration can follow a shared part to another vehicle.
      const plate=source.userData.playerRegistration || source.userData.ambulanceRegistration ||
        source.name.startsWith("AvenskyPlayerPlate:") || /^custom-(front|rear)-plate$/.test(node.name);
      if(!plate && id!==AMBULANCE_ID)return source;
      let material=owned.get(source);
      if(!material){
        material=source.clone();
        if(material instanceof MeshStandardMaterial){
          if(/^Avensky(?:RoadLamp|EmergencyLens):/.test(material.name))material.emissiveIntensity=0;
          // A shared fleet thumbnail must not retain another player's registration.
          if(plate){
            material.map=null;material.emissiveMap=null;material.emissiveIntensity=0;
            material.alphaTest=0;material.color.setHex(0xe5e5e5);
          }
        }
        owned.set(source,material);
      }
      return material;
    };
    node.material=Array.isArray(node.material)?node.material.map(copy):copy(node.material);
  });
  return {clone,dispose:()=>owned.forEach(material=>material.dispose())};
}


// Reuse the loaded, repaired inspection model. A roster tile never requests
// a second private car or creates another WebGL context.
export async function capturePatrolPortrait(renderer:WebGLRenderer, model:Object3D, environment:Scene['environment'], id:string=patrolId, keyId="", signal?:AbortSignal, family=false) {
  const cached=usePatrolPortrait.getState();
  const hit=family ? cached.family[id]?.revision===keyId : cached.fleet[id] && cached.keys[id]===keyId;
  if (signal?.aborted || hit || renderer.xr.isPresenting || renderer.getRenderTarget()) return;
  const scene=new Scene(), {clone,dispose}=portraitModel(model,id);
  const light=new DirectionalLight(0xfff5eb,2.4);
  light.position.set(4,7,5);
  scene.environment=environment;
  scene.add(clone,light,new HemisphereLight(0xeaf6ff,0x435264,1.8));
  const box=new Box3().setFromObject(clone,true);
  clone.position.sub(box.getCenter(new Vector3()));
  const key=new DirectionalLight(0xc9e0ff,2.1);
  key.position.set(-4,3,-3);scene.add(key);
  const width=512,height=300;
  const camera=new OrthographicCamera(-width/height,width/height,1,-1,.01,60);
  camera.position.set(8,3.7,6);camera.lookAt(0,0,0);camera.updateMatrixWorld();
  const size=box.translate(box.getCenter(new Vector3()).negate()).applyMatrix4(camera.matrixWorldInverse).getSize(new Vector3());
  camera.zoom=.94*Math.min(2/size.y,2*width/height/size.x);
  camera.updateProjectionMatrix();
  const target=new WebGLRenderTarget(width,height,{samples:2});
  target.texture.colorSpace=SRGBColorSpace;
  const pixels=new Uint8Array(width*height*4);
  const alpha=renderer.getClearAlpha(),test=renderer.getScissorTest();
  try {
    const pending=(()=>{
      try {
        renderer.setRenderTarget(target);
        renderer.setScissorTest(false);
        renderer.setClearAlpha(0);
        renderer.clear();
        renderer.render(scene,camera);
        return renderer.readRenderTargetPixelsAsync(target,0,0,width,height,pixels);
      } finally {
        renderer.setRenderTarget(null);
        renderer.setClearAlpha(alpha);
        renderer.setScissorTest(test);
      }
    })();
    await pending;
  } finally {
    target.dispose();
    dispose();
  }
  if(signal?.aborted)return;
  const canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d');
  if(!ctx)return;
  const frame=ctx.createImageData(width,height);
  let opaque=0;
  for(let y=0;y<height;y++) {
    const start=(height-y-1)*width*4;
    frame.data.set(pixels.subarray(start,start+width*4),y*width*4);
  }
  for(let i=3;i<pixels.length;i+=4)if(pixels[i]>200)opaque++;
  if(opaque<width*height*.05)return;
  ctx.putImageData(frame,0,0);
  const image=canvas.toDataURL('image/webp',.94);
  if(family) {
    usePatrolPortrait.setState(s=>({family:{...s.family,[id]:{revision:keyId,src:image}}}));
    return;
  }
  usePatrolPortrait.setState(s=>({keys:{...s.keys,[id]:keyId},fleet:{...s.fleet,[id]:image},image:id===patrolId?image:s.image}));
}
