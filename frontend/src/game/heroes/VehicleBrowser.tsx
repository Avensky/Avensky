import { useLayoutEffect, useRef, useState } from "react";
import { HEROES } from "../../store/alpha/alphaStore";
import { HeroPortrait } from "../alpha/HeroPortrait";
import { HERO_CONCEPT_TAB, vehicleHeaderTabs } from "../alpha/heroRoleFilters";
import { filterVehicles, vehicleDirectory, VEHICLE_FILTERS, type VehicleEntry, type VehicleFilter } from "../alpha/vehicleDirectory";
import { availableFleet } from "../social/stagingFleet";
import { stagingTestVehicles } from "../../vehicles/stagingTestVehicles";
import { FleetPortrait } from "./FleetProfile";

// Installed trials come first. Reference models belong only in the garage,
// never in the world's list of vehicles eligible for spawning.
const installed = availableFleet();
const trialIds = new Set(installed.map(vehicle => vehicle.id));
export const hasFleetTrial = (id: string) => trialIds.has(id);
const entries = vehicleDirectory(HEROES, [
  ...installed,
  ...stagingTestVehicles.filter(vehicle => !hasFleetTrial(vehicle.id)),
]);
const filters = VEHICLE_FILTERS.filter(filter => filter === "all" || entries.some(item => item.category === filter));
export const WORKSHOP_TABS = [...vehicleHeaderTabs(filters), HERO_CONCEPT_TAB];
export const vehicleEntry = (id?: string | null) => entries.find(item => item.id === id);

const PAGE_SIZE = 6;
export function initialCatalogPosition(selected?: string | null) {
  return { query: "", page: Math.floor(Math.max(0, entries.findIndex(item => item.id === selected)) / PAGE_SIZE) };
}

export function VehicleBrowser({ category, selected, main, disabled, position, catalogFirst, onSwap, onChoose, onInspect }: {
  category: VehicleFilter;
  selected?: string | null;
  main?: string | null;
  disabled: boolean;
  catalogFirst: boolean;
  onSwap: () => void;
  position: React.RefObject<{ query: string; page: number }>;
  onChoose: (item: VehicleEntry) => void;
  onInspect: (item: VehicleEntry) => void;
}) {
  // Keep keystrokes local to the list. Restore its page on return from Customize.
  const [{ query, page }, setPosition] = useState(() => position.current);
  const results = filterVehicles(entries, category, query);
  const pages = Math.ceil(results.length / PAGE_SIZE);
  const start = page * PAGE_SIZE;
  const visible = results.slice(start, start + PAGE_SIZE);
  const grid = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);

  useLayoutEffect(() => {
    const element = grid.current;
    if (!element) return;
    element.scrollTop = 0;
    element.querySelector<HTMLElement>('[aria-pressed="true"]')?.scrollIntoView?.({ block: "nearest" });
  }, [page, query]);

  const move = (query: string, page = 0) => {
    position.current = { query, page };
    setPosition(position.current);
  };
  const clear = () => { move(""); field.current?.focus(); };
  return <aside className="hero-roster vehicle-browser" aria-label="Vehicle catalog">
    <div className="vehicle-search" data-controller-row>
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <circle cx="10" cy="10" r="6.5"/><path d="M15 15l6 6"/>
      </svg>
      <input ref={field} type="search" value={query} aria-label="Search vehicles" placeholder="Search name, make or type"
        autoComplete="off" spellCheck={false} enterKeyHint="search" maxLength={80}
        onChange={event => move(event.currentTarget.value)}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Escape") {
            event.preventDefault();
            if (query) clear();
            else field.current?.blur();
          } else if (event.key === "Enter" || event.key === "ArrowDown" || event.key === "Tab" && !event.shiftKey) {
            event.preventDefault();
            if (event.key === "Enter" && visible[0] && !disabled) onChoose(visible[0]);
            grid.current?.querySelector<HTMLElement>("button:not(:disabled)")?.focus();
          }
        }} />
      {query && <button type="button" aria-label="Clear search" onClick={clear}>×</button>}
      <button type="button" className="vehicle-swap" aria-label="Swap vehicle and catalog" title="Swap vehicle and catalog"
        aria-pressed={catalogFirst} onClick={onSwap}>
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 8h17l-4-4M21 16H4l4 4"/>
        </svg>
      </button>
    </div>
    <div ref={grid} className="hero-roster-grid" data-controller-grid data-controller-row data-controller-columns="2"
      role="group" aria-label="Vehicle results">
      {visible.map(item => <button key={item.id} type="button" className="hero-portrait-card menu-panel-frame vehicle-choice"
        data-hero={item.hero?.id} data-fleet-craft={item.craft && hasFleetTrial(item.id) ? item.id : undefined}
        data-fleet-reference={item.craft && !hasFleetTrial(item.id) ? item.id : undefined} data-grid-item data-role={item.hero?.role}
        aria-label={[item.name, item.type, item.craft ? hasFleetTrial(item.id) ? "Fleet trial" : "Preview only" : item.hero.role.toUpperCase(), main === item.id && "Main vehicle"].filter(Boolean).join(", ")}
        aria-pressed={item.id === selected} disabled={disabled}
        onFocus={event => event.currentTarget.scrollIntoView?.({ block: "nearest" })}
        onClick={() => item.id === selected ? onInspect(item) : onChoose(item)}>
        {item.craft ? <FleetPortrait craft={item.craft}/> : <HeroPortrait hero={item.id} cacheOnly showStyleStatus={false}/>}
        <span className="vehicle-choice-name">{item.name}</span>
        {item.craft && !hasFleetTrial(item.id) && <span className="vehicle-choice-main" aria-hidden="true">Preview</span>}
        {main === item.id && <span className="vehicle-choice-main" aria-hidden="true">✓ Main</span>}
      </button>)}
      {!visible.length && <div className="vehicle-empty"><strong>No matching vehicles</strong>
        <button type="button" onClick={clear}>Clear search</button>
      </div>}
    </div>
    <div className="vehicle-pages" data-controller-row>
      {pages > 1 && <button type="button" aria-label="Previous vehicles" onClick={() => move(query, (page + pages - 1) % pages)}>‹</button>}
      <span role="status" aria-live="polite">{results.length ? <>{start + 1}–{start + visible.length} of {results.length}</> : "0 results"}</span>
      {pages > 1 && <button type="button" aria-label="Next vehicles" onClick={() => move(query, (page + 1) % pages)}>›</button>}
    </div>
  </aside>;
}
