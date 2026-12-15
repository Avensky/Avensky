import {buildFor, saveBuild} from "../../net/rideSetup";
import { ScreenNotice } from "../../components/menus/ScreenNotice";
import { AssetBoundary } from "../../components/debugger/AssetBoundary";
import { useTextKeyboardStore } from "../../store/text/keyboardStore";
import { createWardrobeToolbarNavigation, wardrobeFocusGroup } from "../characters/wardrobeToolbarNavigation";
import { WardrobeImmersion } from "../characters/WardrobeImmersion";
import { WardrobeToolbarHints } from "../characters/WardrobeToolbarHints";
import { observeWorkshopViewport } from "../preview/workshopViewport";
import {lazy,Suspense,useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState,type CSSProperties,type ReactNode} from "react";
import type { WardrobeNavigation } from "../characters/DressingRoom";
import {useMenuPressOwner} from "../../components/menus/useMenuPressOwner";
import {GameButton} from "../../components/GameButton";
import {VehicleMods} from "./VehicleMods";
import {CollapsibleMenuPanel} from "../../components/menus/CollapsibleMenuPanel";
import {ColorSwatchButton} from "../../components/menus/ColorSwatch";
import {MenuIcon} from "../../components/menus/MenuIcon";
import {SceneTabHeader} from "../../components/menus/SceneTabHeader";
import {HEROES,useAlphaStore,type HeroFilter} from "../../store/alpha/alphaStore";
import {useUIStore} from "../../store/menus/uiStore";
import {selectCharacterSlot,useSocialStore} from "../../store/social/socialStore";
import {requestSocial,socialConnectionGeneration} from "../../net/socialClient";
import {FACTORY_APPEARANCE,useHeroLoadouts,type HeroAppearance} from "../../vehicles/cosmetics/heroLoadouts";
import {useSelectionNavigation} from "../alpha/useSelectionNavigation";
import {navigateFormRows} from "../social/formRows";
import {UI_THEMES} from "../../theme/catalog";
import {usePreferencesStore} from "../../store/preferences/preferencesStore";
import {availableFleet} from "../social/stagingFleet";
import {launchGarageFleet} from "../social/launchGarageFleet";
import {isTestAircraft, type StagingTestVehicle} from "../../vehicles/stagingTestVehicles";
import {HeroRoster} from "../alpha/HeroRoster";
import {heroRoleHeaderTabs,HERO_CONCEPT_TAB} from "../alpha/heroRoleFilters";
import {HoldMainButton} from "./HoldMainButton";
import {SelectionFooter} from "../alpha/SelectionChrome";
import {GROWTH_TABS,WARDROBE_TABS,type CharacterTab} from "../characters/characterTabs";
import {useVehicleBrowsePreview} from "../preview/vehicleBrowsePreviewStore";
import {PreviewZoom} from "../preview/PreviewZoom";
import {PreviewVisibilityToggle} from "../preview/PreviewVisibilityToggle";
import {GaragePreviewControls} from "../preview/GaragePreviewControls";
import {GarageVehicleDiagnostics} from "../preview/GarageVehicleDiagnostics";
import {useGarageDrive} from "../preview/garageDriveStore";
import type {CharacterChoice} from "../characters/characterCatalog";
import {ControllerAction} from "../../components/controller";
import {useMenuInputDevice} from "../../components/controller/useMenuInputDevice";
import {HeroSaveQueue,type HeroSaveStatus} from "./HeroSaveQueue";
import { notifyVehicleCommitted, notifyVehiclePaintCommitted } from "../dialogue/garageDialogueRuntime";
import { VehicleStudio, VehicleStudioTabIcon } from "./VehicleStudio";
import { VehicleStylePanels } from "./VehicleStylePanels";
import { VEHICLE_APPEARANCE_TABS, VEHICLE_STUDIO_TABS, vehicleStudioSection, STOCK_VEHICLE_SUMMARY, type VehiclePerformanceSummary, type VehicleStudioTab } from "./vehicleStudioTabs";
import {HULL_PAINT_PRESETS,VEHICLE_PAINT_PRESETS} from "./vehiclePaintPresets";
import {PAINT_FINISHES} from "../../vehicles/cosmetics/paintFinishes";
import {vehicleSystems} from "../../vehicles/vehicleSystems";
import {DEFAULT_WINDOW_TONE,WINDOW_TONES,type WindowTone} from "../preview/windowTones";
import {getVehicleStockPerformance} from "./vehiclePerformance";
import {useBrzCabinStudio,useVehicleStudioStore,type VehicleStudioPart} from "./vehicleStudioStore";
import {BRZ_GARAGE_ENABLED} from "../preview/brzCabin";
import {BrzCabinColorControls} from "./BrzCabinColors";
import {HeroPortrait} from "../alpha/HeroPortrait";
import {HeroAbilityDetails} from "./HeroAbilities";
import {HeroConceptGallery} from "./HeroConceptGallery";
import "../alpha/heroSelection.css";
import "./heroAbilities.css";
import "./heroWorkshop.css";
import "../../theme/vehicleStudio.css";

const createCharacterPage=()=>lazy(()=>import("../characters/CharacterPage").then(module=>({default:module.CharacterPage})));
const NO_OWNED_SKINS:string[]=[];
const NO_VEHICLE_PARTS:VehicleStudioPart[]=[];
const NO_VEHICLE_MOD_STAGES:Record<string,number>={};
type WorkshopFilter=HeroFilter|"concepts";
type WorkshopPage="heroes"|"garage"|"character";
const WORKSHOP_TABS=[...heroRoleHeaderTabs(true), {id:"trucks",label:"TRUCKS",icon:<MenuIcon name="trucks"/>}, HERO_CONCEPT_TAB];
const garageFleet=availableFleet();
const FLEET_TYPES = {
 plane: {label:"Plane", icon:"air"},
 helicopter: {label:"Helicopter", icon:"helicopter"},
 drone: {label:"Drone", icon:"drone"},
 boat: {label:"Boat or ship", icon:"sea"},
} as const;
const GROUND_TYPES = {
 truck: {label:"Truck", icon:"trucks"},
 utility: {label:"Utility vehicle", icon:"trucks"},
 car: {label:"Car", icon:"vehicles"},
} as const;
function fleetType(craft: StagingTestVehicle) {
 if (craft.motion !== "ground") return FLEET_TYPES[craft.motion];
 const group = craft.fleetGroup;
 return group === "truck" || group === "utility" ? GROUND_TYPES[group] : GROUND_TYPES.car;
}
function inFleetTab(craft: StagingTestVehicle, tab: WorkshopFilter) {
 if (tab === "all") return true;
 if (tab === "air") return isTestAircraft(craft);
 if (tab === "sea") return craft.motion === "boat";
 return tab === "trucks" && craft.motion === "ground" && craft.fleetGroup !== "car";
}
const MARINE_LAMPS = [
 {id:"navigation", label:"Running lights"},
 {id:"searchlights", label:"Searchlights"},
] as const;

// The classic layout puts the primary tablist directly below its header.
const PRIMARY_TABLIST = ":scope > .menu-frame-header [role=tablist][data-controller-tab-only], :scope > [role=tablist][data-controller-tab-only]";

function cycleStationHeader(root: HTMLElement, direction: number) {
  const header = root.querySelector(".menu-frame-header");
  if (!header) return;
  const tabs = root.querySelector(PRIMARY_TABLIST);
  const controls = [
    ...header.querySelectorAll<HTMLElement>("[data-header-back]"),
    ...(tabs?.querySelectorAll<HTMLElement>("[role=tab]") ?? []),
    ...header.querySelectorAll<HTMLElement>("[data-selection-action]"),
  ].filter(control => !control.matches(":disabled,[aria-disabled=true]") &&
    !control.closest("[hidden],[inert]") && control.checkVisibility?.() !== false);
  if (!controls.length) return;
  const focused = controls.indexOf(document.activeElement as HTMLElement);
  const current = focused >= 0 ? focused : controls.findIndex(control => control.matches("[aria-selected=true]"));
  const start = current < 0 && direction < 0 ? 0 : current;
  const next = controls[(start + direction + controls.length) % controls.length];
  next.focus({preventScroll:true});
  if (next.matches("[role=tab]")) {
    next.scrollIntoView?.({block:"nearest", inline:"nearest"});
    if (next.getAttribute("aria-selected") !== "true") next.click();
  }
}

/** Vehicle styling and the stock-relative performance page share one studio
 * chrome. Appearance edits save to the authenticated player's vehicle loadout. */
export { HeroLoadoutSync } from "./HeroLoadoutSync";

export function HeroWorkshop({onCharacterViewChange,onCharacterPreviewChange}:{
 onCharacterViewChange?:(tab:CharacterTab|null)=>void;
 onCharacterPreviewChange?:(choice:CharacterChoice|null)=>void;
}={}){
 const inputDevice=useMenuInputDevice();
 const pressOwner=useMenuPressOwner(".dressing-wardrobe, .dressing-details, .character-motion-inspector, .wardrobe-settings-inspector");
 const overlay=useUIStore(s=>s.overlay);
 const entry=useUIStore(s=>s.workshopEntry);
 const characterSlot=useSocialStore(selectCharacterSlot);
 const owner=useSocialStore(s=>s.view?.profile.id??s.profileOwner);
 const connected=useSocialStore(s=>Boolean(s.view));
 const wardrobeEntry=entry==="wardrobe";
 const visibleCharacterTabs=wardrobeEntry?WARDROBE_TABS:GROWTH_TABS;
 const main=useHeroLoadouts(s=>s.ownerId===owner?s.defaultHero:null);
 const mainDefinition=HEROES.find(item=>item.id===main);
 const skins=useSocialStore(s=>s.view?.alpha?.skins);
 const owned=useSocialStore(s=>s.view?.profile.progression?.owned??NO_OWNED_SKINS);
 const [chosen,setHero]=useState<string|null>(null);
 const stationEntry=entry==="vehicle";
 const hero=chosen??mainDefinition?.id??(stationEntry?HEROES[0]?.id:null)??null;
 const [page,setPage]=useState<WorkshopPage>(()=>entry==="wardrobe"||entry==="character"?"character":"heroes");
 const [selectedCharacterTab,setCharacterTab]=useState<CharacterTab>(wardrobeEntry?"appearance":"attributes");
 const characterTab:CharacterTab=visibleCharacterTabs.some(tab=>tab.id===selectedCharacterTab)
  ?selectedCharacterTab:visibleCharacterTabs[0].id;
 const motionReturnTab=useRef<CharacterTab>("appearance");
 const motionReturnFocus=useRef<HTMLElement|null>(null);
 const [settingsReturnTab,setSettingsReturnTab]=useState<Exclude<CharacterTab,"settings">>("appearance");
 const characterPreviewTab=characterTab==="settings"?settingsReturnTab:characterTab;
 const settingsSourceFocus=useRef<HTMLElement|null>(null);
 const settingsReturnFocus=useRef<HTMLElement|null>(null);
 const returnFocus=useRef<HTMLElement|null>(null);
 const changeCharacterTab=(next:CharacterTab)=>{
  if(next===characterTab)return;
  if(wardrobeEntry&&next==="settings"&&characterTab!=="settings"){
   setSettingsReturnTab(characterTab);
   const origin=settingsSourceFocus.current;
   settingsReturnFocus.current=origin&&!origin.closest("[hidden],[inert]")?origin:null;
  }
  if(wardrobeEntry&&(next==="emotes"||next==="poses")&&characterPreviewTab!=="emotes"&&characterPreviewTab!=="poses")
   motionReturnTab.current=characterPreviewTab;
  setCharacterTab(next);
 };
 const [characterReady,setCharacterReady]=useState(false);
 const [CharacterPage,setCharacterPage]=useState(createCharacterPage);
 const [characterLoadAttempt,setCharacterLoadAttempt]=useState(0);
 const wardrobeNavigation=useRef<WardrobeNavigation>(null);
 const [wardrobeToolbars]=useState(createWardrobeToolbarNavigation);
 const beforeCharacterClose=useRef<()=>Promise<boolean>>(null);
 const previousCharacterPage=useRef<WorkshopPage|"main">(entry==="wardrobe"||entry==="character"?"main":"heroes");
 const openCharacter=()=>{
  if(page==="character")return;
  previousCharacterPage.current=page;
  setPage("character");
 };
 const editing=page==="garage";
 const characterOpen=page==="character";
 const [role,setRoleState]=useState<WorkshopFilter>("all");
 const [fleetChoice,setFleetChoice]=useState<StagingTestVehicle>();
 const [launching,setLaunching]=useState(false);
 const [launchError,setLaunchError]=useState("");
 const launchPending=useRef(false);
 const marinaAvailable=useSocialStore(s=>Boolean(s.view?.worlds?.some(world=>world.staging_marina)));
 const fleetVisible=garageFleet.filter(craft=>inFleetTab(craft,role));
 const trial=page==="heroes"&&fleetChoice&&fleetVisible.includes(fleetChoice)?fleetChoice:undefined;
 const setRole=(next:WorkshopFilter)=>{
  if(next===role)return;
  setLaunchError("");
  setRoleState(next);
  setFleetChoice(next==="air"?garageFleet.find(craft=>inFleetTab(craft,"air")):undefined);
  if(next==="trucks")preview("sierra");
 };
 useLayoutEffect(()=>{
  useVehicleBrowsePreview.setState({fleetVehicle:trial??null});
  return ()=>useVehicleBrowsePreview.setState({fleetVehicle:null});
 },[trial]);

 const [focusRoster,setFocusRoster]=useState(false);
 const definition=HEROES.find(item=>item.id===hero)??null;
 const vehicle=definition?.vehicle;
 const systems=vehicleSystems(vehicle??"");
 const marine=systems==="marine";
 const paintable=systems!=="tracked";
 const shipLightPreview=vehicle==="louisiana";
 const saved=useHeroLoadouts(s=>definition?s.loadouts[definition.vehicle]:undefined);
 const [editedAppearance,setAppearance]=useState<HeroAppearance>({...FACTORY_APPEARANCE});
 const appearance=chosen?editedAppearance:saved??FACTORY_APPEARANCE;
 const [status,setStatus]=useState<HeroSaveStatus>("idle"),[message,setMessage]=useState("");
 const root=useRef<HTMLElement>(null);
 const remembered=useRef(new WeakMap<HTMLElement,number>()),leaving=useRef(false);
 const drafts=useRef<Record<string,HeroAppearance>>({});
 const [lastWrap,setLastWrap]=useState<{owner:string;vehicle:string;id:string}>();
 const theme=usePreferencesStore(s=>s.theme);
 const speedUnit=usePreferencesStore(s=>s.speedUnit);
 const [studioTab,setStudioTab]=useState<VehicleStudioTab>("performance");
 const studioSection=vehicleStudioSection(studioTab);
 const viewingConcepts=page==="heroes"&&role==="concepts";
 const viewingReference=viewingConcepts||(editing&&studioTab==="abilities");
 const [studioSummary,setStudioSummary]=useState<VehiclePerformanceSummary>(STOCK_VEHICLE_SUMMARY);
 const [studioFooter,setStudioFooter]=useState<ReactNode|null>(null);
 const [vehicleModStages,setVehicleModStages]=useState<Record<string,Record<string,number>>>({});
 const availableParts=useVehicleStudioStore(s=>s.availableVehicle===definition?.vehicle?s.availableParts:NO_VEHICLE_PARTS);
 const detailedVehicleAvailable=useVehicleStudioStore(s=>s.availableVehicle===vehicle);
 const browseVehicleVisible=useVehicleBrowsePreview(s=>s.visibleVehicle===vehicle);
 const referencePreview=Boolean(vehicle&&!detailedVehicleAvailable&&!browseVehicleVisible);
 const openedParts=useVehicleStudioStore(s=>s.parts);
 const wipersReady=useBrzCabinStudio(s=>s.wipersReady);
 const panelsHidden=useGarageDrive(s=>s.panelsHidden);
 const drivingOut=useGarageDrive(s=>s.stage!=="idle");
 const glassStyle=useVehicleStudioStore(s=>s.glassStyle);
 const setGlassStyle=useVehicleStudioStore(s=>s.setGlassStyle);
 const marineLights=useVehicleStudioStore(s=>s.marineLights);
 const toggleMarineLamp=useVehicleStudioStore(s=>s.toggleMarineLamp);
 const setStudioFooterContent=useCallback((content:ReactNode|null)=>setStudioFooter(content),[]);
 const setPerformanceSummary=useCallback((summary:VehiclePerformanceSummary)=>setStudioSummary(summary),[]);
 const updateVehicleModStages=useCallback((stages:Record<string,number>)=>{if(vehicle){
   if(vehicleSystems(vehicle)==="road")saveBuild(vehicle,{stages});
   setVehicleModStages(previous=>({...previous,[vehicle]:stages}));
 }},[vehicle]);
 const queue=useMemo(()=>new HeroSaveQueue(async job=>{
  if(!owner||useSocialStore.getState().view?.profile.id!==owner)throw Error("Connect with your player profile to save.");
  return requestSocial("hero_loadout_save",{hero:job.hero,appearance:job.appearance,make_default:job.makeDefault});
 },(job,result)=>{
  if(!owner||useHeroLoadouts.getState().ownerId!==owner)return;
  const previous = useHeroLoadouts.getState();
  useSocialStore.getState().acknowledgeProgression(owner,progression=>({
   ...progression,
   default_hero:job.makeDefault?job.hero:progression.default_hero,
   hero_loadouts:{...progression.hero_loadouts,[job.vehicle]:job.appearance},
  }),result);
  const progression=useSocialStore.getState().view?.profile.progression;
  if(progression) {
    useHeroLoadouts.getState().adopt(owner,progression.default_hero,progression.hero_loadouts);
    const current = useHeroLoadouts.getState();
    if (job.makeDefault && current.defaultHero === job.hero && previous.defaultHero !== current.defaultHero)
      notifyVehicleCommitted(previous.defaultHero, current.defaultHero);
    else notifyVehiclePaintCommitted(previous.loadouts[job.vehicle]?.body ?? FACTORY_APPEARANCE.body, current.loadouts[job.vehicle]?.body);
  }
 },(next,error)=>{setStatus(next);setMessage(error??"");}),[owner]);
 useEffect(()=>()=>queue.dispose(),[queue]);
 useEffect(()=>{if(connected)queue.resume();},[connected,queue]);
 useEffect(()=>{root.current?.focus();},[]);
 const garageSession=editing||(characterOpen&&previousCharacterPage.current==="garage");
 const headerVehicle=trial?null:definition;
 useEffect(()=>{if(!garageSession)useVehicleStudioStore.getState().closeParts();},[garageSession]);
 useLayoutEffect(()=>{useVehicleStudioStore.getState().setActiveTab(garageSession?studioTab:null);},[garageSession,studioTab]);
 useLayoutEffect(()=>()=>useVehicleStudioStore.getState().setActiveTab(null),[]);
 useLayoutEffect(()=>{onCharacterViewChange?.(characterOpen?characterPreviewTab:null);},[characterOpen,characterPreviewTab,onCharacterViewChange]);
 useLayoutEffect(()=>()=>onCharacterViewChange?.(null),[onCharacterViewChange]);
 useEffect(()=>{
  if(returnFocus.current){
   const origin=returnFocus.current;
   returnFocus.current=null;
   if(origin&&root.current?.contains(origin)&&!origin.closest("[hidden],[inert]")&&!origin.matches(":disabled,[aria-disabled=true]")){
    origin.focus({preventScroll:true});return;
   }
  }
  const stationTab=entry&&root.current?.querySelector(PRIMARY_TABLIST)?.querySelector<HTMLElement>('[role=tab][aria-selected=true]');
  if(stationTab){stationTab.focus({preventScroll:true});return;}
  const target=characterOpen?root.current?.querySelector<HTMLElement>(characterReady?'[role=tab][aria-selected="true"]':'[data-character-option][aria-pressed="true"]')
   : viewingConcepts?root.current?.querySelector<HTMLElement>(".hero-guide-scroll")
   : editing?root.current?.querySelector<HTMLElement>("[role=tab][aria-selected=true]"):root.current;
  target?.focus({preventScroll:true});
 },[entry,characterOpen,characterReady,characterTab,editing,role,studioSection,viewingConcepts]);
 useEffect(()=>{
  if(!focusRoster||page!=="heroes")return;
  const tile=root.current?.querySelector<HTMLElement>('[data-hero][aria-pressed="true"]')??root.current?.querySelector<HTMLElement>("[data-hero]:not(:disabled)");
  tile?.focus({preventScroll:true});
  setFocusRoster(false);
 },[focusRoster,page,role]);
 useLayoutEffect(()=>{if(hero)useAlphaStore.getState().preview(hero);else useAlphaStore.setState({previewHero:null});},[hero]);
 useEffect(()=>{setStudioSummary(vehicle?getVehicleStockPerformance(vehicle):STOCK_VEHICLE_SUMMARY);setStudioFooter(null);},[vehicle]);
 useLayoutEffect(()=>{useHeroLoadouts.setState({draft:vehicle?{vehicle,appearance}:null});},[vehicle,appearance]);
 useLayoutEffect(()=>()=>{useHeroLoadouts.setState({draft:null});},[]);
 const preview=(id:string)=>{
  setFleetChoice(undefined);setLaunchError("");
  const item=HEROES.find(value=>value.id===id)!;setHero(id);
  setAppearance(drafts.current[item.vehicle]??useHeroLoadouts.getState().loadouts[item.vehicle]??{...FACTORY_APPEARANCE});
 };
 const openHero=(id=hero)=>{
  if(!id){root.current?.querySelector<HTMLElement>("[data-hero]:not(:disabled)")?.focus({preventScroll:true});return;}
  preview(id);setStudioTab(stationEntry?"paint":"performance");setPage("garage");
 };
 const launchTrial=async(craft:StagingTestVehicle)=>{
  if(launchPending.current)return;
  launchPending.current=true;setLaunching(true);setLaunchError("");
  const profile=useSocialStore.getState().view?.profile;
  const generation=socialConnectionGeneration();
  const mounted=()=>Boolean(root.current?.isConnected)&&useUIStore.getState().screen==="heroes";
  const current=()=>{
   const active=useSocialStore.getState().view?.profile;
   return mounted()&&generation===socialConnectionGeneration()&&Boolean(profile&&active&&
    active.id===profile.id&&active.active_character_id===profile.active_character_id);
  };
  try{
   if(!await queue.flush()||!current())return;
   await launchGarageFleet(craft.id,current);
  }catch(error){if(mounted())setLaunchError(error instanceof Error?error.message:"Could not launch this vehicle.");}
  finally{launchPending.current=false;if(mounted())setLaunching(false);}
 };
 const mainChoice=(id=hero)=>{
  if(trial||viewingReference||characterOpen||!id)return;
  const item=HEROES.find(value=>value.id===id)!;
  const style=id===hero?appearance:drafts.current[item.vehicle]??useHeroLoadouts.getState().loadouts[item.vehicle]??{...FACTORY_APPEARANCE};
  queue.enqueue({hero:id,vehicle:item.vehicle,appearance:style,makeDefault:true});
 };
 const edit=(patch:Partial<HeroAppearance>)=>{
  if(!hero||!definition)return;
  if(owner&&patch.wrap&&patch.wrap!=="factory")setLastWrap({owner,vehicle:definition.vehicle,id:patch.wrap});
  const next={...(drafts.current[definition.vehicle]??appearance),...patch};
  drafts.current[definition.vehicle]=next;setHero(hero);setAppearance(next);
  queue.enqueue({hero,vehicle:definition.vehicle,appearance:next,makeDefault:false});
 };
 const leaveCharacter=async(next:()=>void|Promise<void>)=>{
  if(leaving.current)return;
  leaving.current=true;
  try{if(await beforeCharacterClose.current?.()!==false)await next();}
  finally{leaving.current=false;}
 };
 const leaveWorkshop=async()=>{
  if(await queue.flush())useUIStore.getState().setScreen("main");
 };
 const back=async()=>{
  if(useGarageDrive.getState().panelsHidden){useGarageDrive.setState({panelsHidden:false});return;}
  if(page==="character"){
   if(wardrobeNavigation.current?.back())return;
   if(wardrobeEntry&&characterTab==="settings"){
    returnFocus.current=settingsReturnFocus.current;setCharacterTab(settingsReturnTab);return;
   }
   if(wardrobeEntry&&(characterTab==="emotes"||characterTab==="poses")){
    returnFocus.current=motionReturnFocus.current;setCharacterTab(motionReturnTab.current);return;
   }
   const parent=previousCharacterPage.current;
   await leaveCharacter(parent==="main"?leaveWorkshop:()=>setPage(parent));
   return;
  }
  if(page==="garage"){setPage("heroes");setFocusRoster(true);return;}
  if(leaving.current)return;leaving.current=true;
  try{await leaveWorkshop();}finally{leaving.current=false;}
 };
 const cycleVehicleAppearance=(direction:number)=>{
  if(studioSection!=="paint")return;
  const index=VEHICLE_APPEARANCE_TABS.findIndex(tab=>tab.id===studioTab);
  setStudioTab(VEHICLE_APPEARANCE_TABS[(index+direction+VEHICLE_APPEARANCE_TABS.length)%VEHICLE_APPEARANCE_TABS.length].id);
 };
 const cycleWardrobeToolbar=(direction:number)=>{
  if(!characterOpen||!root.current||root.current.inert||useGarageDrive.getState().panelsHidden||useTextKeyboardStore.getState().session)return;
  wardrobeToolbars.cycle(root.current,direction);
 };
 useSelectionNavigation(root,{navigateOptionFields:Boolean(entry)||characterOpen,confirm:()=>{
  if(useGarageDrive.getState().panelsHidden){useGarageDrive.setState({panelsHidden:false});return;}
  const active=document.activeElement as HTMLElement;
  if(active===root.current&&page==="heroes"&&!viewingReference){if(trial)void launchTrial(trial);else openHero();}else if(root.current?.contains(active))active.click();
 },back:()=>void back(),direction:action=>{
  if(useGarageDrive.getState().panelsHidden)return;
  const active=document.activeElement;
  if(viewingConcepts&&(action==="up"||action==="down")){
   const guide=root.current?.querySelector<HTMLElement>(".hero-guide-scroll");
   if(entry)guide?.focus({preventScroll:true});
   guide?.scrollBy?.({top:action==="up"?-180:180,behavior:"smooth"});
   return;
  }
  if(editing&&studioTab==="abilities"&&root.current){
   navigateFormRows(root.current,active as HTMLElement,action,remembered.current,{includeHeaderActions:!entry});
   (document.activeElement as HTMLElement|null)?.scrollIntoView?.({block:"nearest"});
   return;
  }
  if(characterOpen&&(action==="left"||action==="right")&&active instanceof window.HTMLInputElement&&active.matches(".preview-zoom-slider")){
   if(action==="left")active.stepDown();else active.stepUp();
   active.dispatchEvent(new Event("input",{bubbles:true}));
  }else if(editing&&studioTab==="paint"&&(action==="left"||action==="right")&&active instanceof window.HTMLInputElement&&active.type==="range"){
   if(action==="left")active.stepDown();else active.stepUp();
   edit({metallic:active.valueAsNumber});
  }else if(active instanceof HTMLSelectElement&&(action==="left"||action==="right")){
   active.selectedIndex=(active.selectedIndex+(action==="left"?-1:1)+active.options.length)%active.options.length;
   active.dispatchEvent(new Event("change",{bubbles:true}));
  }else if(root.current){
   const enterBody=action==="down"&&active?.closest("[data-controller-header-action]");
   const group=characterOpen&&wardrobeFocusGroup(active);
   navigateFormRows(root.current,enterBody?null:active as HTMLElement,action,remembered.current,{
    includeHeaderActions:!entry, includeRow:group?row=>wardrobeFocusGroup(row)===group:undefined,
   });
  }
 },option:direction=>{
  if(useGarageDrive.getState().panelsHidden)return;
  if(characterOpen)cycleWardrobeToolbar(direction);
  else if(editing)cycleVehicleAppearance(direction);
 },tab:direction=>{
  if(useGarageDrive.getState().panelsHidden)return;
  if((entry||characterOpen)&&root.current){cycleStationHeader(root.current,direction);return;}
  if(editing){
   const index=VEHICLE_STUDIO_TABS.findIndex(item=>item.id===studioSection);
   setStudioTab(VEHICLE_STUDIO_TABS[(index+direction+VEHICLE_STUDIO_TABS.length)%VEHICLE_STUDIO_TABS.length].id);
   return;
  }
  const index=WORKSHOP_TABS.findIndex(item=>item.id===role);
  setRole(WORKSHOP_TABS[(index+direction+WORKSHOP_TABS.length)%WORKSHOP_TABS.length].id as WorkshopFilter);
 }});
 const unlocked=(skins??[]).filter(skin=>owned.includes(skin.id));
 const paintPresets=marine?HULL_PAINT_PRESETS:[...VEHICLE_PAINT_PRESETS,{label:`${UI_THEMES[theme].label} accent`,color:UI_THEMES[theme]["scene-tint"]}];
 const partLabels:Record<VehicleStudioPart,string>={"door-left":"LEFT DOOR","door-right":"RIGHT DOOR",hood:"HOOD",trunk:"TRUNK",headlights:"POP-UP HEADLIGHTS"};
 const partOptions:VehicleStudioPart[]=["door-left","door-right","hood","trunk","headlights"];
 const renderPartButton=(part:VehicleStudioPart)=>{
  const supported=availableParts.includes(part),open=openedParts[part];
  return <button key={part} type="button" className="vehicle-studio-feature" data-supported={supported} disabled={!supported||drivingOut} aria-pressed={supported?open:undefined} title={supported?`${open?"Close":"Open"} ${partLabels[part].toLowerCase()}`:`No separate movable ${partLabels[part].toLowerCase()} mesh in this vehicle model`} onClick={()=>useVehicleStudioStore.getState().setPart(part,!open)}>{partLabels[part]} · {supported?(open?"OPEN":"CLOSED"):"NOT RIGGED"}</button>;
 };
 const bodyFooter=marine?null:<>{partOptions.map(renderPartButton)}</>;
 const lightingFooter=shipLightPreview
  ? MARINE_LAMPS.map(lamp=><button key={lamp.id} type="button" aria-pressed={marineLights[lamp.id]} onClick={()=>toggleMarineLamp(lamp.id)}>{lamp.label}</button>)
  : null;
 const currentFooter=studioTab==="performance"?studioFooter:studioTab==="body"?bodyFooter:studioTab==="lighting"?lightingFooter:null;
 const isMainVehicle=Boolean(headerVehicle&&headerVehicle.id===mainDefinition?.id);
 const vehicleLabel=headerVehicle?`Open garage for ${isMainVehicle?"main vehicle ":""}${headerVehicle.name}`:"Browse vehicles";
 const openVehicleCustomization=()=>{
  if(editing)return;
  if(headerVehicle)openHero(headerVehicle.id);
  else{
   setRole("all");
   setFocusRoster(true);
  }
 };
 const vehicleAction=<button type="button" className="hero-workshop-main" data-customize-vehicle
  data-main-vehicle={isMainVehicle?headerVehicle?.id:undefined} data-selection-action
  disabled={Boolean(headerVehicle&&!owner)} aria-label={vehicleLabel} title={vehicleLabel}
  aria-current={editing?"page":undefined} onClick={openVehicleCustomization}>
  {headerVehicle?<HeroPortrait hero={headerVehicle.id} appearance={appearance} cacheOnly showStyleStatus={false}/>:<MenuIcon name="vehicles"/>}
  <span className="hero-workshop-main-name">{headerVehicle?.name??"Vehicles"}</span>
 </button>;
 const customizationHeader={onOpen:openCharacter,leadingAction:vehicleAction};
 const vehicleReference=referencePreview&&definition&&<figure className="vehicle-reference-preview" data-vehicle-reference={definition.vehicle} aria-label={`${definition.name} reference preview`}>
  <HeroPortrait hero={definition.id} appearance={appearance} cacheOnly showStyleStatus={false}/>
  <figcaption><strong>{definition.name}</strong><span>{editing?"Reference preview. Full detail appears here when available.":`Reference preview. Open Customize to inspect this ${marine?"vessel":"vehicle"} in 3D.`}</span></figcaption>
 </figure>;
 const retryCharacter=()=>{
  setCharacterReady(false);
  setCharacterPage(createCharacterPage);
  setCharacterLoadAttempt(attempt=>attempt+1);
 };
 return <><section {...pressOwner} ref={root} data-preserve-touch-layout={characterOpen||undefined}
  onFocusCapture={characterOpen?event=>{
    wardrobeToolbars.remember(event.target);
    if(wardrobeEntry&&characterTab!=="settings"&&event.target.closest("[data-wardrobe-focus-group]")){
      settingsSourceFocus.current=event.target as HTMLElement;
      if(characterTab!=="emotes"&&characterTab!=="poses")motionReturnFocus.current=event.target as HTMLElement;
    }
  }:undefined}
  onPointerUpCapture={event=>{
    pressOwner.onPointerUpCapture(event);
    if(characterOpen&&!event.defaultPrevented)wardrobeToolbars.remember(event.target,true);
  }} className={`game-ui menu-surface alpha-selection hero-selection hero-workshop${panelsHidden?" hero-workshop--hidden":""}${viewingConcepts?" hero-ability-guide":""}`} data-character-page={characterOpen||undefined} inert={launching||overlay!==null||(characterOpen&&panelsHidden)} tabIndex={-1} aria-label={characterOpen?(wardrobeEntry?"Wardrobe":"Character"):"Heroes garage"} data-controller-form data-controller-rows>
  <ScreenNotice message={launchError || (launching ? "Launching at Harbor Flight & Marina…" : status==="error" ? message : status==="saved" ? "Vehicle style saved to your profile." :
    status==="pending" || status==="saving" ? "Saving vehicle style…" : "")} role={launchError?"alert":undefined}/>
  {characterOpen?<SceneTabHeader station={Boolean(entry)} title={wardrobeEntry?"Wardrobe":"Character"} tablistLabel={wardrobeEntry?"Wardrobe sections":"Character sections"} compact tabs={characterReady?visibleCharacterTabs:[]} activeTab={characterTab}
    character={null} backAction={{onClick:back}}
    tablistClassName={wardrobeEntry?undefined:"character-workshop-tabs"} onTabChange={id=>changeCharacterTab(id as CharacterTab)} idPrefix="character-editor" panelId="character-editor-panel"/>
    :editing&&definition
    ? <SceneTabHeader station={Boolean(entry)}
        title={stationEntry?"Vehicle":"GARAGE"}
        compact
        backAction={{onClick:back}}
        character={customizationHeader}
        activeTab={studioSection}
        onTabChange={next=>setStudioTab(next as VehicleStudioTab)}
        tablistClassName="garage-studio-tabs"
        idPrefix="vehicle-studio"
        panelId="vehicle-studio-tab-panel"
        tabs={VEHICLE_STUDIO_TABS.map(item=>({...item,icon:<VehicleStudioTabIcon tab={item.id}/>}))}
      />
    : <SceneTabHeader station={Boolean(entry)} title={stationEntry?"Vehicles":"HEROES"} compact character={customizationHeader} backAction={{onClick:back}} tabs={WORKSHOP_TABS} activeTab={role}
        tablistClassName="hero-pick-tabs" onTabChange={next=>setRole(next as WorkshopFilter)}
        idPrefix="hero-workshop-role" panelId="hero-workshop-role-panel"/>}
  <div className="hero-selection-stage hero-workshop-body">
   {characterOpen&&<AssetBoundary resetKey={JSON.stringify([owner,characterSlot,characterLoadAttempt])}
    fallback={<div className="hero-workshop-pending menu-panel-frame" role="alert"><p>Character controls couldn’t load.</p><div data-controller-row><GameButton variant="menu" onPress={retryCharacter} data-retry-character>Retry</GameButton></div></div>}>
    <Suspense fallback={<p className="hero-workshop-pending menu-panel-frame" role="status">Preparing character controls…</p>}>
     <CharacterPage key={JSON.stringify([owner,characterSlot])} onPreview={onCharacterPreviewChange} onReady={setCharacterReady} tab={characterTab} previewTab={characterPreviewTab}
       beforeClose={beforeCharacterClose} wardrobeNavigation={wardrobeNavigation} onWardrobeBack={back}/>
    </Suspense>
   </AssetBoundary>}
   {viewingConcepts&&<div className="hero-guide-scroll" id="hero-workshop-role-panel" role="tabpanel" aria-labelledby="hero-workshop-role-tab-concepts" tabIndex={0}><HeroConceptGallery/></div>}
   {page==="heroes"&&role!=="concepts"&&<div className="hero-picker-stage hero-workshop-picker" data-vehicle-picker={stationEntry||undefined} data-hero-filter={role} id="hero-workshop-role-panel" role="tabpanel" aria-labelledby={"hero-workshop-role-tab-"+role}>
    <div className="hero-picker-scene hero-picker-preview" ref={observeWorkshopViewport} data-workshop-viewport>
      {!trial&&!stationEntry&&<section className="hero-workshop-intro" aria-label="Selected vehicle">
        <h2 className="hero-workshop-vehicle-name">{definition?.name??"CHOOSE YOUR HERO"}</h2>
        <div className="hero-workshop-instructions">
         <p>Choose a vehicle portrait to open its garage.</p>
         <p>Hold {inputDevice==="touch"?"Set Main":"X"} to set your favorite.</p>
        </div>
      </section>}
      {trial?<section className="hero-workshop-intro" aria-label="Selected fleet vehicle">
        <h2 className="hero-workshop-vehicle-name">{trial.label}</h2>
        <p>{fleetType(trial).label} · Harbor Flight &amp; Marina</p>
        {!marinaAvailable&&<p role="status">Marina unavailable for this profile.</p>}
      </section>:vehicleReference}
        {status==="error"&&<button className="menu-control" onClick={()=>void queue.flush()}>RETRY SAVE</button>}
        {trial?<PreviewZoom/>:definition&&(referencePreview?<div className="hero-preview-zoom" data-controller-row><PreviewVisibilityToggle/></div>:<PreviewZoom visibilityToggle/>)}
    </div>
    <HeroRoster showFilters={false} allowBoats selected={trial?null:hero} main={main} filter={role} busy={!owner} onConfirmPreview={stationEntry?openHero:undefined} onChoose={stationEntry?preview:openHero} onFilter={setRole}>
     {fleetVisible.length>0&&fleetVisible.map(craft=><GameButton variant="custom" key={craft.id} className="hero-portrait-card menu-panel-frame vehicle-choice garage-fleet-choice"
       data-grid-item data-fleet-craft={craft.id} aria-pressed={trial?.id===craft.id} aria-label={craft.label+" · "+fleetType(craft).label}
       disabled={!owner} onFocusCapture={event=>{event.currentTarget.scrollIntoView?.({block:"nearest"});setFleetChoice(craft);setLaunchError("");}}
       onPress={()=>{if(trial?.id===craft.id&&marinaAvailable)void launchTrial(craft);else{setFleetChoice(craft);setLaunchError("");}}}>
       <span className="garage-fleet-class"><MenuIcon name={fleetType(craft).icon}/>{fleetType(craft).label}</span>
       <span className="vehicle-choice-name">{craft.label}</span>
     </GameButton>)}
    </HeroRoster>
   </div>}
   {editing&&definition&&<VehicleStudio name={definition.name} role={definition.role} note={definition.note} vehicleId={definition.vehicle} speedUnit={speedUnit} stages={vehicleModStages[definition.vehicle]??(systems==="road"?buildFor(definition.vehicle).stages:NO_VEHICLE_MOD_STAGES)} summary={studioSummary} tab={studioTab} changeTab={setStudioTab} footer={currentFooter} preview={vehicleReference}>
    {studioTab==="abilities"&&<HeroAbilityDetails heroId={definition.id}/>}
    {studioTab==="performance"&&<VehicleMods key={`${owner}:${definition.vehicle}`} vehicle={definition.vehicle} stages={vehicleModStages[definition.vehicle]??(systems==="road"?buildFor(definition.vehicle).stages:NO_VEHICLE_MOD_STAGES)} onStagesChange={updateVehicleModStages} onSummaryChange={setPerformanceSummary} onFooterChange={setStudioFooterContent}/>}
    {studioTab==="paint"&&(paintable?<>
     {!marine&&<VehicleStylePanels key={`${owner}:${definition.vehicle}`} model={definition.vehicle} appearance={appearance} edit={edit} disabled={!owner}
      previousWrap={lastWrap&&lastWrap.owner===owner&&lastWrap.vehicle!==definition.vehicle?lastWrap.id:undefined}/>}
     <CollapsibleMenuPanel className="vehicle-studio-card vehicle-paint-group" title={marine?"Hull paint":"Body paint"}>
      <div className="vehicle-studio-swatches" role="group" aria-label="Paint presets" data-controller-row data-controller-columns="4">
       {paintPresets.map(preset=><ColorSwatchButton key={preset.label} className="vehicle-studio-swatch"
        color={preset.color==="factory"?"#aeb7c0":preset.color}
        label={`Paint: ${preset.label}`} title={preset.label} pressed={appearance.body===preset.color}
        disabled={!owner} onClick={()=>edit({body:preset.color})}/>)}
      </div>
      <label data-controller-row>Custom paint<input type="color" aria-label="Custom hero body color" disabled={!owner}
       value={appearance.body==="factory"?"#f1f3f4":appearance.body==="theme"?UI_THEMES[theme]["scene-tint"]:appearance.body} onChange={event=>edit({body:event.target.value})}/></label>
      <button type="button" className="menu-control" data-controller-row disabled={!owner} onClick={()=>edit({body:"factory"})}>Reset paint color</button>
     </CollapsibleMenuPanel>
     <CollapsibleMenuPanel className="vehicle-studio-card vehicle-paint-group" title="Finish">
      <div className="vehicle-finish-grid" role="group" aria-label="Paint finish" data-controller-row data-controller-columns="3">
       {Object.entries(PAINT_FINISHES).map(([id,label])=><GameButton variant="custom" key={id} className="vehicle-finish-tile"
        data-finish={id} aria-pressed={appearance.finish===id} disabled={!owner} pressFeedback
        onPress={()=>edit({finish:id as HeroAppearance["finish"]})}>
        <span aria-hidden="true" className="vehicle-finish-sample"
         style={{"--finish-color":appearance.body==="factory"?"#4e5660":appearance.body==="theme"?"var(--app-accent)":appearance.body} as CSSProperties} />
        <span>{label}</span>
       </GameButton>)}
      </div>
      <label data-controller-row>METALLIC / REFLECTION <output>{Math.round(appearance.metallic*100)}%</output>
       <input type="range" min="0" max="1" step="0.01" aria-label="Metallic reflection strength" disabled={!owner}
        value={appearance.metallic} onChange={event=>edit({metallic:Number(event.target.value)})}/>
      </label>
      <button type="button" className="menu-control" data-controller-row disabled={!owner} onClick={()=>edit({finish:FACTORY_APPEARANCE.finish,metallic:FACTORY_APPEARANCE.metallic})}>Reset finish</button>
      <button type="button" className="menu-control" data-controller-row disabled={!owner} onClick={()=>{edit(FACTORY_APPEARANCE);setGlassStyle(DEFAULT_WINDOW_TONE);}}>Restore factory appearance</button>
     </CollapsibleMenuPanel>
     {!marine&&<>
      <CollapsibleMenuPanel className="vehicle-studio-card vehicle-paint-group" title="Window tint" summary="Garage preview" defaultCollapsed>
       <div className="vehicle-studio-glass-options" data-controller-row data-controller-columns="3">
        {Object.entries(WINDOW_TONES).map(([id,tone])=><button key={id} type="button" data-glass={id}
         aria-pressed={glassStyle===id} onClick={()=>setGlassStyle(id as WindowTone)}>
         <i className="vehicle-studio-glass-preview" style={{"--glass-tint":tone.color} as CSSProperties}/><span>{tone.label}</span>
        </button>)}
       </div>
      </CollapsibleMenuPanel>
      <CollapsibleMenuPanel className="vehicle-studio-card vehicle-paint-group" title="Interior & collection" defaultCollapsed>
       <label data-controller-row>UNLOCKED SKIN<select aria-label="Unlocked hero skin" disabled={!owner} value={appearance.skin}
        onChange={event=>{const skin=unlocked.find(item=>item.id===event.target.value);edit({skin:event.target.value,body:skin&&skin.id!=="factory"?skin.color:"factory"});}}>
        <option value="factory">Factory</option>
        {unlocked.filter(item=>item.id!=="factory").map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
       </select></label>
       {BRZ_GARAGE_ENABLED&&definition.vehicle==="brz"?<BrzCabinColorControls/>:<label data-controller-row>SEAT COLOR<select aria-label="Hero seat color request" disabled={!owner||definition.vehicle!=="brz"}
        value={appearance.seats} onChange={event=>edit({seats:event.target.value as HeroAppearance["seats"]})}>
        <option value="factory">Factory</option><option value="black">Black · mapping pending</option><option value="red">Red · mapping pending</option>
       </select></label>}
      </CollapsibleMenuPanel>
     </>}
    </>:<section className="vehicle-studio-card"><h3>Factory armor finish</h3><p>This model uses the authored armor materials.</p></section>)}
    {studioTab==="body"&&(marine
     ? <section className="vehicle-studio-card"><header><small>MARINE BODY</small><h3>Hull and deck</h3></header>
        <p>Rotate the model to inspect the hull and deck fittings.</p>
       </section>
     : <section className="vehicle-studio-card"><header><small>MODEL-SUPPORTED PANELS</small><h3>Open and inspect</h3></header>
        <p>Controls move the separate panels available on this model.</p>
        <div className="vehicle-studio-feature-list">{partOptions.map(part=><div key={part} data-supported={availableParts.includes(part)}><span>{partLabels[part]}</span><strong>{availableParts.includes(part)?(openedParts[part]?"OPEN":"CLOSED"):"NO MOVING MESH"}</strong></div>)}</div>
        {BRZ_GARAGE_ENABLED&&definition.vehicle==="brz"&&<button type="button" className="menu-control" data-controller-row
          disabled={!wipersReady||openedParts.hood||drivingOut} onClick={()=>useBrzCabinStudio.getState().requestSweep()}>Sweep windshield wipers</button>}
       </section>)}
    {studioTab==="lighting"&&(marine
     ? <section className="vehicle-studio-card"><header><small>LOCAL GARAGE TEST</small><h3>Marine lighting</h3></header>
        {shipLightPreview
         ? <div className="vehicle-studio-feature-list">{MARINE_LAMPS.map(lamp=><div key={lamp.id}><span>{lamp.label}</span><strong>{marineLights[lamp.id]?"ON":"OFF"}</strong></div>)}</div>
         : <p role="status">Deck and navigation lights use the ship's authored materials.</p>}
       </section>
     : <GarageVehicleDiagnostics vehicle={definition.vehicle}/>)}
    {studioTab==="studio"&&<section className="vehicle-studio-card">
     <header><small>PORTRAIT PREVIEW</small><h3>{definition.name}</h3></header>
     <HeroPortrait hero={definition.id} appearance={appearance} className="vehicle-studio-portrait" windowTone={marine?DEFAULT_WINDOW_TONE:glassStyle}/>
     <p>The portrait refreshes with your current appearance.</p>
    </section>}
    {!owner&&<p className="vehicle-studio-save-status">Connect your player profile to save vehicle changes.</p>}
    {status==="error"&&<button className="menu-control" onClick={()=>void queue.flush()}>RETRY SAVE</button>}
   </VehicleStudio>}
   {editing&&definition&&<GaragePreviewControls vehicle={definition.vehicle}/>}
   {((characterOpen&&!characterReady)||viewingConcepts||(!characterOpen&&!definition))&&<div className="hero-garage-controls" data-controller-row><PreviewVisibilityToggle/></div>}
  </div>
  {characterOpen ? inputDevice !== "touch" && (
    <SelectionFooter className="wardrobe-navigation-hints" backAction={{onClick:back}} tabs={characterReady}>
      <WardrobeToolbarHints onCycle={cycleWardrobeToolbar}/>
    </SelectionFooter>
  ) : <SelectionFooter selectLabel={editing&&studioTab==="abilities"?"Toggle":undefined} hasPrimaryAction={!editing||studioTab!=="abilities"}>
  <div className="hero-workshop-actions" data-controller-row={stationEntry||undefined}>
   {trial?<ControllerAction button="A" type="button" className="menu-control" data-fleet-launch={trial.id}
     disabled={!owner||!marinaAvailable||launching} onClick={()=>void launchTrial(trial)}>
     {trial.motion==="ground"?"Drive at marina":trial.motion==="boat"?"Sail at marina":"Fly at marina"}
   </ControllerAction>:!viewingReference&&<ControllerAction button="A" type="button" className="menu-control" disabled={!owner} tabIndex={stationEntry?0:-1} onClick={()=>editing?void back():openHero()}>{stationEntry?(editing?"Done":"Customize"):(editing?"APPLY":"OPEN GARAGE")}</ControllerAction>}
   {!trial&&<HoldMainButton key={`${owner}:${hero}:${editing}:${viewingReference}:${main===hero}:${status==="error"}`} disabled={overlay!==null||viewingReference||!owner||!hero||main===hero||status==="error"} selected={hero!==null&&main===hero} onComplete={()=>mainChoice()}/>}
  </div></SelectionFooter>}
 </section>
 {characterOpen&&!overlay&&<WardrobeImmersion root={root} hiddenUI={panelsHidden}/>}
 </>;
}
