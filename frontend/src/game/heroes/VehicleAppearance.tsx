import { Ae86PartsControls } from "./Ae86PartsControls";
import { ae86Installed, ae86Donors, useAe86Status, ae86Editions } from "../../vehicles/ae86Installed";
import { FamilyPaintChoices, type PaintBuild } from "../../vehicles/cosmetics/FamilyPaintChoices";
import { coastInstalled, useCoastReady, useCoastError } from "../../vehicles/coastInstalled";
import { sharedUpgrades, wingGain } from "../../vehicles/cosmetics/sharedUpgrades";
import { useHeroLoadouts } from "../../vehicles/cosmetics/heroLoadouts";
import { buildFor, subscribeRide } from "../../net/rideSetup";
import { projectBuild } from "../../vehicles/engine/engineBuild";
import { useSyncExternalStore } from "react";
import { availableSlots, kitLabels } from "../../vehicles/cosmetics/bodyKits";
import { fitsHood, hoodShells, hoodVents } from "../../vehicles/cosmetics/hoodOptions";
import { camaroStripes, matchesCamaroStripe } from "../../vehicles/cosmetics/camaroStripes";
import { useWindowTint } from "../../vehicles/cosmetics/useWindowTint";
import { useKits } from "../../vehicles/nitrousInventory";
import { NitrousKit } from "./NitrousKit";
import { hasCargoFit } from "../../vehicles/nitrousFits.ts";
import { setCabinLayout, useCabinLayout } from "./cabinLayout";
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
import { useVehicleStudioStore } from "./vehicleStudioStore";
import type { UpgradeNavigation } from "./VehicleMods";
import { ThemePreferences } from "../../theme/ThemePreferences";
import { factoryMatch, palettesFor } from "../../vehicles/cosmetics/factoryPaint";
import { PANELS } from "../../vehicles/cosmetics/panelPaint";
import { PaintSwatches, Tick, VehiclePanelPaint } from "./VehiclePanelPaint";
import sheet from "./appearanceGallery.webp";
import partsSheet from "./vehicleParts.webp";
import { WheelAppearance } from "./WheelAppearance";
import { canFitWheels } from "./wheelStudio";
import { supportsGarageRims } from "../../vehicles/cosmetics/garageRims";
import { SavedBuilds, SkinCollection } from "./SavedBuilds";

const categories = [
  { id: "color", title: "Body paint", art: 0, view: null },
  { id: "kits", title: "Body kits", art: 6, view: null },
  { id: "rims", title: "Rims", art: 7, view: "wheel" },
  { id: "tires", title: "Tires", art: 8, view: "wheel" },
  { id: "glass", title: "Window tint", art: 2, view: "glass" },
  { id: "interior", title: "Interior", art: 3, view: "glass" },
  { id: "panels", title: "Bodywork", art: 4, view: "body" },
  { id: "plate", title: "License plate", art: 9, view: "plate" },
  { id: "lights", title: "Lights", art: 5, view: "nose" },
] as const satisfies readonly {id: string; title: string; art: number; view: VehicleDetail | null}[];
type Section = typeof categories[number]["id"] | "finish" | "portrait" | "restore" | "trunk-accessories";
const trunkProps = [
  ["factory", "Empty (factory)"],
  ["blue-bottle", "nitrous bottle"],
] as const;
const targets = ["body", ...PANELS, "parts"] as const;
type PaintTarget = typeof targets[number];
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
  canSave: boolean;
  profile: string | null;
  family: ReactNode;
  builds?: readonly PaintBuild[];
  skins: readonly { id: string; name: string; color: string }[];
  styles: ReactNode;
  panels: ReactNode;
  lights: ReactNode;
  portrait: ReactNode;
  cabin: ReactNode;
};

// These are category illustrations. The one live vehicle always supplies the actual preview.
function Art({ index }: { index: number }) {
  if (index >= 6) return <i aria-hidden="true" className="look-art parts-art" style={{
    backgroundImage: 'url("' + partsSheet + '")',
    backgroundPosition: (index%2 ? "99.5%" : ".5%") + " " + (index>=8 ? "99.5%" : ".5%")
  }}/>;
  return <i aria-hidden="true" className="look-art" style={{
    backgroundImage: 'url("' + sheet + '")',
    backgroundPosition: (index%2 ? "99.5%" : ".5%") + " " + [".4%", "50%", "99.6%"][Math.floor(index/2)]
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

function CoastControls({ current, preview, canSave }: {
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
  return <>
    <div className="panel-color-title">Coast 86 · Base model</div>
    <div className="look-palette" role="group" aria-label="Base model" data-controller-row>
      {coastBases.map(([id, label]) =>
        <GameButton key={id} variant="custom" disabled={!canSave} data-coast-base={id}
          aria-pressed={base === id} onPress={() => select(id, id === "brz" ? "stock" : kit)}>
          {label}
        </GameButton>)}
    </div>
    <div className="panel-color-title">Body kit</div>
    <div className="look-palette" role="group" aria-label="Coast 86 body kit" data-controller-row>
      {coastKits.map(([id, label]) =>
        <GameButton key={id} variant="custom" disabled={!canSave} data-coast-kit={id}
          aria-pressed={kit === id} onPress={() => select(base === "brz" && id !== "stock" ? "gt86" : base, id)}>
          {label}
        </GameButton>)}
    </div>
    {kit !== "stock" && <>
      {([["spoiler", "Rear wing", "wing"], ["rearBumper", "Rear diffuser", "diffuser"]] as const).map(
        ([slot, title, part]) => <div key={slot}>
          <div className="panel-color-title">{title}</div>
          <div className="look-palette" role="group" aria-label={title} data-controller-row>
            {(["factory", "sport", "track"] as const).map((value, i) =>
              <GameButton key={value} variant="custom" disabled={!canSave} data-coast-part={part}
                data-profile={value} aria-pressed={(current[slot] ?? "factory") === value}
                onPress={() => { preview({[slot]:value}); useVehicleStudioStore.getState().focusDetail("aero",true); }}>
                {i ? "V"+i+" "+part : "Follow kit"}
              </GameButton>)}
          </div>
        </div>)}
      <WingReadout vehicle="brz" current={current}/>
    </>}
    <div className="panel-color-title">Inspect doors</div>
    <div className="look-palette" role="group" aria-label="Inspect doors" data-controller-row>
      {coastDoors.map(([part, label, shot]) =>
        <GameButton key={part} variant="custom" data-coast-door={part}
          disabled={drivingOut || !available?.includes(part)} aria-pressed={parts[part]}
          onPress={() => {
            const studio = useVehicleStudioStore.getState();
            const open = !studio.parts[part];
            studio.setPart(part, open);
            studio.focusDetail(open ? shot : null, true);
          }}>
          {label} · {parts[part] ? "Open" : "Closed"}
        </GameButton>)}
    </div>
  </>;
}

export function VehicleAppearance({vehicle, navigation, appearance, draft, presets, glass, tryLook, apply, canSave, profile, family, builds, skins, styles, panels, lights, portrait, cabin}: GalleryProps) {
  const layout = useCabinLayout(state => state[vehicle]);
  const bottleColor = useKits(s => s[vehicle]?.style.color);
  const cargo = hasCargoFit(vehicle);
  const seatLabel = vehicle === "brz" ? "passenger seat" : "rear bench";
  const [page, setPage] = useState<Section | null>(null);
  const menu = useRef<HTMLDivElement>(null);
  const origin = useRef<Section | null>(null);
  const fromFinish = useRef(false);
  const cabinView = useRef(false);
  const sections = categories.filter(({id}) => {
    if (id === "plate") return supportsLicensePlate(vehicle);
    if (id === "rims") return supportsGarageRims(vehicle) || canFitWheels(vehicle);
    if (id === "tires") return canFitWheels(vehicle);
    return true;
  });
  const section = sections.find(item => item.id === page);
  const index = section ? sections.indexOf(section) : -1;
  const books = palettesFor(vehicle);
  const [palette, setPalette] = useState(() => factoryMatch(vehicle, appearance)?.key ?? (books[0]?.colors.length ? vehicle : "custom"));
  const book = books.find(b => b.key === palette);
  const {save:saveTint}=useWindowTint(vehicle);
  const [presetTint,setPresetTint]=useState<WindowTone | null>(null);
  const changed = !!draft || (page==="kits" && presetTint!==null && presetTint!==glass);
  const look = { vehicle, appearance: draft ?? appearance, presets, glass };
  const current = look.appearance;
  const selectedCode = factoryMatch(vehicle,current)?.code;
  const appliedCode = factoryMatch(vehicle,appearance)?.code;
  const cockpit = useGarageDrive(s=>s.camera==="Cockpit");
  const detail = useVehicleStudioStore(s=>s.detail);
  const [target, setTarget] = useState<PaintTarget>("body");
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
  const paintArea = target === "body" ? "paint" : targetLabels[target].toLowerCase();
  const shot = coastBody && target==="parts" ? "aero" : panelShots[target];
  const coastColor = target==="parts" ? "spoilerColor" : target==="hood" ? "hoodColor" : "trunkColor";
  const inherited = target==="parts" && current.trunkColor?.startsWith("#") ? current.trunkColor : paintColor(look);
  const panelColor = current[coastColor] ?? "factory";
  const preview = (patch: Partial<HeroAppearance>) => {
    const next = {...current, ...patch};
    const same = JSON.stringify(normalizeHeroAppearance(next, vehicle)) === JSON.stringify(normalizeHeroAppearance(appearance, vehicle));
    tryLook(same ? null : next);
  };
  const resetPaint = () => {
    if (target === "body") {
      preview({body:"factory",skin:"factory",finish:FACTORY_APPEARANCE.finish,metallic:FACTORY_APPEARANCE.metallic});
    } else if (coastBody) {
      preview({[coastColor]:"factory"});
    } else if (target !== "parts") {
      preview({[`${target}Color`]:"factory", [`${target}Art`]:"factory", [`${target}Accent`]:"factory"});
    }
  };
  const open = (next: Section | null) => {
    if (next === "finish" || (next === "color" && page === "finish")) {
      setPage(next);
      useVehicleStudioStore.getState().focusDetail(next==="finish" ? "finish" : null, true);
      return;
    }
    if (next) origin.current = next;
    setPresetTint(null);
    tryLook(next === "restore" ? {...FACTORY_APPEARANCE} : null);
    setTarget("body");
    setPage(next);
    const view = next === "trunk-accessories" ? "aero" : sections.find(item => item.id === next)?.view ?? null;
    useVehicleStudioStore.getState().focusDetail(view, true);
  };
  const cycle = (dir: number) => open(sections[index < 0 ? (dir > 0 ? 0 : sections.length-1) : (index+dir+sections.length)%sections.length].id);
  const back = () => {
    if (!page) return false;
    open(page === "finish" ? "color" : null);
    return true;
  };
  useImperativeHandle(navigation, () => ({ back, cycle }));
  useLayoutEffect(() => () => tryLook(null), [tryLook]);
  useLayoutEffect(() => {
    if (page !== "trunk-accessories" || vehicle !== "brz") return;
    const { parts, setPart } = useVehicleStudioStore.getState();
    if (parts.trunk) return;
    setPart("trunk", true);
    return () => setPart("trunk", false);
  }, [page, vehicle]);
  useLayoutEffect(() => () => {
    if (cabinView.current && useGarageDrive.getState().camera === "Cockpit") useGarageDrive.setState({camera:"Showroom"});
    cabinView.current = false;
  }, [page]);
  useLayoutEffect(() => {
    if (!origin.current || !menu.current) return;
    const host = menu.current;
    const button = host.querySelector<HTMLElement>(fromFinish.current && page === "color" ? '[data-look="finish"]' : page ? "[data-look-back]" : '[data-look="' + origin.current + '"]');
    fromFinish.current = page === "finish";
    button?.focus({preventScroll:true});
    const scroll = host.closest(".vehicle-studio-panel-content");
    if (scroll && page) scroll.scrollTop = 0;
    else button?.scrollIntoView?.({block:"nearest"});
  }, [page]);

  return <div className="look-menu" ref={menu} data-editor={page ?? undefined}>
    {!page ? <>
      <div className="look-grid" data-controller-row data-controller-columns="auto">
        {sections.map(({id,title,art}) => <GameButton key={id} variant="custom" className="look-tile" data-look={id}
          aria-label={title} pressFeedback onPress={()=>open(id)}>
          <Art index={art}/><span>{title}</span>
        </GameButton>)}
      </div>
      {vehicle === "brz" && <div className="look-actions" data-controller-row>
        <GameButton variant="custom" data-look="trunk-accessories" onPress={()=>open("trunk-accessories")}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11h18v8H3zM3 11l3-7h12l3 7M6 14h3m6 0h3M5 19v2m14-2v2"/></svg>
          Trunk accessories
        </GameButton>
      </div>}
      {styles}
      <div className="look-theme" data-controller-row><ThemePreferences /></div>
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
        <GameButton variant="custom" className="look-back" data-look-back aria-label={page==="finish"?"Back to Body paint":"Back to Appearance"} onPress={back}>
          {section ? <Art index={section.art}/> : page==="finish" && <Art index={1}/>}
          <span aria-hidden="true">‹</span><strong>{section?.title ?? (page === "finish" ? "Finish" : page === "trunk-accessories" ? "Trunk accessories" : page === "portrait" ? "Portrait" : "Factory reset")}</strong>
        </GameButton>
        {section && <>{[-1,1].map(dir=><GameButton variant="custom" key={dir}
          aria-label={dir===1?"Next category":"Previous category"} onPress={()=>cycle(dir)}>{dir===1?"›":"‹"}</GameButton>)}</>}
      </div>
      <div className="look-options" key={page}>
        {(page==="rims" || page==="tires") && <WheelAppearance section={page} vehicle={vehicle}
          current={current} preview={preview} canSave={canSave}/>}
        {page==="color" && <>
          <GameButton variant="custom" className="paint-finish-link" data-controller-row data-look="finish"
            aria-label="Finish" onPress={()=>open("finish")}>
            <Art index={1}/><strong>Finish</strong><span>{PAINT_FINISHES[current.finish]} · {Math.round(current.metallic*100)}% ›</span>
          </GameButton>
          {(panelPaint || coastBody) && <div className="look-palette panel-targets" role="group" aria-label="Paint surface" data-controller-row>
            {targets.filter(id=>coastBody ? id!=="parts" || current.coast_kit!=="stock" : id==="parts" ? hasPartPaint(vehicle) : id==="body" || panelPaint?.[id]).map(id=>
              <GameButton key={id} variant="custom" data-paint-target={id} aria-pressed={target===id}
                onPress={()=>{
                  setTarget(id);
                  useVehicleStudioStore.getState().focusDetail(id==="body"?null:coastBody && id==="parts"?"aero":panelShots[id],true);
                }}>{targetLabels[id]}</GameButton>)}
          </div>}
          {vehicle==="camaro" && (target==="body" || target==="hood") && <>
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
          {!coastBody && !mesaHood && target==="hood" && fitsHood(vehicle) && <>
            <div className="look-palette" role="group" aria-label="Hood shell" data-controller-row>
              {(Object.keys(hoodShells) as (keyof typeof hoodShells)[]).map(hoodShell=>
                <GameButton key={hoodShell} variant="custom" disabled={!canSave}
                  aria-pressed={(current.hoodShell ?? "factory")===hoodShell}
                  onPress={()=>preview({hoodShell})}>{hoodShells[hoodShell]}</GameButton>)}
            </div>
            <div className="look-palette" role="group" aria-label="Vent inserts" data-controller-row>
              {(Object.keys(hoodVents) as (keyof typeof hoodVents)[]).map(hoodVentsId=>
                <GameButton key={hoodVentsId} variant="custom" disabled={!canSave}
                  aria-pressed={(current.hoodVents ?? "factory")===hoodVentsId}
                  onPress={()=>preview({hoodVents:hoodVentsId})}>{hoodVents[hoodVentsId]}</GameButton>)}
            </div>
          </>}
          {coastBody && target !== "body" ? <PaintSwatches name={targetLabels[target]+" color"}
            value={panelColor} applied={appearance[coastColor] ?? "factory"}
            sample={panelColor.startsWith("#") ? panelColor : inherited}
            presets={presets} disabled={!canSave} factoryChip="Auto" factoryColor={inherited}
            factoryLabel={target==="parts" ? "Match trunk" : "Match body"}
            onChange={value=>preview({[coastColor]:value})}/> :
          target === "parts" ? <VehiclePartPaint vehicle={vehicle} current={current} applied={appearance}
            bodyColor={paintColor(look)} presets={presets} disabled={!canSave} preview={preview}/> :
          target !== "body" ? <VehiclePanelPaint key={target} title={targetLabels[target]} panel={target} current={current} applied={appearance}
            bodyColor={paintColor(look)} presets={presets} disabled={!canSave} preview={preview}/> : <>
          {books[0]?.colors.length > 0 ? <div className="look-palette" data-controller-row>
            {books.map(b => <GameButton key={b.key} variant="custom" data-palette={b.key}
              aria-pressed={palette===b.key} onPress={()=>setPalette(b.key)}>
              {books.length > 1 ? b.key === "brz" ? "BRZ" : "FR-S" : "Factory"}
            </GameButton>)}
            <GameButton variant="custom" data-palette="custom" aria-pressed={palette==="custom"}
              onPress={()=>setPalette("custom")}>Custom</GameButton>
          </div> : books[0] && <p>{books[0].note}</p>}
          {book ? <>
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
          </> : <>
            {vehicle==="brz" && <>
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
            <PaintSwatches name="Paint" value={current.body} applied={appearance.body} sample={paintColor(look)}
              presets={presets} disabled={!canSave} onChange={body=>preview({body,skin:"factory"})}/>
            <div className="look-caption" aria-live="polite"><strong>{paintName(look)}</strong>
              {current.body.startsWith("#") && <span>{current.body.toUpperCase()}</span>}</div>
          </>}
          {ae86 && <>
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
          {canSave && builds && <FamilyPaintChoices vehicle={vehicle}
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
        {page==="kits" && <>
          <SavedBuilds profile={profile} vehicle={vehicle} current={current} skins={skins}
            disabled={!canSave || !!coastPending || ae86Pending} preview={preview} glass={glass}
            onTint={setPresetTint} pendingTint={presetTint}/>
          {family}
        </>}
        {page==="kits" && ae86 && <Ae86PartsControls parts={current.ae86_parts} disabled={!canSave}
          onChange={ae86_parts=>{preview({ae86_parts});useVehicleStudioStore.getState().focusDetail(null,true);}}/>}
        {page==="kits" && coast && <CoastControls current={current} preview={preview} canSave={canSave}/>}
        {page==="kits" && !coastBody && <>
          {kitSlots.includes("spoiler") && <WingReadout vehicle={vehicle} current={current}/>}
          {donors.length>0 && <>
            <div className="panel-color-title">Mix in saved upgrades</div>
            <div className="look-palette" data-controller-row>
              {donors.map(({id,patch})=><GameButton key={id} variant="custom" disabled={!canSave}
                onPress={()=>{preview(patch);useVehicleStudioStore.getState().focusDetail(null,true);}}>
                {id.toUpperCase()} · {Object.keys(patch).length} compatible
              </GameButton>)}
            </div>
          </>}
          {!mesaHood && fitsHood(vehicle) && <>
            <div className="panel-color-title">Hood</div>
            <div className="look-palette" data-controller-row>
              {(Object.keys(hoodShells) as (keyof typeof hoodShells)[]).map(hoodShell=>
                <GameButton key={hoodShell} variant="custom" disabled={!canSave}
                  aria-pressed={(current.hoodShell ?? "factory")===hoodShell}
                  onPress={()=>{preview({hoodShell});useVehicleStudioStore.getState().focusDetail("engine",true);}}>
                  {hoodShells[hoodShell]}</GameButton>)}
            </div>
            <div className="panel-color-title">Hood vents</div>
            <div className="look-palette" data-controller-row>
              {(Object.keys(hoodVents) as (keyof typeof hoodVents)[]).map(vents=>
                <GameButton key={vents} variant="custom" disabled={!canSave}
                  aria-pressed={(current.hoodVents ?? "factory")===vents}
                  onPress={()=>{preview({hoodVents:vents});useVehicleStudioStore.getState().focusDetail("engine",true);}}>
                  {hoodVents[vents]}</GameButton>)}
            </div>
          </>}
        </>}
        {page==="kits" && !coastBody && kitSlots.map(slot=><div key={slot}>
          <div className="panel-color-title">{kitLabels[slot][0]}</div>
          <div className="look-palette" role="group" aria-label={kitLabels[slot][0]} data-controller-row>
            {(["factory","sport","track"] as const).map((style,i)=>
              <GameButton key={style} variant="custom" data-kit={slot} data-profile={style}
                disabled={!canSave} aria-pressed={(current[slot] ?? "factory")===style}
                onPress={()=>{
                  preview({[slot]:style});
                  useVehicleStudioStore.getState().focusDetail(slot==="frontBumper"?"nose":"aero",true);
                }}>
                {i===0 ? "Stock" : kitLabels[slot][i]}
                {(appearance[slot] ?? "factory")===style && <Tick/>}
              </GameButton>)}
          </div>
        </div>)}
        {page==="kits" && profile && <SkinCollection profile={profile} current={current} preview={preview} disabled={!canSave}/>}
        {page==="panels" && <div className="look-panels" data-controller-row data-controller-columns="2">{panels}</div>}
        {page==="trunk-accessories" && vehicle==="brz" && <>
          <div className="look-palette" style={{display:"grid"}} role="group" aria-label="Trunk accessories"
            data-controller-row data-controller-columns="1">
            {trunkProps.map(([id, label]) =>
              <GameButton key={id} variant="custom" data-trunk-prop={id} disabled={!canSave}
                aria-pressed={(current.trunkProp ?? "factory")===id} style={{padding:"6px 26px"}}
                onPress={()=>preview({trunkProp:id})}>
                {id === "factory" && current.trunkProp === "blue-bottle" ? "Remove trunk bottle" : id === "blue-bottle" ? bottleColor + " " + label : label}{(appearance.trunkProp ?? "factory")===id && <Tick/>}
              </GameButton>)}
          </div>
          <GameButton variant="custom" className="look-link" data-controller-row aria-pressed={detail==="aero"}
            onPress={()=>useVehicleStudioStore.getState().focusDetail(detail==="aero"?null:"aero")}>
            {detail==="aero" ? "Whole car" : "Inspect trunk"}
          </GameButton>
        </>}
        {page==="lights" && <div data-controller-row data-controller-columns="auto">{lights}</div>}
        {page==="interior" && <>
          {layout && <div className="look-palette" style={{display:"grid"}} data-controller-row data-controller-columns="1">
            <strong>{cargo ? (vehicle === "sierra" ? "Pickup bed" : vehicle === "timecar" || vehicle === "enforcer" ? "Front compartment" : "Cargo area") : vehicle === "brz" ? "Passenger seat" : "Rear bench"}</strong>
            {(cargo ? ["empty", "bottle"] as const : ["seat", "empty", "bottle", "pair"] as const).map(choice =>
              <GameButton key={choice} variant="custom" disabled={!canSave} aria-pressed={layout === choice}
                onPress={() => setCabinLayout(vehicle, choice)}>
                {choice === "seat" ? (layout === "seat" ? "Factory " : "Restore ") + seatLabel :
                  choice === "empty" && cargo ? (layout === "bottle" ? "Remove nitrous bottle" : "Empty cargo mount") :
                  choice === "empty" ? (layout === "bottle" || layout === "pair" ? "Remove bottles · leave empty" : "Empty space") :
                  choice === "bottle" ? "One nitrous bottle" : "Two nitrous bottles"}
                {layout === choice && <Tick/>}
              </GameButton>)}
            <small>Saved on this device. Install a bottle to enable nitrous on your next practice drive.</small>
          </div>}
          {layout && <NitrousKit id={vehicle} disabled={!canSave}/>}
          {!layout && <p>No verified bottle mount. Nitrous unavailable.</p>}
          {cabin}
          <GameButton variant="custom" className="look-link" data-controller-row onPress={()=>{
            const drive=useGarageDrive.getState();
            cabinView.current=drive.camera!=="Cockpit";
            useGarageDrive.setState({camera:drive.camera==="Cockpit"?"Showroom":"Cockpit"});
          }}>{cockpit?"Showroom view":"Cockpit view"}</GameButton>
        </>}
        {page==="portrait" && portrait}
        {page==="restore" && <p>Restore factory paint, {kitSlots.length>0 && "body kits, "}{plateAvailable && "license plate, "}{panelPaint && "panel designs, "}{vehicle==="brz" && "trunk accessories, "}finish, wrap, rims, skin and seat selection? Window tint will return to light smoke.</p>}
      </div>
      {ae86Pending && <p role="status" data-ae86-pending>{status < 0
        ? "Parts unavailable. Choose Factory or discard this change to retry."
        : "Fitting AE86 parts…"}</p>}
      {coastPending && <p role="status" data-coast-pending>{coastError
        ? "Body parts unavailable. Discard the preview or choose Factory BRZ."
        : "Loading body parts…"}</p>}
      {(page==="kits" || page==="rims" || page==="tires" || page==="color" || page==="plate" || page==="finish" || page==="trunk-accessories" || page==="restore") && <div className="look-actions look-commit" data-controller-row>
        <GameButton variant="custom" onPress={()=>{if(page==="restore")back();else {tryLook(null);setPresetTint(null);}}} disabled={!changed}>Discard</GameButton>
        <GameButton variant="custom" disabled={!changed||!canSave||coastPending||ae86Pending} onPress={()=>{
          if(!changed||!canSave||coastPending||ae86Pending)return;
          if (presetTint!==null) {saveTint(presetTint);setPresetTint(null);}
          if (draft) apply(page==="plate" ? {...draft, ...normalizePlate(draft)} : draft);
          tryLook(null);
          if(page==="restore"){setCabinLayout(vehicle, "seat");saveTint(DEFAULT_WINDOW_TONE);back();}
        }}>{page==="restore"?"Restore factory":profile?"Apply":"Apply preview"}</GameButton>
      </div>}
    </>}
  </div>;
}
