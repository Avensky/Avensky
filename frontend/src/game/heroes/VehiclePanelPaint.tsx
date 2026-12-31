import { useState, type CSSProperties } from "react";
import { GameButton } from "../../components/GameButton";
import { PRINT_CROPS } from "../../vehicles/cosmetics/printCrop";
import { GARAGE_WRAPS, garageWrap } from "../../vehicles/cosmetics/garageStyles";
import type { HeroAppearance } from "../../vehicles/cosmetics/heroLoadouts";
import { PANEL_ART, type Panel } from "../../vehicles/cosmetics/panelPaint";
import "./vehiclePanelPaint.css";

type Palette = {
  presets: readonly { label: string; color: string }[];
  disabled: boolean;
};

export function Tick() {
  return <svg className="look-tick" aria-hidden="true" width="17" height="17" viewBox="0 0 20 20">
    <circle cx="10" cy="10" r="10"/><path d="m5 10 3.5 3.5L15 6.8" fill="none" stroke="#151719" strokeWidth="2.5"/>
  </svg>;
}

// All three surfaces use the same palette. The check marks the saved color,
// while the outline follows the current draft until Apply.
export function PaintSwatches({presets, disabled, name, value, applied, sample, onChange,
  factoryLabel = "Factory", factoryChip = "OEM", factoryColor = "#97a2ae"}: Palette & {
  name: string;
  value: string;
  applied: string;
  sample: string;
  onChange: (color: string) => void;
  factoryLabel?: string;
  factoryChip?: string;
  factoryColor?: string;
}) {
  const custom = !presets.some(p => p.color === value);
  const body = name === "Paint";
  const customLabel = body ? "Custom hero body color" : "Custom " + name.toLowerCase();
  return <div className="paint-grid" role="group" aria-label={body ? "Paint presets" : name} data-controller-row data-controller-columns="auto">
    {presets.map(p => {
      const factory = p.color === "factory";
      const title = factory ? factoryLabel : p.label;
      return <GameButton variant="custom" key={p.label} aria-label={name + ": " + title} title={title}
        className="paint-chip" aria-pressed={p.color === value} disabled={disabled}
        style={{"--paint":factory ? factoryColor : p.color} as CSSProperties}
        onPress={()=>onChange(p.color)}>
        {factory && <span>{factoryChip}</span>}{p.color === applied && <Tick/>}
      </GameButton>;
    })}
    <label className="paint-chip paint-custom" data-selected={custom} title={body ? "Custom paint" : customLabel}>
      <input type="color" aria-label={customLabel} value={sample} disabled={disabled}
        onChange={e=>onChange(e.target.value)}/><span>+</span>
    </label>
  </div>;
}

const stripeStyles = ["heritage", "rally", "center", "stinger", "spear"];
const titles: Record<string, string> = {
  factory:"Solid", heritage:"Camaro 50", rally:"Twin rally", center:"Center", stinger:"Stinger",
};
const designs = PANEL_ART.map(id => {
  const wrap = GARAGE_WRAPS.find(w => w.id === id);
  return {id, title:wrap?.name ?? titles[id], thumbnail:wrap?.thumbnail};
});

const camaroDesigns = [...designs, {id:"spear", title:"Spear", thumbnail:undefined}];

function stripeColor(style: string, accent: string) {
  return accent !== "factory" ? accent : style === "heritage" ? "#ef7023" : "#20232a";
}

export function PrintShape({title, value, disabled, change}: {
  title: string; value?: string; disabled: boolean; change: (id:string) => void;
}) {
  return <div className="art-crop" role="group" aria-label={title+" shape"} data-controller-row data-controller-columns="auto">
    {Object.entries(PRINT_CROPS).map(([id,label])=>
      <GameButton key={id} variant="custom" disabled={disabled} data-crop={id}
        aria-pressed={(value??"factory")===id} onPress={()=>change(id)}>
        <i aria-hidden="true"/>{label}
      </GameButton>)}
  </div>;
}

export function VehiclePanelPaint({vehicle, panel, title, current, applied, bodyColor, presets, disabled, preview, onArtwork}: Palette & {
  vehicle: string;
  panel: Panel;
  onArtwork: () => void;
  title: string;
  current: HeroAppearance;
  applied: HeroAppearance;
  bodyColor: string;
  preview: (patch: Partial<HeroAppearance>) => void;
}) {
  const colorKey = `${panel}Color` as const;
  const accentKey = `${panel}Accent` as const;
  const cropKey = `${panel}Crop` as const;
  const artKey = `${panel}Art` as const;
  const art = current[artKey] ?? "factory";
  const color = current[colorKey] ?? "factory";
  const accent = current[accentKey] ?? "factory";
  const canTint = stripeStyles.includes(art);
  const print = garageWrap(art);
  const [editAccent, setEditAccent] = useState(false);
  const tint = canTint && editAccent;
  const channelKey = tint ? accentKey : colorKey;
  const value = current[channelKey] ?? "factory";
  const base = color === "factory" ? bodyColor : color;
  const sample = tint ? stripeColor(art, accent) : base;
  const defaultName = !tint ? "Match body" : art === "heritage" ? "Heritage orange" : "Graphite";
  const colorName = value === "factory" ? defaultName : presets.find(p=>p.color === value)?.label ?? value.toUpperCase();

  return <>
    <div className="panel-designs" role="group" aria-label={title + " design"} data-controller-row data-controller-columns="auto">
      {(vehicle === "camaro" ? camaroDesigns : designs).map(({id, title:label, thumbnail}) =>
        <GameButton variant="custom" key={id} disabled={disabled} pressFeedback data-panel-art={id}
          aria-pressed={art === id} onPress={()=>{
            if (!stripeStyles.includes(id)) setEditAccent(false);
            preview({[artKey]:id, [cropKey]:"factory"});
          }}>
          <i aria-hidden="true" style={{"--panel-base":base, "--panel-accent":stripeColor(id, accent)} as CSSProperties}>
            {thumbnail && <img alt="" src={thumbnail} loading="lazy" decoding="async" />}
          </i>
          <span>{label}</span>
        </GameButton>)}
    </div>
    <GameButton variant="custom" className="panel-gallery" data-panel-gallery data-controller-row
      aria-label={title+" artwork"} onPress={onArtwork}>
      <img src={print?.thumbnail ?? GARAGE_WRAPS[0].thumbnail} alt="" />
      <strong>{print?.name ?? "Artwork"}</strong><span aria-hidden="true">›</span>
    </GameButton>
    {print && <PrintShape title={title} value={current[cropKey]} disabled={disabled}
      change={id=>preview({[cropKey]:id})}/>}
    {canTint ? <div className="look-palette panel-channel" role="group" aria-label={title + " paint area"} data-controller-row>
      <GameButton variant="custom" data-panel-channel="color" aria-pressed={!tint} onPress={()=>setEditAccent(false)}>
        <i aria-hidden="true" style={{backgroundColor:base}}/>{title} color
      </GameButton>
      <GameButton variant="custom" data-panel-channel="accent" aria-pressed={tint} onPress={()=>setEditAccent(true)}>
        <i aria-hidden="true" style={{backgroundColor:stripeColor(art,accent)}}/>Stripe color
      </GameButton>
    </div> : <div className="panel-color-title">{title} color</div>}
    <PaintSwatches name={title + (tint ? " stripe color" : " color")} value={value} applied={applied[channelKey] ?? "factory"}
      sample={sample} presets={presets} disabled={disabled} factoryColor={tint ? stripeColor(art,"factory") : bodyColor}
      factoryLabel={defaultName} factoryChip={tint ? "Auto" : "Body"} onChange={hex=>preview({[channelKey]:hex})}/>
    <div className="look-caption" aria-live="polite"><strong>{colorName}</strong>
      {value.startsWith("#") && !colorName.startsWith("#") && <span>{value.toUpperCase()}</span>}</div>
  </>;
}
