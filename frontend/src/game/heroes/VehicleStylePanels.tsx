import { PrintShape } from "./VehiclePanelPaint";
import { useState } from "react";
import { CollapsibleMenuPanel } from "../../components/menus/CollapsibleMenuPanel";
import { ColorSwatchButton } from "../../components/menus/ColorSwatch";
import { supportsGarageRims } from "../../vehicles/cosmetics/garageRims";
import { GARAGE_WRAPS, RIM_STYLES, supportsGarageWraps } from "../../vehicles/cosmetics/garageStyles";
import type { HeroAppearance } from "../../vehicles/cosmetics/heroLoadouts";
import "./vehicleStylePanels.css";

type StyleProps = {
  appearance: HeroAppearance;
  disabled: boolean;
  edit: (patch: Partial<HeroAppearance>) => void;
  previousWrap?: string;
};

const collections = [...new Set(GARAGE_WRAPS.map(wrap => wrap.collection))];
const rimColors = [
  ["Graphite", "#21232b"], ["Silver", "#bdc7d4"], ["Pearl", "#fff6e9"], ["Gold", "#efb748"],
  ["Bronze", "#ae6739"], ["Crimson", "#cc1636"], ["Pink", "#ff388c"], ["Cyan", "#19ceec"],
] as const;

function Wraps({appearance, edit, disabled, previousWrap}: StyleProps) {
  const current = GARAGE_WRAPS.find(wrap => wrap.id === appearance.wrap);
  // Keep the shortcut in place for this inspection, even after trying a different design.
  const [previous] = useState(() => GARAGE_WRAPS.find(wrap => wrap.id === previousWrap));
  const [collection, setCollection] = useState<string>(current?.collection ?? previous?.collection ?? collections[0] ?? "");
  const designs = GARAGE_WRAPS.filter(wrap => wrap.collection === collection);
  return (
    <CollapsibleMenuPanel title="Wraps" className="vehicle-studio-card vehicle-paint-group vehicle-style-panel" defaultCollapsed
      summary={current?.name ?? `${GARAGE_WRAPS.length} designs`}>
      {previous && <button type="button" className="vehicle-wrap-recall" disabled={disabled} data-controller-row
        aria-pressed={current?.id === previous.id} onClick={() => {
          setCollection(previous.collection);
          edit({wrap:previous.id});
        }}>
        <img src={previous.thumbnail} alt="" loading="lazy" />
        <span>Use last wrap</span>
        <strong>{previous.name}</strong>
      </button>}
      <div className="vehicle-wrap-toolbar">
        <label data-controller-row>Collection
          <select aria-label="Wrap collection" value={collection} onChange={event => setCollection(event.target.value)}>
            {collections.map(name => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
        <button type="button" data-controller-row disabled={disabled || !current}
          onClick={() => edit({wrap:"factory"})}>Remove wrap</button>
      </div>
      {current && <PrintShape title="Side artwork" value={appearance.wrapCrop} disabled={disabled}
        change={wrapCrop=>edit({wrapCrop})}/>}
      <div role="group" aria-label="Wrap designs" className="vehicle-wrap-grid" data-controller-row data-controller-columns="auto">
        {designs.map(wrap => (
          <button type="button" key={wrap.id} data-wrap={wrap.id} disabled={disabled}
            aria-pressed={current?.id === wrap.id} onClick={() => edit({wrap:wrap.id})}>
            <img src={wrap.thumbnail} alt="" loading="lazy" decoding="async" />
            <span>{wrap.name}</span>
          </button>
        ))}
      </div>
    </CollapsibleMenuPanel>
  );
}

function RimIcon({id, color}: {id:string; color:string}) {
  const count = id === "wire" ? 24 : id === "mesh" ? 12 : id === "eight" ? 8 :
    id === "turbine" ? 10 : id === "bead" ? 6 : 5;
  const crossed = id === "wire" || id === "mesh";
  // Keep the spokes visible on the tile even with a near-black finish.
  const [red, green, blue] = [1, 3, 5].map(offset => parseInt(color.slice(offset, offset + 2), 16));
  const backdrop = red * .299 + green * .587 + blue * .114 < 100 ? "#b6bfcc" : "#141720";
  return (
    <svg viewBox="-24 -24 48 48" aria-hidden="true" fill="none" stroke={color}>
      <circle r="22" fill={backdrop} stroke="#777f8b" />
      <circle r="18" strokeWidth={id === "bead" ? 4 : 2} />
      {Array.from({length:count}, (_, n) =>
        <g key={n} transform={`rotate(${n*360/count})`}>
          {id === "bead" && <circle cy="-18" r="1" fill={backdrop} stroke="none" />}
          {crossed ? <path d="M0 -4L-9 -15M0 -4L9 -15" strokeWidth={id === "wire" ? .65 : 1.3} /> :
            <path d={id === "turbine" ? "M0 -4Q8 -7 5 -17" : "M0 -4V-17"}
              strokeWidth={id === "factory" ? 6 : id === "five" ? 3.5 : 2.5} />}
        </g>)}
      <circle r="4" strokeWidth="2" />
    </svg>
  );
}

function Rims({appearance, edit, disabled}: StyleProps) {
  if (appearance.wheels) return <p>Remove the equipped set in Wheels &amp; tires to edit the original rims.</p>;
  const style = appearance.rimStyle ?? "factory";
  const color = appearance.rimColor ?? "factory";
  const sample = color === "factory" ? "#bdc7d4" : color;
  const selected = RIM_STYLES.find(item => item.id === style);
  const colorName = color === "factory" ? "Factory" : rimColors.find(([, hex]) => hex === color)?.[0] ?? color;
  return (
    <CollapsibleMenuPanel title="Rims" className="vehicle-studio-card vehicle-paint-group vehicle-style-panel" defaultCollapsed
      summary={selected?.name}>
      <div className="vehicle-rim-grid" role="group" aria-label="Rim design" data-controller-row data-controller-columns="auto">
        {RIM_STYLES.map(rim => (
          <button type="button" key={rim.id} data-rim-style={rim.id} disabled={disabled} aria-pressed={style === rim.id}
            onClick={() => edit({rimStyle:rim.id})}>
            <RimIcon id={rim.id} color={sample} />
            <span>{rim.name}</span>
          </button>
        ))}
      </div>
      <h3>Rim color <output>{colorName}</output></h3>
      <div className="vehicle-studio-swatches" role="group" aria-label="Rim color" data-controller-row data-controller-columns="4">
        {rimColors.map(([name, hex]) => <ColorSwatchButton key={name} className="vehicle-studio-swatch"
          label={`Rims: ${name}`} color={hex} pressed={color === hex} disabled={disabled} onClick={() => edit({rimColor:hex})} />)}
      </div>
      <label data-controller-row>Custom rim color
        <input type="color" value={sample} disabled={disabled} onChange={event => edit({rimColor:event.target.value})} />
      </label>
      <div className="vehicle-rim-reset" data-controller-row>
        <button type="button" disabled={disabled || color === "factory"} onClick={() => edit({rimColor:"factory"})}>Reset rim color</button>
        <button type="button" disabled={disabled || (style === "factory" && color === "factory")}
          onClick={() => edit({rimStyle:"factory",rimColor:"factory"})}>Reset rims</button>
      </div>
    </CollapsibleMenuPanel>
  );
}

export function VehicleStylePanels({model, ...props}: StyleProps & {model:string}) {
  return <>
    {supportsGarageWraps(model) && <Wraps {...props} />}
    {supportsGarageRims(model) && <Rims {...props} />}
  </>;
}
