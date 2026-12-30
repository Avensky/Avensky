import { useRef, useState } from "react";
import { requestSocial } from "../../net/socialClient";
import { selectCharacterSlot, useSocialStore } from "../../store/social/socialStore";
import { normalizeHeroAppearance, type HeroAppearance } from "../../vehicles/cosmetics/heroLoadouts";
import { availableSlots, normalizeBodyKit } from "../../vehicles/cosmetics/bodyKits";
import { fitsHood, normalizeHood } from "../../vehicles/cosmetics/hoodOptions";
import { ae86Donors, ae86Installed } from "../../vehicles/ae86Installed";
import { coastInstalled } from "../../vehicles/coastInstalled";
import { WINDOW_TONES, type WindowTone } from "../preview/windowTones";
import { useVehicleStudioStore } from "./vehicleStudioStore";

type Build = { name:string; appearance:HeroAppearance; tint:WindowTone };
type Options = {
  profile:string|null;
  current:HeroAppearance;
  disabled:boolean;
  preview:(patch:Partial<HeroAppearance>)=>void;
};
type Props = Options & {
  vehicle:string;
  glass:WindowTone;
  pendingTint:WindowTone|null;
  onTint:(tone:WindowTone)=>void;
  skins:readonly {id:string}[];
};

function readBuilds(key:string, vehicle:string):Build[] {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "[]");
    if (!Array.isArray(saved)) return [];
    return saved.flatMap(row => {
      if (typeof row?.name!=="string" || !row.name.trim() || !Object.hasOwn(WINDOW_TONES,row.tint)
        || !row.appearance || !/^(factory|theme|#[0-9a-f]{6})$/i.test(row.appearance.body)) return [];
      return [{name:row.name.slice(0,32), tint:row.tint, appearance:normalizeHeroAppearance(row.appearance,vehicle)}];
    });
  } catch { return []; }
}

function description(look:HeroAppearance) {
  const parts = Object.keys(look.ae86_parts ?? {}).length;
  const kit = parts ? parts+" AE86 parts" : look.coast_base && look.coast_base!=="brz"
    ? look.coast_base.toUpperCase()+" · "+look.coast_kit : look.wheels ? "Custom wheels" : look.rimStyle;
  return [look.finish, kit==="factory" ? "" : kit].filter(Boolean).join(" · ");
}

// Named snapshots stay on this device. Only Apply submits a vehicle loadout.
export function SavedBuilds({profile,vehicle,current,skins,disabled,preview,glass,pendingTint,onTint}:Props) {
  const slot = useSocialStore(selectCharacterSlot);
  const key = "avensky.builds.1."+JSON.stringify([profile,profile ? slot : null,vehicle]);
  const [builds,setBuilds] = useState(()=>readBuilds(key,vehicle));
  const [name,setName] = useState("");
  const [remove,setRemove] = useState<string|null>(null);
  const [notice,setNotice] = useState("");
  const clean = name.trim();
  const duplicate = builds.some(b=>b.name.toLowerCase()===clean.toLowerCase());
  const look = normalizeHeroAppearance(current,vehicle);
  const tint = pendingTint ?? glass;
  const hasKit = availableSlots(vehicle).length>0 || fitsHood(vehicle) || vehicle==="ae86" || vehicle==="brz";
  function write(next:Build[],message:string) {
    try {localStorage.setItem(key,JSON.stringify(next));}
    catch {setNotice("Storage unavailable. Your presets were unchanged.");return;}
    setBuilds(next);
    setNotice(message);
    setRemove(null);
    setName("");
  }
  return <section className="saved-builds" aria-label="Saved presets">
    <div className="panel-color-title">Saved presets <small>{profile?"This device":"Preview only"}</small></div>
    <div className="build-entry" data-controller-row>
      <input type="text" maxLength={32} aria-label="Preset name" placeholder="Name this build"
        value={name} onChange={e=>{setName(e.target.value);setNotice("");}}/>
      <button type="button" data-save-preset disabled={disabled||!clean||duplicate} onClick={()=>
        write([{name:clean,appearance:look,tint},...builds],clean+" saved on this device.")}>Save preset</button>
    </div>
    {(duplicate||notice) && <p role="status">{duplicate?"That name is in use. Choose another.":notice}</p>}
    {builds.map(build=>{
      const {appearance:style} = build;
      const locked = style.skin!=="factory" && !skins.some(s=>s.id===style.skin);
      const missing = (ae86Donors(style.ae86_parts) && !ae86Installed) ||
        (style.coast_base!=="brz" && !coastInstalled);
      const active = build.tint===tint && JSON.stringify(style)===JSON.stringify(look);
      return <div className="build-entry" key={build.name} data-controller-row>
        <button type="button" aria-pressed={active} disabled={disabled||locked||!!missing}
          data-load-preset={build.name} onClick={()=>{
            onTint(build.tint);
            preview(style);
            setNotice(""); setRemove(null);
            useVehicleStudioStore.getState().focusDetail(null,true);
          }}>
          <i aria-hidden="true" style={{background:style.body.startsWith("#")?style.body:"#9da8b5"}}/>
          <span>{build.name}<small>{locked?"Unlock skin first":missing?"Kit unavailable":description(style)}</small></span>
        </button>
        {hasKit && remove!==build.name && <button type="button" data-preset-parts={build.name}
          aria-label={"Use parts only from "+build.name} disabled={disabled||!!missing}
          onClick={()=>{
            const {ae86_parts,coast_base,coast_kit,roofStyle} = style;
            preview({...normalizeBodyKit(style,vehicle),...normalizeHood(style,vehicle),ae86_parts,coast_base,coast_kit,roofStyle});
            setNotice("Body parts only · "+build.name);
            setRemove(null);
            useVehicleStudioStore.getState().focusDetail(null,true);
          }}>Parts only</button>}
        {remove===build.name ? <>
          <button type="button" onClick={()=>setRemove(null)}>Keep</button>
          <button type="button" onClick={()=>write(builds.filter(b=>b!==build),"Preset removed.")}>Delete</button>
        </> : <button type="button" aria-label={"Remove "+build.name} onClick={()=>setRemove(build.name)}>×</button>}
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
    {skins.map(skin=>{
      const owned = skin.id==="factory" || progression.owned.includes(skin.id);
      const approval = JSON.stringify([profile,view?.profile.active_character_id,skin.id,skin.cost,progression.credits]);
      const confirming = !owned && confirm===approval;
      const canRedeem = Number.isFinite(skin.cost) && skin.cost>=0 && progression.credits>=skin.cost;
      return <div key={skin.id} className="build-entry" data-controller-row>
        <button type="button" data-skin={skin.id} disabled={disabled||(!owned && !canRedeem)}
          aria-pressed={current.skin===skin.id} onClick={()=>{
            if (owned) {
              setConfirm(null);
              preview({skin:skin.id,body:skin.id==="factory"?"factory":skin.color});
            } else if (confirming) void redeem(skin.id);
            else setConfirm(approval);
          }}>
          <i aria-hidden="true" style={{background:skin.color}}/>
          <span>{skin.name}<small>{owned?"Unlocked":!Number.isFinite(skin.cost)?"Locked":(confirming?"Confirm unlock · ":"Rare · Unlock · ")+skin.cost+" credits"}</small></span>
        </button>
        {confirming && <button type="button" onClick={()=>setConfirm(null)}>Cancel</button>}
      </div>;
    })}
    {notice && <p role="status">{notice}</p>}
  </section>;
}
