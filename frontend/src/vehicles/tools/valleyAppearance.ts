import { Mesh, MeshStandardMaterial, type BufferGeometry, type Object3D } from "three";
import type { PickupPatrol } from "../cosmetics/pickupPatrol.ts";
import { DEFAULT_WINDOW_TONE, WINDOW_TONES } from "../../game/preview/windowTones.ts";
import { serviceBarColors, valleyService } from "../valley/services.ts";
import { servicePrint } from "../valley/servicePrint.ts";
import { mountAnimalCarrier } from "../valley/animalCarrier.ts";

const attachments = ["BrushGuard", "Lightbar", "Valley_Print"] as const;

const transportAttachments = [
  "Bumper2", "Lightbar", "Marking_Body",
  "Marking_Door_FL", "Marking_Door_FR", "Marking_Door_RL", "Marking_Door_RR",
] as const;

// Every instance starts unmarked, including traffic and other players without
// a local copy key. Never change the shared GLTF cache when fitting one vehicle.
export function prepareValleySurfaces(root: Object3D, tactical=false) {
  const undo: (()=>void)[] = [];
  for (const name of tactical ? transportAttachments : attachments) {
    const part = root.getObjectByName(name);
    if (!part) continue;
    const visible = part.visible;
    part.visible = false;
    undo.push(()=>{ part.visible = visible; });
  }
  root.traverse(node=>{
    if (!(node instanceof Mesh) || !(node.material instanceof MeshStandardMaterial)) return;
    const original = node.material;
    const cabin = original.name === (tactical ? "Tactical Glass" : "Glass");
    if (!cabin && (tactical || original.name !== "Clear")) return;
    const glass = original.clone();
    glass.transparent = true;
    glass.depthWrite = false;
    glass.forceSinglePass = true;
    if (cabin) {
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

export function mountValleyAppearance(root: Object3D, parts?: PickupPatrol, tactical=false) {
  const names = tactical ? transportAttachments : attachments;
  const [guard, bar, ...panels] = names.map(name=>root.getObjectByName(name));
  if (!guard || !bar) return;
  const prints: Mesh<BufferGeometry, MeshStandardMaterial>[] = [];
  for (const panel of panels) {
    if (!(panel instanceof Mesh) || !(panel.material instanceof MeshStandardMaterial)) return;
    prints.push(panel);
  }
  const undo: (()=>void)[] = [];
  const set = (node:Object3D, visible:boolean) => {
    const prior = node.visible;
    undo.push(()=>{ node.visible = prior; });
    node.visible = visible;
  };
  set(guard, !!parts?.guard);
  set(bar, !!parts?.lightbar);
  const source = prints[0].material;
  const service = !tactical && parts?.graphics ? valleyService(parts.service) : undefined;
  const map = !parts?.graphics || !source.map ? undefined :
    service ? servicePrint(service,source.map.channel) : source.map.clone();
  for (const print of prints) set(print, !!map);
  if (map) {
    if (service?.id==="animal") {
      const remove = mountAnimalCarrier(root);
      if (remove) undo.push(remove);
    }
    // Every hinged panel uses the same sheet. Clone it once per vehicle so
    // two owned copies can show different markings at the same time.
    const ink = source.clone();
    if (parts?.policeGraphics) map.offset.y = .5;
    map.needsUpdate = true;
    ink.map = map;
    ink.polygonOffset = true;
    ink.polygonOffsetFactor = -1;
    ink.polygonOffsetUnits = -1;
    undo.push(()=>{ ink.dispose(); map.dispose(); });
    for (const print of prints) {
      const prior = print.material;
      print.material = ink;
      undo.push(()=>{ print.material = prior; });
    }
  }
  const colors = !tactical && parts?.serviceLightbar ? serviceBarColors[parts.serviceLightbar] : undefined;
  const emitters: { lens: MeshStandardMaterial; first: boolean }[] = [];
  if (parts?.lightbar) bar.traverse(node=>{
    if (!(node instanceof Mesh) || !(node.material instanceof MeshStandardMaterial)) return;
    const original = node.material;
    const name = original.name;
    if (!["beaconL","beaconR","redCover","blueCover"].includes(name)) return;
    const left = name === "beaconL" || name === "redCover";
    const first = colors || parts.policeLightbar ? left : !left;
    const color = colors?.[left ? 0 : 1];
    const lens = original.clone();
    const cover = name.endsWith("Cover");
    lens.color.setHex(color ?? (first ? 0xaf0a1b : 0x0e41a4));
    if (cover) {
      lens.depthWrite = false;
      lens.forceSinglePass = true;
    } else {
      lens.emissive.setHex(color ?? (first ? 0xff1428 : 0x146bff));
      lens.emissiveIntensity = 0;
      if (tactical) fitTransportBar(lens);
      emitters.push({lens,first});
    }
    node.material = lens;
    undo.push(()=>{ node.material = original; lens.dispose(); });
  });
  return {
    update(time:number,on:boolean,reduced:boolean) {
      const phase = time % 1.08 < .54;
      for (const {lens,first} of emitters) {
        lens.emissiveIntensity = !on ? 0 : reduced ? 2 : phase === first ? 3.8 : .15;
      }
      return on && !reduced && emitters.length > 0;
    },
    dispose() { for (const restore of undo.splice(0)) restore(); }
  };
}

// Four separate banks on the original front and rear bar faces. The shader
// modulates the per-copy beacon output, including the steady-light setting.
function fitTransportBar(lens: MeshStandardMaterial) {
  lens.customProgramCacheKey = () => "tactical-bar-v1";
  lens.onBeforeCompile = shader => {
    shader.vertexShader = "varying vec2 panelPosition;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", `#include <begin_vertex>
        float x=abs(position.x);
        panelPosition=vec2((x-(x>.4 ? .59976 : .20648))/(x>.4 ? .12325 : .11784),
          (position.y-.04389)/.07063);`);
    shader.fragmentShader = "varying vec2 panelPosition;\n" + shader.fragmentShader.replace(
      "#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        vec2 edge=abs(panelPosition);
        vec2 grid=panelPosition*vec2(3.,1.5)+vec2(0.,.5);
        vec2 uv=fract(grid)-.5;
        vec2 span=fwidth(grid);
        float detail=1.-smoothstep(.23,.65,max(span.x,span.y));
        float chip=mix(.45,1.-smoothstep(.14,.42,length(uv)),detail);
        float face=1.-smoothstep(.84,.99,max(edge.x,edge.y));
        diffuseColor.rgb*=.38+face*(.26+.36*chip);
        totalEmissiveRadiance*=.075+face*(.12+1.48*chip);
        totalEmissiveRadiance+=vec3(.22*face*chip*chip*min(1.,length(emissive)));`);
  };
}
