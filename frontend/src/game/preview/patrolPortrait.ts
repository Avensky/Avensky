import {
  Box3, DirectionalLight, HemisphereLight, Mesh, MeshStandardMaterial, Scene, SRGBColorSpace,
  Vector3, WebGLRenderTarget, type Material, type Object3D, type WebGLRenderer,
} from 'three';
import { VEHICLE_PORTRAIT, vehiclePortraitCamera, vehiclePortraitForwardYaw } from './vehiclePortraitCamera.ts';
import { patrolId, usePatrolPortrait } from './patrolPortraitStore.ts';
import { AMBULANCE_ID } from '../../vehicles/emergency/emergencyLenses.ts';

const raptor = (id:string) => id==="review-cars3-ford-f-150-raptor" || id==="review-f150-raptor-crew";

export function fleetPortraitReady({id,inspecting,painted,illustrated,view,existing}:{
  id:string; inspecting:boolean; painted:boolean; illustrated:boolean; view:string; existing:boolean;
}) {
  return painted && !illustrated && view==="Exterior" &&
    (id===AMBULANCE_ID || (existing && (inspecting || raptor(id))));
}

// Vehicles photographed on browse can carry a showroom shader and a player
// plate. Copy the materials so the thumbnail can safely outlive the vehicle.
export function portraitModel(model:Object3D,id:string) {
  const clone=model.clone(true), owned=new Map<Material,Material>();
  if(id===AMBULANCE_ID || raptor(id))clone.traverse(node=>{
    if(!(node instanceof Mesh))return;
    const copy=(source:Material)=>{
      let material=owned.get(source);
      if(!material){
        material=source.clone();
        if(material instanceof MeshStandardMaterial){
          if(/^Avensky(?:RoadLamp|EmergencyLens):/.test(material.name))material.emissiveIntensity=0;
          // A shared fleet thumbnail must not retain another player's registration.
          if(source.userData.ambulanceRegistration || material.name.startsWith("AvenskyPlayerPlate:")){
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
export async function capturePatrolPortrait(renderer:WebGLRenderer, model:Object3D, environment:Scene['environment'], id:string=patrolId, keyId="", signal?:AbortSignal) {
  const cached=usePatrolPortrait.getState();
  if (signal?.aborted || (cached.fleet[id] && cached.keys[id]===keyId) || renderer.xr.isPresenting || renderer.getRenderTarget()) return;
  const scene=new Scene(), {clone,dispose}=portraitModel(model,id);
  const light=new DirectionalLight(0xfff5eb,2.4);
  light.position.set(4,7,5);
  scene.environment=environment;
  scene.add(clone,light,new HemisphereLight(0xeaf6ff,0x435264,1.8));
  const box=new Box3().setFromObject(clone,true);
  const center=box.getCenter(new Vector3());
  clone.position.sub(center);
  const key=new DirectionalLight(0xc9e0ff,2.1);
  key.position.set(-4,3,-3);scene.add(key);
  const {width,height}=VEHICLE_PORTRAIT;
  const camera=vehiclePortraitCamera(box.translate(center.negate()), vehiclePortraitForwardYaw(id));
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
  usePatrolPortrait.setState(s=>({keys:{...s.keys,[id]:keyId},fleet:{...s.fleet,[id]:image},image:id===patrolId?image:s.image}));
}
