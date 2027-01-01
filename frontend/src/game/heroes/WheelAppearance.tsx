import { useState } from "react";
import { GameButton } from "../../components/GameButton";
import { supportsGarageRims } from "../../vehicles/cosmetics/garageRims";
import { RIM_STYLES } from "../../vehicles/cosmetics/garageStyles";
import type { HeroAppearance } from "../../vehicles/cosmetics/heroLoadouts";
import { PaintSwatches, Tick } from "./VehiclePanelPaint";
import { RimIcon, WheelArt } from "./WheelStudioPanel";
import { useVehicleStudioStore } from "./vehicleStudioStore";
import {
  FINISHES, RIMS, TIRES, TREADS, WALLS, canFitWheels, editWheels, initialWheels,
  tireWidthLimit, wheelWidthRange, wheelModePatch, type Target, type Wheel,
} from "./wheelStudio";
import "./vehicleStylePanels.css";

type Props = {
  vehicle: string;
  section: "rims" | "tires";
  current: HeroAppearance;
  preview: (patch: Partial<HeroAppearance>) => void;
  canSave: boolean;
};

const colors = [
  ["Graphite", "#21232b"], ["Silver", "#bdc7d4"], ["Pearl", "#fff6e9"], ["Gold", "#efb748"],
  ["Bronze", "#ae6739"], ["Crimson", "#cc1636"], ["Pink", "#ff388c"], ["Cyan", "#19ceec"],
].map(([label, color]) => ({label, color}));
const fields = {rim:RIMS, tire:TIRES, tread:TREADS, wall:WALLS};
const labels = {rim:"Rim design", tire:"Tire profile", tread:"Tread", wall:"Sidewall"};
const axles = {both:"Both axles", front:"Front", rear:"Rear"};
const channels = {face:"Face", lip:"Lip", hardware:"Hardware"};

function StandardRims({current, preview, canSave}: Props) {
  const color = current.rimColor ?? "factory";
  const sample = color === "factory" ? "#bdc7d4" : color;
  const style = current.rimStyle ?? "factory";
  const change = (patch: Partial<HeroAppearance>) => preview({...patch, wheels:null});
  return <div role="group" aria-label="Rims">
    {current.wheels && <p>Choosing a standard rim or color replaces the custom wheels and tires on both axles.</p>}
    <div className="sample-grid wheel-grid" role="group" aria-label="Rim design" data-controller-row data-controller-columns="auto">
      {RIM_STYLES.map(({id, name}) => {
        const active = !current.wheels && style === id;
        return <GameButton variant="custom" className="look-sample" key={id} data-rim-style={id}
          aria-pressed={active} disabled={!canSave} pressFeedback onPress={()=>change({rimStyle:id})}>
          <RimIcon id={id} color={sample}/><span>{name}</span>{active && <Tick/>}
        </GameButton>;
      })}
    </div>
    <div className="look-caption"><strong>Rim color</strong>
      <output>{color === "factory" ? "Factory" : colors.find(c=>c.color===color)?.label ?? color}</output>
    </div>
    <PaintSwatches name="Rims" presets={colors} value={color} sample={sample} applied={current.wheels ? "" : color}
      disabled={!canSave} onChange={rimColor=>change({rimColor})}/>
    <div className="look-actions" data-controller-row>
      <GameButton variant="custom" disabled={!canSave || color==="factory"}
        onPress={()=>change({rimColor:"factory"})}>Reset rim color</GameButton>
      <GameButton variant="custom" disabled={!canSave || (!current.wheels && style==="factory" && color==="factory")}
        onPress={()=>change({rimStyle:"factory", rimColor:"factory"})}>Reset rims</GameButton>
    </div>
  </div>;
}

// Only the editing controls are local. Both pages read and patch the same appearance
// draft, so Apply, Discard and switching cars all use the regular garage save path.
export function WheelAppearance(props: Props) {
  const {vehicle, section, current, preview, canSave} = props;
  const [target, setTarget] = useState<Target>("both");
  const [channel, setChannel] = useState<keyof typeof channels>("face");
  const rims = section === "rims";
  const standard = rims && supportsGarageRims(vehicle);
  if (!canFitWheels(vehicle)) return standard ? <StandardRims {...props}/> : null;

  const {rimStyle, rimColor} = current;
  const setup = current.wheels ?? editWheels(initialWheels(vehicle), "both", {
    ...(rimColor?.startsWith("#") ? {face:rimColor} : {}),
    ...(rimStyle==="wire" || rimStyle==="mesh" || rimStyle==="turbine" ? {rim:rimStyle} : {}),
  });
  const custom = !!current.wheels;
  const wheel = target==="rear" ? setup.rear : setup.front;
  const mixed = (key: keyof Wheel) => target==="both" && setup.front[key]!==setup.rear[key];
  const edit = (change: Partial<Wheel>) => preview({wheels:editWheels(setup, target, change)});
  const width = rims ? "rimWidth" : "tireWidth";
  const [min, max] = wheelWidthRange(vehicle);
  const limit = rims ? max : tireWidthLimit(vehicle, target);
  const widthLabel = rims ? "Rim width" : "Tire width";

  const gallery = (field: keyof typeof fields) => <div key={field}>
    <div className="look-caption"><strong>{labels[field]}</strong>{mixed(field) && <span>Mixed</span>}</div>
    <div className="sample-grid wheel-grid" role="group" aria-label={labels[field]} data-controller-row data-controller-columns="auto">
      {Object.entries(fields[field]).map(([id, title]) => {
        const active = !!current.wheels && !mixed(field) && wheel[field]===id;
        return <GameButton key={id} className="look-sample" variant="custom" pressFeedback
          data-wheel-part={field} data-wheel-option={id} aria-pressed={active} disabled={!canSave}
          onPress={()=>edit({[field]:id})}>
          <WheelArt wheel={{...wheel, [field]:id}} detail={field}/>
          <span>{title.replace(/^(Study|Concept) (· )?/, "")}</span>{active && <Tick/>}
        </GameButton>;
      })}
    </div>
  </div>;

  return <>
    {standard && <div className="look-palette" role="group" aria-label="Wheel type" data-controller-row>
      <GameButton variant="custom" aria-pressed={!custom} disabled={!canSave} onPress={()=>preview(wheelModePatch(vehicle, false, current))}>Standard rims</GameButton>
      <GameButton variant="custom" aria-pressed={custom} disabled={!canSave} onPress={()=>preview(wheelModePatch(vehicle, true, current))}>Custom wheels</GameButton>
    </div>}
    {standard && !custom ? <StandardRims {...props}/> : <>
      <div className="look-palette" role="group" aria-label="Axle" data-controller-row>
        {(Object.keys(axles) as Target[]).map(id=><GameButton variant="custom" key={id}
          data-wheel-axle={id} aria-pressed={target===id} onPress={()=>{
            setTarget(id);
            useVehicleStudioStore.getState().focusDetail(id==="rear" ? "backWheel" : "wheel", true);
          }}>{axles[id]}</GameButton>)}
      </div>
      <p>{!current.wheels && "The first edit fits a custom wheel set on both axles. "}Visual fit only. Grip stays the same.</p>
      <label data-controller-row>{widthLabel}
        <select aria-label={widthLabel} disabled={!canSave} value={mixed(width) ? "" : wheel[width]}
          onChange={event=>edit({[width]:Number(event.target.value)})}>
          {mixed(width) && <option value="" disabled>Mixed</option>}
          {Array.from({length:1+(limit-min)/5},(_,i)=>min+5*i).map(v=><option key={v} value={v}>{v}%</option>)}
        </select>
      </label>
      {rims ? <>
        {gallery("rim")}
        <div className="look-caption"><strong>Rim finish</strong>{mixed("finish") && <span>Mixed</span>}</div>
        <div className="look-palette wheel-finish" role="group" aria-label="Rim finish" data-controller-row data-controller-columns="auto">
          {Object.entries(FINISHES).map(([id,title])=><GameButton key={id} variant="custom" disabled={!canSave}
            aria-pressed={!mixed("finish") && wheel.finish===id}
            onPress={()=>edit({finish:id as Wheel["finish"]})}>{title}</GameButton>)}
        </div>
        <div className="look-caption"><strong>Rim color</strong><span>{mixed(channel) ? "Mixed" : wheel[channel]}</span></div>
        <div className="look-palette" role="group" aria-label="Rim surface" data-controller-row>
          {(Object.keys(channels) as (keyof typeof channels)[]).map(id=><GameButton key={id} variant="custom"
            aria-pressed={channel===id} onPress={()=>setChannel(id)}>{channels[id]}</GameButton>)}
        </div>
        <PaintSwatches name={channels[channel]} presets={colors} value={mixed(channel) ? "" : wheel[channel]}
          sample={wheel[channel]} applied={mixed(channel) ? "" : wheel[channel]} disabled={!canSave}
          onChange={color=>edit({[channel]:color})}/>
      </> : <>{gallery("tire")}{gallery("tread")}{gallery("wall")}</>}
      {current.wheels && <GameButton className="look-link" variant="custom" data-controller-row disabled={!canSave}
        onPress={()=>preview({wheels:null})}>Remove custom wheels</GameButton>}
    </>}
  </>;
}
