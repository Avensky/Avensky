import { KitCard, KitGrid } from "./KitCard";
import { KitProfile } from "./KitProfile";
import { interiorLabel, kitLayers, type KitLayer } from "./vehicleMenuFlow";
import type { CabinControls, CabinPart } from "./BrzCabinColors";
import { VehiclePortrait } from "./VehicleLayers";
import { vehicleEntry } from "./workshopCatalog";
import { Ae86Profile, Ae86PartsControls } from "./Ae86PartsControls";
import { ae86Preset, ae86Installed, ae86Donors, useAe86Status, ae86Editions } from "../../vehicles/ae86Installed";
import { FamilyPaintChoices, type PaintBuild } from "../../vehicles/cosmetics/FamilyPaintChoices";
import { coastInstalled, useCoastReady, useCoastError } from "../../vehicles/coastInstalled";
import { sharedUpgrades, wingGain } from "../../vehicles/cosmetics/sharedUpgrades";
import { useHeroLoadouts } from "../../vehicles/cosmetics/heroLoadouts";
import { buildFor, subscribeRide } from "../../net/rideSetup";
import { projectBuild } from "../../vehicles/engine/engineBuild";
import { useId, useSyncExternalStore } from "react";
import { availableSlots, kitLabels } from "../../vehicles/cosmetics/bodyKits";
import { fitsHood, hoodShells, hoodVents, trailKits, type TrailKit } from "../../vehicles/cosmetics/hoodOptions";
import { camaroStripes, matchesCamaroStripe } from "../../vehicles/cosmetics/camaroStripes";
import { useWindowTint } from "../../vehicles/cosmetics/useWindowTint";
import { setCabinLayout } from "./cabinLayout";
import { supportsLicensePlate } from "../../vehicles/cosmetics/plateFits";
import { normalizePlate } from "../../vehicles/cosmetics/plateStyle";
import { hasPartPaint } from "../../vehicles/cosmetics/partPaint";
import { VehiclePartPaint } from "./VehiclePartPaint";
import { VehiclePlateEditor } from "./VehiclePlateEditor";
import { panelFit } from "../../vehicles/cosmetics/fleetPanelFits";
import { useImperativeHandle, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type Ref } from "react";
import { useGarageDrive } from "../preview/garageDriveStore";
import { GameButton } from "../../components/GameButton";
import { FACTORY_APPEARANCE, normalizeHeroAppearance, type HeroAppearance } from "../../vehicles/cosmetics/heroLoadouts";
import { coastFinishes, coastFinishPatch, matchesCoastFinish } from "../../vehicles/cosmetics/coastFinishes";
import { PAINT_FINISHES } from "../../vehicles/cosmetics/paintFinishes";
import { DEFAULT_WINDOW_TONE, WINDOW_TONES, type WindowTone } from "../preview/windowTones";
import type { VehicleDetail } from "../preview/vehicleDetailViews";
import { useBrzCabinStudio, useVehicleStudioStore } from "./vehicleStudioStore";
import { restoreRoadBuild } from "../../net/rideSetup";
import { garageCopyKey, garageCopyNumber } from "../../net/garageCopyContext";
import { supportsTires } from "../../net/tireSetup";
import type { UpgradeNavigation } from "./VehicleMods";
import { factoryMatch, palettesFor } from "../../vehicles/cosmetics/factoryPaint";
import { WrapCover, WrapCollections, WrapGrid } from "./WrapGallery";
import paintSheet from "./paintGallery.webp";
import { PaintSwatches, Tick, VehiclePanelPaint } from "./VehiclePanelPaint";
import sheet from "./appearanceGallery.webp";
import partsSheet from "./vehicleParts.webp";
import wrapArt from "./vehicleWrap.webp";
import { supportsGarageWraps } from "../../vehicles/cosmetics/garageStyles";
import { WrapDesigns } from "./VehicleStylePanels";
import { StripePreview } from "./WheelStudioPanel";
import { WheelAppearance } from "./WheelAppearance";
import { canFitWheels, wheelStudyAvailable } from "./wheelStudio";
import { supportsGarageRims } from "../../vehicles/cosmetics/garageRims";
import { SavedBuilds, SkinCollection } from "./SavedBuilds";
import { useSocialStore } from "../../store/social/socialStore";
import { commitGear, gearIssue, gearLabel, installedGear, trailPackage, type RunningGear } from "./buildRecipe";
import { previewSuspension } from "../preview/suspensionPreview";

const categories = [
  { id: "color", title: "Body paint", art: 0, view: null },
  { id: "kits", title: "Body kits", art: 6, view: null },
  { id: "rims", title: "Rims", art: 7, view: "wheel" },
  { id: "tires", title: "Tires", art: 8, view: "wheel" },
  { id: "glass", title: "Window tint", art: 2, view: "glass" },
  { id: "interior", title: interiorLabel, art: 3, view: "glass" },
  { id: "panels", title: "Bodywork", art: 4, view: "body" },
  { id: "plate", title: "License plate", art: 9, view: "plate" },
  { id: "wraps", title: "Wraps", art: 10, view: "side" },
  { id: "lights", title: "Lights", art: 5, view: "nose" },
] as const satisfies readonly {id: string; title: string; art: number; view: VehicleDetail | null}[];
const paintPages = ["factory","custom","finish","editions","stripes","hood","trunk","parts"] as const;
type PaintPage = typeof paintPages[number];
function isPaintPage(page: Section | null): page is PaintPage {
  return paintPages.some(id => id === page);
}
type Section = typeof categories[number]["id"] | PaintPage | "portrait" | "restore";
const panelShots = {body:"paint", hood:"engine", trunk:"aero", parts:"side"} as const;
type Paint = { label: string; color: string };
type Look = {
  vehicle: string;
  appearance: HeroAppearance;
  presets: readonly Paint[];
  glass: WindowTone;
};
function paintName({ vehicle, appearance, presets }: Look) {
  return factoryMatch(vehicle, appearance)?.name ?? presets.find(p => p.color === appearance.body)?.label ?? appearance.body.toUpperCase();
}
function paintColor({ appearance, presets }: Look) {
  return appearance.body === "factory" ? "#9da8b5" : appearance.body === "theme" ? presets.at(-1)!.color : appearance.body;
}

export function VehicleLookSummary({ name, preview, ...look }: Look & {name: string; preview: boolean}) {
  const paint = factoryMatch(look.vehicle, look.appearance);
  const scion = paint?.key === "brz" ? factoryMatch("frs", look.appearance) : undefined;
  return <aside className="vehicle-look" aria-label="Current appearance" data-preview={preview}>
    <h2>{name}</h2>
    <div className="look-rule">{preview ? "Preview" : "Current look"}</div>
    <div className="look-color"><i style={{backgroundColor:paintColor(look)}}/><strong>{paintName(look)}</strong></div>
    <dl>
      {paint && <div><dt>Paint ID</dt><dd>{paint.code}{paint.alternate && " · " + paint.alternate}</dd></div>}
      {scion && <div><dt>FR-S name</dt><dd>{scion.name}</dd></div>}
      <div><dt>Finish</dt><dd>{paint?.label ?? PAINT_FINISHES[look.appearance.finish]}</dd></div>
      <div><dt>Metallic</dt><dd>{Math.round(look.appearance.metallic*100)}%</dd></div>
      <div><dt>Glass</dt><dd>{WINDOW_TONES[look.glass].label}</dd></div>
    </dl>
  </aside>;
}

type GalleryProps = Look & {
  navigation: Ref<UpgradeNavigation>;
  draft: HeroAppearance | null;
  tryLook: (next: HeroAppearance | null) => void;
  apply: (next: HeroAppearance) => void;
  confirmReset?: (finish: () => void, includeCabin: boolean) => void;
  canSave: boolean;
  profile: string | null;
  family: ReactNode;
  variantPicture?: ReactNode;
  cars?: ReactNode;
  builds?: readonly PaintBuild[];
  skins: readonly { id: string; name: string; color: string }[];
  previousWrap?: string;
  onStagesChange?: (stages:Record<string,number>)=>void;
  panels: ReactNode;
  lights: ReactNode;
  portrait: ReactNode;
  cabin: ReactNode | ((props: CabinControls) => ReactNode);
};

// These are category illustrations. The one live vehicle always supplies the actual preview.
function Art({ index }: { index: number }) {
  if (index === 10) return <i aria-hidden="true" className="look-art wrap-art" style={{
    backgroundImage: 'url("' + wrapArt + '")', backgroundSize:"cover", backgroundPosition:"center"
  }}/>;
  if (index >= 6) return <i aria-hidden="true" className="look-art parts-art" style={{
    backgroundImage: 'url("' + partsSheet + '")',
    backgroundPosition: (index%2 ? "99.5%" : ".5%") + " " + (index>=8 ? "99.5%" : ".5%")
  }}/>;
  return <i aria-hidden="true" className="look-art" style={{
    backgroundImage: 'url("' + sheet + '")',
    backgroundPosition: (index%2 ? "99.5%" : ".5%") + " " + [".4%", "50%", "99.6%"][Math.floor(index/2)]
  }}/>;
}

function PaintArt({index}: {index:number}) {
  if (index === -2) return <i aria-hidden="true" className="look-art stripe-art"/>;
  if (index === -1) return <Art index={1}/>;
  return <i aria-hidden="true" className="look-art paint-art" style={{
    backgroundImage: 'url("' + paintSheet + '")',
    backgroundPosition: [".5%","50%","99.5%"][index%3]+" "+[".5%","50%","99.5%"][Math.floor(index/3)]
  }}/>;
}

function WingReadout({vehicle, current}: {vehicle:string; current:HeroAppearance}) {
  const build = useSyncExternalStore(subscribeRide,()=>buildFor(vehicle));
  const speed = (spoiler:HeroAppearance["spoiler"]) =>
    projectBuild(vehicle,build.stages,build.gearbox,undefined,spoiler ?? "factory").max_speed * 2.2369362921;
  const top = speed(current.spoiler);
  const gain = Math.max(0,top-speed("factory"));
  return <p aria-live="polite">Free drive · {top.toFixed(1)} MPH estimated top speed
    {wingGain(vehicle,current.spoiler)>0 && (gain<.05 ? " · At upgrade limit" : " · +"+gain.toFixed(1)+" MPH from wing")}</p>;
}

const coastBases = [["brz", "Factory BRZ"], ["gt86", "GT86"], ["frs", "FR-S"]] as const;
const coastKits = [["stock", "Stock"], ["v1", "Rocket Bunny V1"], ["v2", "Rocket Bunny V2"]] as const;
const coastDoors = [["door-left", "Left door", "leftDoor"], ["door-right", "Right door", "rightDoor"]] as const;

function CoastControls({ current, preview, canSave, layer, applied }: {
  layer: KitLayer;
  applied: HeroAppearance;
  current: HeroAppearance;
  preview: (patch: Partial<HeroAppearance>) => void;
  canSave: boolean;
}) {
  const base = current.coast_base ?? "brz";
  const kit = current.coast_kit ?? "stock";
  const parts = useVehicleStudioStore(s => s.parts);
  const available = useVehicleStudioStore(s => s.availableVehicle === "brz" ? s.availableParts : null);
  const drivingOut = useGarageDrive(s => s.stage !== "idle");
  useLayoutEffect(() => () => {
    const { setPart } = useVehicleStudioStore.getState();
    for (const [part] of coastDoors) setPart(part, false);
  }, []);
  const select = (coast_base: typeof coastBases[number][0], coast_kit: typeof coastKits[number][0]) => {
    // Keep the saved BRZ accessories intact while their controls are hidden.
    preview({ coast_base, coast_kit });
    useVehicleStudioStore.getState().focusDetail(null, true);
  };
  if (layer === "base") return <KitGrid label="Base model">
    {coastBases.map(([id,label]) =>
      <KitCard key={id} label={label} picture={<KitProfile kind="base" value={id}/>}
        disabled={!canSave} data-coast-base={id} fitted={(applied.coast_base ?? "brz")===id}
        aria-pressed={base===id} onPress={()=>select(id, id==="brz" ? "stock" : kit)}/>)}
  </KitGrid>;
  if (layer === "wide") return <KitGrid label="Coast 86 body kit">
    {coastKits.map(([id,label]) =>
      <KitCard key={id} label={label} picture={<KitProfile kind="wide" value={id}/>}
        disabled={!canSave} data-coast-kit={id} fitted={(applied.coast_kit ?? "stock")===id}
        aria-pressed={kit===id} onPress={()=>select(base==="brz" && id!=="stock" ? "gt86" : base,id)}/>)}
  </KitGrid>;
  if (layer === "doors") return <KitGrid label="Inspect doors">
    {coastDoors.map(([part,label,shot]) =>
      <KitCard key={part} data-coast-door={part} label={label} badge={parts[part]?"Open":"Closed"}
        picture={<KitProfile kind="doors" value={part}/>} disabled={drivingOut || !available?.includes(part)}
        aria-pressed={parts[part]} onPress={()=>{
          const studio=useVehicleStudioStore.getState();
          const open=!studio.parts[part];
          studio.setPart(part,open);
          studio.focusDetail(open ? shot : null,true);
        }}/>)}
  </KitGrid>;
  const slot = layer==="wing" ? "spoiler" : "rearBumper";
  return <>
    <KitGrid label={kitLayers[layer]}>
      {(["factory","sport","track"] as const).map((value,i) =>
        <KitCard key={value} label={i ? "V"+i+" "+layer : "Follow kit"} picture={<KitProfile kind={layer} value={value}/>}
          disabled={!canSave} data-coast-part={layer} data-profile={value}
          fitted={(applied[slot] ?? "factory")===value} aria-pressed={(current[slot] ?? "factory")===value}
          onPress={()=>{preview({[slot]:value});useVehicleStudioStore.getState().focusDetail("aero",true);}}/>)}
    </KitGrid>
    {layer==="wing" && <WingReadout vehicle="brz" current={current}/>}
  </>;
}

export function restoreFactoryEquipment(vehicle:string, includeCabin:boolean, saveTint:(tone:WindowTone)=>void) {
  setCabinLayout(vehicle, "seat");
  saveTint(DEFAULT_WINDOW_TONE);
  if (supportsTires(vehicle)) restoreRoadBuild(vehicle);
  if (vehicle==="brz" && includeCabin) useBrzCabinStudio.getState().resetColors();
}

export function VehicleAppearance({vehicle, navigation, appearance, draft, presets, glass, tryLook, apply, confirmReset, canSave, profile, family, variantPicture, cars, builds, skins, previousWrap, panels, lights, portrait, cabin, onStagesChange}: GalleryProps) {
  const [layer, setLayer] = useState<KitLayer | null>(null);
  const [page, setPage] = useState<Section | null>(null);
  const restoreDescription = useId();
  const [includeCabin, setIncludeCabin] = useState(false);
  const [resetCopy, setResetCopy] = useState("");
  const roadBuild = supportsTires(vehicle);
  const menu = useRef<HTMLDivElement>(null);
  const origin = useRef<Section | null>(null);
  const paintPage = isPaintPage(page) ? page : null;
  const [artwork, setArtwork] = useState(false);
  const [collection, setCollection] = useState<string | null>(null);
  const returnFocus = useRef<string | null>(null);
  const cabinView = useRef(false);
  const [cabinPart, setCabinPart] = useState<CabinPart | null>(null);
  const toggleCockpit = () => {
    const drive = useGarageDrive.getState();
    cabinView.current = drive.camera !== "Cockpit";
    useGarageDrive.setState({camera:cabinView.current ? "Cockpit" : "Showroom"});
  };
  const sections = categories.filter(({id}) => {
    if (id === "plate") return supportsLicensePlate(vehicle);
    if (id === "wraps") return supportsGarageWraps(vehicle);
    if (id === "rims") return supportsGarageRims(vehicle) || canFitWheels(vehicle);
    if (id === "tires") return canFitWheels(vehicle);
    return true;
  });
  const section = sections.find(item => item.id === (paintPage ? "color" : page));
  const index = section ? sections.indexOf(section) : -1;
  const books = palettesFor(vehicle);
  const [palette, setPalette] = useState(() => factoryMatch(vehicle, appearance)?.key ?? books[0]?.key);
  const book = books.find(b => b.key === palette);
  const {save:saveTint}=useWindowTint(vehicle);
  const [presetTint,setPresetTint]=useState<WindowTone | null>(null);
  const [gear,setGear]=useState<RunningGear|null>(null);
  // A complete set temporarily replaces these parts of the current draft, even across kit layers.
  const [beforeSet,setBeforeSet]=useState<{wheels:HeroAppearance["wheels"];gear:RunningGear|null}|null>(null);
  // Each editor owns the fields it changes. Clearing its preview restores
  // installed values and keeps other pending panels on the same car.
  const pendingFields = useRef(new Map<string, Set<keyof HeroAppearance>>());
  const clearKitPreview = () => {
    pendingFields.current.clear();
    setPresetTint(null);
    setGear(null);
    setBeforeSet(null);
  };
  const unlocked = useSocialStore(s=>profile && s.view?.profile.id===profile
    ? s.view.profile.progression?.garage_suspension?.[vehicle] : undefined);
  const issue = gear ? gearIssue(vehicle,gear,unlocked ?? []) : "";
  const suspension = gear?.suspension;
  useLayoutEffect(()=>suspension && !issue
    ? previewSuspension(vehicle,suspension.setting,suspension.ride) : undefined, [vehicle,suspension,issue]);
  const changed = !!draft || (page==="kits" && (!!gear || (presetTint!==null && presetTint!==glass)));
  const stageGear = (next:RunningGear|null, piece?:keyof RunningGear) => {
    if (beforeSet && piece && next) {
      setBeforeSet({...beforeSet,gear:{...beforeSet.gear,[piece]:next[piece]}});
    }
    const installed = installedGear(vehicle);
    const delta = {...next};
    if (JSON.stringify(next?.suspension)===JSON.stringify(installed.suspension)) delete delta.suspension;
    if (JSON.stringify(next?.tires)===JSON.stringify(installed.tires)) delete delta.tires;
    setGear(delta.suspension || delta.tires ? delta : null);
  };
  const look = { vehicle, appearance: draft ?? appearance, presets, glass };
  const current = look.appearance;
  const selectedCode = factoryMatch(vehicle,current)?.code;
  const appliedCode = factoryMatch(vehicle,appearance)?.code;
  const cockpit = useGarageDrive(s=>s.camera==="Cockpit");
  const detail = useVehicleStudioStore(s=>s.detail);
  const target = page === "hood" || page === "trunk" || page === "parts" ? page : "body";
  const kitSlots = availableSlots(vehicle);
  const ae86 = vehicle === "ae86" && ae86Installed;
  const mesaHood = ae86 && current.ae86_parts?.hood === "mesa";
  const requested = ae86 && ae86Donors(current.ae86_parts);
  const status = useAe86Status();
  const ae86Pending = !!draft && !!requested && current.ae86_parts !== appearance.ae86_parts && status !== requested;
  const coast = vehicle === "brz" && coastInstalled;
  const coastBody = coast && ((current.coast_base ?? "brz") !== "brz" || (current.coast_kit ?? "stock") !== "stock");
  const coastReady = useCoastReady();
  const coastError = useCoastError();
  const coastPending = !!draft && coastBody && (!coastReady || coastError);
  const savedLooks = useHeroLoadouts(s=>profile && s.ownerId===profile ? s.loadouts : null);
  const donors = page==="kits" && !coastBody ? Object.entries(savedLooks ?? {}).map(([id,look])=>({
    id, patch:sharedUpgrades(id,vehicle,look)
  })).filter(({patch})=>Object.keys(patch).length) : [];
  const panelPaint = panelFit(vehicle);
  const plateAvailable = supportsLicensePlate(vehicle);
  const targetLabels = {parts:coastBody ? "Wing" : "Parts", body:"Body", hood:"Hood", trunk:panelPaint?.rearLabel ?? "Trunk"};
  const paintTiles: Record<PaintPage, {title:string; art:number; available:boolean}> = {
    factory:{title:"Factory colors", art:0, available:!!books[0]?.colors.length},
    custom:{title:"Custom color", art:7, available:true},
    finish:{title:"Finish", art:-1, available:true},
    editions:{title:vehicle==="camaro"?"Red stripes":ae86?"AE86 finishes":"Coast 86",
      art:vehicle==="camaro"?4:5, available:ae86 || vehicle==="brz" || vehicle==="camaro"},
    stripes:{title:"Stripes", art:vehicle==="camaro"?-2:4, available:(!!profile || canSave) && wheelStudyAvailable(vehicle)},
    hood:{title:"Hood", art:1, available:!!panelPaint?.hood || coastBody},
    trunk:{title:targetLabels.trunk, art:2, available:!!panelPaint?.trunk || coastBody},
    parts:{title:targetLabels.parts, art:coastBody?6:3, available:coastBody ? current.coast_kit!=="stock" : hasPartPaint(vehicle)}
  };
  const panel = target === "hood" || target === "trunk" ? target : null;
  const hasSkins = useSocialStore(s=>!!profile && s.view?.profile.id===profile && !!s.view.profile.progression &&
    !!s.view.alpha?.skins?.some(skin=>skin.id!=="factory"));
  const offRoad = fitsHood(vehicle) && !mesaHood;
  const wide = coastBody && (current.coast_kit ?? "stock")!=="stock";
  const layers: [KitLayer,ReactNode][] = [];
  if (page==="kits") {
    if (family) layers.push(["variants",variantPicture]);
    if (coast) layers.push(["base",<KitProfile kind="base" value={current.coast_base}/>],["wide",<KitProfile kind="wide" value="v2"/>]);
    if (ae86) layers.push(["ae86",<Ae86Profile parts={ae86Preset("mixed")}/>],["aeParts",<Ae86Profile parts={ae86Preset("pandem")}/>]);
    if (vehicle==="sierra") layers.push(["cab",<KitProfile kind="cab" value="single-cab"/>]);
    if (offRoad) layers.push(["trail",<KitProfile kind="trail" value="baja"/>]);
    if (wide) layers.push(["wing",<KitProfile kind="wing" value="track"/>],["diffuser",<KitProfile kind="diffuser" value="track"/>]);
    if (!coastBody) {
      for (const slot of kitSlots) layers.push([slot,<KitProfile kind={slot} value="track"/>]);
      if (offRoad) layers.push(["hood",<KitProfile kind="hood" value="power"/>],["vents",<KitProfile kind="vents" value="louvers"/>]);
      if (donors.length) layers.push(["donors",<KitProfile kind="spoiler" value="sport"/>]);
    }
    if (coast) layers.push(["doors",<KitProfile kind="doors" value="door-left"/>]);
    layers.push(["presets",<KitProfile kind="preset" color={paintColor(look)}/>]);
    if (hasSkins) layers.push(["skins",<KitProfile kind="preset" color="#12afa6"/>]);
    if (cars) layers.push(["cars",variantPicture]);
  }
  const activeLayer=layers.find(([id])=>id===layer)?.[0];
  // Discarding a body may also remove its compatible parts.
  if (layer && !activeLayer) setLayer(null);
  const parent = cabinPart ? interiorLabel : activeLayer ? "Body kits" : collection ? (artwork ? "Artwork" : "Wraps") : artwork ? targetLabels[target] : paintPage ? "Body paint" : "Appearance";
  const title = cabinPart ? cabinPart.label : activeLayer ? kitLayers[activeLayer] : collection ?? (artwork ? targetLabels[target]+" artwork" : paintPage ? paintTiles[paintPage].title :
    section?.title ?? (page === "portrait" ? "Portrait" : "Factory reset"));
  const paintArea = target === "body" ? "paint" : targetLabels[target].toLowerCase();
  const shot = coastBody && target==="parts" ? "aero" : panelShots[target];
  const coastColor = target==="parts" ? "spoilerColor" : target==="hood" ? "hoodColor" : "trunkColor";
  const inherited = target==="parts" && current.trunkColor?.startsWith("#") ? current.trunkColor : paintColor(look);
  const panelColor = current[coastColor] ?? "factory";
  const showLook = (next: HeroAppearance) => {
    const same = JSON.stringify(normalizeHeroAppearance(next, vehicle)) === JSON.stringify(normalizeHeroAppearance(appearance, vehicle));
    tryLook(same ? null : next);
  };
  const editor = activeLayer ?? page ?? "";
  const pending = pendingFields.current.get(editor);
  const canClear = changed && page !== "restore" && (activeLayer === "trail" && !!beforeSet ||
    (pending && [...pending].some(field => JSON.stringify(current[field]) !== JSON.stringify(appearance[field]))));
  const preview = (patch: Partial<HeroAppearance>, source?: "build"|"rims") => {
    const fields = pendingFields.current.get(editor) ?? new Set<keyof HeroAppearance>();
    for (const field of Object.keys(patch) as (keyof HeroAppearance)[]) fields.add(field);
    pendingFields.current.set(editor, fields);
    const next = {...current, ...patch};
    if (source==="build") {
      setBeforeSet(null);
    } else if (beforeSet && "trailKit" in patch) {
      next.wheels=beforeSet.wheels;
      stageGear(beforeSet.gear);
      setBeforeSet(null);
    } else if (beforeSet && "wheels" in patch) {
      // The rims-only patch includes the preview tread. Keep each axle's earlier tread instead.
      const wheels=patch.wheels;
      setBeforeSet({...beforeSet,wheels:source==="rims" && wheels ? {
        front:{...wheels.front,tread:beforeSet.wheels?.front.tread ?? "donor"},
        rear:{...wheels.rear,tread:beforeSet.wheels?.rear.tread ?? "donor"},
      } : wheels});
    }
    showLook(next);
  };
  const clearItem = () => {
    const patch = Object.fromEntries([...(pending ?? [])].map(field => [field, appearance[field]]));
    if (activeLayer === "trail" && beforeSet) patch.trailKit = appearance.trailKit;
    preview(patch);
    menu.current?.querySelector<HTMLElement>("[data-look-back]")?.focus({preventScroll:true});
  };
  const hoodChoices = <KitGrid label="Hood shell">
    {(Object.keys(hoodShells) as (keyof typeof hoodShells)[]).map(hoodShell=>
      <KitCard key={hoodShell} label={hoodShells[hoodShell]} picture={<KitProfile kind="hood" value={hoodShell}/>}
        disabled={!canSave} aria-pressed={(current.hoodShell ?? "factory")===hoodShell}
        fitted={(appearance.hoodShell ?? "factory")===hoodShell}
        onPress={()=>{preview({hoodShell});useVehicleStudioStore.getState().focusDetail("engine",true);}}/>)}
  </KitGrid>;
  const ventChoices = <KitGrid label="Vent inserts">
    {(Object.keys(hoodVents) as (keyof typeof hoodVents)[]).map(vents=>
      <KitCard key={vents} label={hoodVents[vents]} picture={<KitProfile kind="vents" value={vents}/>}
        disabled={!canSave} aria-pressed={(current.hoodVents ?? "factory")===vents}
        fitted={(appearance.hoodVents ?? "factory")===vents}
        onPress={()=>{preview({hoodVents:vents});useVehicleStudioStore.getState().focusDetail("engine",true);}}/>)}
  </KitGrid>;
  const resetPaint = () => {
    if (target === "body") {
      preview({body:"factory",skin:"factory",finish:FACTORY_APPEARANCE.finish,metallic:FACTORY_APPEARANCE.metallic});
    } else if (coastBody) {
      preview({[coastColor]:"factory"});
    } else if (target !== "parts") {
      preview({[`${target}Color`]:"factory", [`${target}Art`]:"factory", [`${target}Accent`]:"factory"});
    }
  };
  // Child pages share a draft. Leaving the category cancels it.
  const open = (next: Section | null) => {
    setCabinPart(null);
    setLayer(null);
    setCollection(null);
    setArtwork(false);
    if (isPaintPage(next) || (next === "color" && paintPage)) {
      setPage(next);
      const view = next==="finish" ? "finish" : next==="stripes" ? "body" :
        next==="hood" || next==="trunk" || next==="parts" ? (next==="parts" && coastBody ? "aero" : panelShots[next]) : null;
      useVehicleStudioStore.getState().focusDetail(view, true);
      return;
    }
    if (next) origin.current = next;
    clearKitPreview();
    if (next === "restore") {
      setIncludeCabin(false);
      setResetCopy(garageCopyKey(vehicle, "factory."+vehicle));
    }
    tryLook(next === "restore" ? {...FACTORY_APPEARANCE} : null);
    setPage(next);
    const view = sections.find(item => item.id === next)?.view ?? null;
    useVehicleStudioStore.getState().focusDetail(view, true);
  };
  const cycle = (dir: number) => {
    if (activeLayer) {
      const i=layers.findIndex(([id])=>id===activeLayer);
      setLayer(layers[(i+dir+layers.length)%layers.length][0]);
      useVehicleStudioStore.getState().focusDetail(null,true);
      return;
    }
    open(sections[index < 0 ? (dir > 0 ? 0 : sections.length-1) : (index+dir+sections.length)%sections.length].id);
  };
  const back = () => {
    if (!page) return false;
    if (cabinPart) {
      returnFocus.current = '[data-cabin-part="' + cabinPart.id + '"]';
      setCabinPart(null);
    } else if (activeLayer) {
      returnFocus.current = '[data-kit-layer="' + activeLayer + '"]';
      setLayer(null);
      useVehicleStudioStore.getState().focusDetail(null,true);
    } else if (collection) {
      returnFocus.current = '[data-collection="' + collection + '"]';
      setCollection(null);
    } else if (artwork) {
      returnFocus.current = '[data-panel-gallery]';
      setArtwork(false);
    } else {
      returnFocus.current = '[data-look="' + (paintPage ?? origin.current) + '"]';
      open(paintPage ? "color" : null);
    }
    return true;
  };
  useImperativeHandle(navigation, () => ({ back, cycle }));
  useLayoutEffect(() => () => tryLook(null), [tryLook]);
  useLayoutEffect(() => () => {
    if (cabinView.current && useGarageDrive.getState().camera === "Cockpit") useGarageDrive.setState({camera:"Showroom"});
    cabinView.current = false;
  }, [page]);
  useLayoutEffect(() => {
    if (!origin.current || !menu.current) return;
    const host = menu.current;
    const returnTo = returnFocus.current;
    returnFocus.current = null;
    const button = host.querySelector<HTMLElement>(returnTo ?? "[data-look-back]");
    button?.focus({preventScroll:true});
    const scroll = host.closest(".vehicle-studio-panel-content");
    if (scroll && page) scroll.scrollTop = 0;
    if (returnTo) button?.scrollIntoView?.({block:"nearest"});
  }, [page, collection, artwork, activeLayer, cabinPart]);

  return <div className="look-menu" ref={menu} data-editor={page ?? undefined}>
    {!page ? <>
      <div className="look-grid" data-controller-row data-controller-columns="auto">
        {sections.map(({id,title,art}) => <GameButton key={id} variant="custom" className="look-tile" data-look={id}
          aria-label={title} pressFeedback onPress={()=>open(id)}>
          <Art index={art}/><span>{title}</span>
        </GameButton>)}
      </div>
      <div className="look-actions" data-controller-row>
        <GameButton variant="custom" data-look="portrait" onPress={()=>open("portrait")}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 7h5l2-3h6l2 3h5v13H2z"/><circle cx="12" cy="13" r="4"/></svg>Portrait
        </GameButton>
        <GameButton variant="custom" data-look="restore" disabled={!canSave} onPress={()=>open("restore")}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11a8 8 0 1 1 2 7M4 4v7h7"/></svg>Factory reset
        </GameButton>
      </div>
    </> : <>
      <div className="look-nav" data-controller-row>
        <GameButton variant="custom" className="look-back" data-look-back data-kit-back={activeLayer} aria-label={"Back to "+parent} onPress={back}>
          {collection ? <WrapCover name={collection}/> : artwork ? <Art index={10}/> :
            paintPage ? <PaintArt index={paintTiles[paintPage].art}/> : section && <Art index={section.art}/>}
          <span aria-hidden="true">‹</span><strong>{title}</strong>
        </GameButton>
        {section && !cabinPart && !activeLayer && !paintPage && !collection && <>{[-1,1].map(dir=><GameButton variant="custom" key={dir}
          aria-label={dir===1?"Next category":"Previous category"} onPress={()=>cycle(dir)}>{dir===1?"›":"‹"}</GameButton>)}</>}
      </div>
      <div className="look-options" key={page}>
        {page==="wraps" && <WrapDesigns appearance={current} edit={preview} disabled={!canSave} previousWrap={previousWrap}
          collection={collection} onCollection={setCollection}/>}
        {page==="stripes" && <StripePreview vehicle={vehicle}/>}
        {(page==="rims" || page==="tires") && <WheelAppearance section={page} vehicle={vehicle}
          current={current} preview={preview} canSave={canSave}/>}
        {page==="color" && <div className="look-grid paint-categories" role="group" aria-label="Body paint options"
          data-controller-row data-controller-columns="2">
          {paintPages.filter(id=>paintTiles[id].available).map(id=>
            <GameButton key={id} variant="custom" className="look-tile" data-look={id}
              data-paint-target={id==="custom" ? "body" : id} aria-label={paintTiles[id].title}
              pressFeedback onPress={()=>open(id)}>
              <PaintArt index={paintTiles[id].art}/>
              {id==="stripes" && <small>Preview</small>}
              <span>{paintTiles[id].title}</span>
            </GameButton>)}
        </div>}
        {page==="editions" && vehicle==="camaro" && <>
            <p className="look-market">Red stripes · Full paint presets</p>
            <div className="sample-grid" role="group" aria-label="Camaro red stripes" data-controller-row data-controller-columns="3">
              {camaroStripes.map(({id,name,style}) =>
                <GameButton key={id} variant="custom" className="look-sample" data-look={id}
                  aria-label={id==="white-rally" ? "White Camaro · Red rally stripes" : name}
                  aria-pressed={matchesCamaroStripe(current,style)} disabled={!canSave}
                  onPress={()=>preview(style)}>
                  <i aria-hidden="true" style={{background:style.body}}>
                    <svg viewBox="0 0 100 100" width="100%" height="100%" preserveAspectRatio="none" fill={style.hoodAccent}>
                      {style.hoodArt==="rally" && <path d="M28 0h18v100H28zM54 0h18v100H54zM24 0h1v100h-1zM75 0h1v100h-1z"/>}
                      {style.hoodArt==="spear" && <path d="M27 0h17l1 51q5 6 10 0l1-51h17l-3 68H30zM0 39l21-17v11L0 50zM0 32l21-17v4L0 36zM100 39L79 22v11l21 17zM100 32L79 15v4l21 17z"/>}
                      {style.hoodArt==="center" && <path d="M34 0h32v100H34zM30 0h1v100h-1zM69 0h1v100h-1z"/>}
                      {style.hoodArt==="heritage" && <><path fill="#282828" d="M33 0h34v100H33z"/><path d="M26 0h4l-5 28 6 72h-4l-7-72zM74 0h-4l5 28-6 72h4l7-72z"/></>}
                      {style.hoodArt==="stinger" && <path d="M25 0h50L52 100h-4z"/>}
                    </svg>
                  </i>
                  <span>{name}</span>{matchesCamaroStripe(appearance,style) && <Tick/>}
                </GameButton>)}
            </div>
          </>}
        {artwork && panel ? <div className="vehicle-style-panel">
          {collection
            ? <WrapGrid collection={collection} selected={current[`${panel}Art`]} disabled={!canSave}
                onSelect={id=>preview({[`${panel}Art`]:id,[`${panel}Crop`]:"centerpiece"})}/>
            : <WrapCollections selected={current[`${panel}Art`]} onCollection={setCollection}/>}
        </div> : (target!=="body" || page==="factory" || page==="custom" || page==="editions") && <>
          {!coastBody && !mesaHood && target==="hood" && fitsHood(vehicle) && <>
            {hoodChoices}
            {ventChoices}
          </>}
          {coastBody && target !== "body" ? <PaintSwatches name={targetLabels[target]+" color"}
            value={panelColor} applied={appearance[coastColor] ?? "factory"}
            sample={panelColor.startsWith("#") ? panelColor : inherited}
            presets={presets} disabled={!canSave} factoryChip="Auto" factoryColor={inherited}
            factoryLabel={target==="parts" ? "Match trunk" : "Match body"}
            onChange={value=>preview({[coastColor]:value})}/> :
          target === "parts" ? <VehiclePartPaint vehicle={vehicle} current={current} applied={appearance}
            bodyColor={paintColor(look)} presets={presets} disabled={!canSave} preview={preview}/> :
          target !== "body" ? <VehiclePanelPaint key={target} vehicle={vehicle} title={targetLabels[target]} panel={target} onArtwork={()=>setArtwork(true)} current={current} applied={appearance}
            bodyColor={paintColor(look)} presets={presets} disabled={!canSave} preview={preview}/> : <>
          {page==="factory" && book && <>
            {books.length>1 && <div className="look-palette" data-controller-row>
              {books.map(b => <GameButton key={b.key} variant="custom" data-palette={b.key}
                aria-pressed={palette===b.key} onPress={()=>setPalette(b.key)}>
                {b.key==="brz" ? "BRZ" : "FR-S"}
              </GameButton>)}
            </div>}
            <p className="look-market">{book.reference} · Approximate preview</p>
            <div className="oem-grid" role="group" aria-label={book.model+" factory paint"} data-controller-row data-controller-columns="2">
              {book.colors.map(p => <GameButton key={p.code} variant="custom" className="oem-chip" data-oem={p.code}
                aria-pressed={selectedCode===p.code} disabled={!canSave}
                style={{"--paint":p.body} as CSSProperties} title={p.name+" · "+p.code+(p.alternate?" / "+p.alternate:"")+" · "+p.label}
                onPress={()=>preview({body:p.body,finish:p.finish,metallic:p.metallic,skin:"factory"})}>
                <strong>{p.name}</strong><small>{p.code} · {p.label}</small>
                {appliedCode===p.code && <Tick/>}
              </GameButton>)}
            </div>
          </>}
          {page==="editions" && vehicle==="brz" && <>
              <p className="look-market">Coast 86 · Body and rim faces</p>
              <div className="sample-grid" role="group" aria-label="Coast 86 body and rim colors" data-controller-row data-controller-columns="3">
                {coastFinishes.map(pair => <GameButton key={pair.name} variant="custom" className="look-sample"
                  data-coast-finish={pair.name} aria-pressed={matchesCoastFinish(current, pair)} disabled={!canSave}
                  onPress={()=>preview(coastFinishPatch(current, pair))}>
                  <i aria-hidden="true" style={{background:`linear-gradient(115deg, ${pair.body} 65%, ${pair.rim} 65%)`}}/>
                  <span>{pair.name}</span>{matchesCoastFinish(appearance, pair) && <Tick/>}
                </GameButton>)}
              </div>
            </>}
          {page==="custom" && <>
            {!books[0]?.colors.length && books[0]?.note && <p>{books[0].note}</p>}
            <PaintSwatches name="Paint" value={current.body} applied={appearance.body} sample={paintColor(look)}
              presets={presets} disabled={!canSave} onChange={body=>preview({body,skin:"factory"})}/>
            <div className="look-caption" aria-live="polite"><strong>{paintName(look)}</strong>
              {current.body.startsWith("#") && <span>{current.body.toUpperCase()}</span>}</div>
          </>}
          {page==="editions" && ae86 && <>
            <div className="panel-color-title">AE86 finishes</div>
            <div className="sample-grid" role="group" aria-label="AE86 finishes" data-controller-row data-controller-columns="3">
              {ae86Editions.map(({id,body,name}) => <GameButton key={id} variant="custom" className="look-sample"
                data-ae86-paint={id} aria-pressed={current.body === body} disabled={!canSave}
                onPress={()=>preview({body,skin:"factory"})}>
                <i aria-hidden="true" style={{background:body}}/>
                <span>{name}</span>{appearance.body === body && <Tick/>}
              </GameButton>)}
            </div>
          </>}
          {page==="custom" && canSave && builds && <FamilyPaintChoices vehicle={vehicle}
            builds={ae86 ? [...builds, ...ae86Editions.map(({id})=>({id,access:"trial"}))] : builds}
            apply={({color,finish})=>preview({body:color, skin:"factory",
              finish:finish==="Satin"?"satin":finish==="Matte"?"matte":finish==="Metallic"?"metallic":"gloss"})}/>}
          </>}
          {(target !== "parts" || coastBody) && <div className="look-tools" data-controller-row>
            <GameButton variant="custom" className="look-link" aria-pressed={detail===shot}
              onPress={()=>useVehicleStudioStore.getState().focusDetail(detail===shot?null:shot)}>
              {detail===shot?"Whole car":"Inspect "+paintArea}
            </GameButton>
            <GameButton variant="custom" className="look-link" disabled={!canSave} onPress={resetPaint}>
              Reset {paintArea}
            </GameButton>
          </div>}
        </>}
        {page==="plate" && plateAvailable && <VehiclePlateEditor current={current} applied={appearance}
          disabled={!canSave} preview={preview}/>}
        {page==="finish" && <>
          <div className="sample-grid" role="group" aria-label="Paint finish" data-controller-row data-controller-columns="3">
            {Object.entries(PAINT_FINISHES).map(([id,label])=><GameButton variant="custom" key={id} className="look-sample"
              style={{"--paint":paintColor(look)} as CSSProperties} data-finish={id} aria-pressed={current.finish===id}
              disabled={!canSave} onPress={()=>preview({finish:id as HeroAppearance["finish"]})}>
              <i aria-hidden="true"/><span>{label}</span>{appearance.finish===id && <Tick/>}
            </GameButton>)}
          </div>
          <label className="look-reflection" data-controller-row>Metallic reflection<output>{Math.round(current.metallic*100)}%</output>
            <input type="range" min="0" max="1" step="0.01" aria-label="Metallic reflection strength"
              value={current.metallic} disabled={!canSave} onChange={e=>preview({metallic:Number(e.target.value)})}/>
          </label>
          <GameButton variant="custom" className="look-link" data-controller-row disabled={!canSave}
            onPress={()=>preview({finish:FACTORY_APPEARANCE.finish,metallic:FACTORY_APPEARANCE.metallic})}>Reset finish</GameButton>
        </>}
        {page==="glass" && <>
          <div className="sample-grid" data-controller-row data-controller-columns="3">
            {Object.entries(WINDOW_TONES).map(([id,tone])=><GameButton variant="custom" className="look-sample"
              key={id} data-glass={id} aria-pressed={glass===id} onPress={()=>saveTint(id as WindowTone)}>
              <Art index={2}/><i style={{backgroundColor:tone.color,opacity:tone.opacity}}/><span>{tone.label}</span>{glass===id && <Tick/>}
            </GameButton>)}
          </div><p>Saved for this car on this device</p>
        </>}
        {page==="kits" && !activeLayer && <KitGrid label="Body kit options">
          {layers.map(([id,picture])=>
            <KitCard key={id} data-kit-layer={id} label={kitLayers[id]} picture={picture}
              onPress={()=>setLayer(id)}/>)}
        </KitGrid>}
        {activeLayer==="presets" && <SavedBuilds profile={profile} vehicle={vehicle} current={current} skins={skins}
          disabled={!canSave || !!coastPending || ae86Pending} preview={preview} glass={glass}
          onTint={setPresetTint} pendingTint={presetTint}
          pendingGear={gear} onGear={stageGear} unlocked={unlocked ?? []}/>}
        {activeLayer==="variants" && <fieldset disabled={!!gear || presetTint!==null} style={{display:"contents"}}>{family}</fieldset>}
        {activeLayer==="cars" && <fieldset disabled={!!gear || presetTint!==null} style={{display:"contents"}}>{cars}</fieldset>}
        {(activeLayer==="ae86" || activeLayer==="aeParts") && <Ae86PartsControls individual={activeLayer==="aeParts"}
          parts={current.ae86_parts} fitted={appearance.ae86_parts} disabled={!canSave}
          onChange={ae86_parts=>{preview(ae86_parts.hood==="mesa" ? {ae86_parts,trailKit:"factory"} : {ae86_parts});useVehicleStudioStore.getState().focusDetail(null,true);}}/>}
        {activeLayer && ["base","wide","doors","wing","diffuser"].includes(activeLayer) &&
          <CoastControls key={activeLayer} layer={activeLayer} current={current} applied={appearance} preview={preview} canSave={canSave}/>}
        {activeLayer==="cab" && <KitGrid label="Sierra cab">
          {(["factory","single-cab"] as const).map(roofStyle =>
            <KitCard key={roofStyle} label={roofStyle==="factory" ? "Crew cab" : "Single cab"}
              picture={<KitProfile kind="cab" value={roofStyle}/>} disabled={!canSave} data-sierra-cab={roofStyle}
              aria-pressed={(current.roofStyle ?? "factory")===roofStyle} fitted={(appearance.roofStyle ?? "factory")===roofStyle}
              onPress={()=>preview({roofStyle})}/>)}
        </KitGrid>}
        {activeLayer==="trail" && <>
          {profile && <KitGrid label="Complete off-road sets">
            {(["rally","baja"] as const).map(kit=>{
              const bundle=trailPackage(vehicle,current,kit);
              if (!bundle) return null;
              const installed=installedGear(vehicle);
              const matches=(look:HeroAppearance, running:RunningGear) => look.trailKit===kit &&
                JSON.stringify(look.wheels)===JSON.stringify(bundle.look.wheels) &&
                JSON.stringify(running.suspension)===JSON.stringify(bundle.gear.suspension) &&
                JSON.stringify(running.tires)===JSON.stringify(bundle.gear.tires);
              return <KitCard key={kit} label={trailKits[kit]+" set"} badge="A/T · +20 mm"
                picture={<KitProfile kind="trail" value={kit}/>} data-trail-package={kit}
                aria-label={trailKits[kit]+" set, all-terrain tires, 20 mm lift, "+(kit==="rally"?"softer springs":"firmer compression")}
                fitted={matches(appearance,installed)} aria-pressed={!!beforeSet && matches(current,{...installed,...gear})}
                disabled={!canSave || !!coastPending || ae86Pending}
                onPress={()=>{
                  setBeforeSet(beforeSet ?? {wheels:current.wheels,gear});
                  showLook({...current,...bundle.look});
                  stageGear(bundle.gear);
                }}/>;
            })}
          </KitGrid>}
          <div className="panel-color-title">Equipment only</div>
          <KitGrid label="Equipment only">
            {(Object.keys(trailKits) as TrailKit[]).map(trailKit=>
              <KitCard key={trailKit} label={trailKits[trailKit]} picture={<KitProfile kind="trail" value={trailKit}/>}
                disabled={!canSave} data-trail-kit={trailKit} fitted={(appearance.trailKit ?? "factory")===trailKit}
                aria-pressed={!beforeSet && (current.trailKit ?? "factory")===trailKit} onPress={()=>preview({trailKit})}/>)}
          </KitGrid>
        </>}
        {activeLayer==="donors" && <KitGrid label="Shared parts">
          {donors.map(({id,patch})=>{
            const donor=vehicleEntry(id);
            return <KitCard key={id} label={donor?.name ?? id.toUpperCase()} badge={Object.keys(patch).length+" compatible"}
              picture={donor ? <VehiclePortrait item={donor}/> : <KitProfile kind="preset" color={savedLooks?.[id]?.body}/>}
              disabled={!canSave} onPress={()=>{preview(patch);useVehicleStudioStore.getState().focusDetail(null,true);}}/>;
          })}
        </KitGrid>}
        {activeLayer==="hood" && hoodChoices}
        {activeLayer==="vents" && ventChoices}
        {kitSlots.filter(slot=>slot===activeLayer).map(slot=><div key={slot}>
          <KitGrid label={kitLabels[slot][0]}>
            {(["factory","sport","track"] as const).map((style,i)=>
              <KitCard key={style} data-kit={slot} data-profile={style} label={i===0 ? "Stock" : kitLabels[slot][i]}
                picture={<KitProfile kind={slot} value={style}/>} disabled={!canSave}
                aria-pressed={(current[slot] ?? "factory")===style} fitted={(appearance[slot] ?? "factory")===style}
                onPress={()=>{
                  preview({[slot]:style});
                  useVehicleStudioStore.getState().focusDetail(slot==="frontBumper"?"nose":"aero",true);
                }}/>)}
          </KitGrid>
          {slot==="spoiler" && <WingReadout vehicle={vehicle} current={current}/>}
        </div>)}
        {activeLayer==="skins" && profile && <SkinCollection profile={profile} current={current} preview={preview} disabled={!canSave}/>}
        {page==="panels" && panels}
        {page==="lights" && <div data-controller-row data-controller-columns="auto">{lights}</div>}
        {page==="interior" && (typeof cabin==="function"
          ? cabin({selected:cabinPart, select:setCabinPart, cockpit, toggleView:toggleCockpit, canSave})
          : <>
            {cabin}
            <GameButton variant="custom" className="look-link" data-controller-row onPress={toggleCockpit}>
              {cockpit?"Showroom view":"Cockpit view"}
            </GameButton>
          </>)}
        {page==="portrait" && portrait}
        {page==="restore" && <>
          <p id={restoreDescription}>
            Restore car #{garageCopyNumber(vehicle)} to factory paint, parts, wheels, seat layout and cargo?
            {roadBuild && " Tires, suspension, gearbox and performance upgrades return to stock."}
            {" "}Owned items and other cars stay yours.
            {vehicle==="brz" && <strong>{includeCabin
              ? " Seat and steering wheel colors return to factory."
              : " Your custom interior colors won’t change."}</strong>}
          </p>
          {vehicle==="brz" && profile && <GameButton variant="custom" data-controller-row data-reset-cabin
            aria-pressed={includeCabin} onPress={()=>setIncludeCabin(!includeCabin)}>
            {includeCabin ? "✓ " : ""}Also reset interior colors
          </GameButton>}
        </>}
      </div>
      {gear && <p role="status" data-pending-gear>{issue || "Apply to this car · "+gearLabel(gear)}</p>}
      {ae86Pending && <p role="status" data-ae86-pending>{status < 0
        ? "Parts unavailable. Choose Factory or discard this change to retry."
        : "Fitting AE86 parts…"}</p>}
      {coastPending && <p role="status" data-coast-pending>{coastError
        ? "Body parts unavailable. Discard the preview or choose Factory BRZ."
        : "Loading body parts…"}</p>}
      {((page==="kits" && (activeLayer || changed)) || page==="rims" || page==="tires" || page==="plate" || page==="restore" ||
        (page==="wraps" && (collection || changed)) || (page==="color" && changed) ||
        (paintPage && page!=="stripes")) && <div className="look-actions look-commit" data-controller-row>
        <GameButton variant="custom" onPress={()=>{if(page==="restore")back();else {tryLook(null);clearKitPreview();}}} disabled={!changed}>Discard</GameButton>
        {canClear && <GameButton variant="custom" data-look-clear onPress={clearItem}
          aria-label={"Clear preview for "+title}>Clear preview</GameButton>}
        <GameButton variant="custom" aria-describedby={page==="restore" ? restoreDescription : undefined}
          disabled={!changed||!canSave||coastPending||ae86Pending||!!issue} onPress={()=>{
          if(!changed||!canSave||coastPending||ae86Pending||issue)return;
          if(page==="restore") {
            const currentCopy = () => resetCopy === garageCopyKey(vehicle, "factory."+vehicle);
            if (!currentCopy()) { back(); return; }
            // Preview and cancellation have no persistence side effects. In a
            // connected workshop wait for the selected copy's appearance receipt.
            const finish = () => {
              if (!profile || !currentCopy()) return;
              restoreFactoryEquipment(vehicle, includeCabin, saveTint);
            };
            if (confirmReset) confirmReset(finish, includeCabin);
            else { apply({...FACTORY_APPEARANCE}); finish(); }
            back();
            return;
          }
          if(gear && (!profile || !commitGear(vehicle,gear,unlocked ?? [],onStagesChange)))return;
          if (presetTint!==null) saveTint(presetTint);
          if (draft) apply(page==="plate" ? {...draft, ...normalizePlate(draft)} : draft);
          clearKitPreview();
          tryLook(null);
        }}>{page==="restore"?"Restore factory":profile?"Apply":"Apply preview"}</GameButton>
      </div>}
    </>}
  </div>;
}
