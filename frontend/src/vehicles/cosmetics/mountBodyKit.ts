import { Vector3, Mesh, MathUtils, type Object3D } from "three";
import { availableSlots, normalizeBodyKit, type BodyKit, type KitSlot, type KitStyle } from "./bodyKits.ts";
import { fitCoupeBody } from "./coupeFit.ts";
import { trimTravel } from "./kitClearance.ts";

type Part = readonly [name:string, indices:number, vertices?:number];
const mounts: Record<string, Partial<Record<KitSlot, Part[]>>> = {
  brz: {
    spoiler:[["TRUNK_SPOILER",2154,2138]],
    frontBumper:[["Mesh191_body_0",10779,10627]],
    rearBumper:[["BUMPER_REAR",3612,3576]],
    exhaust:[["MUFFLER_LEFT_01",864,862],["MUFFLER_RIGHT_01",864,862],
      ["MUFFLER_LEFT_03",864,854],["MUFFLER_RIGHT_03",864,854]],
  },
  camaro: {
    spoiler:[["TRUNK_WING",3336,1003]],
    frontBumper:[["FRONT_BUMPER",6114,1816]],
    rearBumper:[["REARBUMPER_2",3672,1181]],
    exhaust:[["MUFFLERS",2292]],
  },
  "supra-1998": {
    frontBumper:[["bumper_f0001_3",7965,1841]],
    rearBumper:[["bumper_r0001_3",4104,953]],
  },
};

// Produce a replacement skin from the recipient's own topology. Preserve
// UVs, material slots, parent pivots, damage bindings and all mounting edges.
function replacement(root:Object3D, mesh:Mesh, group:Set<Mesh>, slot:KitSlot, style:KitStyle, nose:number) {
  const stock=mesh.geometry, pos=stock.attributes.position;
  if (!stock.boundingBox) stock.computeBoundingBox();
  const box=stock.boundingBox!;
  const {min,max}=box;
  const axis=slot==="spoiler" ? "y" : "z";
  const direction=slot==="spoiler" ? 1 : slot==="frontBumper" ? nose : -nose;
  const travel=new Float32Array(pos.count);
  const smooth=MathUtils.smoothstep, track=style==="track";
  const depth=max.z-min.z, height=max.y-min.y, width=max.x-min.x;
  if (depth<.01 || height<.01 || width<.01) return;
  for (let i=0;i<pos.count;i++) {
    const across=Math.abs((2*pos.getX(i)-max.x-min.x)/width);
    const up=(pos.getY(i)-min.y)/height;
    const end=direction>0 ? max.z-pos.getZ(i) : pos.getZ(i)-min.z;
    if (slot==="spoiler") {
      const trailing=nose>0 ? pos.getZ(i)-min.z : max.z-pos.getZ(i);
      const tip=1-smooth(trailing/depth,.2,.85);
      travel[i]=smooth(up,.3,.87)*tip*(track ? .066-.025*across**2 : .027+.009*across**2);
    } else if (slot==="exhaust") {
      // Keep the inlet and the muffler can fixed, move only the outlet.
      travel[i]=(1-smooth(end,.006,.077))*(track ? .008+.041*up : .031);
    } else {
      const face=1-smooth(end/depth,.14,.65);
      const skirt=1-smooth(up,.18,.6);
      const profile=track ? .007+.038*smooth(across,.26,.68) : .031;
      travel[i]=profile*face*skirt*(1-smooth(across,.75,.94));
    }
  }
  trimTravel(root,mesh,group,axis,direction,travel);
  if (!travel.some(v=>v>.003)) return;
  const copy=stock.clone(), points=copy.attributes.position;
  for (let i=0;i<pos.count;i++) {
    if (axis==="y") points.setY(i,pos.getY(i)+travel[i]);
    else points.setZ(i,pos.getZ(i)+direction*travel[i]);
  }
  copy.computeVertexNormals();
  const normals=copy.attributes.normal, old=stock.attributes.normal;
  if (old) for (let i=0;i<pos.count;i++) {
    if (!travel[i]) normals.setXYZ(i,old.getX(i),old.getY(i),old.getZ(i));
  }
  copy.computeBoundingBox();
  copy.computeBoundingSphere();
  return copy;
}

export function mountBodyKit(root:Object3D,model:string) {
  const slots=availableSlots(model);
  if (!slots.length) return;
  const groups=new Map<KitSlot,Set<Mesh>>();
  for (const slot of slots) {
    const parts=mounts[model][slot]!;
    const meshes=new Set<Mesh>();
    for (const [name,indices,vertices] of parts) {
      const mesh=root.getObjectByName(name);
      if (mesh instanceof Mesh && mesh.geometry.index?.count===indices &&
        (!vertices || mesh.geometry.attributes.position.count===vertices)) meshes.add(mesh);
    }
    if (meshes.size===parts.length) groups.set(slot,meshes);
  }
  // Export axes vary between models and even between sibling meshes.
  // Resolve each local forward sign once, before driving or panel damage.
  root.updateWorldMatrix(true,true);
  const front=groups.get("frontBumper")?.values().next().value;
  const rear=groups.get("rearBumper")?.values().next().value;
  const center=(m:Mesh)=>{
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    return m.geometry.boundingBox!.getCenter(new Vector3()).applyMatrix4(m.matrixWorld);
  };
  const forward=front && rear ? center(front).sub(center(rear)).normalize() : undefined;
  const signs=new Map<Mesh,number>();
  for (const group of groups.values()) for (const m of group) {
    const along=forward?.dot(new Vector3(0,0,1).transformDirection(m.matrixWorld));
    if (along!==undefined && Math.abs(along)>.95) signs.set(m,Math.sign(along));
  }
  const restore=new Map<KitSlot,()=>void>();
  let releaseBody:(()=>void)|undefined;
  let last=normalizeBodyKit();
  return {
    update(value?:BodyKit) {
      const next=normalizeBodyKit(value,model);
      if (last.coupeBody===next.coupeBody && slots.every(s=>last[s]===next[s])) return;
      // A bumper is shared with the arch. Peel off the width layer before
      // measuring clearance, then refit from the new, unmodified kit.
      releaseBody?.();
      releaseBody=undefined;
      // Re-fit only affected mounts. A changed rear skirt needs the stock
      // outlets during fitting, then the tips must clear the new skirt.
      const dirty = new Set(slots.filter(s=>last[s]!==next[s]));
      if (dirty.has("rearBumper")) dirty.add("exhaust");
      for (const slot of dirty) {
        restore.get(slot)?.();
        restore.delete(slot);
      }
      root.updateWorldMatrix(true,true);
      for (const [slot,group] of groups) {
        if (!dirty.has(slot) || next[slot]==="factory" || Array.from(group).some(m=>!signs.has(m))) continue;
        const changes=Array.from(group,mesh=>({
          mesh, original:mesh.geometry, copy:replacement(root,mesh,group,slot,next[slot],signs.get(mesh)!)
        }));
        if (changes.some(c=>!c.copy)) {
          changes.forEach(c=>c.copy?.dispose());
          continue;
        }
        for (const c of changes) c.mesh.geometry=c.copy!;
        restore.set(slot,()=>{
          for (const {mesh,original,copy} of changes) {
            if (mesh.geometry===copy) mesh.geometry=original;
            copy!.dispose();
          }
        });
      }
      if (model==="brz" && next.coupeBody!=="factory") releaseBody=fitCoupeBody(root,next.coupeBody);
      last=next;
    },
    dispose() {
      releaseBody?.();
      releaseBody=undefined;
      for (const reset of restore.values()) reset();
      restore.clear();
    },
  };
}
