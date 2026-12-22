import {type Camera, Frustum, Box3, BufferGeometry, Float32BufferAttribute, PerspectiveCamera, Euler, Matrix4, Mesh, Vector3, type Object3D} from 'three';
import {createRearCameraSurface} from './rearViewMirror';
import type {CameraPlacement} from '../../components/camera/cameraPlacement';
import {GARAGE_STATIONS} from '../../game/preview/garageStations';
import {mirrorParts} from './mirrorParts';
import {splitVehicleAssembly,splitGarageSteering} from '../../game/preview/splitGarageSteering';
import type {VehicleModelId} from '../tools/vehicleModelPaths';

type Side = 'left' | 'center' | 'right';
const degree = Math.PI / 180;

// Some exports bake all three faces into a single primitive. Move vertices
// around each pane's own center, leaving housings and the cached GLB untouched.
function glassTrim(root:Object3D, mesh:Mesh, model:string, budget:object, rearZ:number) {
  if (Array.isArray(mesh.material) || !mesh.parent) return;
  const slot=mesh.material.name;
  if (mesh.parent.name!=='cabin-mirror-glass' && !/^(MIRROR_(LEFT|RIGHT)_GLASS|REARVIEW_MIRROR)$/i.test(mesh.name)
    && !(/^mirror(?:[._]\d+)?$/i.test(slot) && (model!=='supra-1998'||mesh.name==='int_2'))
    && !/^(fortuner_mirror|landcruiser_mirror)$/i.test(slot)) return;
  const original=mesh.geometry, pos=original.attributes.position;
  if (!pos || pos.count>1500 || !original.attributes.normal) return;
  const local=root.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
  const inverse=local.clone().invert();
  const panes=new Map<Side,{indices:number[];bounds:Box3}>();
  const v=new Vector3();
  for(let i=0;i<pos.count;i++) {
    v.fromBufferAttribute(pos,i).applyMatrix4(local);
    const side=Math.abs(v.x)<.45?'center':v.x>0?'left':'right';
    const pane=panes.get(side) ?? {indices:[] as number[],bounds:new Box3()};
    pane.indices.push(i);pane.bounds.expandByPoint(v);panes.set(side,pane);
  }
  for(const {bounds} of panes.values()) {
    const size=bounds.getSize(v);
    if (size.length()>.48 || size.length()<.035) return;
  }
  const geometry=original.clone();
  mesh.geometry=geometry;
  const screens=new Map<Side,NonNullable<ReturnType<typeof createRearCameraSurface>>>();
  // A combined primitive may contain three independent panes. Copy only the
  // chosen triangles, in vehicle axes, so each feed has its own projection.
  function screen(side:Side,indices:number[],pivot:Vector3) {
    const points:number[]=[], selected=new Set(indices);
    const index=original.index;
    for(let i=0;i<(index?.count??pos.count);i+=3) {
      const tri=[0,1,2].map(j=>index?index.getX(i+j):i+j);
      if (!tri.every(j=>selected.has(j))) continue;
      for(const j of tri) points.push(...v.fromBufferAttribute(pos,j).applyMatrix4(local).toArray());
    }
    if (!points.length) return;
    const face=new BufferGeometry().setAttribute('position',new Float32BufferAttribute(points,3));
    const source=new Mesh(face,mesh.material);
    source.visible=false;
    root.add(source);
    const center=side==='center';
    const camera=new PerspectiveCamera(center?24:34,center?3.2:4/3,.025,150);
    camera.position.copy(pivot);
    if(center)camera.position.z=rearZ;
    else camera.position.z-=.08;
    const surface=createRearCameraSurface(source,camera,new Vector3(0,0,-1),undefined,center?undefined:budget);
    source.removeFromParent();
    face.dispose();
    if(!surface)return;
    root.add(camera);
    surface.mirror.name='driver-'+side+'-mirror-display';
    surface.mirror.material.polygonOffset=true;
    surface.mirror.material.polygonOffsetFactor=-2;
    surface.mirror.material.polygonOffsetUnits=-3;
    screens.set(side,surface);
    return surface;
  }
  return {
    sides:[...panes.keys()],
    active:()=>screens.size>0,
    tick(time:number,compact:boolean,view:Camera,frustum:Frustum) {
      for(const surface of screens.values()) {
        const display=surface.mirror;
        display.updateWorldMatrix(true,false);
        let active=mesh.visible && view.layers.test(display.layers) && frustum.intersectsObject(display);
        for(let node=mesh.parent;active && node;node=node.parent)active=node.visible;
        surface.update({active,elapsedSeconds:time,compact,eye:[0,0,0]});
      }
    },
    apply(p?:CameraPlacement) {
      for(const [side,{indices,bounds}] of panes) {
        const pivot=bounds.getCenter(new Vector3());
        const rotation=new Euler((p?.[`${side}MirrorPitch`]??0)*degree/2,(p?.[`${side}MirrorYaw`]??0)*degree/2,0,'YXZ');
        const move=new Matrix4().makeTranslation(pivot).multiply(new Matrix4().makeRotationFromEuler(rotation))
          .multiply(new Matrix4().makeTranslation(pivot.clone().negate())).multiply(local).premultiply(inverse);
        const pitch=p?.[`${side}MirrorPitch`],yaw=p?.[`${side}MirrorYaw`];
        const current=screens.get(side);
        if(pitch || yaw) {
          const surface=current??screen(side,indices,pivot);
          if(surface) {
            const sign=side==='left'?1:side==='right'?-1:0;
            surface.camera.rotation.set((pitch??0)*degree-(sign ? .065 : 0),(yaw??0)*degree-sign*.23,0,'YXZ');
            const matrix=surface.mirror.matrix;
            matrix.copy(local).multiply(move).multiply(inverse);
            matrix.multiply(new Matrix4().makeTranslation(pivot)).multiply(new Matrix4().makeRotationY(Math.PI));
            surface.mirror.matrixWorldNeedsUpdate=true;
            surface.mirror.forceUpdate=true;
          }
        } else if(current) {
          current.dispose();current.camera.removeFromParent();screens.delete(side);
        }
        for(const i of indices) {
          v.fromBufferAttribute(pos,i).applyMatrix4(move);
          geometry.attributes.position.setXYZ(i,v.x,v.y,v.z);
          v.fromBufferAttribute(original.attributes.normal,i).transformDirection(move);
          geometry.attributes.normal.setXYZ(i,v.x,v.y,v.z);
        }
      }
      geometry.attributes.position.needsUpdate=true;
      geometry.attributes.normal.needsUpdate=true;
      geometry.computeBoundingSphere();
      geometry.computeBoundingBox();
    },
    dispose(){if(mesh.geometry===geometry)mesh.geometry=original;geometry.dispose();},
  };
}

export function prepareCabinTrim(root:Object3D,model:string) {
  const id=model as VehicleModelId, station=GARAGE_STATIONS[id];
  if (station?.kind!=='wheel'||id==='brz') return;
  const release=splitGarageSteering(root,id);
  const glass=Object.hasOwn(mirrorParts,id)
    ? splitVehicleAssembly(root,mirrorParts[id as keyof typeof mirrorParts],'cabin-mirror-glass') : undefined;
  root.updateWorldMatrix(true,true);
  const budget={}, bounds=new Box3(), worldToRoot=root.matrixWorld.clone().invert();
  root.traverse(node=>{
    if (!(node instanceof Mesh)) return;
    if(!node.geometry.boundingBox)node.geometry.computeBoundingBox();
    bounds.union(node.geometry.boundingBox!.clone().applyMatrix4(worldToRoot.clone().multiply(node.matrixWorld)));
  });
  const rearZ=bounds.min.z-.05;
  const panes:NonNullable<ReturnType<typeof glassTrim>>[]=[];
  root.traverse(node=>{
    if (!(node instanceof Mesh)) return;
    const trim=glassTrim(root,node,model,budget,rearZ);
    if (trim) panes.push(trim);
  });
  const parts=station.steeringParts?.flatMap(name=>{
    const obj=root.getObjectByName(name);
    if (!obj?.parent) return [];
    const relative=obj.parent.matrixWorld.clone().invert().multiply(root.matrixWorld);
    return [{obj,relative,base:obj.matrix.clone(),auto:obj.matrixAutoUpdate}];
  })??[];
  const complete=parts.length>0 && parts.length===station.steeringParts?.length;
  const [x,y,z]=station.rim;
  let previous:CameraPlacement|undefined;
  function apply(profile?:CameraPlacement) {
    if(previous===profile)return;
    previous=profile;
    panes.forEach(pane=>pane.apply(profile));
    if(!complete)return;
    const move=new Matrix4().makeTranslation(x,y+(profile?.wheelHeight??0)/1000,z)
      .multiply(new Matrix4().makeRotationX((profile?.wheelTilt??0)*degree))
      .multiply(new Matrix4().makeTranslation(-x,-y,-z));
    for(const {obj,relative,base,auto} of parts) {
      obj.matrixAutoUpdate=profile?false:auto;
      obj.matrix.copy(base);
      if(profile)obj.matrix.premultiply(relative.clone().invert()).premultiply(move).premultiply(relative);
      obj.matrixWorldNeedsUpdate=true;
    }
  }
  const frustum=new Frustum(), clip=new Matrix4();
  function tick(time:number,compact:boolean,view:Camera) {
    if (!previous || !panes.some(pane=>pane.active())) return;
    view.updateWorldMatrix(true,false);
    frustum.setFromProjectionMatrix(clip.multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse));
    for(const pane of panes)pane.tick(time,compact,view,frustum);
  }
  return {apply,tick,steering:complete,sides:[...new Set(panes.flatMap(p=>p.sides))],
    dispose(){apply();panes.forEach(pane=>pane.dispose());glass?.dispose();release?.();}};
}
