import { gtrLivery } from './gtrPatrol.ts';
import { isElectraGlide, mountElectraLights } from './electraGlide.ts';
import {patrolGraphics} from "./patrolGraphics.ts";
import { BufferGeometry, DoubleSide, Float32BufferAttribute, Mesh, MeshBasicMaterial, MeshStandardMaterial, Vector3, type Object3D } from 'three';

const patrol='stage-nissan-gt-r-black-edition';

// Sample emergency lenses from the stock shared lamp meshes. No spotlights, shadow maps, per-frame allocations or texture swaps.
export function mountPatrolBar(root:Object3D,model:string){
  if(isElectraGlide(model))return mountElectraLights(root,model);
  if(model!=='enforcer' && model!=='interceptor' && model!==patrol)return;
  root.updateWorldMatrix(true,true);
  const inverse=root.matrixWorld.clone().invert();
  const points:[number[],number[]]=[[],[]];
  const tri=[new Vector3(),new Vector3(),new Vector3()];
  const restore:(()=>void)[]=[];
  root.traverse(node=>{
    if(!(node instanceof Mesh) || Array.isArray(node.material))return;
    const m=node.material;
    // Use instance-owned door graphics without
    // mutating a cached GLTF texture used by another vehicle.
    if(m instanceof MeshStandardMaterial && /^(?:livvery|livery|badges|propsCop|cop_L)$/i.test(m.name) && m.map){
      const local=m.clone();
      const artwork=/^(?:livvery|livery)$/i.test(m.name)
        ? (model===patrol ? gtrLivery(node,m.map) : patrolGraphics(model,m.map)) : undefined;
      const map=artwork ?? m.map.clone();
      // Material.clone drops the garage lighting hooks. Preserve the fast
      // point-light path on the largest painted surfaces of the car.
      local.onBeforeCompile=m.onBeforeCompile;
      local.customProgramCacheKey=m.customProgramCacheKey;
      if(model===patrol && m.name==="livery"){
        // The patrol skin is fully opaque despite the export's BLEND flag.
        local.transparent=false;
        local.opacity=1;
        local.depthWrite=true;
      }
      map.anisotropy=Math.max(4,m.map.anisotropy);
      map.needsUpdate=true;
      local.map=map;
      if(model===patrol && artwork){
        local.roughness=.32;
        local.metalness=.24;
      }else local.roughness=Math.max(.32,local.roughness);
      node.material=local;
      restore.push(()=>{node.material=m;local.dispose();map.dispose();});
    }
    const candidate=model==='enforcer' ? m.name==='glass_light' :
      model==='interceptor' ? /^(?:blue|red)_glass$/.test(m.name) :
      m.name==='light_glass' || /siren|light[ _-]?bar|beacon|police[ _-]?light|(?:blue|red)[ _-]?glass/i.test(node.name+' '+m.name);
    // The Interceptor has two extra pairs of factory strobes. Keep them in
    // the same two draws as the roof, clear of indicators and service lamps.
    const bumper=model==='interceptor' && m.name==='Light_glass';
    const rear=model==='interceptor' && m.name==='Iner:_FF_28_AA1';
    if(!candidate && !bumper && !rear)return;
    const {index,attributes:{position}}=node.geometry;
    const transform=inverse.clone().multiply(node.matrixWorld);
    // The GT-R shares light_glass with its headlights. Its bar starts at 1.385 m.
    const floor=model==='enforcer'?.56:model==='interceptor'?.515:m.name==='light_glass'?1.38:.48;
    for(let i=0;i+2<(index?.count??position.count);i+=3){
      for(let j=0;j<3;j++)tri[j].fromBufferAttribute(position,index?index.getX(i+j):i+j).applyMatrix4(transform);
      if(bumper){
        if(tri.some(p=>p.z<2.1 || p.y>-.28))continue;
      }else if(rear){
        if(tri.some(p=>p.z> -2.13 || p.y>-.11))continue;
      }else if(tri.some(p=>p.y<floor || Math.abs(p.z)>.65 || Math.abs(p.x)>.65))continue;
      const x=(tri[0].x+tri[1].x+tri[2].x)/3;
      if(Math.abs(x)<.075)continue;
      const side=points[x<0?0:1];
      for(const p of tri)side.push(p.x,p.y,p.z);
    }
  });
  const beacons=createPatrolBeacons(root,points);
  return {
    update:beacons.update,
    dispose(){
      beacons.dispose();
      for(const reset of restore)reset();
    }
  };
}

// Each side is a non-indexed list of triangles in root-local metres.
// Use normal alpha over the clear lens. Additive blending washes the bar
// white under the garage strips and in direct daylight.
export function createPatrolBeacons(root:Object3D,points:readonly [number[],number[]]){
  const bars=points.every(p=>p.length>0)?points.map((p,i)=>{
    const geo=new BufferGeometry();
    geo.setAttribute('position',new Float32BufferAttribute(p,3));
    const material=new MeshBasicMaterial({color:i?0x146bff:0xff1428,transparent:true,depthWrite:false,
      side:DoubleSide,toneMapped:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2});
    material.forceSinglePass=true;
    const pane=new Mesh(geo,material);
    pane.name=i?'Patrol blue':'Patrol red';
    pane.visible=false;
    pane.renderOrder=4;
    root.add(pane);
    return pane;
  }):[];
  return {
    update(time:number,on:boolean,reduced:boolean){
      if(!bars.length)return false;
      bars[0].visible=bars[1].visible=on;
      if(!on)return false;
      const mix=reduced ? .5 : .5+.5*Math.cos(time*Math.PI*3);
      bars[0].material.opacity=.18+.79*mix;
      bars[1].material.opacity=.18+.79*(1-mix);
      return !reduced;
    },
    dispose(){
      for(const pane of bars){pane.removeFromParent();pane.geometry.dispose();pane.material.dispose();}
    }
  };
}
