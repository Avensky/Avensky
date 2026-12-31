import {type Camera, DoubleSide, Frustum, Box3, BufferGeometry, Float32BufferAttribute, PerspectiveCamera, Euler, Matrix4, Mesh, Vector3, type Object3D} from 'three';
import {createRearCameraSurface} from './rearViewMirror.ts';
import type {CameraPlacement} from '../../components/camera/cameraPlacement';
import {GARAGE_STATIONS} from '../../game/preview/garageStations.ts';
import {mirrorParts} from './mirrorParts.ts';
import {splitVehicleAssembly,splitGarageSteering} from '../../game/preview/splitGarageSteering.ts';
import type {VehicleModelId} from '../tools/vehicleModelPaths';

import {isElectraGlide} from "../electraFleet.ts";
import {cabinPanes, paneMount, type MirrorSide as Side} from "./cabinPanes.ts";
import {fitVehicleMirrors} from "../tools/vehicleMirrors.ts";
const degree = Math.PI / 180;

// Some exports bake all three faces into a single primitive. Move vertices
// around each pane's own center, leaving housings and the cached GLB untouched.
function glassTrim(root:Object3D, mesh:Mesh, model:string, budget:object, rearZ:number, trial:boolean, claimed:Set<Side>) {
  if (Array.isArray(mesh.material) || !mesh.parent) return;
  const slot=mesh.material.name;
  const dedicated=!trial && (mesh.parent.name==='cabin-mirror-glass' ||
    /^(MIRROR_(LEFT|RIGHT)_GLASS|REARVIEW_MIRROR)$/i.test(mesh.name) ||
    (/^mirror(?:[._]\d+)?$/i.test(slot) && (model!=='supra-1998'||mesh.name==='int_2')) ||
    /^(fortuner_mirror|landcruiser_mirror)$/i.test(slot));
  if (!dedicated && !mesh.material.userData.mirrorFace && !mesh.material.userData.mirrorMask) return;
  const original=mesh.geometry, pos=original.attributes.position;
  const mount=paneMount(mesh,root);
  if(!mount) return;
  const {anchor,bind}=mount;
  // Both Electra panes are rigid children of the raked steering mount.
  // Measure and render in that frame, even if the driver looks in mid-turn.
  const handlebar=trial && isElectraGlide(model) && mesh.parent.name==="STEER";
  const frame=handlebar ? mesh.parent : root;
  const local=frame.matrixWorld.clone().invert().multiply(anchor.matrixWorld);
  if(bind) local.multiply(bind);
  // The narrower fixed fairing on the ZX-6R also places both panes inside
  // the usual car-sized center band. Its glass stays on the body.
  const narrow=handlebar || model==="review-kawasaki-ninja-zx-6r";
  const panes=cabinPanes(mesh,local,dedicated,narrow ? .23 : undefined);
  if (!panes) return;
  for (const key of claimed) panes.delete(key);
  if (!panes.size) return;
  for (const key of panes.keys()) claimed.add(key);
  const inverse=local.clone().invert(), currentLocal=new Matrix4(), v=new Vector3();
  // Only adjustable glass needs a local buffer for physical tilt.
  const geometry=!trial && !mesh.material.userData.mirrorMask && original.attributes.normal
    ? original.clone() : undefined;
  if (geometry) mesh.geometry=geometry;
  const screens=new Map<Side,NonNullable<ReturnType<typeof createRearCameraSurface>>>();
  // A combined primitive may contain three independent panes. Copy only the
  // chosen triangles, in vehicle axes, so each feed has its own projection.
  function screen(side:Side,triangles:number[],pivot:Vector3) {
    const points:number[]=[];
    for (const j of triangles) points.push(...v.fromBufferAttribute(pos,j).applyMatrix4(local).toArray());
    if (!points.length) return;
    const face=new BufferGeometry().setAttribute('position',new Float32BufferAttribute(points,3));
    const source=new Mesh(face,mesh.material);
    source.visible=false;
    frame.add(source);
    const center=side==='center';
    const camera=new PerspectiveCamera(center?24:34,center?3.2:4/3,.025,150);
    camera.position.copy(pivot);
    if(center)camera.position.z=rearZ;
    else camera.position.z-=.08;
    const surface=createRearCameraSurface(source,camera,new Vector3(0,0,-1),undefined,center?undefined:budget);
    source.removeFromParent();
    face.dispose();
    if(!surface)return;
    // Keep vehicles behind a tall commercial mirror in proportion. Preserve
    // the normal side sensor's horizontal field without adding a spot camera.
    if(!center && !Array.isArray(mesh.material) && mesh.material.userData.mirrorMask) {
      const size=surface.mirror.geometry.boundingBox!.getSize(v);
      if (size.y>size.x) {
        const halfWidth=Math.tan(camera.fov*degree/2)*camera.aspect;
        camera.aspect=Math.max(.32,size.x/size.y);
        camera.fov=2*Math.atan(halfWidth/camera.aspect)/degree;
        camera.updateProjectionMatrix();
      }
    }
    frame.add(camera);
    surface.mirror.name='driver-'+side+'-mirror-display';
    // Right-hand panes can be exported with reversed winding.
    surface.mirror.material.side=DoubleSide;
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
      if (!screens.size) return;
      let node: Object3D | null=mesh;
      while (node && node!==root && node.visible) node=node.parent;
      // A detached door must not leave a floating image on the car.
      anchor.updateWorldMatrix(true,false);
      currentLocal.copy(frame.matrixWorld).invert().multiply(anchor.matrixWorld);
      if(bind) {
        currentLocal.multiply(bind);
        if(node===root) {
          node=anchor;
          while (node && node!==root && node.visible) node=node.parent;
        }
      }
      const aligned=node===root && mesh.geometry===(geometry??original) &&
        currentLocal.elements.every((e,i)=>Math.abs(e-local.elements[i])<.001);
      for(const surface of screens.values()) {
        const display=surface.mirror;
        display.updateWorldMatrix(true,false);
        let active=aligned && view.layers.test(display.layers) && frustum.intersectsObject(display);
        for(let parent:Object3D|null=root;active && parent;parent=parent.parent)active=parent.visible;
        surface.update({active,elapsedSeconds:time,compact,eye:[0,0,0]});
      }
    },
    apply(p:CameraPlacement|undefined, driving:boolean) {
      for(const [side,{indices,bounds,triangles}] of panes) {
        const pivot=bounds.getCenter(new Vector3());
        const rotation=new Euler((p?.[`${side}MirrorPitch`]??0)*degree/2,(p?.[`${side}MirrorYaw`]??0)*degree/2,0,'YXZ');
        const move=new Matrix4().makeTranslation(pivot).multiply(new Matrix4().makeRotationFromEuler(rotation))
          .multiply(new Matrix4().makeTranslation(pivot.clone().negate())).multiply(local).premultiply(inverse);
        const pitch=p?.[`${side}MirrorPitch`],yaw=p?.[`${side}MirrorYaw`];
        const current=screens.get(side);
        if(driving || pitch || yaw) {
          const surface=current??screen(side,triangles,pivot);
          if(surface) {
            const sign=side==='left'?1:side==='right'?-1:0;
            surface.camera.rotation.set((pitch??0)*degree-(sign ? .065 : 0),(yaw??0)*degree-sign*.23,0,'YXZ');
            const matrix=surface.mirror.matrix;
            if(geometry) matrix.copy(local).multiply(move).multiply(inverse);
            else matrix.identity();
            matrix.multiply(new Matrix4().makeTranslation(pivot)).multiply(new Matrix4().makeRotationY(Math.PI));
            surface.mirror.matrixWorldNeedsUpdate=true;
            surface.mirror.forceUpdate=true;
          }
        } else if(current) {
          current.dispose();current.camera.removeFromParent();screens.delete(side);
        }
        if (!geometry) continue;
        for(const i of indices) {
          v.fromBufferAttribute(pos,i).applyMatrix4(move);
          geometry.attributes.position.setXYZ(i,v.x,v.y,v.z);
          v.fromBufferAttribute(original.attributes.normal,i).transformDirection(move);
          geometry.attributes.normal.setXYZ(i,v.x,v.y,v.z);
        }
      }
      if (!geometry) return;
      geometry.attributes.position.needsUpdate=true;
      geometry.attributes.normal.needsUpdate=true;
      geometry.computeBoundingSphere();
      geometry.computeBoundingBox();
    },
    dispose(){if(mesh.geometry===geometry)mesh.geometry=original;geometry?.dispose();},
  };
}

export function prepareCabinTrim(root:Object3D,model:string,trial=false) {
  const id=model as VehicleModelId, station=trial?undefined:GARAGE_STATIONS[id];
  if ((!trial && station?.kind!=='wheel')||id==='brz') return;
  const release=trial ? undefined : splitGarageSteering(root,id);
  const glass=!trial && Object.hasOwn(mirrorParts,id)
    ? splitVehicleAssembly(root,mirrorParts[id as keyof typeof mirrorParts],'cabin-mirror-glass') : undefined;
  const unfit=trial ? undefined : fitVehicleMirrors(root,model);
  root.updateWorldMatrix(true,true);
  const budget={}, bounds=new Box3(), worldToRoot=root.matrixWorld.clone().invert();
  root.traverse(node=>{
    if (!(node instanceof Mesh)) return;
    if(!node.geometry.boundingBox)node.geometry.computeBoundingBox();
    bounds.union(node.geometry.boundingBox!.clone().applyMatrix4(worldToRoot.clone().multiply(node.matrixWorld)));
  });
  const rearZ=bounds.min.z-.05;
  const claimed=new Set<Side>();
  const panes:NonNullable<ReturnType<typeof glassTrim>>[]=[];
  root.traverse(node=>{
    if (!(node instanceof Mesh)) return;
    const trim=glassTrim(root,node,model,budget,rearZ,trial,claimed);
    if (trim) panes.push(trim);
  });
  const wheel=station?.kind==="wheel" ? station : undefined;
  const parts=wheel?.steeringParts?.flatMap(name=>{
    const obj=root.getObjectByName(name);
    if (!obj?.parent) return [];
    const relative=obj.parent.matrixWorld.clone().invert().multiply(root.matrixWorld);
    return [{obj,relative,base:obj.matrix.clone(),auto:obj.matrixAutoUpdate}];
  })??[];
  const complete=parts.length>0 && parts.length===wheel?.steeringParts?.length;
  const [x,y,z]=wheel?.rim??[0,0,0];
  let previous:CameraPlacement|undefined, wasDriving=false;
  function apply(profile?:CameraPlacement,driving=false) {
    if(previous===profile && driving===wasDriving)return;
    previous=profile; wasDriving=driving;
    panes.forEach(pane=>pane.apply(profile,driving));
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
    if (!panes.some(pane=>pane.active())) return;
    view.updateWorldMatrix(true,false);
    frustum.setFromProjectionMatrix(clip.multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse));
    for(const pane of panes)pane.tick(time,compact,view,frustum);
  }
  return {apply,tick,steering:complete,sides:[...new Set(panes.flatMap(p=>p.sides))],
    dispose(){apply();panes.forEach(pane=>pane.dispose());unfit?.();glass?.dispose();release?.();}};
}
