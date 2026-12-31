import { PrintShape } from "./VehiclePanelPaint";
import { WrapCollections, WrapGrid } from "./WrapGallery";
import { useState } from "react";
import { garageWrap } from "../../vehicles/cosmetics/garageStyles";
import type { HeroAppearance } from "../../vehicles/cosmetics/heroLoadouts";

type StyleProps = {
  appearance: HeroAppearance;
  disabled: boolean;
  edit: (patch: Partial<HeroAppearance>) => void;
  previousWrap?: string;
  collection: string | null;
  onCollection: (name: string) => void;
};

export function WrapDesigns({appearance, edit, disabled, previousWrap, collection, onCollection}: StyleProps) {
  const current = garageWrap(appearance.wrap);
  // Keep the shortcut in place for this inspection, even after trying a different design.
  const [previous] = useState(() => garageWrap(previousWrap));
  return (
    <div className="vehicle-style-panel">
      {collection
        ? <WrapGrid collection={collection} selected={current?.id} disabled={disabled} onSelect={wrap => edit({wrap})}/>
        : <WrapCollections selected={current?.id} onCollection={onCollection}/>}
      {!collection && previous && <button type="button" className="vehicle-wrap-recall" disabled={disabled} data-controller-row
        aria-pressed={current?.id === previous.id} onClick={() => {
          onCollection(previous.collection);
          edit({wrap:previous.id});
        }}>
        <img src={previous.thumbnail} alt="" loading="lazy" />
        <span>Use last wrap</span>
        <strong>{previous.name}</strong>
      </button>}
      {current && <button type="button" className="vehicle-wrap-remove" data-controller-row disabled={disabled}
        onClick={() => edit({wrap:"factory"})}>Remove wrap</button>}
      {current && <PrintShape title="Side artwork" value={appearance.wrapCrop} disabled={disabled}
        change={wrapCrop=>edit({wrapCrop})}/>}
    </div>
  );
}
