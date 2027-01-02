import { VehicleLayers, VehiclePicture } from "./VehicleLayers";
import { GameButton } from "../../components/GameButton";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import type { HeroAppearance } from "../../vehicles/cosmetics/heroLoadouts";
import {fleetRevision, subscribeFleetFiles} from "./normalizedFleet";
import { useEffectEvent, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ACCESS_LABELS, type VehicleEntry } from "../alpha/vehicleDirectory";
import type { BuildOffer } from "./garageBuilds";
import { coastInstalled } from "../../vehicles/coastInstalled";
import { buildLabel, fleetFamilyId, fleetFamilyLabel } from "../../vehicles/fleetFamilies";
import { ae86Installed } from "../../vehicles/ae86Installed";
import { entries as allEntries, initialCatalogPosition, workshopBuilds, WORKSHOP_TABS } from "./workshopCatalog";
import { activeFilters, favoriteVehicleId, lawClass, workshopResults, type WorkshopCategory, type CatalogPosition } from "./workshopGroups";
import "./vehicleFilters.css";

// Measure the pane including its pager so showing page arrows cannot feed back
// into the row count. Keep the selected index stable through rotation.
function usePageRows(layerOpen?: boolean) {
  const strip = useRef<HTMLDivElement>(null);
  const [rows, setRows] = useState(3);
  useLayoutEffect(() => {
    const pane = strip.current;
    if (!pane || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      const height = entry.contentRect.height;
      if (height) setRows(Math.max(1, Math.min(3, Math.floor((height - 48) / 90))));
    });
    observer.observe(pane);
    return () => observer.disconnect();
  }, [layerOpen]);
  return {strip, rows};
}

export function VehicleBrowser({ catalog, offers=[], category, selected, main, looks, disabled, position, onPosition, catalogFirst, onSwap, onChoose, onInspect, onPreview, onPageChange }: {
  offers?: readonly BuildOffer[];
  looks?: Readonly<Record<string,HeroAppearance>>;
  catalog?: typeof allEntries;
  category: WorkshopCategory;
  onPageChange: (visible: VehicleEntry[]) => void;
  onPreview: (item: VehicleEntry) => void;
  selected?: string | null;
  main?: string | null;
  disabled: boolean;
  catalogFirst: boolean;
  onSwap: () => void;
  position: CatalogPosition;
  onPosition: (next: CatalogPosition) => void;
  onChoose: (item: VehicleEntry) => void;
  onInspect: (item: VehicleEntry) => void;
}) {
  useSyncExternalStore(subscribeFleetFiles, fleetRevision, fleetRevision);
  const entries = catalog ?? allEntries;
  const favorites = usePreferencesStore(s => s.favoriteVehicles);
  const { anchor, favoritesOnly = false, layerOpen } = position;
  const results = useMemo(() => workshopResults(entries, category, position, selected, favorites).results,
    [entries, category, position, selected, favorites]);
  const filters = activeFilters(position);
  const title = category === "all" ? "Vehicles" : WORKSHOP_TABS.find(tab => tab.id === category)?.label;
  const {strip, rows} = usePageRows(layerOpen);
  const pageSize = rows * 2;
  const pages = Math.ceil(results.length / pageSize);
  // Removing the final favorite on a page should reveal the previous page.
  const page = Math.min(Math.floor(anchor / pageSize), Math.max(0, pages - 1));
  const start = page * pageSize;
  const visible = results.slice(start, start + pageSize);
  const available = visible.map(item => offers.filter(o=>fleetFamilyId(o.base)===fleetFamilyId(item.id)).length);
  const counts = visible.map((item,index) => workshopBuilds(item.id, entries).length + available[index]);
  const cardTitle = (item: VehicleEntry, index: number) =>
    counts[index] > 1 && !filters.length
      ? fleetFamilyLabel(item.id) ?? item.name : item.name;
  const grid = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<"refine" | "results" | null>(null);
  const pageIds = JSON.stringify(visible.map(item => item.id));
  const syncPage = useEffectEvent(() => onPageChange(visible));
  useLayoutEffect(() => {
    if (!layerOpen) syncPage();
  }, [pageIds, selected, entries, layerOpen]);

  useLayoutEffect(() => {
    const element = grid.current;
    if (!element) return;
    element.scrollTop = 0;
    const current = element.querySelector<HTMLElement>('[aria-pressed="true"]');
    current?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    if (returnFocus.current) {
      const first = element.querySelector<HTMLElement>('[data-grid-item]:enabled,[data-filter-clear]');
      const target = returnFocus.current === "refine" ? toggle.current : current ?? first ?? toggle.current;
      target?.focus({ preventScroll:true });
      returnFocus.current = null;
    }
  }, [pageIds, layerOpen, pageSize, favoritesOnly]);

  const commit = (next: CatalogPosition) => {
    const filtered = workshopResults(entries, category, next, selected, favorites).results;
    returnFocus.current = "results";
    onPosition({ ...next, layerOpen:false, anchor:Math.max(0, filtered.findIndex(item => item.id === selected)) });
  };
  const clear = () => commit({ ...initialCatalogPosition(selected, category, entries), favoritesOnly });
  const filterFavorites = () => commit({ ...position, favoritesOnly:!favoritesOnly });
  const move = (delta: number) => {
    returnFocus.current = "results";
    onPosition({ ...position, anchor:((page + pages + delta) % pages) * pageSize });
  };

  return <aside className="hero-roster vehicle-browser" aria-label="Vehicle catalog" data-vehicle-zone="catalog">
    {layerOpen ? <VehicleLayers entries={entries} category={category} position={position} favorites={favorites}
      catalogFirst={catalogFirst} onSwap={onSwap} localPreview={!catalog && category === "all"} commit={commit} clear={clear}
      close={() => {
        returnFocus.current = "refine";
        onPosition({ ...position, layerOpen:false });
      }}/> : <>
      <div data-controller-row className="catalog-trigger" data-vehicle-zone="tools">
        <div className="catalog-summary" role="status" aria-live="polite">
          <strong>{favoritesOnly ? "Favorites" : title} <b>{results.length}</b></strong>
          {filters.length > 0 && <span>{filters.join(" · ")}</span>}
        </div>
        <GameButton variant="custom" className="vehicle-favorites-filter" aria-label="Show favorite vehicles"
          aria-pressed={favoritesOnly} title={favoritesOnly ? "Show all vehicles" : "Show favorite vehicles"}
          pressFeedback onPress={filterFavorites}>
          <svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"
            fill={favoritesOnly ? "currentColor" : "none"}>
            <path d="M12 2l3.1 6.3 7 1-5.1 5 1.2 7-6.2-3.4-6.2 3.4 1.2-7-5.1-5 7-1z"/>
          </svg>
        </GameButton>
        <GameButton variant="custom" ref={toggle} data-open-filters aria-label="Refine vehicles" title="Refine vehicles"
          pressFeedback onPress={() => onPosition({ ...position, layerOpen:true })}>
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M3 7h5m4 0h9M3 17h9m4 0h5"/><circle cx="10" cy="7" r="2"/><circle cx="14" cy="17" r="2"/>
          </svg><span>Refine</span>
        </GameButton>
      </div>
      <div ref={strip} className="vehicle-strip" data-pages={pages>1}>
        <div ref={grid} className="hero-roster-grid" data-controller-grid data-controller-row data-controller-columns={2}
          role="group" aria-label="Vehicle results" style={{gridTemplateRows:"repeat(" + rows + ", minmax(0, 1fr))"}}>
          {visible.map((item, index) => <button key={item.id} type="button" className="hero-portrait-card vehicle-choice"
            data-hero={item.hero?.id} data-access={item.access} data-fleet-craft={item.access === "trial" ? item.id : undefined}
            data-fleet-reference={item.access === "preview" ? item.id : undefined} data-grid-item data-role={item.hero?.role}
            data-favorite={favorites.includes(favoriteVehicleId(item)) || undefined}
            aria-label={[cardTitle(item, index), buildLabel(item.id), item.type, ACCESS_LABELS[item.access], item.hero?.role.toUpperCase(), main === item.id && "Main vehicle",
              favorites.includes(favoriteVehicleId(item)) && "Favorite"].filter(Boolean).join(", ")}
            aria-pressed={item.id === selected} disabled={disabled}
            onMouseDown={event => event.preventDefault()}
            onFocus={event => {
              event.currentTarget.scrollIntoView?.({ block:"nearest", inline:"nearest" });
              if (!returnFocus.current && item.id !== selected) {
                onPosition({ ...position, anchor:start + index });
                onPreview(item);
              }
            }}
            onClick={event => {
              // A tap owns selection. Focus that same card for a subsequent D-pad
              // move, without dispatching a second preview through onFocus.
              returnFocus.current = "results";
              event.currentTarget.focus({ preventScroll:true });
              returnFocus.current = null;
              onPosition({ ...position, anchor:start + index });
              if (item.id === selected) onInspect(item);
              else onChoose(item);
            }}>
            <VehiclePicture item={item} appearance={item.hero && looks?.[item.hero.vehicle]}/>
            <span className="vehicle-choice-name">{cardTitle(item, index)}</span>
            <span className="vehicle-choice-caption" aria-hidden="true">
              <span>{category === "law" && lawClass(item) === "Patrol" && item.group !== "Patrol"
                ? "Patrol kit" : coastInstalled && item.id === "brz" ? "FR-S · GT86" : ae86Installed && item.id === "ae86" ? "Body kits" : available[index] ? "+" + available[index] + " included" : counts[index] > 1 ? counts[index] + " builds" : item.craft && item.name.toLowerCase().includes(item.type.toLowerCase())
                ? item.group + " · " + Math.round(item.craft.dimensions[2] * 3.28084) + " ft"
                : item.type}</span>
              <span className="vehicle-access" data-main={main === item.id}>
                {main === item.id ? "✓ Main" : item.access === "garage" ? "Garage" : item.access === "trial" ? "Trial" : "Preview"}
              </span>
            </span>
          </button>)}
          {!visible.length && <div className="vehicle-empty">
            <strong>{favoritesOnly ? favorites.length ? "No matching favorites" : "Choose Favorite on a vehicle to save it here." : "No matching vehicles"}</strong>
            {(filters.length > 0 || favoritesOnly) && <GameButton variant="custom" data-filter-clear onPress={filters.length ? clear : filterFavorites}>
              {filters.length ? "Clear filters" : "Leave favorites"}
            </GameButton>}
          </div>}
        </div>
        {pages > 1 && <div className="vehicle-pagination" data-controller-row>
          <button type="button" className="strip-arrow" aria-label="Previous vehicles" onClick={() => move(-1)}>‹</button>
          <span className="vehicle-page-count" aria-live="polite">{page+1} / {pages}</span>
          <button type="button" className="strip-arrow" aria-label="Next vehicles" onClick={() => move(1)}>›</button>
        </div>}
      </div>
    </>}
  </aside>;
}
