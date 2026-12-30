import { GARAGE_WRAPS, garageWrap } from "../../vehicles/cosmetics/garageStyles";
import "./vehicleStylePanels.css";

// Keep the cover stable while previewing designs. New collections can use
// their first print until a representative image has been chosen.
const featured = new Set(["midnight-vow", "overboost", "jaguar-alado"]);
const collections = [...new Set(GARAGE_WRAPS.map(wrap => wrap.collection))].map(name => {
  const designs = GARAGE_WRAPS.filter(wrap => wrap.collection === name);
  const cover = designs.find(wrap => featured.has(wrap.id)) ?? designs[0];
  return { name, designs, cover: cover.thumbnail };
});

export function WrapCover({name}: {name: string}) {
  const src = collections.find(group => group.name === name)?.cover;
  return src ? <img className="look-art collection-cover" src={src} alt="" draggable={false}/> : null;
}

export function WrapCollections({selected, onCollection}: {
  selected?: string;
  onCollection: (name: string) => void;
}) {
  const current = garageWrap(selected)?.collection;
  return <div role="group" aria-label="Wrap collections" className="look-grid vehicle-wrap-collections"
    data-controller-row data-controller-columns="1">
    {collections.map(({name, designs, cover}) =>
      <button type="button" key={name} data-collection={name} className="look-tile"
        aria-label={name} aria-current={current === name || undefined} onClick={() => onCollection(name)}>
        <img className="look-art" src={cover} alt="" draggable={false}/>
        <span>{name}</span>
        <small>{designs.length} {designs.length === 1 ? "design" : "designs"}</small>
      </button>)}
  </div>;
}

export function WrapGrid({collection, selected, disabled, onSelect}: {
  collection: string;
  selected?: string;
  disabled: boolean;
  onSelect: (id: string) => void;
}) {
  const designs = collections.find(group => group.name === collection)?.designs;
  return <div role="group" aria-label="Wrap designs" className="vehicle-wrap-grid"
    data-controller-row data-controller-columns="auto">
    {designs?.map(wrap => (
      <button type="button" key={wrap.id} data-wrap={wrap.id} disabled={disabled}
        aria-pressed={selected === wrap.id} onClick={() => onSelect(wrap.id)}>
        <img src={wrap.thumbnail} alt="" loading="lazy" decoding="async" draggable={false}/>
        <span>{wrap.name}</span>
      </button>
    ))}
  </div>;
}
