import { VEHICLE_PAINT_PRESETS } from "../../game/heroes/vehiclePaintPresets";
import { usePatrolChoice } from "./usePatrolChoice";
import { FamilyPaintChoices, type PaintBuild } from "./FamilyPaintChoices";
import { useState, type ReactNode } from "react";
import { GameButton } from "../../components/GameButton";
import { useWrxRallyChoice } from "./useWrxRally";
import { factoryRally, fullRally, rallyParts, WRX_STI } from "./wrxRallyChoice";
import {useWindowTint} from "./useWindowTint";
import {WINDOW_TONES,type WindowTone} from "../../game/preview/windowTones";
import { finishes, type TrialStyle } from "./trialFinish";
import { StreetActions, StreetControls } from "./StreetControls";
import { factoryStreet, streetPickup } from "./streetParts";
import { useStreetEditor } from "./useStreetParts";
import { factory, useChoice } from "./useTrialPaint";

const rallyLabels = {
  lamps: "Light pods", flaps: "Mud flaps", wheels: "Wheels", spoiler: "Spoiler", livery: "Avensky livery",
};

function RallyControls() {
  const { choice, change, key } = useWrxRallyChoice(WRX_STI);
  const [open, setOpen] = useState(false);
  if (!key) return null;
  const fitted = rallyParts.filter(part => choice[part]).length;
  return <details className="work-print" name="trial-finish" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary data-layer-back={open || undefined} style={{ minHeight: 44 }}>Rally</summary>
    <div role="group" aria-label="Avensky Rally" data-controller-row data-controller-columns="2"
      style={{ gridTemplateColumns: "repeat(2, minmax(0, 1fr))", fontSize: 12, touchAction: "pan-y" }}>
      <small style={{ gridColumn: "1 / -1" }}>Avensky Rally · This device</small>
      <GameButton variant="menu" style={{ minHeight: 44 }} aria-pressed={fitted === rallyParts.length}
        onPress={() => change(fullRally)}>Full kit</GameButton>
      <GameButton variant="menu" style={{ minHeight: 44 }} aria-pressed={fitted === 0}
        onPress={() => change(factoryRally)}>Factory</GameButton>
      {rallyParts.map(part => <GameButton key={part} variant="menu" aria-pressed={choice[part]} data-rally-part={part}
        style={{ minHeight: 44, gridColumn: part === "livery" ? "1 / -1" : undefined }}
        onPress={() => change({ ...choice, [part]: !choice[part] })}>
        {rallyLabels[part]}{choice[part] && <span aria-hidden="true"> ✓</span>}
      </GameButton>)}
    </div>
  </details>;
}

export function TrialPaint({id,builds,familyBuilds}:{id:string; builds?:readonly PaintBuild[]; familyBuilds?:ReactNode}) {
  const patrol=usePatrolChoice(id);
  const editor=useStreetEditor(id);
  const [paintOpen,setPaintOpen]=useState(!streetPickup(id));
  const {choice,change:savePaint,key,street}=useChoice(id,true);
  const a80 = id === "stage-supra-1998";
  const tint = choice.color || (a80 ? "#ea510e" : "#286fdd");
  const {tone:savedTone,save:saveTone}=useWindowTint(id);
  const tone=street?.tone ?? savedTone;
  const look=street ?? {parts:factoryStreet.parts,paint:choice,tone};
  const change=(paint:TrialStyle)=>editor ? editor.preview({...look,paint}) : savePaint(paint);
  const save=(tone:WindowTone)=>editor ? editor.preview({...look,tone}) : saveTone(tone);
  const bodyKits = (familyBuilds || (patrol.kit && patrol.key)) ? <details key={patrol.key || id} className="work-print" name="trial-finish">
    <summary style={{minHeight:44}}>Body kits</summary>
    <div className="look-menu">
      {familyBuilds}
      {patrol.kit && patrol.key && <div role="group" aria-label="Patrol equipment" data-controller-row data-controller-columns="2"
        style={{display:"grid",gap:6,gridTemplateColumns:"repeat(2, minmax(0, 1fr))",touchAction:"pan-y"}}>
        <small style={{gridColumn:"1 / -1"}}>Patrol equipment · Saved on this device</small>
        <GameButton variant="menu" style={{minHeight:44}} aria-pressed={!patrol.fitted}
          onPress={()=>patrol.change(false)}>{familyBuilds ? "Civilian" : "Factory"}</GameButton>
        <GameButton variant="menu" style={{minHeight:44}} aria-pressed={patrol.fitted}
          onPress={()=>patrol.change(true)}>{patrol.kit.label}</GameButton>
      </div>}
    </div>
  </details> : null;
  if (!key || (streetPickup(id) && !editor)) return bodyKits;
  return <>
  {bodyKits}
  {editor && <StreetControls id={id} editor={editor} look={look}/>}
  {id === WRX_STI && <RallyControls key={key}/>}
  <details className="work-print" open={paintOpen} onToggle={e=>setPaintOpen(e.currentTarget.open)} name="trial-finish">
    <summary>Body paint</summary>
    <div data-controller-row>
      {a80 && <div className="look-menu" role="group" aria-label="1998 paint schemes" data-controller-row data-controller-columns="2">
        <GameButton variant="menu" aria-pressed={!choice.color} onPress={()=>change(factory)}>Emberline</GameButton>
        <GameButton variant="menu" aria-pressed={choice.color==="#c41b24"}
          onPress={()=>change({color:"#c41b24",finish:"Gloss"})}>Archive red</GameButton>
      </div>}
      <div className="vehicle-swatches" role="group" aria-label="Paint colors" data-controller-row data-controller-columns="4">
        {VEHICLE_PAINT_PRESETS.filter(({color})=>["#f1f3f4","#131820","#454b57","#b5c6d5","#be1732","#087e88","#1456d9","#19a8ff"].includes(color)).map(({color,label})=>
          <GameButton variant="custom" key={color} aria-label={label} aria-pressed={choice.color===color}
            onPress={()=>change({...choice,color})}><span style={{backgroundColor:color}}/></GameButton>)}
      </div>
      <label>Custom color
        <input aria-label="Body tint" type="color" value={tint}
          onChange={e=>change({...choice,color:e.target.value})}/>
      </label>
      <label>Window tint
        <select aria-label="Window tint" value={tone} onChange={e=>save(e.target.value as WindowTone)}>
          {Object.entries(WINDOW_TONES).map(([value,t])=><option key={value} value={value}>{t.label}</option>)}
        </select>
      </label>
      <label>Paint finish
      <select aria-label="Paint finish" value={choice.color?choice.finish:""}
        onChange={e=>change({color:tint,finish:e.target.value as TrialStyle["finish"]})}>
        <option disabled value="">Factory</option>
        {Object.keys(finishes).map(name=><option key={name}>{name}</option>)}
      </select></label>
      {!editor && <small>Saved on this device</small>}
      {builds && <FamilyPaintChoices vehicle={id} builds={builds} apply={change}/>}
      <button type="button" className="menu-control" disabled={!choice.color} onClick={()=>change(factory)}>Restore factory</button>
    </div>
  </details>
  {editor && <StreetActions editor={editor}/>}
  </>;
}
