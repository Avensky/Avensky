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
const cabinColors=new Map<string,{savedColors:BrzCabinColors;sessionOnly:boolean}>();
type Transmission="manual"|"automatic";
const transmissions=new Map<string,Map<string,Transmission>>();
function readCabinColors():BrzCabinColors {
 try { return validBrzCabinColors(JSON.parse(readGarageValue(cabinKey())??"null")); }
 catch { return {}; }
}
// Only committed colors belong in the per-car cache. The live model reads
// colors, so previewing a swatch needs no second scene or storage write.
function cabinState() {
 const saved=cabinColors.get(cabinKey()) ?? {savedColors:readCabinColors(),sessionOnly:false};
 return {...saved,colors:saved.savedColors};
}
function saveCabinColors(colors:BrzCabinColors) {
 const key=cabinKey();
 let sessionOnly=false;
 try { localStorage.setItem(key,JSON.stringify(colors)); } catch { sessionOnly=true; }
 cabinColors.set(key,{savedColors:colors,sessionOnly});
 return {colors,savedColors:colors,sessionOnly};
}
type ColorEdit=(part:keyof BrzCabinColors,color?:string)=>void;
export const useBrzCabinStudio=create<{
 colors:BrzCabinColors; savedColors:BrzCabinColors; sessionOnly:boolean;
 wipersReady:boolean; sweep:number;
 setColor:ColorEdit; previewColor:ColorEdit; applyColors:()=>void; discardColors:()=>void; resetColors:()=>void;
 requestSweep:()=>void;
}>((set)=>({
 ...cabinState(),wipersReady:false,sweep:0,
 setColor:(part,color)=>set(state=>saveCabinColors(validBrzCabinColors({...state.savedColors,[part]:color}))),
 previewColor:(part,color)=>set(state=>{
  const colors=validBrzCabinColors({...state.colors,[part]:color});
  return {colors:JSON.stringify(colors)===JSON.stringify(state.savedColors)?state.savedColors:colors};
 }),
 applyColors:()=>set(state=>state.colors===state.savedColors?state:saveCabinColors(state.colors)),
 discardColors:()=>set(state=>state.colors===state.savedColors?state:{colors:state.savedColors}),
 resetColors:()=>set(saveCabinColors({})),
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
 if(changed("brz")) useBrzCabinStudio.setState(cabinState());
 if(!transmissions.size)return;
 const modes:Record<string,Transmission>={};
 for(const [id,history] of transmissions) {
  const mode=history.get(garageCopyKey(id,id));
  if(mode)modes[id]=mode;
 }
 useVehicleStudioStore.setState({transmissions:modes});
});
