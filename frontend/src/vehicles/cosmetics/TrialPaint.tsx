import { MiataSetup } from "./MiataSetup";
import { isMiata } from "../miataBase";
import { isEmsVan } from "../emergency/emergencyLenses";
import { useSocialStore } from "../../store/social/socialStore";
import { hasFleetPopups } from "../tools/popupWink";
import { GarageLampSwitches } from "../../game/preview/GarageVehicleDiagnostics";
import { EMPTY_GARAGE_TEST, useGarageDiagnostics } from "../../game/preview/garageDiagnosticsStore";
import { VEHICLE_PAINT_PRESETS } from "../../game/heroes/vehiclePaintPresets";
import { KitCard, KitGrid } from "../../game/heroes/KitCard";
import { FleetPortrait } from "../../game/heroes/FleetProfile";
import { lightbodyId, stagingTestVehicle } from "../stagingTestVehicles";
import { KitThumb, TrialPart, TrialProfile } from "./TrialKitArt";
import { usePatrolChoice } from "./usePatrolChoice";
import { FamilyPaintChoices, type PaintBuild } from "./FamilyPaintChoices";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { factoryResetLabel, resetWholeCarLabel } from "../../game/heroes/vehicleMenuFlow";
import { restoreFactoryEquipment } from "../../game/heroes/factoryReset";
import { garageCopyKey, garageCopyNumber } from "../../net/garageCopyContext";
import { GameButton } from "../../components/GameButton";
import { useWrxRallyChoice } from "./useWrxRally";
import { factoryRally, fullRally, rallyParts, WRX_STI } from "./wrxRallyChoice";
import {useWindowTint} from "./useWindowTint";
import {WINDOW_TONES,type WindowTone} from "../../game/preview/windowTones";
import { finishes, type TrialStyle } from "./trialFinish";
import { StreetActions, StreetControls } from "./StreetControls";
import { valleyId, valleyKit, transportId, transportKit } from "./pickupPatrol";
import { factoryStreet } from "./streetParts";
import { hasPickupEditor } from "./pickupEquipment";
import { useStreetEditor } from "./useStreetParts";
import { factory, useChoice } from "./useTrialPaint";

const rallyLabels = {
  lamps: "Light pods", flaps: "Mud flaps", wheels: "Wheels", spoiler: "Spoiler", livery: "Avensky livery",
};

function RallyControls({color}:{color:string}) {
  const { choice, change, key } = useWrxRallyChoice(WRX_STI);
  const [open, setOpen] = useState(false);
  if (!key) return null;
  const fitted = rallyParts.filter(part => choice[part]).length;
  const full=<TrialProfile body="sedan" fit="rally" color={color}/>;
  return <details className="work-print" name="trial-finish" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary data-layer-back={open || undefined} style={{minHeight:44}}><KitThumb>{full}</KitThumb>Rally</summary>
    <div>
      <KitGrid label="Avensky Rally">
        <KitCard label="Full kit" picture={full} aria-pressed={fitted===rallyParts.length}
          fitted={fitted===rallyParts.length} onPress={()=>change(fullRally)}/>
        <KitCard label="Factory" picture={<TrialProfile body="sedan" fit="factory" color={color}/>}
          aria-pressed={fitted===0} fitted={fitted===0} onPress={()=>change(factoryRally)}/>
        {rallyParts.map(part=><KitCard key={part} data-rally-part={part} label={rallyLabels[part]}
          picture={<TrialPart part={part} color={color}/>} fitted={choice[part]} aria-pressed={choice[part]}
          onPress={()=>change({...choice,[part]:!choice[part]})}/>)}
      </KitGrid>
    </div>
  </details>;
}

// Preview only. Closing the layer returns to the normal showroom lights.
function TrialLights({id, color}:{id:string; color:string}) {
  const test = useGarageDiagnostics(s => s.tests[id]);
  const update = useGarageDiagnostics(s => s.update);
  const reset = useGarageDiagnostics(s => s.reset);
  useEffect(() => () => reset(id), [id, reset]);
  return <details className="work-print" name="trial-finish" onToggle={event => {
    if (event.currentTarget.open) update(id, { lights: "low" });
    else reset(id);
  }}>
    <summary data-layer-back={test ? true : undefined} style={{minHeight:44}}>
      <KitThumb><TrialPart part="lamps" color={color}/></KitThumb>Lights
    </summary>
    <div className="garage-diagnostics" data-controller-row data-controller-columns="auto">
      <GarageLampSwitches vehicle={id} test={test ?? EMPTY_GARAGE_TEST} change={patch => update(id, patch)} reverse />
      {isEmsVan(id) && <div className="garage-test-row">
        <button type="button" className="menu-control" aria-pressed={test?.beacons !== false}
          onClick={() => update(id, {beacons: test?.beacons === false})}>Roof lights</button>
      </div>}
    </div>
  </details>;
}

function TrialFactoryReset({id, reset}:{id:string; reset:()=>void}) {
  const panel=useRef<HTMLDetailsElement>(null);
  const description=useId();
  const target=garageCopyKey(id,id);
  function close() {
    const el=panel.current;
    if (!el) return;
    el.open=false;
    el.querySelector("summary")?.focus({preventScroll:true});
  }
  return <details className="work-print" name="trial-finish" data-factory-reset ref={panel}>
    <summary data-controller-row style={{minHeight:44}}>{factoryResetLabel}</summary>
    <div>
      <p id={description}>Restore car #{garageCopyNumber(id)} to factory paint, glass, tires, suspension and cargo?
        You keep your items, saved presets and other cars.</p>
      <div data-controller-row>
        <button type="button" className="menu-control" data-reset-cancel onClick={close}>Cancel</button>
        <button type="button" className="menu-control" data-reset-confirm aria-describedby={description}
          onClick={()=>{
            if (panel.current?.open && target===garageCopyKey(id,id)) reset();
            close();
          }}>{resetWholeCarLabel}</button>
      </div>
    </div>
  </details>;
}

export function TrialPaint({id,builds,familyBuilds,canReset}:{id:string; builds?:readonly PaintBuild[]; familyBuilds?:ReactNode; canReset?:boolean}) {
  const patrol=usePatrolChoice(id);
  const owner = useSocialStore(s => s.view?.profile.id ?? s.profileOwner);
  const editor=useStreetEditor(id);
  const [paintOpen,setPaintOpen]=useState(!hasPickupEditor(id));
  const {choice,change:savePaint,key,street,miata}=useChoice(id,true);
  const a80 = id === "stage-supra-1998";
  const tint = choice.color || (isEmsVan(id) ? "#f3f5f7" : id==="review-s730-2016" ? "#23596a" : id===transportId ? transportKit.stock : id===valleyId ? valleyKit.stock : a80 ? "#ea510e" : id === "review-civic-ek9-spoon" ? "#087b79" : "#286fdd");
  const {tone:savedTone,save:saveTone}=useWindowTint(id);
  const tone=street?.tone ?? savedTone;
  const look=street ?? {parts:factoryStreet.parts,paint:choice,tone};
  const change=(paint:TrialStyle)=>editor ? editor.preview({...look,paint}) : savePaint(paint);
  const save=(tone:WindowTone)=>editor ? editor.preview({...look,tone}) : saveTone(tone);
  const craft=stagingTestVehicle(id);
  const body=id==="review-fortuner-sigma4" ? "suv" : "sedan";
  const bodyKits = (familyBuilds || (patrol.kit && patrol.key)) ? <details key={patrol.key || id} className="work-print" name="trial-finish">
    <summary data-controller-row style={{minHeight:44}}>{craft && <KitThumb><FleetPortrait craft={craft}/></KitThumb>}Body kits</summary>
    <div className="look-menu">
      {familyBuilds}
      {patrol.kit && patrol.key && <KitGrid label="Patrol equipment">
        <KitCard label={familyBuilds ? "Civilian" : "Factory"}
          picture={<TrialProfile body={body} fit="factory" color={choice.color || "#a2b3c1"}/>}
          fitted={!patrol.fitted} aria-pressed={!patrol.fitted} onPress={()=>patrol.change(false)}/>
        <KitCard label={patrol.kit.label} picture={<TrialProfile body={body} fit="patrol" color={choice.color || "#f3f6ee"}/>}
          fitted={patrol.fitted} aria-pressed={patrol.fitted} onPress={()=>patrol.change(true)}/>
      </KitGrid>}
    </div>
  </details> : null;
  if (!key || (hasPickupEditor(id) && !editor)) return bodyKits;
  return <>
  {bodyKits}
  {isMiata(id) && <MiataSetup key={key} id={id} color={choice.color} setup={miata}/>}
  {editor && <StreetControls id={id} editor={editor} look={look}/>}
  {id === WRX_STI && <RallyControls key={key} color={tint}/>}
  <details className="work-print" open={paintOpen} onToggle={e=>setPaintOpen(e.currentTarget.open)} name="trial-finish">
    <summary data-controller-row>Body paint</summary>
    <div>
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
      <label data-controller-row>Custom color
        <input aria-label="Body tint" type="color" value={tint}
          onChange={e=>change({...choice,color:e.target.value})}/>
      </label>
      <label data-controller-row>Window tint
        <select aria-label="Window tint" value={tone} onChange={e=>save(e.target.value as WindowTone)}>
          {Object.entries(WINDOW_TONES).map(([value,t])=><option key={value} value={value}>{t.label}</option>)}
        </select>
      </label>
      <label data-controller-row>Paint finish
      <select aria-label="Paint finish" value={choice.color?choice.finish:""}
        onChange={e=>change({color:tint,finish:e.target.value as TrialStyle["finish"]})}>
        <option disabled value="">Factory</option>
        {Object.keys(finishes).map(name=><option key={name}>{name}</option>)}
      </select></label>
      {!editor && <small>Saved on this device</small>}
      {builds && <FamilyPaintChoices vehicle={id} builds={builds} apply={change}/>}
      <button type="button" data-controller-row className="menu-control" disabled={!choice.color} onClick={()=>change(factory)}>Reset paint</button>
    </div>
  </details>
  {a80 && canReset && <TrialFactoryReset key={key} id={id} reset={()=>{
    savePaint(factory);
    restoreFactoryEquipment(id,saveTone);
  }}/>}
  {(hasFleetPopups(id) || isEmsVan(id) || id === transportId || id === valleyId || id === lightbodyId || id === WRX_STI || id === "review-wrx-sti-spec-c" ||
    id === "review-camry-xv70-hybrid" || id === "review-model-3-standard-source" || id === "review-model-3-realistic-graphics") &&
    <TrialLights key={JSON.stringify([id, owner, key])} id={id} color={tint}/>}
  {editor && <StreetActions editor={editor}/>}
  </>;
}
