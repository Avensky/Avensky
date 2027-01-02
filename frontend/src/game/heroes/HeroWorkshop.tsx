import {MenuLoadingStatus} from "../../components/menus/MenuLoadingStatus";
import { AMBULANCE_ID } from "../../vehicles/emergency/emergencyLenses";
import { placeInBay, useProjectedVehicle } from "../preview/garageProjection";
import { deliveryModels } from "../hub/longbed";
import { TireControls } from "./TireControls";
import { supportsActiveSuspension, supportsFleetSetup } from "../../net/suspensionKits";
import { SuspensionShop } from "./SuspensionShop";
import "../../theme/suspensionShop.css";
import {storageFor} from "../preview/vehicleStorage";
import { useWindowTint } from "../../vehicles/cosmetics/useWindowTint";
import { supportsWorkPrint } from "../../vehicles/cosmetics/workPanel";
import { isEmsVan } from "../../vehicles/emergency/emergencyLenses";
import { hasPickupEditor } from "../../vehicles/cosmetics/pickupEquipment";
import { useStreetPending } from "../../vehicles/cosmetics/useStreetParts";
import { TrialPaint } from "../../vehicles/cosmetics/TrialPaint";
import { paintable as hasTrialPaint } from "../../vehicles/cosmetics/useTrialPaint";
import { hasCargoFit } from "../../vehicles/nitrousFits";
import { NitrousKit } from "./NitrousKit";
import { WorkPrintControls } from "./WorkPrintControls";
import { WorkEquipmentControls } from "./WorkEquipmentControls";
import { supportsWorkEquipment } from "./workEquipmentStore";
import { needsProjection } from "../preview/showroomProjection";
import {EngineShop} from "./EngineShop";
import {trialEngine,hasBay} from "../../vehicles/engine/enginePose";
import "../../theme/engineShop.css";
import {GarageTuner} from "./GarageTuner";
import {hasProfile} from "../../vehicles/tuning/geometry";
import "../../theme/garageTuner.css";
import {buildFor, saveBuild} from "../../net/rideSetup";
import { ScreenNotice } from "../../components/menus/ScreenNotice";
import { AssetBoundary } from "../../components/debugger/AssetBoundary";
import { useTextKeyboardStore } from "../../store/text/keyboardStore";
import { createWardrobeToolbarNavigation, wardrobeFocusGroup } from "../characters/wardrobeToolbarNavigation";
import { WardrobeImmersion } from "../characters/WardrobeImmersion";
import { WardrobeToolbarHints } from "../characters/WardrobeToolbarHints";
import {lazy,Suspense,useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState,type CSSProperties,type ReactNode} from "react";
import type { WardrobeNavigation } from "../characters/DressingRoom";
import {useMenuPressOwner} from "../../components/menus/useMenuPressOwner";
import {GameButton} from "../../components/GameButton";
import {busId} from "../../net/busSnapshot";
import {VehicleMods,type UpgradeNavigation} from "./VehicleMods";
import {CollapsibleMenuPanel} from "../../components/menus/CollapsibleMenuPanel";
import {ColorSwatchButton} from "../../components/menus/ColorSwatch";
import {MenuIcon} from "../../components/menus/MenuIcon";
import {SceneTabHeader} from "../../components/menus/SceneTabHeader";
import {HEROES,useAlphaStore} from "../../store/alpha/alphaStore";
import {useUIStore} from "../../store/menus/uiStore";
import {selectCharacterSlot,useSocialStore} from "../../store/social/socialStore";
import {requestSocial,socialConnectionGeneration} from "../../net/socialClient";
import {FACTORY_APPEARANCE,useHeroLoadouts,type HeroAppearance} from "../../vehicles/cosmetics/heroLoadouts";
import {useSelectionNavigation} from "../alpha/useSelectionNavigation";
import {navigateFormRows} from "../social/formRows";
import {UI_THEMES} from "../../theme/catalog";
import {usePreferencesStore} from "../../store/preferences/preferencesStore";
import { useCabinLayout, setCabinLayout } from "./cabinLayout";
import {garageTrialWorld,launchGarageFleet} from "../social/launchGarageFleet";
import { workshopMetadata, type StagingTestVehicle } from "../../vehicles/stagingTestVehicles";
import { ACCESS_LABELS, type VehicleEntry } from "../alpha/vehicleDirectory";
import { usePreviewZoom } from "../preview/previewZoomStore";
import { createToolbarNavigation } from "../social/toolbarNavigation";
import { VehicleActions } from "./VehicleActions";
import { vehicleShortcuts, vehicleZones, visibleSelection, vehicleWorkshopModes, type VehicleWorkshopMode } from "./vehicleMenuFlow";
import { VehicleBrowser } from "./VehicleBrowser";
import { GarageCollection, CrystalPreview } from "./GarageCollection";
import { crystalPaints } from "./garageOrders";
import { buildOffers } from "./garageBuilds";
import { isTacomaConversion, tacomaBase, useTacomaBuild } from "./useTacomaBuild";
import { KitCard, KitFace, KitGrid, kitCardClass } from "./KitCard";
import { VehiclePortrait } from "./VehicleLayers";
import { GarageBuildOptions } from "./GarageBuildOptions";
import { buildLabel, fleetFamilyId, fleetFamilyLabel } from "../../vehicles/fleetFamilies";
import { currentOpenWorld } from "../social/openWorld";
import {canDriveGarageHero,driveGarageHero} from "../preview/driveGarageHero";
import { favoriteVehicleId, inSection, primarySection, workshopResults, type WorkshopCategory } from "./workshopGroups";
import { fittedTacoma, garageVehicles, garageTrialCatalog, emsTrialAllowed } from "./garageAccess";
import { entries as allEntries, workshopBuilds, WORKSHOP_TABS, initialCatalogPosition, hasFleetTrial, vehicleEntry } from "./workshopCatalog";
import { FleetPortrait } from "./FleetProfile";
import {HoldMainButton} from "./HoldMainButton";
import {SelectionFooter} from "../alpha/SelectionChrome";
import {GROWTH_TABS,WARDROBE_TABS,type CharacterTab} from "../characters/characterTabs";
import {selectVehicleView, useVehicleBrowsePreview} from "../preview/vehicleBrowsePreviewStore";
import {PreviewZoom} from "../preview/PreviewZoom";
import {PreviewVisibilityToggle} from "../preview/PreviewVisibilityToggle";
import {GaragePreviewControls} from "../preview/GaragePreviewControls";
import {GarageVehicleDiagnostics} from "../preview/GarageVehicleDiagnostics";
import {useGarageDrive} from "../preview/garageDriveStore";
import type {CharacterChoice} from "../characters/characterCatalog";
import {ControllerAction} from "../../components/controller";
import {useMenuInputDevice} from "../../components/controller/useMenuInputDevice";
import {HeroSaveQueue,watchConfirmedReset,type HeroSaveJob,type HeroSaveStatus} from "./HeroSaveQueue";
import {garageCopyNumber} from "../../net/garageCopyContext";
import { notifyVehicleCommitted, notifyVehiclePaintCommitted } from "../dialogue/garageDialogueRuntime";
import { BodyworkControls } from "./BodyworkControls";
import { VehicleAppearance, VehicleLookSummary } from "./VehicleAppearance";
import { restoreFactoryEquipment } from "./factoryReset";
import { VehicleStudio, VehicleStudioTabIcon } from "./VehicleStudio";
import { VEHICLE_APPEARANCE_TABS, VEHICLE_STUDIO_TABS, vehicleStudioSection, STOCK_VEHICLE_SUMMARY, type VehiclePerformanceSummary, type VehicleStudioTab } from "./vehicleStudioTabs";
import {HULL_PAINT_PRESETS,VEHICLE_PAINT_PRESETS} from "./vehiclePaintPresets";
import {PAINT_FINISHES} from "../../vehicles/cosmetics/paintFinishes";
import {vehicleSystems} from "../../vehicles/vehicleSystems";
import {DEFAULT_WINDOW_TONE} from "../preview/windowTones";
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
type WorkshopFilter=WorkshopCategory|"concepts";
type WorkshopPage="heroes"|"garage"|"character";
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

export function HeroWorkshop({onCharacterViewChange,onCharacterPreviewChange,reviewHero,reviewTrial,reviewBody}:{
 reviewHero?:string;
 reviewTrial?:string;
 reviewBody?:Partial<Pick<HeroAppearance,"coast_base"|"coast_kit"|"ae86_parts"|"body">>;
 onCharacterViewChange?:(tab:CharacterTab|null)=>void;
 onCharacterPreviewChange?:(choice:CharacterChoice|null)=>void;
}={}){
 const inputDevice=useMenuInputDevice();
 const pressOwner=useMenuPressOwner(".vehicle-browser, .vehicle-strip, .vehicle-performance-page, .look-menu, .vehicle-studio-details, .dressing-wardrobe, .dressing-details, .character-motion-inspector, .wardrobe-settings-inspector");
 const overlay=useUIStore(s=>s.overlay);
 const entry=useUIStore(s=>s.workshopEntry);
 const characterSlot=useSocialStore(selectCharacterSlot);
 const owner=useSocialStore(s=>reviewHero?null:s.view?.profile.id??s.profileOwner);
 const connected=useSocialStore(s=>Boolean(s.view));
 const wardrobeEntry=entry==="wardrobe";
 const visibleCharacterTabs=wardrobeEntry?WARDROBE_TABS:GROWTH_TABS;
 const main=useHeroLoadouts(s=>s.ownerId===owner?s.defaultHero:null);
 const mainDefinition=HEROES.find(item=>item.id===main);
 const skins=useSocialStore(s=>s.view?.alpha?.skins);
 const owned=useSocialStore(s=>s.view?.profile.progression?.owned??NO_OWNED_SKINS);
 const stationEntry=entry==="vehicle";
 const titles=useSocialStore(s=>stationEntry&&!reviewHero?garageVehicles(s):undefined);
 const registered=useSocialStore(s=>s.registeredProfile);
 const offers=useMemo(()=>buildOffers(registered && connected && characterSlot ? titles : undefined),
   [registered,connected,characterSlot,titles]);
 const emsTrial=useSocialStore(s=>stationEntry&&!reviewHero&&s.registeredProfile&&emsTrialAllowed(s.view));
 const personal=useMemo(()=>titles?garageTrialCatalog(allEntries,titles,emsTrial):null,[titles,emsTrial]);
 const entries=personal??allEntries;
 const garageTabs=useMemo(()=>!personal?WORKSHOP_TABS:WORKSHOP_TABS.filter(tab=>tab.id==="all"||
   (tab.id!=="concepts"&&workshopResults(personal,tab.id as WorkshopCategory,initialCatalogPosition(null,"all",personal)).results.length>0)),[personal]);
 // A disconnected review can suggest a catalog selection, never a launch or main car change.
 const audit=!!reviewHero&&typeof window!=="undefined"&&new URLSearchParams(window.location.search).get("camera-audit")==="1";
 const bay=useProjectedVehicle();
 const [requested]=useState(()=>stationEntry&&!reviewHero&&typeof window!=="undefined"
  ?vehicleEntry(new URLSearchParams(window.location.search).get("garage-vehicle")??(bay?.tacomaCopy ? tacomaBase : bay?.id)):undefined);
 useEffect(()=>{
  if(!requested)return;
  const url=new URL(window.location.href);
  if(!url.searchParams.has("garage-vehicle"))return;
  url.searchParams.delete("garage-vehicle");
  window.history.replaceState(window.history.state,"",url);
 },[requested]);
 const [chosen,setHero]=useState<string|null>(reviewHero??requested?.hero?.id??null);
 const requestedHero=chosen??mainDefinition?.id??(stationEntry?HEROES[0]?.id:null)??null;
 const hero=personal&&!personal.some(item=>item.id===requestedHero)?personal.find(item=>item.hero)?.id??null:requestedHero;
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
 const lookNavigation=useRef<UpgradeNavigation>(null);
 const upgradeNavigation=useRef<UpgradeNavigation>(null);
 const [vehicleToolbars]=useState(()=>createToolbarNavigation(vehicleZones,"data-vehicle-zone","data-vehicle-focus"));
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
 const [selectedRole,setRoleState]=useState<WorkshopFilter>("all");
 const role=garageTabs.some(tab=>tab.id===selectedRole)?selectedRole:"all";
 const catalogFirst=useVehicleBrowsePreview(s=>s.catalogLeft);
 const [requestedFleet,setFleetChoice]=useState<StagingTestVehicle|undefined>(() => {
   if (!reviewHero || !reviewTrial) return requested?.craft;
   const entry = vehicleEntry(reviewTrial);
   // Direct staging reviews can open released display trucks too. Their
   // reference-only status still blocks the drive action and account edits.
   if (hasFleetTrial(reviewTrial) || (reviewTrial.startsWith("review-") && entry?.access === "preview")) return entry?.craft;
 });
 const fleetChoice=!personal||personal.some(item=>item.id===requestedFleet?.id)?requestedFleet:undefined;
 const tacoma=useTacomaBuild(fleetChoice,entries,offers,!!reviewHero);
 const [launching,setLaunching]=useState(false);
 const busy=launching||tacoma.pending;
 const [launchError,setLaunchError]=useState("");
 const launchPending=useRef(false);
 // Wait for the profile's main car before fixing the initial roster page.
 // After the first interaction, keep the player's own position and filters.
 const [emptyResults,setEmptyResults]=useState(false);
 const [toolFocused,setToolFocused]=useState(false);
 const [position,setCatalogPosition]=useState<ReturnType<typeof initialCatalogPosition>>();
 const catalogPosition=useMemo(()=>position??initialCatalogPosition(fleetChoice?.id??hero,"all",entries),[position,fleetChoice,hero,entries]);
 // The card owns the copy. The fitted rig owns the preview, projection
 // and exact chassis sent to the regional world.
 const trial=page==="heroes"&&role!=="concepts"?tacoma.truck:undefined;
 const conversion=!!trial&&tacoma.active;
 const streetPending=useStreetPending(trial?.id ?? "");
 const trialWorld=useSocialStore(s=>garageTrialWorld(s.view,trial?.id));
 const trialBottle = useCabinLayout(s => !!trial && s[trial.id] === "bottle");
 const referenceOnly=Boolean(trial&&(!hasFleetTrial(trial.id)||(!trialWorld&&workshopMetadata.has(trial.id))));
 const selectedEntry=vehicleEntry(trial?.id??hero);
 const catalogId=conversion?fleetChoice?.id:selectedEntry?.id;
 const choosing=page==="heroes"&&role!=="concepts";
 const inspecting=useVehicleBrowsePreview(s=>s.inspecting);
 const refining=choosing&&!inspecting&&!!catalogPosition.layerOpen;
 const pickerReady=choosing&&!refining&&!emptyResults&&!!selectedEntry;
 const builds=workshopBuilds(selectedEntry?.id,entries);
 const hasSingleCab=builds.some(item=>item.id===tacomaBase&&hasFleetTrial(item.id));
 const separateBuild=(id:string)=>!hasSingleCab||!isTacomaConversion(id)||(!conversion&&id===tacomaBase);
 const completeBuilds=builds.filter(item=>separateBuild(item.id));
 const included=selectedEntry?offers.filter(o=>fleetFamilyId(o.base)===fleetFamilyId(selectedEntry.id)&&separateBuild(o.item.id)):[];
 const favoriteId=conversion?tacomaBase:selectedEntry&&favoriteVehicleId(selectedEntry);
 const collection=useSocialStore(s=>s.view?.profile.progression?.garage_collection);
 const copyNumber=(favoriteId&&collection?.active[favoriteId])||1;
 const personalRoad=registered && !!collection && !!owner && !!characterSlot && !!favoriteId && titles?.includes(favoriteId) &&
  (trial?trial.motion==="ground"&&!referenceOnly&&hasFleetTrial(trial.id):vehicleSystems(favoriteId)==="road");
 const favorite=usePreferencesStore(s=>!!favoriteId&&s.favoriteVehicles.includes(favoriteId));
 const heroDrive=useSocialStore(s=>canDriveGarageHero(hero,s.view));
 const stock=selectedEntry?.hero?getVehicleStockPerformance(selectedEntry.hero.vehicle):undefined;
 const illustrated=referenceOnly&&!trial?.id.startsWith("review-");
 const storage=trial?storageFor(trial):undefined;
 const hologram=trial?illustrated||storage!=="Garage"||needsProjection(trial.dimensions):selectedEntry?.hero?.vehicle==="hawaii-rescue"||selectedEntry?.hero?.vehicle==="louisiana";
 const fleetPhase=useVehicleBrowsePreview(s=>s.fleetPhase);
 const previewSpec=useVehicleBrowsePreview(s=>s.fleetVehicle===trial&&s.fleetPhase==="ready"?s.fleetSpec:undefined);
 const inspectionView=useVehicleBrowsePreview(s=>s.inspectionView);
 const passengerStanding=useVehicleBrowsePreview(s=>s.busPassengerStanding);
 const detailFailed=useVehicleBrowsePreview(s=>Boolean(!trial&&s.detailFailure&&s.detailFailure===selectedEntry?.hero?.vehicle));
 const [trialShop,setTrialShop]=useState<false|"setup"|"kits">(false);
 const [fleetStudioTab,setFleetStudioTab]=useState<VehicleWorkshopMode>("paint");
 const changeFleetStudioTab=(next:VehicleWorkshopMode)=>{
  if(next===fleetStudioTab||streetPending)return;
  setTrialShop(false);
  setFleetStudioTab(next);
 };
 const canFitTrial=!!trial && supportsFleetSetup(trial.id) &&
  (trial.id==="stage-supra-1998" || trialWorld?.regional_garage_fleet===true) && inspecting && !!owner && !referenceOnly && fleetPhase==="ready";
 const shopOpen=canFitTrial && !!trialShop;
 const finishAvailable=!!trial&&(!!owner||!!reviewHero)&&
  (!referenceOnly||((conversion||hasPickupEditor(trial.id)||isEmsVan(trial.id))&&!!reviewHero&&hasFleetTrial(trial.id)))&&hasTrialPaint(trial.id);
 const artAvailable=!!trial&&!!owner&&!referenceOnly&&supportsWorkPrint(trial.id);
 const equipmentAvailable=!!trial&&!referenceOnly&&supportsWorkEquipment(trial.id);
 const fleetOptions=!!trial;
 const fleetStudioOpen=inspecting&&fleetOptions&&!audit;
 const customizing=fleetStudioOpen&&!shopOpen;
 const nitrousAvailable=!!trial&&!trialWorld?.regional_garage_fleet&&hasCargoFit(trial.id)&&!!owner&&!referenceOnly;
 useLayoutEffect(()=>{
  useVehicleBrowsePreview.setState({customizing});
  return ()=>useVehicleBrowsePreview.setState({customizing:false});
 },[customizing]);
 const [variantTarget,setVariantTarget]=useState<string|null>(null);
 const inspect=()=>{
  setFleetStudioTab("paint");
  useVehicleBrowsePreview.setState({inspecting:true,busPassengerStanding:true});
 };
 const exitInspection=()=>{
  setTrialShop(false);
  useVehicleBrowsePreview.setState({inspecting:false,inspectionView:"Exterior"});
  setFocusRoster(true);
 };
 const setRole=(next:WorkshopFilter)=>{
  if(next===role||launchPending.current||tacoma.pending)return;
  setEmptyResults(false);
  setTrialShop(false);
  setLaunchError("");
  useVehicleBrowsePreview.setState({inspecting:false,inspectionView:"Exterior"});
  setRoleState(next);
  if(next!=="concepts"){
   setCatalogPosition(initialCatalogPosition(next==="all"?hero:trial?.id??hero,next,entries));
   if(next==="all")setFleetChoice(undefined);
  }
 };
 // Entering the editor on an already open review keeps the painted model.
 const requested3D=inspecting || (!!reviewHero && !!reviewTrial && trial?.id===reviewTrial);
 useLayoutEffect(()=>{
  useVehicleBrowsePreview.setState({fleetVehicle:trial??null,fleetIllustration:illustrated,
    fleetPhase:trial&&requested3D?"loading":"card",fleetSpec:undefined});
  return ()=>useVehicleBrowsePreview.setState({fleetVehicle:null,fleetIllustration:false,fleetPhase:"card",fleetSpec:undefined});
 },[trial,illustrated,requested3D]);
 useLayoutEffect(()=>{
  if(page==="heroes")return ()=>useVehicleBrowsePreview.setState({inspecting:false,inspectionView:"Exterior"});
  useVehicleBrowsePreview.setState({inspecting:false,inspectionView:"Exterior"});
 },[page]);
 useLayoutEffect(()=>{
  if(inspecting){
   const first=root.current?.querySelector<HTMLElement>(".fleet-customizer summary,.fleet-customizer button:enabled,[data-inspection-view]");
   (first??root.current)?.focus({preventScroll:true});
  }
 },[inspecting]);

 const [focusRoster,setFocusRoster]=useState(false);
 const definition=HEROES.find(item=>item.id===hero)??null;
 const vehicle=definition?.vehicle;
 const systems=vehicleSystems(vehicle??"");
 const marine=systems==="marine";
 const paintable=systems!=="tracked";
 const shipLightPreview=vehicle==="louisiana";
 const scope=useMemo(()=>({owner,characterSlot}),[owner,characterSlot]);
 const lookKey=JSON.stringify([scope,favoriteId,copyNumber]);
 const [previewLook,setPreviewLook]=useState<{key:string;appearance:HeroAppearance}|null>(null);
 const lookDraft=previewLook?.key===lookKey?previewLook.appearance:null;
 const tryLook=useCallback((next:HeroAppearance|null)=>{
  setPreviewLook(previous=>next?{key:lookKey,appearance:next}:previous?.key===lookKey?null:previous);
 },[lookKey]);
 const [reviewLooks,setReviewLooks]=useState<Record<string,HeroAppearance>>(()=>{
  const model=HEROES.find(item=>item.id===reviewHero)?.vehicle;
  return model?{[model]:{...FACTORY_APPEARANCE,...reviewBody}}:{};
 });
 const [saveState,setSaveState]=useState<{scope:typeof scope;status:HeroSaveStatus;message?:string;drafts:Readonly<Record<string,HeroAppearance>>;hero:string}>();
 const activeSave=saveState?.scope===scope?saveState:undefined;
 const status=activeSave?.status??"idle",saveName=activeSave?vehicleEntry(activeSave.hero)?.name??"Vehicle":"";
 const profileReady=useHeroLoadouts(s=>s.ownerId===owner);
 const saved=useHeroLoadouts(s=>vehicle&&s.ownerId===owner?s.loadouts[vehicle]:undefined);
 // Selecting a tile never takes a snapshot. A late profile load or a server
 // correction must reach the editor as soon as this car has no pending write.
 const applied=vehicle?(reviewHero?reviewLooks[vehicle]:activeSave?.drafts[vehicle]??saved):undefined;
 const appearance=applied??FACTORY_APPEARANCE;
 const root=useRef<HTMLElement>(null);
 const remembered=useRef(new WeakMap<HTMLElement,number>()),leaving=useRef(false);
 const [lastWrap,setLastWrap]=useState<{owner:string;vehicle:string;id:string}>();
 const theme=usePreferencesStore(s=>s.theme);
 const [studioTab,setStudioTab]=useState<VehicleStudioTab>("performance");
 const reducedMotion=usePreferencesStore(s=>s.reducedMotion);
 const workshopTabs=VEHICLE_STUDIO_TABS.filter(item=>item.id==="engine" ? systems==="road" : item.id!=="tuning" || (vehicle && systems==="road" && hasProfile(vehicle)));
 const studioSection=vehicleStudioSection(studioTab);
 const engineCamera=useVehicleStudioStore(s=>s.detail==="compressor"?"detail":s.detail==="induction"?"bay":"car");
 const viewingConcepts=page==="heroes"&&role==="concepts";
 const viewingReference=viewingConcepts||(editing&&studioTab==="abilities");
 const [studioSummary,setStudioSummary]=useState<VehiclePerformanceSummary>(STOCK_VEHICLE_SUMMARY);
 const [studioFooter,setStudioFooter]=useState<ReactNode|null>(null);
 const [vehicleModStages,setVehicleModStages]=useState<Record<string,Record<string,number>>>({});
 const availableParts=useVehicleStudioStore(s=>s.availableVehicle===definition?.vehicle?s.availableParts:NO_VEHICLE_PARTS);
 const detailedVehicleAvailable=useVehicleStudioStore(s=>s.availableVehicle===vehicle);
 const browseVehicleVisible=useVehicleBrowsePreview(s=>s.visibleVehicle===vehicle);
 const [noRenderer,setNoRenderer]=useState(false);
 useLayoutEffect(()=>{
   const check=()=>setNoRenderer(Boolean(document.querySelector("[data-live-garage][data-garage-unavailable]")));
   window.addEventListener("avensky:garage-ready",check);
   check();
   return ()=>window.removeEventListener("avensky:garage-ready",check);
 },[]);
 const referencePreview=Boolean(vehicle&&!detailedVehicleAvailable&&!browseVehicleVisible);
 const openedParts=useVehicleStudioStore(s=>s.parts);
 const wipersReady=useBrzCabinStudio(s=>s.wipersReady);
 const panelsHidden=useGarageDrive(s=>s.panelsHidden);
 const setupVehicle=fleetStudioOpen&&fleetStudioTab==="performance"&&canFitTrial&&!panelsHidden&&overlay===null?trial?.id:undefined;
 const previousSetup=useRef<{vehicle:string;shop:typeof trialShop}|null>(null);
 useLayoutEffect(()=>{
  const last=previousSetup.current;
  previousSetup.current=setupVehicle?{vehicle:setupVehicle,shop:trialShop}:null;
  if(!setupVehicle||last?.vehicle!==setupVehicle||last.shop===trialShop)return;
  // Each layer replaces its opener. Return to that button only on the same vehicle.
  const selector=trialShop==="kits"?".trial-suspension [data-ride-close]":
   !trialShop?"[data-trial-setup]":last.shop==="kits"?"[data-trial-kits]":"[data-trial-back]";
  const target=root.current?.querySelector<HTMLButtonElement>(selector);
  target?.focus({preventScroll:true});
  target?.scrollIntoView?.({block:"nearest"});
 },[setupVehicle,trialShop]);
 const drivingOut=useGarageDrive(s=>s.stage!=="idle");
 const {tone:glassStyle,save:setGlassStyle}=useWindowTint(vehicle);
 // A confirmed response may outlive the workshop. Resume local equipment only
 // on return to the original character and numbered vehicle in this tab.
 useLayoutEffect(()=>{
  if(!vehicle||trial||reviewHero||!owner||!profileReady||!characterSlot||!collection||
     garageCopyNumber(vehicle)!==copyNumber)return;
  return watchConfirmedReset(vehicle,()=>{
   restoreFactoryEquipment(vehicle,setGlassStyle);
   setVehicleModStages(previous=>({...previous,[lookKey]:{}}));
  });
 },[vehicle,trial,reviewHero,owner,profileReady,characterSlot,collection,copyNumber,lookKey,setGlassStyle]);
 const marineLights=useVehicleStudioStore(s=>s.marineLights);
 const toggleMarineLamp=useVehicleStudioStore(s=>s.toggleMarineLamp);
 const setStudioFooterContent=useCallback((content:ReactNode|null)=>setStudioFooter(content),[]);
 const setPerformanceSummary=useCallback((summary:VehiclePerformanceSummary)=>setStudioSummary(summary),[]);
 const updateVehicleModStages=useCallback((stages:Record<string,number>)=>{if(vehicle){
   if(vehicleSystems(vehicle)==="road")saveBuild(vehicle,{stages});
   setVehicleModStages(previous=>({...previous,[lookKey]:stages}));
 }},[vehicle,lookKey]);
 const queue=useMemo(()=>{
  // Server receipts belong to this profile even if its workshop has closed.
  // Keep the old view's controls and notifications out of that path.
  const adopt=(job:HeroSaveJob,result:Record<string,unknown>)=>{
   const session=useSocialStore.getState();
   if(!owner||session.view?.profile.id!==owner||selectCharacterSlot(session)!==characterSlot||useHeroLoadouts.getState().ownerId!==owner)return;
   if(job.copy && job.copy!==(session.view.profile.progression?.garage_collection?.active[job.vehicle]??1))return;
   const previous = useHeroLoadouts.getState();
   session.acknowledgeProgression(owner,progression=>({
    ...progression,
    default_hero:job.makeDefault?job.hero:progression.default_hero,
    hero_loadouts:{...progression.hero_loadouts,[job.vehicle]:job.appearance},
   }),result);
   const progression=useSocialStore.getState().view?.profile.progression;
   if(!progression)return;
   useHeroLoadouts.getState().adopt(owner,progression.default_hero,progression.hero_loadouts);
   return previous;
  };
  return new HeroSaveQueue(async job=>{
   const session=useSocialStore.getState();
   if(!owner||session.view?.profile.id!==owner||selectCharacterSlot(session)!==characterSlot)throw Error("Connect with your player profile to save.");
   if(job.copy && job.copy!==(session.view.profile.progression?.garage_collection?.active[job.vehicle]??1))throw Error("Select this car again before saving.");
   return requestSocial("hero_loadout_save",{hero:job.hero,...(job.copy?{garage_copy:job.copy}:{}),appearance:job.appearance,make_default:job.makeDefault,...(characterSlot?{character_slot_id:characterSlot}:{})});
  },(job,result)=>{
   const previous=adopt(job,result);
   if(previous){
    const current = useHeroLoadouts.getState();
    job.afterReset?.();
    if (job.makeDefault && current.defaultHero === job.hero && previous.defaultHero !== current.defaultHero)
      notifyVehicleCommitted(previous.defaultHero, current.defaultHero);
    else notifyVehiclePaintCommitted(previous.loadouts[job.vehicle]?.body ?? FACTORY_APPEARANCE.body, current.loadouts[job.vehicle]?.body);
   }
  },(status,message,drafts,hero)=>setSaveState({scope,status,message,drafts,hero}),undefined,(job,result)=>{
   if(Number.isSafeInteger(result.cosmetics_revision))adopt(job,result);
  });
 },[owner,characterSlot,scope]);
 useLayoutEffect(()=>()=>queue.dispose(),[queue]);
 useEffect(()=>{if(connected)queue.resume();},[connected,queue]);
 useEffect(()=>{root.current?.focus();},[]);
 const engineReady=studioTab==="engine"&&detailedVehicleAvailable;
 const garageSession=editing||(characterOpen&&previousCharacterPage.current==="garage");
 const headerVehicle=trial?null:selectedEntry;
 useEffect(()=>{if(!garageSession)useVehicleStudioStore.getState().closeParts();},[garageSession]);
 useLayoutEffect(()=>{
  const studio=useVehicleStudioStore.getState();
  studio.setActiveTab(garageSession?studioTab:null);
  if(garageSession&&studioTab==="engine"&&studio.followEdits){
   useGarageDrive.setState({camera:"Showroom"});
   usePreviewZoom.setState({level:0});
   studio.focusDetail("induction",true);
  }
  if(garageSession&&studioTab==="tuning")studio.focusDetail("side",true);
 },[garageSession,studioTab,engineReady]);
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
  const tile=root.current?.querySelector<HTMLElement>('[data-grid-item][aria-pressed="true"]')??root.current?.querySelector<HTMLElement>("[data-open-filters]");
  tile?.focus({preventScroll:true});
  setFocusRoster(false);
 },[focusRoster,page,role]);
 // The vehicle editor remounts per copy. Restore the selected card only on
 // a deliberate build switch, leaving normal catalog entry and Back alone.
 useEffect(()=>{
  if(!variantTarget)return;
  setVariantTarget(null);
  if(variantTarget!==selectedEntry?.id)return;
  const card=root.current?.querySelector<HTMLElement>('[data-family-build][aria-pressed="true"]');
  const panel=card?.closest("details");
  if(panel)panel.open=true;
  card?.focus({preventScroll:true});
  card?.scrollIntoView?.({block:"nearest"});
 },[variantTarget,selectedEntry?.id]);
 // The workshop reads previewHero directly. The match picker also updates
 // the gameplay vehicle index, which browsing the garage must leave alone.
 useLayoutEffect(()=>{useAlphaStore.setState({previewHero:hero});},[hero]);
 useEffect(()=>{setStudioSummary(vehicle?getVehicleStockPerformance(vehicle):STOCK_VEHICLE_SUMMARY);setStudioFooter(null);},[vehicle]);
 const styled=editing&&studioTab==="paint"&&systems==="road";
 const shownAppearance=(styled||(editing&&studioTab==="performance"))&&lookDraft?lookDraft:appearance;
 useLayoutEffect(()=>{
  useHeroLoadouts.setState({draft:vehicle&&!trial&&(profileReady||reviewHero)?{vehicle,appearance:shownAppearance}:null});
 },[vehicle,trial,profileReady,reviewHero,shownAppearance]);
 useLayoutEffect(()=>()=>{useHeroLoadouts.setState({draft:null});},[]);
 const preview=(id:string)=>{
  setFleetChoice(undefined);setLaunchError("");
  setHero(id);
 };
 const canCustomize=!!reviewHero || (!!owner && profileReady);
 const openHero=(id=hero,appearanceFirst=false)=>{
  if(!id){root.current?.querySelector<HTMLElement>("[data-hero]:not(:disabled)")?.focus({preventScroll:true});return;}
  preview(id);setStudioTab(appearanceFirst||stationEntry||reviewHero?"paint":"performance");setPage("garage");
 };
 const previewEntry=(item:VehicleEntry)=>{
  if(item.id===catalogId)return;
  if(item.craft){setFleetChoice(item.craft);setLaunchError("");}
  else preview(item.id);
 };
 const syncPage=(visible:VehicleEntry[])=>{
  const next=visibleSelection(visible,catalogId);
  setEmptyResults(!next);
  if(next)previewEntry(next);
 };
 const activateVehicle=()=>{
  if(!pickerReady||!selectedEntry||shopOpen||panelsHidden||launchPending.current||tacoma.pending)return;
  if(inspecting)exitInspection();
  else if(trial||audit)inspect();
  else if(canCustomize)openHero(selectedEntry.id,true);
 };
 const chooseEntry=(item:VehicleEntry)=>{
  if(item.craft||stationEntry||workshopBuilds(item.id,entries).length>1)previewEntry(item);
  else openHero(item.id);
 };
 const selectBuild=(id:string)=>{
  const next=completeBuilds.find(item=>item.id===id);
  if(!next || busy || streetPending || role==="concepts" || next.id===selectedEntry?.id)return;
  // Selecting a build previews it. Only Drive sends its ID to the server.
  if(!next.craft&&!canCustomize)return;
  setVariantTarget(next.id);
  setFocusRoster(false);
  // A work variant can share a base with a road model in another tab.
  const category=inSection(next,role)?role:primarySection(next);
  if(category!==role)setRole(category);
  if(next.craft){
   previewEntry(next);
   setPage("heroes");
   inspect();
  }else openHero(next.id,true);
  selectVehicleView("Exterior");
  const {results}=workshopResults(entries,category,catalogPosition,id,usePreferencesStore.getState().favoriteVehicles);
  const anchor=results.findIndex(item=>item.id===id);
  setCatalogPosition(anchor<0||category!==role?initialCatalogPosition(id,category,entries):{...catalogPosition,anchor});
 };
 const buildChoices=selectedEntry && completeBuilds.length+included.length>(conversion?0:1) && <div className="family-builds">
  {conversion && <div className="panel-color-title">{fleetFamilyLabel(selectedEntry.id)??selectedEntry.name}</div>}
  <KitGrid label="Complete builds">
   {completeBuilds.map(item=><button type="button" key={item.id} className={kitCardClass} data-family-build={item.id}
    disabled={busy||streetPending||(!owner&&!reviewHero)} aria-pressed={selectedEntry.id===item.id} onClick={()=>selectBuild(item.id)}>
    <KitFace picture={<VehiclePortrait item={item}/>} label={buildLabel(item.id)??item.name}
     fitted={selectedEntry.id===item.id} badge={personal?undefined:ACCESS_LABELS[item.access]}/>
   </button>)}
  </KitGrid>
  {personal&&owner&&characterSlot&&<GarageBuildOptions key={JSON.stringify([owner,characterSlot,selectedEntry.id])}
    offers={included} owner={owner} slot={characterSlot} disabled={busy}/>}
 </div>;
 const previewPaint=(p:typeof crystalPaints[number])=>tryLook({...appearance,body:p.color,skin:p.id,
   finish:"metallic",metallic:.56,...(p.id==="nightfall"?{rimColor:"#dba763"}:{})});
 const collectionOptions=personalRoad && owner && characterSlot && favoriteId && profileReady ?
   <GarageCollection key={lookKey} owner={owner} slot={characterSlot} vehicle={favoriteId}
    disabled={busy||streetPending||!!lookDraft||status==="saving"||status==="pending"||status==="error"}
    preview={previewPaint} flush={()=>queue.flush()}/> :
   reviewHero&&!trial&&systems==="road"?<CrystalPreview preview={previewPaint}/>:null;
 const conversionOptions=conversion&&<div>
  <KitGrid label="Tacoma conversion" busy={tacoma.pending}>
   {tacoma.choices.map(({id,label,claimed})=>{
    const item=vehicleEntry(id);
    const fitted=!tacoma.unavailable&&trial.id===id;
    return item && <KitCard key={id} label={label} picture={<VehiclePortrait item={item}/>}
     data-tacoma-fit={id} aria-pressed={fitted} fitted={fitted} badge={claimed?undefined:"Fit free"}
     disabled={busy||streetPending||(!owner&&!reviewHero)}
     onPress={()=>{setLaunchError("");tacoma.fit(id);}}/>;
   })}
  </KitGrid>
  {(tacoma.message||tacoma.pending)&&<p role="status">{tacoma.message||"Fitting…"}</p>}
 </div>;
 const familyBuilds=(conversionOptions||buildChoices)?<>{conversionOptions}{buildChoices}</>:null;
 const driveOut=async(project=false)=>{
  if(streetPending||!pickerReady||panelsHidden||launchPending.current||tacoma.pending||!owner||reviewHero||!connected||!selectedEntry||shopOpen||
    (trial?referenceOnly||!trialWorld||!hasFleetTrial(trial.id)||tacoma.unavailable:!heroDrive||!profileReady))return;
  launchPending.current=true;setLaunching(true);setLaunchError("");
  const profile=useSocialStore.getState().view?.profile;
  const generation=socialConnectionGeneration();
  const launchTarget=trial?trialWorld?.id:currentOpenWorld(useSocialStore.getState().view)?.id;
  const mounted=()=>Boolean(root.current?.isConnected)&&useUIStore.getState().screen==="heroes";
  const current=()=>{
   const social=useSocialStore.getState();
   const active=social.view?.profile;
   const titles=stationEntry?garageVehicles(social):undefined;
   const fleetTrial=!project&&trial?.id===AMBULANCE_ID&&social.registeredProfile&&emsTrialAllowed(social.view);
   if(useUIStore.getState().overlay || (titles&&((!titles.includes(favoriteVehicleId(selectedEntry))&&!fleetTrial)||
      (conversion&&!titles.includes(tacomaBase)))))return false;
   if(conversion&&titles){
    const saved=active?.progression?.garage_collection;
    if((saved?.active[tacomaBase]??1)!==copyNumber ||
       fittedTacoma(saved,titles)?.id!==trial?.id)return false;
   }
   const destination=trial?garageTrialWorld(social.view,trial.id):currentOpenWorld(social.view);
   if(!launchTarget||destination?.id!==launchTarget)return false;
   return mounted()&&generation===socialConnectionGeneration()&&Boolean(profile&&active&&
    active.id===profile.id&&active.active_character_id===profile.active_character_id);
  };
  try{
   if(!await queue.flush()||!current())return;
   if(project){
    if(!placeInBay(selectedEntry.id,trial))throw Error("That vehicle is no longer available for this bay.");
    useUIStore.getState().setScreen("main");
   }else if(trial)await launchGarageFleet(trial.id,current);
   else driveGarageHero(selectedEntry.id);
  }catch(error){if(mounted())setLaunchError(error instanceof Error?error.message:"Could not launch this vehicle.");}
  finally{
   launchPending.current=false;
   // A retained panel can outlive the screen change back to the garage.
   if(root.current?.isConnected)setLaunching(false);
  }
 };
 const mainChoice=()=>{
  if(refining||emptyResults||panelsHidden||trial||viewingReference||characterOpen||!owner||!profileReady||!connected||!hero||!vehicle)return;
  if(useAlphaStore.getState().previewHero!==hero||useVehicleBrowsePreview.getState().fleetVehicle)return;
  queue.enqueue({hero,vehicle,...(collection?{copy:copyNumber}:{}),appearance:queue.pending(vehicle)??appearance,makeDefault:true});
 };
 const edit=(patch:Partial<HeroAppearance>,afterReset?:()=>void)=>{
  if(!hero||!vehicle||trial)return;
  if(reviewHero){
   setReviewLooks(previous=>({...previous,[vehicle]:{...(previous[vehicle]??FACTORY_APPEARANCE),...patch}}));
   return;
  }
  if(!owner||!profileReady)return;
  if(patch.wrap&&patch.wrap!=="factory")setLastWrap({owner,vehicle,id:patch.wrap});
  const next={...(queue.pending(vehicle)??appearance),...patch};
  queue.enqueue({hero,vehicle,...(collection?{copy:copyNumber}:{}),appearance:next,makeDefault:false,afterReset});
  if(afterReset)void queue.flush();
 };
 const leaveCharacter=async(next:()=>void|Promise<void>)=>{
  if(leaving.current)return;
  leaving.current=true;
  try{if(await beforeCharacterClose.current?.()!==false)await next();}
  finally{leaving.current=false;}
 };
 const leaveWorkshop=async()=>{
  if(reviewHero){location.assign("/");return;}
  if(await queue.flush())useUIStore.getState().setScreen("main");
 };
 const back=async()=>{
  if(launchPending.current)return;
  if(useGarageDrive.getState().panelsHidden){useGarageDrive.setState({panelsHidden:false});return;}
  if(shopOpen){
    const gearBack=root.current?.querySelector<HTMLButtonElement>("[data-gear-back]");
    if(gearBack)gearBack.click();else setTrialShop(trialShop==="kits"?"setup":false);
    return;
   }
  if(refining){root.current?.querySelector<HTMLElement>("[data-layer-back]")?.click();return;}
  if(inspecting){
   const open=root.current?.querySelector<HTMLDetailsElement>(".fleet-customizer .work-print[open]:has(.kit-grid),.fleet-customizer [data-factory-reset][open]");
   if(open){
    const trigger=open.querySelector("summary");
    open.open=false;
    trigger?.focus();
    return;
   }
   exitInspection();return;
  }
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
  if(page==="garage"){
   if(lookNavigation.current?.back()||upgradeNavigation.current?.back())return;
   const discard=root.current?.querySelector<HTMLButtonElement>("[data-engine-discard]:enabled");
   if(discard){discard.click();return;}
   setPage("heroes");setFocusRoster(true);return;
  }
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
 useSelectionNavigation(root,{navigateOptionFields:Boolean(entry)||characterOpen||choosing||editing,confirm:()=>{
  if(useGarageDrive.getState().panelsHidden){useGarageDrive.setState({panelsHidden:false});return;}
  const active=document.activeElement as HTMLElement;
  if(pickerReady&&!shopOpen&&!inspecting&&(active===root.current||active?.matches('[role=tab][aria-selected=true], [data-grid-item][aria-pressed=true]')))activateVehicle();
  else if(active&&active!==root.current&&root.current?.contains(active))active.click();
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
  if(choosing&&root.current&&!shopOpen){
   const picker=root.current.querySelector<HTMLElement>("[data-vehicle-picker]");
   if(!picker)return;
   const world=active?.closest<HTMLElement>("[data-vehicle-zone=world]");
   if(world&&(action==="left"||action==="right")){
    const commands=Array.from(world.querySelectorAll<HTMLButtonElement>("button:enabled"));
    const index=commands.indexOf(active as HTMLButtonElement);
    commands[(index+commands.length+(action==="right"?1:-1))%commands.length]?.focus({preventScroll:true});
    return;
   }
   if(!picker.contains(active)){
    const card=picker.querySelector<HTMLElement>('[data-grid-item][aria-pressed=true]');
    if(card)card.focus({preventScroll:true});
    else vehicleToolbars.cycle(root.current,1);
    return;
   }
   const customizer=active?.closest(".fleet-customizer");
   if(action==="up"&&active?.closest("[data-vehicle-zone=tools]")&&
     (!customizer||active===customizer.querySelector("summary,button:enabled"))){
    const command=root.current.querySelector<HTMLElement>("[data-vehicle-zone=world] button:enabled");
    if(command){command.focus();return;}
   }
  }
  if((action==="left"||action==="right")&&active instanceof window.HTMLInputElement&&active.matches(".preview-zoom-slider")){
   if(action==="left")active.stepDown();else active.stepUp();
   active.dispatchEvent(new Event("input",{bubbles:true}));
  }else if(editing&&studioTab==="paint"&&(action==="left"||action==="right")&&active instanceof window.HTMLInputElement&&active.type==="range"){
   if(action==="left")active.stepDown();else active.stepUp();
   if(styled)tryLook({...shownAppearance,metallic:active.valueAsNumber});
   else edit({metallic:active.valueAsNumber});
  }else if(active instanceof HTMLSelectElement&&(action==="left"||action==="right")){
   active.selectedIndex=(active.selectedIndex+(action==="left"?-1:1)+active.options.length)%active.options.length;
   active.dispatchEvent(new Event("change",{bubbles:true}));
  }else if(root.current){
   const enterBody=action==="down"&&active?.closest("[data-controller-header-action]");
   const group=characterOpen&&wardrobeFocusGroup(active);
   navigateFormRows(root.current,enterBody?null:active as HTMLElement,action,remembered.current,{
    includeHeaderActions:!entry, includeRow:group?row=>wardrobeFocusGroup(row)===group:undefined,
   });
   const focused=document.activeElement;
   if(focused!==active&&focused?.closest(".fleet-customizer"))focused.scrollIntoView?.({block:"nearest"});
  }
 },option:direction=>{
  if(useGarageDrive.getState().panelsHidden)return;
  if(characterOpen)cycleWardrobeToolbar(direction);
  else if(choosing&&root.current)vehicleToolbars.cycle(root.current,direction);
  else if(editing&&studioTab==="performance")upgradeNavigation.current?.cycle(direction);
  else if(editing&&(studioTab==="tuning"||studioTab==="engine")){
   const tabs=Array.from(root.current?.querySelectorAll<HTMLButtonElement>(studioTab==="engine"?"[data-engine-page]":"[data-tune-page]")??[]);
   const index=tabs.findIndex(item=>item.getAttribute("aria-pressed")==="true");
   const target=tabs[(index+direction+tabs.length)%tabs.length];
   target?.focus();target?.click();
  }
  else if(lookNavigation.current)lookNavigation.current.cycle(direction);
  else if(editing)cycleVehicleAppearance(direction);
 },tab:direction=>{
  if(useGarageDrive.getState().panelsHidden)return;
  if((entry||characterOpen)&&root.current){cycleStationHeader(root.current,direction);return;}
  if(editing){
   const index=workshopTabs.findIndex(item=>item.id===studioSection);
   setStudioTab(workshopTabs[(index+direction+workshopTabs.length)%workshopTabs.length].id);
   return;
  }
  if(fleetStudioOpen){changeFleetStudioTab(fleetStudioTab==="paint"?"performance":"paint");return;}
  const index=garageTabs.findIndex(item=>item.id===role);
  setRole(garageTabs[(index+direction+garageTabs.length)%garageTabs.length].id as WorkshopFilter);
 }});
 const unlocked=[...(skins??[]).filter(skin=>owned.includes(skin.id)),
   ...crystalPaints.filter(p=>vehicle && (vehicle!=="brz"||copyNumber!==1) && collection?.finishes[vehicle]?.includes(p.id))];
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
 const vehicleLabel=fleetOptions?"Customize "+selectedEntry?.name:headerVehicle?`Open garage for ${isMainVehicle?"main vehicle ":""}${headerVehicle.name}`:"Browse vehicles";
 const openVehicleCustomization=()=>{
  if(fleetOptions){if(inspecting)exitInspection();else inspect();return;}
  if(headerVehicle)openHero(headerVehicle.id,true);
  else{
   setRole("all");
   setFocusRoster(true);
  }
 };
 const vehicleAction=<button type="button" className="hero-workshop-main" data-customize-vehicle
  data-main-vehicle={isMainVehicle?headerVehicle?.id:undefined} data-selection-action
  disabled={Boolean(headerVehicle&&!canCustomize)} aria-label={vehicleLabel} title={vehicleLabel}
  onClick={openVehicleCustomization}>
  {headerVehicle?<HeroPortrait hero={headerVehicle.id} appearance={appearance} cacheOnly showStyleStatus={false}/>:<MenuIcon name="vehicles"/>}
  <span className="hero-workshop-main-name">{fleetOptions?"Customize":headerVehicle?.name??"Vehicles"}</span>
 </button>;
 const customizationHeader=stationEntry||customizing?null:{onOpen:openCharacter,leadingAction:vehicleAction};
 const canLaunch=!!owner&&!reviewHero&&connected&&!busy&&!shopOpen&&!streetPending&&
  (trial?!!trialWorld&&!referenceOnly&&!tacoma.unavailable:profileReady&&heroDrive);
 const launchText=referenceOnly||tacoma.unavailable?"Preview only":!trial||!trialWorld||trialWorld.regional_garage_fleet||trial.id==="review-tacoma-baja"?"Drive Out":
  trial.motion==="ground"?"Drive at marina":trial.motion==="boat"?"Sail at marina":"Fly at marina";
 const showShortcut=pickerReady&&!shopOpen;
 const primaryLabel=inspecting?"‹ Catalog":audit?"Inspect 3D":!trial||fleetOptions||reviewHero&&!referenceOnly?vehicleShortcuts.A:"View vehicle";
 const showPrimary=showShortcut&&(inputDevice!=="controller"||(!toolFocused&&!inspecting));
 const toggleFavorite=()=>{
  if(!favoriteId||!pickerReady||panelsHidden||overlay!==null||launchPending.current)return;
  usePreferencesStore.getState().toggleFavorite(favoriteId);
  if(catalogPosition.favoritesOnly&&favorite&&!inspecting)setFocusRoster(true);
 };
 const vehicleReference=referencePreview&&definition&&<figure className="vehicle-reference-preview" data-vehicle-reference={definition.vehicle} aria-label={`${headerVehicle?.name??definition.name} reference preview`}>
  <HeroPortrait hero={definition.id} appearance={appearance} cacheOnly showStyleStatus={false}/>
  <figcaption><strong>{headerVehicle?.name??definition.name}</strong><span>{noRenderer?"3D garage unavailable. Showing vehicle portrait.":editing?"Reference preview. Full detail appears here when available.":detailFailed?"Full model unavailable.":inspecting||reviewHero===definition.id?<MenuLoadingStatus>Preparing 3D preview…</MenuLoadingStatus>:"Reference preview. Select Customize for 3D."}</span></figcaption>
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
  }:choosing?event=>{
    vehicleToolbars.remember(event.target);
    setToolFocused(!!event.target.closest("[data-vehicle-zone=tools],[data-vehicle-zone=world],[data-vehicle-zone=zoom],.vehicle-pagination,[data-header-back]"));
  }:undefined}
  onKeyDown={choosing?event=>{
   if(event.code==="KeyY"&&!event.repeat&&!event.altKey&&!event.ctrlKey&&!event.metaKey&&
    !(event.target as HTMLElement).closest('input:not([type=range]),textarea,select,[contenteditable=true]')){
    event.currentTarget.querySelector<HTMLButtonElement>("[data-vehicle-favorite]:enabled")?.click();
   }
  }:undefined}
  onPointerUpCapture={event=>{
    pressOwner.onPointerUpCapture(event);
    if(choosing&&!event.defaultPrevented)vehicleToolbars.remember(event.target,true);
    if(characterOpen&&!event.defaultPrevented)wardrobeToolbars.remember(event.target,true);
  }} className={`game-ui menu-surface alpha-selection hero-selection hero-workshop${panelsHidden?" hero-workshop--hidden":""}${viewingConcepts?" hero-ability-guide":""}`} data-character-page={characterOpen||undefined} inert={launching||overlay!==null||(characterOpen&&panelsHidden)} tabIndex={-1} aria-label={characterOpen?(wardrobeEntry?"Wardrobe":"Character"):"Heroes garage"} data-controller-form data-controller-rows>
  <ScreenNotice message={launchError || (launching ? (!trial||trialWorld?.regional_garage_fleet ? "Preparing your vehicle…" : "Launching at Harbor Flight & Marina…") : status==="error" ? `${saveName} not saved. ${activeSave?.message}` : status==="saved" ? `${saveName} saved to your profile.` :
    status==="pending" || status==="saving" ? `Saving ${saveName}…` : "")} role={launchError?"alert":undefined}/>
  {characterOpen?<SceneTabHeader station={Boolean(entry)} title={wardrobeEntry?"Wardrobe":"Character"} tablistLabel={wardrobeEntry?"Wardrobe sections":"Character sections"} compact tabs={characterReady?visibleCharacterTabs:[]} activeTab={characterTab}
    character={null} backAction={{onClick:back}}
    tablistClassName={wardrobeEntry?undefined:"character-workshop-tabs"} onTabChange={id=>changeCharacterTab(id as CharacterTab)} idPrefix="character-editor" panelId="character-editor-panel"/>
    :editing&&definition
    ? <SceneTabHeader station={Boolean(entry)}
        title={stationEntry?"Vehicle":"GARAGE"}
        compact
        backAction={{onClick:back}}
        character={null}
        activeTab={studioSection}
        onTabChange={next=>setStudioTab(next as VehicleStudioTab)}
        tablistClassName="garage-studio-tabs"
        idPrefix="vehicle-studio"
        panelId="vehicle-studio-tab-panel"
        tabs={workshopTabs.map(item=>({...item,icon:<VehicleStudioTabIcon tab={item.id}/>}))}
      />
    : <SceneTabHeader station={Boolean(entry)} title={personal?"My garage":stationEntry?"Vehicles":"HEROES"} compact character={fleetStudioOpen?null:customizationHeader} backAction={{onClick:back}}
        tabs={fleetStudioOpen?vehicleWorkshopModes.map(item=>({...item,icon:<VehicleStudioTabIcon tab={item.id}/>})):garageTabs}
        activeTab={fleetStudioOpen?fleetStudioTab:role}
        actions={showShortcut&&selectedEntry&&!audit&&!panelsHidden&&<VehicleActions options={{
      bay:stationEntry&&!reviewHero&&canLaunch&&(trial?trialWorld?.regional_garage_fleet&&deliveryModels.has(trial.id):systems==="road")&&{
        "data-project-vehicle":selectedEntry.id,onClick:()=>void driveOut(true),
        children:selectedEntry.id===bay?.id?"Return to platform":undefined,hint:"Display in your garage"},
      bottle:trial&&!trialWorld?.regional_garage_fleet&&hasCargoFit(trial.id)&&!referenceOnly&&{
        "data-trunk-nitrous":true,disabled:fleetPhase!=="ready","aria-pressed":trialBottle,
        children:trialBottle?"Remove bottle":undefined,onClick:()=>setCabinLayout(trial.id,trialBottle?"empty":"bottle")},
      posture:inspecting&&trial?.id===busId&&!illustrated&&fleetPhase==="ready"&&{
        children:passengerStanding?"Sit down":undefined,onClick:()=>useVehicleBrowsePreview.setState(s=>({busPassengerStanding:!s.busPassengerStanding}))},
      retry:trial&&fleetPhase==="failed"&&{onClick:()=>{useVehicleBrowsePreview.setState({fleetPhase:"loading"});}},
      reset:inspecting&&{onClick:()=>{selectVehicleView("Exterior");}},
      garage:!!reviewHero&&{"data-open-garage":selectedEntry.id,onClick:()=>window.location.assign("/?garage-vehicle="+encodeURIComponent(selectedEntry.id))},
      drive:!reviewHero&&Boolean(trial||systems==="road"&&canLaunch)&&{
        "data-fleet-launch":trial?.id,"data-vehicle-drive":selectedEntry.id,disabled:!canLaunch,children:launchText,onClick:()=>void driveOut(),
        hint:!connected?"Reconnect to drive":referenceOnly?undefined:!canLaunch?"Unavailable in this world":
          !trial||trialWorld?.regional_garage_fleet?"Enter the open world":undefined},
        }}/>}
        tablistClassName={fleetStudioOpen?"garage-studio-tabs":"hero-pick-tabs"}
        onTabChange={next=>fleetStudioOpen?changeFleetStudioTab(next as VehicleWorkshopMode):setRole(next as WorkshopFilter)}
        idPrefix={fleetStudioOpen?"vehicle-studio":"hero-workshop-role"} panelId={fleetStudioOpen?"vehicle-studio-tab-panel":"hero-workshop-role-panel"}/>}
  <div className="hero-selection-stage hero-workshop-body">
   {characterOpen&&<AssetBoundary resetKey={JSON.stringify([owner,characterSlot,characterLoadAttempt])}
    fallback={<div className="hero-workshop-pending menu-panel-frame" role="alert"><p>Character controls couldn’t load.</p><div data-controller-row><GameButton variant="menu" onPress={retryCharacter} data-retry-character>Retry</GameButton></div></div>}>
    <Suspense fallback={<p className="hero-workshop-pending menu-panel-frame"><MenuLoadingStatus>Preparing character controls…</MenuLoadingStatus></p>}>
     <CharacterPage key={JSON.stringify([owner,characterSlot])} onPreview={onCharacterPreviewChange} onReady={setCharacterReady} tab={characterTab} previewTab={characterPreviewTab}
       beforeClose={beforeCharacterClose} wardrobeNavigation={wardrobeNavigation} onWardrobeBack={back}/>
    </Suspense>
   </AssetBoundary>}
   {viewingConcepts&&<div className="hero-guide-scroll" id="hero-workshop-role-panel" role="tabpanel" aria-labelledby="hero-workshop-role-tab-concepts" tabIndex={0}><HeroConceptGallery/></div>}
   {page==="heroes"&&role!=="concepts"&&<div className="hero-picker-stage hero-workshop-picker" data-vehicle-picker data-preview-ready={trial&&fleetPhase==="ready"?trial.id:undefined} data-catalog-first={!inspecting&&catalogFirst||undefined} data-inspecting={inspecting||undefined} data-customizing={customizing||undefined} data-hero-filter={role} id={fleetStudioOpen?"vehicle-studio-tab-panel":"hero-workshop-role-panel"} role="tabpanel" aria-labelledby={fleetStudioOpen?"vehicle-studio-tab-"+fleetStudioTab:"hero-workshop-role-tab-"+role}>
    <div className="hero-picker-scene hero-picker-preview">
     {emptyResults?<section className="vehicle-identity" aria-live="polite"><h2>No matching vehicles</h2></section>:selectedEntry&&<section className="vehicle-identity" aria-label="Selected vehicle" aria-live="polite">
      <div>{selectedEntry.type}<span>{trial?.id===AMBULANCE_ID&&emsTrial?"Fleet trial · not owned":ACCESS_LABELS[selectedEntry.access]}</span>
       {hologram&&<span>{illustrated?"Scale study":"Hologram"} · {storage??"Marina"}</span>}
       {trial&&<span>{((previewSpec?.length??trial.dimensions[2])*3.28084).toFixed(1)} ft long</span>}
       {!trial&&isMainVehicle&&<span>✓ Main</span>}
       {!stationEntry&&!trial&&<span>{definition?.role.toUpperCase()}</span>}
      </div>
      <h2>{previewSpec?.name??selectedEntry.name}</h2>
      {!inspecting&&stock&&<p className="vehicle-quick-stats" aria-label="Stock specifications">
       {Math.round(stock.max_speed*2.236936)} MPH · {Math.round(stock.mass*2.204623).toLocaleString("en-US")} lbs
      </p>}
      {inspecting&&<p className="inspection-status" role="status">
       {trial?(fleetPhase==="ready"?illustrated?"Illustrated model":"Full 3D":fleetPhase==="failed"?"Model unavailable":"Loading model…")
         :detailedVehicleAvailable?"Full detail":detailFailed?"Full detail unavailable":"Loading full detail…"}
      </p>}
     </section>}
     <div data-workshop-viewport className="vehicle-stage">
      {trial?fleetPhase!=="ready"&&<figure className="fleet-projection">
        <FleetPortrait craft={trial}/>
        <figcaption>{fleetPhase==="card"?"Select Customize for 3D.":fleetPhase==="failed"?"3D model unavailable":<MenuLoadingStatus>Preparing 3D model…</MenuLoadingStatus>}</figcaption>
      </figure>:vehicleReference}
     </div>
     {status==="error"&&<button className="menu-control" onClick={()=>void queue.flush()}>RETRY SAVE</button>}
     {shopOpen && trial && <div className="trial-suspension">
      {trialShop==="setup"?<div className="trial-road-setup">
       <div className="ride-presets" data-controller-row>
        <button type="button" className="menu-control" data-trial-back onClick={()=>setTrialShop(false)}>‹ Performance</button>
        {supportsActiveSuspension(trial.id)&&<button type="button" className="menu-control" data-trial-kits onClick={()=>setTrialShop("kits")}>Suspension shop</button>}
       </div>
       <TireControls key={trial.id} vehicle={trial.id}/>
      </div>:<SuspensionShop vehicle={trial.id} speedUnit="mph" trial
       view={angle=>selectVehicleView(angle==="arch"?"Rims":"Exterior")} close={()=>setTrialShop("setup")}/>}
     </div>}
     {audit&&!shopOpen&&inspecting&&(trial?(canFitTrial||trial.id.startsWith("review-"))&&fleetPhase==="ready":detailedVehicleAvailable&&systems==="road")&&
      <div className="inspection-views" data-controller-row role="group" aria-label="Inspection cameras">
       {(["Exterior","Seats","Dashboard","Rims","Engine"] as const).filter(name=>!trial||name==="Exterior"||name==="Rims"||name==="Engine"&&trialEngine(trial.id)).map(name=>
        <button type="button" key={name} data-inspection-view={name} aria-pressed={inspectionView===name}
         onClick={()=>selectVehicleView(name)}>{name}</button>)}
      </div>}
     {(trial?fleetPhase==="ready":!referencePreview)?<PreviewZoom vertical visibilityToggle/>:
      <div className="hero-preview-zoom" data-vehicle-zone="zoom" data-controller-row><PreviewVisibilityToggle/></div>}
    </div>
    {customizing&&trial&&<aside className="fleet-customizer" key={lookKey} aria-label="Customize vehicle" data-vehicle-zone="tools"
      onToggle={event=>{
       // Opening a panel can collapse a taller sibling above the focused row.
       const summary=document.activeElement;
       if(summary?.matches("summary")&&summary.parentElement===event.target)
        summary.scrollIntoView?.({block:"nearest"});
      }}>
      {fleetStudioTab==="paint"?<>
      {familyBuilds&&(conversion||!finishAvailable)&&<details className="work-print" name="trial-finish">
       <summary data-controller-row className="kit-summary"><span className="vehicle-choice-art" aria-hidden="true"><FleetPortrait craft={trial}/></span>Body kits</summary><div className="look-menu" data-editor={conversion?"kits":undefined}>{familyBuilds}</div>
      </details>}
      {collectionOptions&&<details className="work-print" name="trial-finish">
       <summary className="kit-summary"><span className="vehicle-choice-art" aria-hidden="true"><FleetPortrait craft={trial}/></span>My cars</summary>
       <div className="look-menu">{collectionOptions}</div>
      </details>}
       {equipmentAvailable&&<WorkEquipmentControls id={trial.id} reduced={reducedMotion}/>}
       {artAvailable&&<WorkPrintControls id={trial.id}/>}
       {finishAvailable&&<TrialPaint id={trial.id} canReset={canFitTrial&&registered&&connected&&!!characterSlot&&!reviewHero} builds={builds} familyBuilds={conversion?undefined:familyBuilds}/>}
       {!familyBuilds&&!collectionOptions&&!equipmentAvailable&&!artAvailable&&!finishAvailable&&<p>Factory appearance · Preview only</p>}
      </>:<>
       <p className="fleet-stock-stats" aria-label="Stock specifications">{Math.round(trial.maxSpeed*2.236936)} MPH · {Math.round(trial.mass*2.204623).toLocaleString("en-US")} lbs</p>
       {canFitTrial&&<div data-controller-row><button type="button" className="menu-control" data-trial-setup onClick={()=>setTrialShop("setup")}>Tires &amp; suspension</button></div>}
       {nitrousAvailable&&<NitrousKit key={trial.id} id={trial.id} trial/>}
       {!canFitTrial&&!nitrousAvailable&&<p>{supportsFleetSetup(trial.id)&&!referenceOnly&&owner&&fleetPhase!=="ready"?"Load the 3D model to access setup.":"Stock setup · No compatible upgrades yet"}</p>}
      </>}
    </aside>}
    {!inspecting&&<VehicleBrowser key={role} catalog={personal??undefined} offers={offers} category={role} looks={reviewHero?reviewLooks:activeSave?.drafts}
      catalogFirst={catalogFirst} onSwap={()=>useVehicleBrowsePreview.setState({catalogLeft:!catalogFirst})} position={catalogPosition}
      onPosition={setCatalogPosition} selected={catalogId} main={main} onPageChange={syncPage} onPreview={previewEntry}
      disabled={tacoma.pending||(!owner&&!reviewHero)} onChoose={chooseEntry} onInspect={activateVehicle}/>}
   </div>}
   {editing&&definition&&<VehicleStudio key={lookKey} name={definition.name} role={definition.role} note={definition.note} vehicleId={definition.vehicle} speedUnit="mph" stages={vehicleModStages[lookKey]??(systems==="road"?buildFor(definition.vehicle).stages:NO_VEHICLE_MOD_STAGES)} summary={studioSummary} tab={studioTab} changeTab={setStudioTab}
     appearanceHud={styled?<VehicleLookSummary vehicle={definition.vehicle} name={definition.name} preview={!!lookDraft} appearance={shownAppearance} presets={paintPresets} glass={glassStyle}/>:undefined} footer={currentFooter} preview={vehicleReference} controls={<GaragePreviewControls vehicle={definition.vehicle}/>}>
    {studioTab==="abilities"&&<HeroAbilityDetails heroId={definition.id}/>}
    {studioTab==="engine"&&systems==="road"&&<EngineShop key={definition.vehicle} vehicle={definition.vehicle}
     hood={hasBay(definition.vehicle)&&availableParts.includes("hood")} reduced={reducedMotion}
     camera={engineCamera} view={shot=>{
      useGarageDrive.setState({camera:"Showroom"});
      usePreviewZoom.setState({level:0});
      useVehicleStudioStore.getState().focusDetail(shot==="car"?null:shot==="bay"?"induction":"compressor");
     }}
     onInstalled={stages=>setVehicleModStages(previous=>({...previous,[lookKey]:stages}))}/>}
    {studioTab==="tuning"&&hasProfile(definition.vehicle)&&<div className="vehicle-performance-page">
     <GarageTuner key={definition.vehicle} vehicle={definition.vehicle} view={v=>useVehicleStudioStore.getState().focusDetail(v)}
      close={()=>setStudioTab("performance")} reduced={reducedMotion}/>
    </div>}
    {studioTab==="performance"&&<VehicleMods navigation={upgradeNavigation}
      nitrous={{appearance,draft:lookDraft,tryLook,apply:edit,canSave:canCustomize,previewOnly:!!reviewHero}} key={`${owner}:${definition.vehicle}`} vehicle={definition.vehicle} stages={vehicleModStages[lookKey]??(systems==="road"?buildFor(definition.vehicle).stages:NO_VEHICLE_MOD_STAGES)} onStagesChange={updateVehicleModStages} onSummaryChange={setPerformanceSummary} onFooterChange={setStudioFooterContent}/>}
    {styled&&<VehicleAppearance vehicle={definition.vehicle} onStagesChange={updateVehicleModStages}
      confirmReset={reviewHero?undefined:finish=>edit(FACTORY_APPEARANCE,()=>{
       finish();
       setVehicleModStages(previous=>({...previous,[lookKey]:{}}));
      })} key={lookKey} navigation={lookNavigation} appearance={appearance}
      draft={lookDraft} tryLook={tryLook} apply={edit} canSave={canCustomize} profile={reviewHero?null:owner} family={familyBuilds} initialVariants={!!variantTarget && variantTarget===hero} cars={collectionOptions}
      variantPicture={selectedEntry && <VehiclePortrait item={selectedEntry} appearance={shownAppearance}/>} presets={paintPresets} skins={unlocked} glass={glassStyle} builds={builds}
      portrait={<HeroPortrait hero={definition.id} appearance={appearance} className="vehicle-studio-portrait" windowTone={glassStyle}/>}
      panels={<BodyworkControls available={availableParts} opened={openedParts} ready={detailedVehicleAvailable}
        disabled={drivingOut} wipers={BRZ_GARAGE_ENABLED && definition.vehicle==="brz" ? wipersReady : undefined}/>}
      cabin={definition.vehicle!=="brz"?<p>This model uses factory upholstery.</p>:BRZ_GARAGE_ENABLED?BrzCabinColorControls:
        <label data-controller-row>Seat request<select aria-label="Hero seat color request" disabled={!canCustomize} value={appearance.seats}
          onChange={event=>edit({seats:event.target.value as HeroAppearance["seats"]})}>
          <option value="factory">Factory</option><option value="black">Black · mapping pending</option><option value="red">Red · mapping pending</option>
        </select></label>}
      previousWrap={lastWrap&&lastWrap.owner===owner&&lastWrap.vehicle!==definition.vehicle?lastWrap.id:undefined}
      lights={<GarageVehicleDiagnostics vehicle={definition.vehicle}/>}
    />}
    {!styled&&studioTab==="paint"&&(paintable?<>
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
    {!canCustomize&&<p className="vehicle-studio-save-status">Connect your player profile to save vehicle changes.</p>}
    {status==="error"&&<button className="menu-control" onClick={()=>void queue.flush()}>RETRY SAVE</button>}
   </VehicleStudio>}
   {((characterOpen&&!characterReady)||viewingConcepts||(!characterOpen&&!definition))&&<div className="hero-garage-controls" data-controller-row><PreviewVisibilityToggle/></div>}
  </div>
  {characterOpen ? inputDevice !== "touch" && (
    <SelectionFooter className="wardrobe-navigation-hints" backAction={{onClick:back}} tabs={characterReady}>
      <WardrobeToolbarHints onCycle={cycleWardrobeToolbar}/>
    </SelectionFooter>
  ) : <SelectionFooter className={choosing?"vehicle-shortcuts":undefined} selectLabel={editing&&studioTab==="abilities"?"Toggle":"Select"} hasPrimaryAction={showPrimary||editing&&studioTab!=="abilities"} secondaryTabs={choosing?"Tools":false}>
  <div className="hero-workshop-actions" data-controller-row={stationEntry&&!choosing||undefined}>
   {showPrimary&&<ControllerAction type="button" button="A" aria-label={primaryLabel} className="menu-control garage-customize" tabIndex={-1}
    data-vehicle-customize={!trial&&!audit||undefined} data-vehicle-inspect={!!trial||audit||undefined}
    aria-pressed={trial||audit?inspecting:undefined} disabled={!trial&&!audit&&!canCustomize}
    onClick={activateVehicle}>{primaryLabel}</ControllerAction>}
   {editing&&!viewingReference&&<ControllerAction button="A" type="button" className="menu-control" disabled={!canCustomize} tabIndex={stationEntry?0:-1} onClick={()=>{setPage("heroes");setFocusRoster(true);}}>Done</ControllerAction>}
   {!trial&&!viewingReference&&!refining&&!emptyResults&&<HoldMainButton directGamepad={choosing} key={JSON.stringify([scope,hero,editing,viewingReference,main===hero,status==="error"])}
    disabled={panelsHidden||overlay!==null||viewingReference||!owner||!profileReady||!connected||!hero||main===hero||status==="error"}
    selected={hero!==null&&main===hero} onComplete={mainChoice}/>}
   {showShortcut&&!audit&&favoriteId&&<ControllerAction type="button" button="Y" keyboard="Y" className="menu-control vehicle-favorite"
    data-vehicle-favorite={favoriteId} aria-label={favorite?"Remove from favorites":"Add to favorites"}
    tabIndex={-1} aria-pressed={favorite} disabled={panelsHidden||overlay!==null||launching} onClick={toggleFavorite}>
    {favorite?"★ Favorited":vehicleShortcuts.Y}
   </ControllerAction>}
  </div></SelectionFooter>}
 </section>
 {characterOpen&&!overlay&&<WardrobeImmersion root={root} hiddenUI={panelsHidden}/>}
 </>;
}
