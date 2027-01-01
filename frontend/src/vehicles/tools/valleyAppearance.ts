import { Mesh, MeshStandardMaterial, type Object3D } from "three";
import type { PickupPatrol } from "../cosmetics/pickupPatrol.ts";
import { DEFAULT_WINDOW_TONE, WINDOW_TONES } from "../../game/preview/windowTones.ts";

const attachments = ["BrushGuard", "Lightbar", "Valley_Print"] as const;

// Every instance starts unmarked, including traffic and other players without
// a local copy key. Never change the shared GLTF cache when fitting one SUV.
export function prepareValleySurfaces(root: Object3D) {
  const undo: (()=>void)[] = [];
  for (const name of attachments) {
    const part = root.getObjectByName(name);
    if (!part) continue;
    const visible = part.visible;
    part.visible = false;
    undo.push(()=>{ part.visible = visible; });
  }
  root.traverse(node=>{
    if (!(node instanceof Mesh) || !(node.material instanceof MeshStandardMaterial)) return;
    const original = node.material;
    if (original.name !== "Glass" && original.name !== "Clear") return;
    const glass = original.clone();
    glass.transparent = true;
    glass.depthWrite = false;
    glass.forceSinglePass = true;
    if (original.name === "Glass") {
      const tone = WINDOW_TONES[DEFAULT_WINDOW_TONE];
      glass.userData.cabinWindow = true;
      glass.color.set(tone.color);
      glass.opacity = tone.opacity;
      glass.roughness = tone.roughness;
    }
    node.material = glass;
    undo.push(()=>{node.material = original; glass.dispose();});
  });
  return ()=>{ for (const restore of undo.splice(0)) restore(); };
}

export function mountValleyAppearance(root: Object3D, parts?: PickupPatrol) {
  const [guard, bar, art] = attachments.map(name=>root.getObjectByName(name));
  if (!guard || !bar || !(art instanceof Mesh) || !(art.material instanceof MeshStandardMaterial)) return;
  const undo: (()=>void)[] = [];
  const set = (node:Object3D, visible:boolean) => {
    const prior = node.visible;
    undo.push(()=>{ node.visible = prior; });
    node.visible = visible;
  };
  set(guard, !!parts?.guard);
  set(bar, !!parts?.lightbar);
  set(art, !!parts?.graphics);
  if (parts?.graphics && art.material.map) {
    const original = art.material;
    const ink = original.clone();
    const map = art.material.map.clone();
    // Upper and lower halves hold two independently lettered left/right pairs.
    map.offset.y = parts.policeGraphics ? .5 : 0;
    map.needsUpdate = true;
    ink.map = map;
    ink.polygonOffset = true;
    ink.polygonOffsetFactor = -1;
    ink.polygonOffsetUnits = -1;
    art.material = ink;
    undo.push(()=>{ art.material = original; ink.dispose(); map.dispose(); });
  }
  const emitters: { lens: MeshStandardMaterial; red: boolean }[] = [];
  if (parts?.lightbar) bar.traverse(node=>{
    if (!(node instanceof Mesh) || !(node.material instanceof MeshStandardMaterial)) return;
    const original = node.material;
    const name = original.name;
    if (!["beaconL","beaconR","redCover","blueCover"].includes(name)) return;
    const left = name === "beaconL" || name === "redCover";
    const red = parts.policeLightbar ? left : !left;
    const lens = original.clone();
    const cover = name.endsWith("Cover");
    lens.color.setHex(red ? 0xaf0a1b : 0x0e41a4);
    if (cover) {
      lens.depthWrite = false;
      lens.forceSinglePass = true;
    } else {
      lens.emissive.setHex(red ? 0xff1428 : 0x146bff);
      lens.emissiveIntensity = 0;
      emitters.push({lens,red});
    }
    node.material = lens;
    undo.push(()=>{ node.material = original; lens.dispose(); });
  });
  return {
    update(time:number,on:boolean,reduced:boolean) {
      const phase = time % 1.08 < .54;
      for (const {lens,red} of emitters) {
        lens.emissiveIntensity = !on ? 0 : reduced ? 2 : phase === red ? 3.8 : .15;
      }
      return on && !reduced && emitters.length > 0;
    },
    dispose() { for (const restore of undo.splice(0)) restore(); }
  };
}
