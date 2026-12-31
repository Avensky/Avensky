import { garageCopyKey, readGarageValue, subscribeGarageCopies } from "../../net/garageCopyContext.ts";
import type {VehicleDetail} from "../preview/vehicleDetailViews";
import {create} from "zustand";
import {validBrzCabinColors,type BrzCabinColors} from "../preview/brzCabin";

export type VehicleStudioPart="door-left"|"door-right"|"hood"|"trunk"|"headlights";
export type VehicleStudioPartState=Record<VehicleStudioPart,boolean>;
export type VehicleStudioTab="engine"|"tuning"|"abilities"|"performance"|"paint"|"body"|"lighting"|"studio";
export type MarineLamp="navigation"|"searchlights";
const CLOSED:VehicleStudioPartState={"door-left":false,"door-right":false,hood:false,trunk:false,headlights:false};
const DARK={navigation:false,searchlights:false};
const cabinKey=()=>garageCopyKey("brz","avensky-brz-cabin-colors-v1");
const cabinColors=new Map<string,BrzCabinColors>();
type Transmission="manual"|"automatic";
const transmissions=new Map<string,Map<string,Transmission>>();
function readCabinColors():BrzCabinColors {
 try { return validBrzCabinColors(JSON.parse(readGarageValue(cabinKey())??"null")); }
 catch { return {}; }
}
export const useBrzCabinStudio=create<{
 colors:BrzCabinColors; wipersReady:boolean; sweep:number;
 setColor:(part:keyof BrzCabinColors,color?:string)=>void; requestSweep:()=>void;
}>((set)=>( {
 colors:readCabinColors(),wipersReady:false,sweep:0,
 setColor:(part,color)=>set(state=>{
  const colors=validBrzCabinColors({...state.colors,[part]:color});
  cabinColors.set(cabinKey(),colors);
  try { localStorage.setItem(cabinKey(),JSON.stringify(colors)); } catch { /* Keep the preview usable with browser storage disabled. */ }
  return {colors};
 }),
 requestSweep:()=>set(state=>state.wipersReady?{sweep:state.sweep+1}:state),
}));
export const useVehicleStudioStore=create<{
 detail:VehicleDetail|null;
 editDetail:VehicleDetail|null;
 followEdits:boolean;
 focusDetail:(detail:VehicleDetail|null,automatic?:boolean)=>void;
 toggleFollow:(enabled?:boolean)=>void;
 parts:VehicleStudioPartState;availableVehicle:string|null;availableParts:VehicleStudioPart[];activeTab:VehicleStudioTab|null;marineLights:Record<MarineLamp,boolean>;transmissions:Record<string,"manual"|"automatic">;setActiveTab:(tab:VehicleStudioTab|null)=>void;toggleMarineLamp:(lamp:MarineLamp)=>void;setTransmission:(vehicle:string,mode:"manual"|"automatic")=>void;setPart:(part:VehicleStudioPart,open:boolean)=>void;setAvailable:(vehicle:string|null,parts?:VehicleStudioPart[])=>void;closeParts:()=>void;reset:()=>void}>(set=>({
 detail:null,editDetail:null,followEdits:false,
 focusDetail:(detail,automatic=false)=>set(state=>{
  if(!automatic)return state.detail===detail?state:{detail};
  if(!state.activeTab)return state;
  // Remember the current edit even while the player holds a different shot.
  const visible=state.followEdits?detail:state.detail;
  return state.editDetail===detail&&state.detail===visible?state:{editDetail:detail,detail:visible};
 }),
 toggleFollow:enabled=>set(state=>{
  const followEdits=enabled??!state.followEdits;
  return {followEdits,detail:followEdits?state.editDetail:state.detail};
 }),
 parts:CLOSED,availableVehicle:null,availableParts:[],activeTab:null,marineLights:DARK,transmissions:{},
 setActiveTab:activeTab=>set(state=>state.activeTab===activeTab?state:{activeTab,detail:null,editDetail:null}),
 toggleMarineLamp:lamp=>set(state=>({marineLights:{...state.marineLights,[lamp]:!state.marineLights[lamp]}})),
 setTransmission:(vehicle,mode)=>{
  const modes=transmissions.get(vehicle)??new Map<string,Transmission>();
  modes.set(garageCopyKey(vehicle,vehicle),mode);
  transmissions.set(vehicle,modes);
  set(state=>state.transmissions[vehicle]===mode?state:{transmissions:{...state.transmissions,[vehicle]:mode}});
 },
 setPart:(part,open)=>set(state=>state.parts[part]===open?state:{parts:{...state.parts,[part]:open}}),
 setAvailable:(vehicle,parts=[])=>set(state=>({
  availableVehicle:vehicle,availableParts:parts,
  ...(vehicle&&state.availableVehicle&&state.availableVehicle!==vehicle?{detail:null,editDetail:null}:{}),
 })),
 closeParts:()=>set({parts:CLOSED,marineLights:DARK}),
 reset:()=>set({detail:null,editDetail:null,parts:CLOSED,marineLights:DARK,availableVehicle:null,availableParts:[]}),
}));
subscribeGarageCopies(changed=>{
 if(changed("brz")) useBrzCabinStudio.setState({colors:cabinColors.get(cabinKey())??readCabinColors()});
 if(!transmissions.size)return;
 const modes:Record<string,Transmission>={};
 for(const [id,history] of transmissions) {
  const mode=history.get(garageCopyKey(id,id));
  if(mode)modes[id]=mode;
 }
 useVehicleStudioStore.setState({transmissions:modes});
});
