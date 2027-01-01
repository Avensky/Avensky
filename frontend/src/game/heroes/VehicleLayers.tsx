import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { GameButton } from "../../components/GameButton";
import type { HeroAppearance } from "../../vehicles/cosmetics/heroLoadouts";
import { HeroPortrait } from "../alpha/HeroPortrait";
import type { VehicleEntry } from "../alpha/vehicleDirectory";
import { FamilyPortrait, FleetPortrait } from "./FleetProfile";
import { allowFleetFiles, openFleetFiles } from "./normalizedFleet";
import { vehicleFacets, type VehicleFacet } from "./vehicleMenuFlow";
import { initialCatalogPosition } from "./workshopCatalog";
import { activeFilters, focusGroup, workshopResults, type CatalogPosition, type WorkshopCategory } from "./workshopGroups";

type Picture = { item: VehicleEntry; appearance?: HeroAppearance; family?: boolean };
export function VehiclePortrait({item, appearance, family}: Picture) {
  if (item.craft) return family ? <FamilyPortrait craft={item.craft}/> : <FleetPortrait craft={item.craft}/>;
  return <HeroPortrait hero={item.id} appearance={family ? null : appearance} cacheOnly showStyleStatus={false}/>;
}

export function VehiclePicture(props: Picture) {
  return <span className="vehicle-choice-art" aria-hidden="true"><VehiclePortrait {...props}/></span>;
}

export function VehicleLayers({ entries, category, position, favorites, catalogFirst, onSwap, localPreview, commit, clear, close }: {
  entries: VehicleEntry[];
  category: WorkshopCategory;
  position: CatalogPosition;
  favorites: readonly string[];
  catalogFirst: boolean;
  onSwap: () => void;
  localPreview: boolean;
  commit: (next: CatalogPosition) => void;
  clear: () => void;
  close: () => void;
}) {
  const [facet, setFacet] = useState<VehicleFacet | null>(null);
  const [query, setQuery] = useState(position.query);
  const [fileState, setFileState] = useState("");
  const panel = useRef<HTMLElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const restore = useRef<VehicleFacet | null>(null);
  const draft = useMemo(() => ({ ...position, query }), [position, query]);
  const { count, modes } = useMemo(() => {
    const browse = (current: CatalogPosition) => workshopResults(entries, category, current, null, favorites);
    const base = browse(draft);
    const pictured = new Set<string>();
    const modes = vehicleFacets(category).map(mode => {
      const current = mode === "Access" ? draft : focusGroup(draft, mode);
      const options = mode === "Access" ? base.accessModes : (current === draft ? base : browse(current)).groups;
      const choices = options.filter(option => option.value && option.count);
      const value = mode === "Access" ? current.access : current.group;
      const active = options.find(option => value && option.value === value);
      return { mode, current, choices, value, active };
    }).filter(({choices, value}) => choices.length > 1 || value);
    const tiles = modes.map(tile => {
      const item = tile.active?.example ?? tile.choices.find(c => !pictured.has(c.example.id))?.example
        ?? tile.choices[0]?.example;
      if (item) pictured.add(item.id);
      return { ...tile, item };
    });
    return { count:base.results.length, modes:tiles };
  }, [category, draft, entries, favorites]);
  const layer = modes.find(item => item.mode === facet);
  const choose = (value: string) => {
    if (layer) commit({ ...layer.current, [layer.mode === "Access" ? "access" : "group"]:value });
  };
  const back = () => {
    if (!layer) { close(); return; }
    restore.current = layer.mode;
    setFacet(null);
  };

  // Never steal focus for a text field on touch. B returns to the same picture.
  useLayoutEffect(() => {
    const root = panel.current;
    if (!root) return;
    const target = restore.current ? '[data-filter-mode="' + restore.current + '"]' : '[data-layer-option][aria-pressed=true]';
    restore.current = null;
    const focus = root.querySelector<HTMLElement>(target)
      ?? root.querySelector<HTMLElement>("[data-layer-option], [data-filter-mode]")
      ?? root.querySelector<HTMLElement>("[data-layer-back]");
    focus?.focus({preventScroll:true});
  }, [facet]);
  const apply = () => commit(draft);
  return <section ref={panel} className="vehicle-refine" aria-label="Refine vehicles">
    <div className="refine-heading" data-controller-row>
      <GameButton variant="custom" data-layer-back aria-label={layer ? "Back to Refine" : "Back to vehicles"}
        pressFeedback onPress={back}>
        <span aria-hidden="true">‹</span> {layer?.mode ?? "Refine"}
      </GameButton>
      {(layer ? !!layer.value : activeFilters(draft).length > 0 || !!position.query) &&
        <GameButton variant="custom" data-filter-clear aria-label={layer ? "Clear " + layer.mode : "Clear filters"}
          pressFeedback onPress={layer ? () => choose("") : clear}>Clear</GameButton>}
    </div>
    <div key={facet ?? "refine"} className="refine-scroll"
      onFocus={event => event.target.scrollIntoView?.({ block:"nearest", inline:"nearest" })}>
      {!layer && <div className="refine-search" data-controller-row>
        <input ref={field} type="search" value={query} aria-label="Search vehicles" placeholder="Search vehicles"
          autoComplete="off" spellCheck={false} enterKeyHint="search" maxLength={80}
          onChange={event => setQuery(event.currentTarget.value)}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === "Escape") {
              event.preventDefault();
              back();
            } else if (event.key === "Enter") {
              event.preventDefault();
              apply();
            } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              panel.current?.querySelector<HTMLElement>(event.key === "ArrowUp" ? "[data-layer-back]" :
                "[data-filter-mode], [data-filter-results]")?.focus({preventScroll:true});
            }
          }}/>
        {query && <GameButton variant="custom" aria-label="Clear search"
          onPress={() => { setQuery(""); field.current?.focus(); }}>×</GameButton>}
      </div>}
      <div className="refine-grid" data-controller-row data-controller-columns="2"
        role="group" aria-label={layer?.mode ?? "Filter options"}>
        {layer ? layer.choices.map(({ value, label, count, example }) =>
          <GameButton variant="custom" key={value} pressFeedback data-layer-option={value}
            aria-pressed={layer.value === value} onPress={() => choose(value)}>
            <VehiclePicture item={example} family/>
            <span>{label} <b>{count}</b></span>
          </GameButton>
        ) : modes.map(({ mode, item, active, value }) => {
          return <GameButton variant="custom" key={mode} data-filter-mode={mode} pressFeedback
            onPress={() => setFacet(mode)}>
            {item && <VehiclePicture item={item} family/>}
            <span>{mode}</span>
            {value && <small>{active?.label ?? value}</small>}
          </GameButton>;
        })}
      </div>
    </div>
    {!layer && <div className="refine-footer" data-controller-row>
      <GameButton variant="custom" data-catalog-swap aria-label="Swap vehicle and catalog" title="Swap vehicle and catalog"
        aria-pressed={catalogFirst} onPress={onSwap}>
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 8h17l-4-4M21 16H4l4 4"/>
        </svg>
      </GameButton>
      {localPreview && allowFleetFiles && <>
        <input hidden ref={picker} type="file" accept=".glb" multiple onChange={async event => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = "";
          if (!files.length) return;
          setFileState("…");
          try {
            const count = await openFleetFiles(files);
            if (!panel.current) return;
            setFileState(String(count));
            if (count) commit({ ...initialCatalogPosition(), query:"normalized" });
          } catch { setFileState("!"); }
        }}/>
        <GameButton variant="custom" disabled={fileState === "…"} aria-label="Open private fleet GLBs for local preview"
          title="Preview matching private fleet GLBs on this device" onPress={() => picker.current?.click()}>{fileState || "+ GLB"}</GameButton>
      </>}
      <GameButton variant="custom" data-filter-results pressFeedback onPress={apply}>
        Show {count} {count === 1 ? "vehicle" : "vehicles"}
      </GameButton>
    </div>}
  </section>;
}
