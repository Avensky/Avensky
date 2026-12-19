import type {VehicleDetail} from "../preview/vehicleDetailViews";
import {create} from "zustand";
import {DEFAULT_WINDOW_TONE,type WindowTone} from "../preview/windowTones";
import {validBrzCabinColors,type BrzCabinColors} from "../preview/brzCabin";

export type VehicleStudioPart="door-left"|"door-right"|"hood"|"trunk"|"headlights";
export type VehicleStudioPartState=Record<VehicleStudioPart,boolean>;
export type VehicleStudioTab="engine"|"tuning"|"abilities"|"performance"|"paint"|"body"|"lighting"|"studio";
export type MarineLamp="navigation"|"searchlights";
const CLOSED:VehicleStudioPartState={"door-left":false,"door-right":false,hood:false,trunk:false,headlights:false};
const DARK={navigation:false,searchlights:false};
const CABIN_KEY="avensky-brz-cabin-colors-v1";
function readCabinColors():BrzCabinColors {
 try { return validBrzCabinColors(JSON.parse(localStorage.getItem(CABIN_KEY)??"null")); }
 catch { return {}; }
}
export const useBrzCabinStudio=create<{
 colors:BrzCabinColors; wipersReady:boolean; sweep:number;
 setColor:(part:keyof BrzCabinColors,color?:string)=>void; requestSweep:()=>void;
}>((set)=>( {
 colors:readCabinColors(),wipersReady:false,sweep:0,
 setColor:(part,color)=>set(state=>{
  const colors=validBrzCabinColors({...state.colors,[part]:color});
  try { localStorage.setItem(CABIN_KEY,JSON.stringify(colors)); } catch { /* Keep the preview usable with browser storage disabled. */ }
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
 parts:VehicleStudioPartState;availableVehicle:string|null;availableParts:VehicleStudioPart[];activeTab:VehicleStudioTab|null;glassStyle:WindowTone;marineLights:Record<MarineLamp,boolean>;transmissions:Record<string,"manual"|"automatic">;setActiveTab:(tab:VehicleStudioTab|null)=>void;setGlassStyle:(style:WindowTone)=>void;toggleMarineLamp:(lamp:MarineLamp)=>void;setTransmission:(vehicle:string,mode:"manual"|"automatic")=>void;setPart:(part:VehicleStudioPart,open:boolean)=>void;setAvailable:(vehicle:string|null,parts?:VehicleStudioPart[])=>void;closeParts:()=>void;reset:()=>void}>(set=>({
 detail:null,editDetail:null,followEdits:true,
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
 parts:CLOSED,availableVehicle:null,availableParts:[],activeTab:null,glassStyle:DEFAULT_WINDOW_TONE,marineLights:DARK,transmissions:{},
 setActiveTab:activeTab=>set(state=>state.activeTab===activeTab?state:{activeTab,detail:null,editDetail:null}),
 setGlassStyle:glassStyle=>set(state=>state.glassStyle===glassStyle?state:{glassStyle}),
 toggleMarineLamp:lamp=>set(state=>({marineLights:{...state.marineLights,[lamp]:!state.marineLights[lamp]}})),
 setTransmission:(vehicle,mode)=>set(state=>state.transmissions[vehicle]===mode?state:{transmissions:{...state.transmissions,[vehicle]:mode}}),
 setPart:(part,open)=>set(state=>state.parts[part]===open?state:{parts:{...state.parts,[part]:open}}),
 setAvailable:(vehicle,parts=[])=>set(state=>({
  availableVehicle:vehicle,availableParts:parts,
  ...(vehicle&&state.availableVehicle&&state.availableVehicle!==vehicle?{detail:null,editDetail:null}:{}),
 })),
 closeParts:()=>set({parts:CLOSED,marineLights:DARK}),
 reset:()=>set({detail:null,editDetail:null,parts:CLOSED,marineLights:DARK,availableVehicle:null,availableParts:[]}),
}));
