import { heroDesign, liveries } from "../../vehicles/cosmetics/avenskyFinishes";
import { sharedUpgrades, wingGain } from "../../vehicles/cosmetics/sharedUpgrades";
import { useHeroLoadouts } from "../../vehicles/cosmetics/heroLoadouts";
import { buildFor, subscribeRide } from "../../net/rideSetup";
import { projectBuild } from "../../vehicles/engine/engineBuild";
import { useSyncExternalStore } from "react";
import { availableSlots, coastBuilds, coupeBodies, kitLabels, type CoupeBody } from "../../vehicles/cosmetics/bodyKits";
import { fitsHood, hoodShells, hoodVents, whiteRally } from "../../vehicles/cosmetics/hoodOptions";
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
import { FACTORY_APPEARANCE, type HeroAppearance } from "../../vehicles/cosmetics/heroLoadouts";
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

const sections = [
  { id: "color", title: "Body paint", view: null },
  { id: "finish", title: "Finish", view: "finish" },
  { id: "glass", title: "Window tint", view: "glass" },
  { id: "interior", title: "Interior", view: "glass" },
  { id: "panels", title: "Bodywork", view: "body" },
  { id: "lights", title: "Lights", view: "nose" },
] as const satisfies readonly {id: string; title: string; view: VehicleDetail | null}[];
type Section = typeof sections[number]["id"] | "kits" | "portrait" | "restore" | "trunk-accessories" | "plate";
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
      {look.vehicle==="brz" && <div><dt>Body</dt><dd>{coupeBodies[look.appearance.coupeBody ?? "factory"]}</dd></div>}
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
  skins: readonly { id: string; name: string; color: string }[];
  styles: ReactNode;
  panels: ReactNode;
  lights: ReactNode;
  portrait: ReactNode;
  cabin: ReactNode;
};

// These are category illustrations. The one live vehicle always supplies the actual preview.
function Art({ index }: { index: number }) {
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

export function VehicleAppearance({vehicle, navigation, appearance, draft, presets, glass, tryLook, apply, canSave, skins, styles, panels, lights, portrait, cabin}: GalleryProps) {
  const layout = useCabinLayout(state => state[vehicle]);
  const bottleColor = useKits(s => s[vehicle]?.style.color);
  const cargo = hasCargoFit(vehicle);
  const seatLabel = vehicle === "brz" ? "passenger seat" : "rear bench";
  const [page, setPage] = useState<Section | null>(null);
  const menu = useRef<HTMLDivElement>(null);
  const origin = useRef<Section | null>(null);
  const cabinView = useRef(false);
  const section = sections.find(item => item.id === page);
  const index = section ? sections.indexOf(section) : -1;
  const books = palettesFor(vehicle);
  const [palette, setPalette] = useState(() => factoryMatch(vehicle, appearance)?.key ?? (books[0]?.colors.length ? vehicle : "custom"));
  const book = books.find(b => b.key === palette);
  const {save:saveTint}=useWindowTint(vehicle);
  const look = { vehicle, appearance: draft ?? appearance, presets, glass };
  const current = look.appearance;
  const selectedCode = factoryMatch(vehicle,current)?.code;
  const appliedCode = factoryMatch(vehicle,appearance)?.code;
  const cockpit = useGarageDrive(s=>s.camera==="Cockpit");
  const detail = useVehicleStudioStore(s=>s.detail);
  const [target, setTarget] = useState<PaintTarget>("body");
  const kitSlots = availableSlots(vehicle);
  const savedLooks = useHeroLoadouts(s=>s.loadouts);
  const donors = page==="kits" ? Object.entries(savedLooks).map(([id,look])=>({
    id, patch:sharedUpgrades(id,vehicle,look)
  })).filter(({patch})=>Object.keys(patch).length) : [];
  const panelPaint = panelFit(vehicle);
  const plateAvailable = supportsLicensePlate(vehicle);
  const targetLabels = {parts:"Parts", body:"Body", hood:"Hood", trunk:panelPaint?.rearLabel ?? "Trunk"};
  const paintArea = target === "body" ? "paint" : targetLabels[target].toLowerCase();
  const shot = panelShots[target];
  const preview = (patch: Partial<HeroAppearance>) => {
    const next = {...current, ...patch};
    tryLook((Object.keys(next) as (keyof HeroAppearance)[]).some(k => next[k] !== appearance[k]) ? next : null);
  };
  const resetPaint = () => {
    if (target === "body") {
      preview({body:"factory",skin:"factory",finish:FACTORY_APPEARANCE.finish,metallic:FACTORY_APPEARANCE.metallic});
    } else if (target !== "parts") {
      preview({[`${target}Color`]:"factory", [`${target}Art`]:"factory", [`${target}Accent`]:"factory"});
    }
  };
  const open = (next: Section | null) => {
    if (next) origin.current = next;
    tryLook(next === "restore" ? {...FACTORY_APPEARANCE} : null);
    setTarget("body");
    setPage(next);
    const view = next === "kits" ? (kitSlots.length ? "aero" : "engine") : next === "plate" ? "plate" : next === "trunk-accessories" ? "aero" : sections.find(item => item.id === next)?.view ?? null;
    useVehicleStudioStore.getState().focusDetail(view, true);
  };
  const cycle = (dir: number) => open(sections[index < 0 ? (dir > 0 ? 0 : sections.length-1) : (index+dir+sections.length)%sections.length].id);
  const back = () => {
    if (!page) return false;
    open(null);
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
    const button = host.querySelector<HTMLElement>(page ? "[data-look-back]" : '[data-look="' + origin.current + '"]');
    button?.focus({preventScroll:true});
    const scroll = host.closest(".vehicle-studio-panel-content");
    if (scroll && page) scroll.scrollTop = 0;
    else button?.scrollIntoView?.({block:"nearest"});
  }, [page]);

  return <div className="look-menu" ref={menu} data-editor={page ?? undefined}>
    {!page ? <>
      <div className="look-grid" data-controller-row data-controller-columns="2">
        {sections.map(({id,title},i) => <GameButton key={id} variant="custom" className="look-tile" data-look={id}
          aria-label={title} pressFeedback onPress={()=>open(id)}>
          <Art index={i}/><span>{title}</span>
        </GameButton>)}
      </div>
      {(kitSlots.length > 0 || fitsHood(vehicle)) && <div className="look-actions" data-controller-row>
        <GameButton variant="custom" data-look="kits" onPress={()=>open("kits")}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 6h20l-2 3H4zM7 9v7m10-7v7M3 18h18"/></svg>
          Body kits
        </GameButton>
      </div>}
      {plateAvailable && <div className="look-actions" data-controller-row>
        <GameButton variant="custom" data-look="plate" onPress={()=>open("plate")}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="1" y="5" width="22" height="14" rx="2"/><path d="M5 12h3m2 0h4m2 0h3"/></svg>
          License plate
        </GameButton>
        {vehicle === "brz" && <GameButton variant="custom" data-look="trunk-accessories" onPress={()=>open("trunk-accessories")}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11h18v8H3zM3 11l3-7h12l3 7M6 14h3m6 0h3M5 19v2m14-2v2"/></svg>
          Trunk accessories
        </GameButton>}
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
        <GameButton variant="custom" className="look-back" data-look-back aria-label="Back to Appearance" onPress={back}>
          {index>=0 && <Art index={index}/>}
          <span aria-hidden="true">‹</span><strong>{section?.title ?? (page === "kits" ? "Body kits" : page === "plate" ? "License plate" : page === "trunk-accessories" ? "Trunk accessories" : page === "portrait" ? "Portrait" : "Factory reset")}</strong>
        </GameButton>
        {section && <>{[-1,1].map(dir=><GameButton variant="custom" key={dir}
          aria-label={dir===1?"Next category":"Previous category"} onPress={()=>cycle(dir)}>{dir===1?"›":"‹"}</GameButton>)}</>}
      </div>
      <div className="look-options" key={page}>
        {page==="color" && <>
          {panelPaint && <div className="look-palette panel-targets" role="group" aria-label="Paint surface" data-controller-row>
            {targets.filter(id=>id==="parts" ? hasPartPaint(vehicle) : id==="body" || panelPaint[id]).map(id=>
              <GameButton key={id} variant="custom" data-paint-target={id} aria-pressed={target===id}
                onPress={()=>{
                  setTarget(id);
                  useVehicleStudioStore.getState().focusDetail(id==="body"?null:panelShots[id],true);
                }}>{targetLabels[id]}</GameButton>)}
          </div>}
          {vehicle==="camaro" && (target==="body" || target==="hood") &&
            <div className="look-palette" data-controller-row>
              <GameButton variant="custom" disabled={!canSave} data-look="white-rally"
                onPress={()=>preview(whiteRally)}>White Camaro · Red rally stripes</GameButton>
            </div>}
          {target==="hood" && fitsHood(vehicle) && <>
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
          {target === "parts" ? <VehiclePartPaint vehicle={vehicle} current={current} applied={appearance}
            bodyColor={paintColor(look)} presets={presets} disabled={!canSave} preview={preview}/> :
          target !== "body" ? <VehiclePanelPaint key={target} title={targetLabels[target]} panel={target} current={current} applied={appearance}
            bodyColor={paintColor(look)} presets={presets} disabled={!canSave} preview={preview}/> : <>
          {!["hawaii-rescue","louisiana","tank"].includes(vehicle) && <details className="look-market">
            <summary>Avensky designs</summary>
            <p>Apply paint and finish{panelPaint ? " with fitted panel graphics" : ""}. Keep wheels and plate.</p>
            <div className="oem-grid" role="group" aria-label="Avensky designs" data-controller-row data-controller-columns="2">
              {liveries.map(p=><GameButton key={p.name} variant="custom" className="oem-chip" disabled={!canSave}
                data-design={p.name} aria-pressed={current.body===p.body && current.finish===p.finish && current.metallic===p.metallic}
                style={{"--paint":p.body,borderBottomColor:p.accent} as CSSProperties}
                onPress={()=>preview(heroDesign(p,panelPaint))}>
                <strong>{p.name}</strong><small>{p.family} · {p.finish}</small>
              </GameButton>)}
            </div>
          </details>}
          {books[0]?.colors.length > 0 ? <div className="look-palette" data-controller-row>
            {books.map(b => <GameButton key={b.key} variant="custom" data-palette={b.key}
              aria-pressed={palette===b.key} onPress={()=>setPalette(b.key)}>
              {books.length > 1 ? b.key === "brz" ? "Coast" : "Summit" : "Factory"}
            </GameButton>)}
            <GameButton variant="custom" data-palette="custom" aria-pressed={palette==="custom"}
              onPress={()=>setPalette("custom")}>Custom</GameButton>
          </div> : books[0] && <p>{books[0].note}</p>}
          {book ? <>
            <p className="look-market">Avensky · Heritage palette</p>
            <div className="oem-grid" role="group" aria-label="Avensky factory paint" data-controller-row data-controller-columns="2">
              {book.colors.map(p => <GameButton key={p.code} variant="custom" className="oem-chip" data-oem={p.code}
                aria-pressed={selectedCode===p.code} disabled={!canSave}
                style={{"--paint":p.body} as CSSProperties} title={p.name+" · "+p.code+(p.alternate?" / "+p.alternate:"")+" · "+p.label}
                onPress={()=>preview({body:p.body,finish:p.finish,metallic:p.metallic,skin:"factory"})}>
                <strong>{p.name}</strong><small>{p.code} · {p.label}</small>
                {appliedCode===p.code && <Tick/>}
              </GameButton>)}
            </div>
          </> : <>
            <PaintSwatches name="Paint" value={current.body} applied={appearance.body} sample={paintColor(look)}
              presets={presets} disabled={!canSave} onChange={body=>preview({body,skin:"factory"})}/>
            <div className="look-caption" aria-live="polite"><strong>{paintName(look)}</strong>
              {current.body.startsWith("#") && <span>{current.body.toUpperCase()}</span>}</div>
            {skins.some(s=>s.id!=="factory") && <label data-controller-row>Collection<select aria-label="Unlocked hero skin" value={current.skin}
              disabled={!canSave} onChange={e=>{const skin=skins.find(s=>s.id===e.target.value);preview({skin:e.target.value,body:skin&&skin.id!=="factory"?skin.color:"factory"});}}>
              <option value="factory">Factory</option>
              {skins.filter(s=>s.id!=="factory").map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
            </select></label>}
          </>}
          </>}
          {target !== "parts" && <div className="look-tools" data-controller-row>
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
          {vehicle==="brz" && <>
            <div className="panel-color-title">Coast 86 · Body width</div>
            <div className="look-palette" role="group" aria-label="Body width" data-controller-row>
              {(Object.keys(coupeBodies) as CoupeBody[]).map(coupeBody=>
                <GameButton key={coupeBody} variant="custom" disabled={!canSave}
                  aria-pressed={(current.coupeBody ?? "factory")===coupeBody}
                  onPress={()=>{preview({coupeBody});useVehicleStudioStore.getState().focusDetail("side",true);}}>
                  {coupeBodies[coupeBody]}{(appearance.coupeBody ?? "factory")===coupeBody && <Tick/>}
                </GameButton>)}
            </div>
            <div className="panel-color-title">Complete builds</div>
            <div className="look-palette" role="group" aria-label="Coast 86 builds" data-controller-row>
              {(["base","wide"] as const).map(id=>
                <GameButton key={id} variant="custom" disabled={!canSave}
                  aria-pressed={Object.entries(coastBuilds[id]).every(([slot,part])=>(current[slot as keyof typeof coastBuilds.base] ?? "factory")===part)}
                  onPress={()=>{preview(coastBuilds[id]);useVehicleStudioStore.getState().focusDetail(null,true);}}>
                  {id==="base" ? "86 base build" : "Coast 86 Wide kit"}
                </GameButton>)}
            </div>
            <p>Builds set the arches, bumpers, spoiler and tips. Keep your paint, hood and wheels.</p>
          </>}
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
          {fitsHood(vehicle) && <>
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
        {page==="kits" && kitSlots.map(slot=><div key={slot}>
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
      {(page==="kits" || page==="color" || page==="plate" || page==="finish" || page==="trunk-accessories" || page==="restore") && <div className="look-actions look-commit" data-controller-row>
        <GameButton variant="custom" onPress={()=>{if(page==="restore")back();else tryLook(null);}} disabled={!draft}>Discard</GameButton>
        <GameButton variant="custom" disabled={!draft||!canSave} onPress={()=>{
          if(!draft)return;
          apply(page==="plate" ? {...draft, ...normalizePlate(draft)} : draft);
          tryLook(null);
          if(page==="restore"){setCabinLayout(vehicle, "seat");saveTint(DEFAULT_WINDOW_TONE);back();}
        }}>{page==="restore"?"Restore factory":"Apply"}</GameButton>
      </div>}
    </>}
  </div>;
}
