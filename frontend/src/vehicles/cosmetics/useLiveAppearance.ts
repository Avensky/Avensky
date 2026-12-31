import { fitVehicleMirrors } from "../tools/vehicleMirrors";
import { usePlayerPlate } from "./usePlayerPlate";
import { displayPlate } from "./plateStyle";
import {useWindowTint} from "./useWindowTint";
import {applyWindowTone} from "../../game/preview/windowTones";
import { useLayoutEffect } from "react";
import { cabinSeatMeshes, fitCabin } from "../../game/preview/cabinMount";
import { useCabinLayout } from "../../game/heroes/cabinLayout";
import { useKits } from "../nitrousInventory";
import { brzCargoProp } from "./garageCargo";
import { useCabinControls } from "../../components/camera/cabinControls";
import { isLocalDriverView } from "../cockpit/driverView";
import { prepareCabinTrim } from "../cockpit/cabinTrim";
import { driverCabinProfile } from "../cockpit/brzWheelPosition";
import { mountLicensePlate } from "./licensePlate";
import { VehicleFlags } from "../../store/input/protocol/inputMasks";
import { mountWorkshopPaint } from "./panelFinish";
import { useConnectionView, useMotionView } from "../../store/session/networkViews";
import {shallow} from 'zustand/vanilla/shallow';
import {useShallow} from 'zustand/react/shallow';
import { useFrame } from "@react-three/fiber";
import { useUIStore } from "../../store/menus/uiStore";
import { normalizeHeroAppearance,useHeroLoadouts } from "./heroLoadouts";
import { useEffect, useMemo, useRef, type RefObject } from "react";
import { Mesh, MeshPhysicalMaterial, MeshStandardMaterial, type Object3D, type Material } from "three";
import {snapshotEntity} from "../../store/session/networkStore";
import { applyShowroomPaint, applyShowroomHighlights, hasVehicleFinish } from "../../game/preview/garageVehiclePaint";
import { createVehicleMaterial,isVehicleWindowMaterial } from "../tools/vehicleMaterials";
import {useRenderSettingsStore} from '../../store/presentation/renderSettingsStore';
import { FACTORY_APPEARANCE, type HeroAppearance } from "./heroLoadouts";
import { vehiclePresentationName } from "../vehiclePresentation";
import { applyGarageRims } from "./garageRims";
import { mountGarageWrap } from "./garageWrap";

// Gameplay wheels are siblings of the moving body. SocketCar also has an
// assembly wrapper. Never climb into a shared scene or another car's wheels.
function wheelRoot(visual: Object3D, model: string, id: string) {
 const assembly=visual.parent?.parent;
 const name=vehiclePresentationName(id);
 const presentation=assembly?.name===name ? assembly : assembly?.parent;
 return presentation?.name===name && presentation.userData.vehicleId===model ? presentation : visual;
}

function updateLights(plate: ReturnType<typeof mountLicensePlate>, panels: ReturnType<typeof mountWorkshopPaint>, entityId?: string) {
  if (!plate && !panels) return;
  const { snapshot, playerId } = useMotionView.getState();
  const mask = snapshotEntity(snapshot, entityId ?? playerId)?.vehicle_mask ?? 0;
  const on = useRenderSettingsStore.getState().vehicleLights && Boolean(mask & VehicleFlags.HEADLIGHTS);
  plate?.setNight(on);
  panels?.setLights(on);
}

// Snapshots allocate new nested objects even when every setting matches.
// Reuse equal choices so motion packets do not remount a fitted car.
function createAppearanceSelector() {
  let last:HeroAppearance['wheels'];
  let parts:HeroAppearance['ae86_parts'];
  return (value:HeroAppearance)=>{
   if (value.ae86_parts && value.ae86_parts !== parts) {
     if (parts && shallow(parts,value.ae86_parts)) value={...value,ae86_parts:parts};
     else parts=value.ae86_parts;
   }
   const next=value.wheels;
   if (!next || next===last) return value;
   if (last && shallow(last.front,next.front) && shallow(last.rear,next.rear)) return {...value,wheels:last};
   last=next;
   return value;
  };
}

function appearanceOwner(local: string | null | undefined, entityId?: string) {
 return local && (!entityId || entityId===local) ? local : undefined;
}

// Only the driver's body needs to precede PlayerCameraControls (-1).
// Keep remote poses at the roster's normal handoff point so a replacement
// vehicle has its rims and damage state before it takes over the exterior.
export function useDriverPosePriority(entityId?: string) {
 return useConnectionView(s=>appearanceOwner(s.playerId,entityId) ? -20 : 0);
}

/** Snapshot appearance is authoritative. Clone only this instance's body paint;
 * never recolor cached GLTF materials or another player's vehicle. */
export function useLiveAppearance(ref: RefObject<Object3D|null>, model:string, entityId?:string) {
 const lowDetail=useRenderSettingsStore(s=>s.lowDetail);
 const inFleet=useMotionView(s=>(s.snapshot?.entities.length??0)>=3);
 const simplifyTransmission=lowDetail||inFleet;
 const changing=useUIStore(s=>s.overlay === "vehicle_select");
 const local=useConnectionView(s => s.playerId);
 const preview=useHeroLoadouts(s=>s.loadouts[model]);
 const stableAppearance=useMemo(()=>createAppearanceSelector(),[]);
 const confirmed=useMotionView(useShallow(s=>stableAppearance(snapshotEntity(s.snapshot,entityId??s.playerId)?.appearance??FACTORY_APPEARANCE)));
 const registration=usePlayerPlate(entityId && entityId!==local ? entityId : undefined);
 const owner=appearanceOwner(local,entityId);
 // The visual group is in the measured scene frame, above the imported
 // vehicle root and independent of every wheel, including on SocketCar.
 const {tone}=useWindowTint(owner ? model : undefined);
 const layout=useCabinLayout(s=>owner ? s[model] : undefined);
 const style=useKits(s=>owner ? s[model]?.style : undefined);
 const trunk=owner && model==="brz" && preview?.trunkProp==="blue-bottle";
 useLayoutEffect(()=>{
   const root=ref.current;
   if (!root || !layout || !style) return;
   const release=fitCabin(root,model,cabinSeatMeshes(root,model),layout,style);
   const cargo=trunk ? brzCargoProp(style) : undefined;
   if (cargo) root.add(cargo);
   return ()=>{
     release?.();
     cargo?.removeFromParent();
     cargo?.geometry.dispose();
     cargo?.material.dispose();
   };
 },[ref,model,layout,style,trunk,owner]);
 const selected=changing && (!entityId || entityId===local) ? preview??FACTORY_APPEARANCE : confirmed;
 const appearance=useMemo(()=>normalizeHeroAppearance(selected),[selected]);
 // Expose only the current instance-owned window materials. View rigs can
 // clear their own glass without touching the cached GLB or another car.
 const glassMaterials=useRef(new Set<MeshPhysicalMaterial>());
 const applied=useRef<{root:Object3D;visual:Object3D;model:string;tone:string;owner?:string;entityId?:string;simplifyTransmission:boolean;appearance:HeroAppearance;registration:string;panels:ReturnType<typeof mountWorkshopPaint>;plate:ReturnType<typeof mountLicensePlate>;cabin?:ReturnType<typeof prepareCabinTrim>;restore:()=>void}|null>(null);
 useEffect(()=>{const state=applied,glass=glassMaterials;return()=>{state.current?.restore();state.current=null;glass.current.clear();};},[]);
 // R3F may attach the owned primitive after React layout effects. Apply once
 // on the first ready frame, then only when the authoritative loadout changes.
 useFrame(({clock,size,camera})=>{
  const root=ref.current,visual=root?.children[0];
  if(!root||!visual)return;
  const driving=!!owner && model!=="brz" && !changing && isLocalDriverView(owner);
  const profile=driving ? driverCabinProfile(owner) : undefined;
  const last=applied.current;
  if(last?.root===root&&last.visual===visual&&last.model===model&&last.tone===tone&&last.owner===owner&&last.entityId===entityId&&last.appearance===appearance&&last.simplifyTransmission===simplifyTransmission){
   last.cabin?.apply(profile,driving);
   last.cabin?.tick(clock.elapsedTime,size.width<1000,camera);
   if (last.registration !== registration) {
     last.plate?.update(displayPlate(appearance, registration));
     last.registration = registration;
   }
   updateLights(last.plate, last.panels, entityId);
   return;
  }
  applied.current?.restore();
  glassMaterials.current.clear();
  const originals=new Map<Mesh,Material|Material[]>(),owned=new Map<Material,Map<boolean,Material>>();
  const own=(material:Material,object:Mesh)=>{
   if(!(material instanceof MeshStandardMaterial))return material;
   const windowGlass=isVehicleWindowMaterial(material.name,object,model);
   const simpleGlass=simplifyTransmission&&material instanceof MeshPhysicalMaterial&&material.transmission>0;
   if(!windowGlass&&!simpleGlass&&!hasVehicleFinish(material.name,model))return material;
   let variants=owned.get(material);if(!variants){variants=new Map();owned.set(material,variants);}
   const existing=variants.get(windowGlass);if(existing)return existing;
   const clone=windowGlass?createVehicleMaterial(material,true,model):material.clone();
   if(windowGlass&&clone instanceof MeshPhysicalMaterial)glassMaterials.current.add(clone);
   if(simpleGlass&&clone instanceof MeshPhysicalMaterial){
    // Transmission asks Three to render the opaque scene into a second target.
    // Tinted glass keeps the local cockpit transparent in a crowded fight.
    if(/glass|lens|window|windshield/i.test(clone.name)){
     clone.transparent=true;clone.opacity=Math.min(clone.opacity,.42);clone.depthWrite=false;clone.forceSinglePass=true;
    }
    clone.transmission=0;
   }
   variants.set(windowGlass,clone);return clone;
  };
  root.traverse(object=>{
   if(!(object instanceof Mesh))return;
   if(object.parent?.name==="garage-cabin-nitrous" || object.name==="garage-cargo-blue-bottle") return;
   const original=object.material;
   const next=Array.isArray(original)?original.map(material=>own(material,object)):own(original,object);
   if(next===original)return;
   originals.set(object,original);object.material=next;
  });
  applyWindowTone(glassMaterials.current,tone);
  const panels = mountWorkshopPaint(root,model);
  void panels?.update(appearance);
  applyShowroomPaint(root,model,"factory",appearance.body==="factory"?undefined:appearance.body);
  applyShowroomHighlights(root,.45,appearance.finish,appearance.metallic,model);
  const print=owner ? mountGarageWrap(root,model,appearance.wrap,{crop:appearance.wrapCrop}) : undefined;
  // Remote full rigs use only the authoritative pair. Never promote an
  // instanced car or borrow the local player's workshop draft.
  const wheelOwner=owner ?? (appearance.wheels ? entityId : undefined);
  const releaseRims=wheelOwner ? applyGarageRims(wheelRoot(root,model,wheelOwner),model,appearance.rimStyle,appearance.rimColor,root,appearance.wheels) : undefined;
  const plate = mountLicensePlate(root, model, displayPlate(appearance, registration));
  updateLights(plate, panels, entityId);
  const cabin=owner ? prepareCabinTrim(root,model) : undefined;
  const releaseMirrors = cabin ? undefined : fitVehicleMirrors(root, model);
  if(cabin){
    cabin.apply(profile,driving);
    cabin.tick(clock.elapsedTime,size.width<1000,camera);
    useCabinControls.setState({driver:owner,steering:cabin.steering,sides:cabin.sides});
  }
  applied.current={cabin,tone,root,visual,model,owner,entityId,simplifyTransmission,appearance,registration,panels,plate,restore:()=>{
   releaseMirrors?.();
   if(cabin){
    cabin.dispose();
    if(useCabinControls.getState().sides===cabin.sides)useCabinControls.setState({driver:undefined,steering:false,sides:[]});
   }
   plate?.dispose();
   print?.dispose();
   panels?.dispose();
   releaseRims?.();
   for(const [mesh,material]of originals)mesh.material=material;
   for(const variants of owned.values())for(const material of variants.values())material.dispose();
  }};
 });
 return glassMaterials;
}
