import { useRef, useState } from "react";
import { KitCard, KitFace, KitGrid, kitCardClass } from "./KitCard";
import { KitProfile } from "./KitProfile";
import { Ae86Profile } from "./Ae86PartsControls";
import { RimIcon } from "./WheelStudioPanel";
import partsSheet from "./performanceParts.webp";
import { upgradeArt } from "./upgradeGroups";
import { requestSocial } from "../../net/socialClient";
import { selectCharacterSlot, useSocialStore } from "../../store/social/socialStore";
import { normalizeHeroAppearance, type HeroAppearance } from "../../vehicles/cosmetics/heroLoadouts";
import { availableSlots } from "../../vehicles/cosmetics/bodyKits";
import { fitsHood } from "../../vehicles/cosmetics/hoodOptions";
import { ae86Donors, ae86Installed } from "../../vehicles/ae86Installed";
import { coastInstalled } from "../../vehicles/coastInstalled";
import { WINDOW_TONES, type WindowTone } from "../preview/windowTones";
import { useVehicleStudioStore } from "./vehicleStudioStore";
import { bodyParts, gearIssue, gearLabel, installedGear, recipePieces, validGear, type RunningGear } from "./buildRecipe";

type Build = { name:string; appearance:Required<HeroAppearance>; tint:WindowTone; gear?:RunningGear };
type Options = {
  profile:string|null;
  current:HeroAppearance;
  disabled:boolean;
  preview:(patch:Partial<HeroAppearance>, source?:"build"|"rims")=>void;
};
type Props = Options & {
  vehicle:string;
  glass:WindowTone;
  pendingTint:WindowTone|null;
  onTint:(tone:WindowTone)=>void;
  skins:readonly {id:string}[];
  pendingGear:RunningGear|null;
  onGear:(gear:RunningGear|null, piece?:keyof RunningGear)=>void;
  unlocked:readonly string[];
};

function readBuilds(key:string, vehicle:string):Build[] {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "[]");
    if (!Array.isArray(saved)) return [];
    return saved.flatMap(row => {
      if (typeof row?.name!=="string" || !row.name.trim() || !Object.hasOwn(WINDOW_TONES,row.tint)
        || !row.appearance || !/^(factory|theme|#[0-9a-f]{6})$/i.test(row.appearance.body)) return [];
      // Older presets had only appearance and tint. Never invent a stock tune for them.
      const gear = row.gear?.suspension && row.gear?.tires && validGear(vehicle,row.gear) ? row.gear : undefined;
      return [{name:row.name.slice(0,32), tint:row.tint, appearance:normalizeHeroAppearance(row.appearance,vehicle),gear}];
    });
  } catch { return []; }
}

function BuildPicture({style,part}: {style:Required<HeroAppearance>; part?:string}) {
  if (part==="rims" || part==="wheels") return <RimIcon id={style.wheels?.front.rim ?? style.rimStyle}
    color={style.rimColor.startsWith("#")?style.rimColor:"#b6c9de"}/>;
  if (part==="suspension" || part==="tires" || part==="rubber") {
    const index=part==="suspension"?upgradeArt.suspension:upgradeArt.wheels;
    return <svg viewBox="0 0 160 90" aria-hidden="true">
      <image href={partsSheet} x={-(index%3)*160} y={-Math.floor(index/3)*90} width="480" height="270"/>
    </svg>;
  }
  if (part?.startsWith("ae86-") || (!part && Object.keys(style.ae86_parts).length))
    return <Ae86Profile parts={style.ae86_parts}/>;
  if (part==="coast" || (!part && style.coast_kit!=="stock"))
    return <KitProfile kind="wide" value={style.coast_kit} color={style.body}/>;
  if (part==="trail" || (!part && style.trailKit!=="factory")) return <KitProfile kind="trail" value={style.trailKit}/>;
  if (part==="cab" || style.roofStyle==="single-cab" && !part) return <KitProfile kind="cab" value={style.roofStyle} color={style.body}/>;
  if (part==="hood" || part==="vents") return <KitProfile kind={part} value={part==="hood"?style.hoodShell:style.hoodVents}/>;
  if (part==="frontBumper" || part==="rearBumper" || part==="spoiler" || part==="exhaust")
    return <KitProfile kind={part} value={style[part]}/>;
  return <KitProfile kind="preset" color={style.body}/>;
}

// Named snapshots stay on this device. Only Apply submits a vehicle loadout.
export function SavedBuilds({profile,vehicle,current,skins,disabled,preview,glass,pendingTint,onTint,pendingGear,onGear,unlocked}:Props) {
  const slot = useSocialStore(selectCharacterSlot);
  const key = "avensky.builds.1."+JSON.stringify([profile,profile ? slot : null,vehicle]);
  const [builds,setBuilds] = useState(()=>readBuilds(key,vehicle));
  const [name,setName] = useState("");
  const [expanded,setExpanded] = useState<string|null>(null);
  const [remove,setRemove] = useState<string|null>(null);
  const [notice,setNotice] = useState("");
  const clean = name.trim();
  const duplicate = builds.some(b=>b.name.toLowerCase()===clean.toLowerCase());
  const look = normalizeHeroAppearance(current,vehicle);
  const tint = pendingTint ?? glass;
  const selected = {...installedGear(vehicle),...pendingGear};
  const gear = profile && selected.suspension && selected.tires ? selected : undefined;
  const hasKit = availableSlots(vehicle).length>0 || fitsHood(vehicle) || vehicle==="ae86" || vehicle==="brz";
  function write(next:Build[],message:string) {
    try {localStorage.setItem(key,JSON.stringify(next));}
    catch {setNotice("Storage unavailable. Your presets were unchanged.");return;}
    setBuilds(next);
    setNotice(message);
    setRemove(null);
    setExpanded(null);
    setName("");
  }
  return <section className="saved-builds" aria-label="Saved presets">
    <div className="panel-color-title">Saved presets <small>{profile?"This device":"Preview only"}</small></div>
    <div className="build-entry" data-controller-row>
      <input type="text" maxLength={32} aria-label="Preset name" placeholder="Name this build"
        value={name} onChange={e=>{setName(e.target.value);setNotice("");}}/>
      <button type="button" data-save-preset disabled={disabled||!clean||duplicate} onClick={()=>
        write([{name:clean,appearance:look,tint,gear},...builds],clean+" saved on this device.")}>Save preset</button>
    </div>
    {(duplicate||notice) && <p role="status">{duplicate?"That name is in use. Choose another.":notice}</p>}
    {builds.map(build=>{
      const {appearance:style} = build;
      const locked = style.skin!=="factory" && !skins.some(s=>s.id===style.skin);
      const missing = (ae86Donors(style.ae86_parts) && !ae86Installed) ||
        (style.coast_base!=="brz" && !coastInstalled);
      const issue = build.gear && gearIssue(vehicle,build.gear,unlocked);
      const active = build.tint===tint && JSON.stringify(style)===JSON.stringify(look) &&
        (!build.gear || JSON.stringify(build.gear)===JSON.stringify(gear));
      const open = expanded===build.name;
      const parts = open ? recipePieces(vehicle,style,look) : [];
      return <div key={build.name}>
      <div className="build-entry" data-controller-row>
        <button type="button" className={kitCardClass} aria-pressed={active} disabled={disabled||locked||!!missing||!!issue}
          data-load-preset={build.name} onClick={()=>{
            onTint(build.tint);
            onGear(build.gear ?? null);
            preview(style,"build");
            setNotice(""); setRemove(null);
            useVehicleStudioStore.getState().focusDetail(null,true);
          }}>
          <KitFace label={build.name} picture={<BuildPicture style={style}/>}
            badge={locked?"Unlock skin first":missing?"Kit unavailable":issue || (build.gear?"Full set":"Appearance only")}/>
        </button>
        {hasKit && remove!==build.name && <button type="button" data-preset-parts={build.name}
          aria-label={"Use parts only from "+build.name} disabled={disabled||!!missing}
          onClick={()=>{
            preview(bodyParts(vehicle,style));
            setNotice("Body parts only · "+build.name);
            setRemove(null);
            useVehicleStudioStore.getState().focusDetail(null,true);
          }}>Body only</button>}
        {remove===build.name ? <>
          <button type="button" onClick={()=>setRemove(null)}>Keep</button>
          <button type="button" onClick={()=>write(builds.filter(b=>b!==build),"Preset removed.")}>Delete</button>
        </> : <button type="button" aria-label={"Remove "+build.name} onClick={()=>{setExpanded(null);setRemove(build.name);}}>×</button>}
      </div>
      {remove!==build.name && <>
        <div className="build-entry" data-controller-row>
          <button type="button" aria-expanded={open} data-preset-mix={build.name}
            aria-label={"Choose parts from "+build.name} onClick={()=>setExpanded(open?null:build.name)}>
            <span>{open?"Hide parts":"Choose parts"}{build.gear && <small>{gearLabel(build.gear)}</small>}</span>
          </button>
        </div>
        {open && <KitGrid label={build.name+" parts"}>
          {parts.map(({id,label,patch})=>{
            const unavailable = (ae86Donors(patch.ae86_parts) && !ae86Installed) ||
              (id==="coast" && style.coast_base!=="brz" && !coastInstalled);
            return <KitCard label={label} picture={<BuildPicture style={style} part={id}/>} key={id} data-recipe-piece={id}
              disabled={disabled || !!unavailable || (locked && id==="paint")}
              aria-pressed={Object.entries(patch).every(([key,value])=>JSON.stringify(look[key as keyof HeroAppearance])===JSON.stringify(value))}
              onPress={()=>preview(patch,id==="rims" ? "rims" : undefined)}/>;
          })}
          <KitCard label="Window tint" picture={<KitProfile kind="preset" color={WINDOW_TONES[build.tint].color}/>} aria-pressed={tint===build.tint} disabled={disabled}
            onPress={()=>onTint(build.tint)}/>
          {build.gear && (["suspension","tires"] as const).map(id=>
            <KitCard label={id==="suspension"?"Suspension":"Tire setup"} picture={<BuildPicture style={style} part={id}/>} key={id} data-recipe-piece={id}
              aria-pressed={JSON.stringify(gear?.[id])===JSON.stringify(build.gear?.[id])}
              disabled={disabled || !profile || (id==="suspension" && !!issue)}
              onPress={()=>onGear({...pendingGear,[id]:build.gear?.[id]},id)}/>)}
        </KitGrid>}
      </>}
      </div>;
    })}
    {pendingTint && pendingTint!==glass && <p>Apply also sets glass to {WINDOW_TONES[pendingTint].label}.</p>}
  </section>;
}

export function SkinCollection({profile,current,preview,disabled}:Options) {
  const view = useSocialStore(s=>s.view?.profile.id===profile ? s.view : null);
  const progression = view?.profile.progression;
  const skins = view?.alpha?.skins ?? [];
  const [confirm,setConfirm] = useState<string|null>(null);
  const [notice,setNotice] = useState("");
  const pending = useRef(false);
  if (!progression || !skins.some(s=>s.id!=="factory")) return null;
  async function redeem(id:string) {
    if (pending.current || useSocialStore.getState().view?.profile.id!==profile) return;
    pending.current = true;
    setNotice("Unlocking…");
    try {
      await requestSocial("skin_redeem",{skin:id});
      setNotice("Skin redeemed. Select it once your collection updates.");
    } catch(error) {
      setNotice(error instanceof Error ? error.message : "Could not redeem this skin.");
    } finally {pending.current=false;setConfirm(null);}
  }
  return <section className="saved-builds" aria-label="Skin collection">
    <div className="panel-color-title">Skins <small>{progression.credits} milestone credits</small></div>
    <KitGrid label="Skins">{skins.map(skin=>{
      const owned = skin.id==="factory" || progression.owned.includes(skin.id);
      const approval = JSON.stringify([profile,view?.profile.active_character_id,skin.id,skin.cost,progression.credits]);
      const confirming = !owned && confirm===approval;
      const canRedeem = Number.isFinite(skin.cost) && skin.cost>=0 && progression.credits>=skin.cost;
      return <div key={skin.id}>
        <button type="button" className={kitCardClass} data-skin={skin.id} disabled={disabled||(!owned && !canRedeem)}
          aria-pressed={current.skin===skin.id} onClick={()=>{
            if (owned) {
              setConfirm(null);
              preview({skin:skin.id,body:skin.id==="factory"?"factory":skin.color});
            } else if (confirming) void redeem(skin.id);
            else setConfirm(approval);
          }}>
          <KitFace label={skin.name} picture={<KitProfile kind="preset" color={skin.color}/>}
            badge={owned?undefined:!Number.isFinite(skin.cost)?"Locked":(confirming?"Confirm · ":"")+skin.cost+" credits"}/>
        </button>
        {confirming && <button type="button" onClick={()=>setConfirm(null)}>Cancel</button>}
      </div>;
    })}</KitGrid>
    {notice && <p role="status">{notice}</p>}
  </section>;
}
