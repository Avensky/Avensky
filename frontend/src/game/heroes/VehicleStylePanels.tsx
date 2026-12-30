import { PrintShape } from "./VehiclePanelPaint";
import { useState } from "react";
import { CollapsibleMenuPanel } from "../../components/menus/CollapsibleMenuPanel";
import { GARAGE_WRAPS, supportsGarageWraps } from "../../vehicles/cosmetics/garageStyles";
import type { HeroAppearance } from "../../vehicles/cosmetics/heroLoadouts";
import "./vehicleStylePanels.css";

type StyleProps = {
  appearance: HeroAppearance;
  disabled: boolean;
  edit: (patch: Partial<HeroAppearance>) => void;
  previousWrap?: string;
};

const collections = [...new Set(GARAGE_WRAPS.map(wrap => wrap.collection))];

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

export function VehicleStylePanels({model, ...props}: StyleProps & {model:string}) {
  return supportsGarageWraps(model) ? <Wraps {...props} /> : null;
}
