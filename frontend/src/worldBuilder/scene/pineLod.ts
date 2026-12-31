import { Color, Vector3, type Camera, type InstancedBufferAttribute, type InstancedMesh } from "three";
import type { LayoutObject } from "../document/layoutDocument.ts";

// Each level has room for every tree. Only upload its occupied prefix,
// even if the last update was skipped because that batch was off camera.
export function uploadInstances(attribute: InstancedBufferAttribute, count: number) {
  attribute.clearUpdateRanges();
  if (!count) return;
  attribute.addUpdateRange(0,count*attribute.itemSize);
  attribute.needsUpdate = true;
}

// Start with the authored transforms in the full-detail batch. Moving a tree
// copies its current wind shear and color, then fills its old slot from the
// tail. Nothing disappears between levels, even on a camera teleport.
export function pineBatches(items: LayoutObject[], near: InstancedMesh, far: InstancedMesh) {
  const meshes = [near,far];
  const level = new Uint8Array(items.length);
  const slot = Uint32Array.from(items,(_,i)=>i);
  const source = [slot.slice(),new Uint32Array(items.length)];
  const eye = new Vector3(), last = new Vector3(Infinity,Infinity,Infinity);
  const radii = items.map(({size:[w,h,d]})=>Math.max(90,9*h,18*w,18*d));
  let previousZoom = 0;
  // Both draws retain the whole grove's conservative bound. Wind displaces
  // the crown while the base stays planted. Do not cull a newly moved tree
  // with the previous membership's sphere.
  near.computeBoundingSphere();
  near.boundingSphere!.radius += items.reduce((max,o)=>Math.max(max,o.size[1]),0);
  far.boundingSphere = near.boundingSphere!.clone();
  far.setColorAt(0,new Color());
  far.count = 0;
  far.visible = false;

  function copy(from: number, i: number, to: number, j: number) {
    const a = meshes[from], b = meshes[to];
    b.instanceMatrix.copyAt(j,a.instanceMatrix,i);
    b.instanceColor!.copyAt(j,a.instanceColor!,i);
    const index = source[from][i];
    source[to][j] = index;
    slot[index] = j;
    level[index] = to;
  }

  function update(camera: Camera) {
    camera.getWorldPosition(eye);
    near.worldToLocal(eye);
    // Account for a zoomed perspective view. Keep a band between switching
    // distances so a parked camera cannot flicker between mesh levels.
    const zoom = Math.max(1,camera.projectionMatrix.elements[5]/1.57);
    if (last.distanceToSquared(eye)<4 && Math.abs(zoom-previousZoom)<.02) return 0;
    previousZoom = zoom;
    last.copy(eye);
    let moved = 0;
    for (let i=0; i<items.length; i++) {
      const [x,y,z] = items[i].position;
      const d2 = (eye.x-x)**2 + (eye.y-y-items[i].size[1]/2)**2 + (eye.z-z)**2;
      const from = level[i], to = 1-from;
      const radius = radii[i]*zoom*(from===0 ? 1.2 : 1);
      if ((d2>radius*radius ? 1 : 0) === from) continue;
      const oldSlot = slot[i], tail = --meshes[from].count;
      copy(from,oldSlot,to,meshes[to].count++);
      if (tail!==oldSlot) copy(from,tail,from,oldSlot);
      moved++;
    }
    if (moved) for (const mesh of meshes) {
      mesh.visible = mesh.count>0;
      uploadInstances(mesh.instanceColor!,mesh.count);
      uploadInstances(mesh.instanceMatrix,mesh.count);
    }
    return moved;
  }
  return { update, level, slot, meshes };
}
