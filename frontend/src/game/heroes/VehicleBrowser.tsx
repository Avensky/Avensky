import { HeroPortrait } from "../alpha/HeroPortrait";
import { useLayoutEffect, useRef } from "react";
import { ACCESS_LABELS, vehicleResults, type CatalogFilters, type VehicleEntry, type VehicleFilter } from "../alpha/vehicleDirectory";
import { entries, PAGE_SIZE } from "./workshopCatalog";
import { FleetPortrait } from "./FleetProfile";

type Position = CatalogFilters & { page: number };

function CatalogFilter({ label, value, options, onChange }: {
  label: string;
  value: string;
  options: { value: string; label: string; count: number }[];
  onChange: (value: string) => void;
}) {
  // Each select has its own controller row. Left/right changes the current value.
  return <label className="vehicle-filter" data-controller-row data-active={Boolean(value)}>
    <select aria-label={label} value={value} onChange={event => onChange(event.currentTarget.value)}>
      {options.map(option => <option key={option.value} value={option.value}>
        {option.label} ({option.count})
      </option>)}
    </select>
    <svg aria-hidden="true" viewBox="0 0 12 8"><path d="m1 1 5 5 5-5" fill="none" stroke="currentColor" strokeWidth="2"/></svg>
  </label>;
}

export function VehicleBrowser({ category, selected, main, disabled, position, onPosition, catalogFirst, onSwap, onChoose, onInspect }: {
  category: VehicleFilter;
  selected?: string | null;
  main?: string | null;
  disabled: boolean;
  catalogFirst: boolean;
  onSwap: () => void;
  position: Position;
  onPosition: (next: Position) => void;
  onChoose: (item: VehicleEntry) => void;
  onInspect: (item: VehicleEntry) => void;
}) {
  // Preserve search and pagination across inspection and customization.
  const { query, page, group, access } = position;
  const { results, groups, accessModes } = vehicleResults(entries, category, position);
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
  }, [page, query, group, access]);

  const move = (query: string, page = 0) => {
    onPosition({ ...position, query, page });
  };
  const clear = () => { move(""); field.current?.focus(); };
  return <aside className="hero-roster vehicle-browser" aria-label="Vehicle catalog">
    <div className="vehicle-search" data-controller-row>
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <circle cx="10" cy="10" r="6.5"/><path d="M15 15l6 6"/>
      </svg>
      <input ref={field} type="search" value={query} aria-label="Search vehicles" placeholder="Search vehicles"
        autoComplete="off" spellCheck={false} enterKeyHint="search" maxLength={80}
        onChange={event => move(event.currentTarget.value)}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Escape") {
            event.preventDefault();
            if (query) clear();
            else field.current?.blur();
          } else if (event.key === "Enter" || event.key === "ArrowDown") {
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
    <div className="vehicle-filters">
      <CatalogFilter label="Vehicle type" value={group} options={groups}
        onChange={group => onPosition({ ...position, group, page: 0 })}/>
      <CatalogFilter label="Vehicle access" value={access} options={accessModes}
        onChange={access => onPosition({ ...position, access, page: 0 })}/>
    </div>
    <div ref={grid} className="hero-roster-grid" data-controller-grid data-controller-row data-controller-columns="2"
      role="group" aria-label="Vehicle results">
      {visible.map(item => <button key={item.id} type="button" className="hero-portrait-card menu-panel-frame vehicle-choice"
        data-hero={item.hero?.id} data-access={item.access} data-fleet-craft={item.access === "trial" ? item.id : undefined}
        data-fleet-reference={item.access === "preview" ? item.id : undefined} data-grid-item data-role={item.hero?.role}
        aria-label={[item.name, item.type, ACCESS_LABELS[item.access], item.hero?.role.toUpperCase(), main === item.id && "Main vehicle"].filter(Boolean).join(", ")}
        aria-pressed={item.id === selected} disabled={disabled}
        onFocus={event => event.currentTarget.scrollIntoView?.({ block: "nearest" })}
        onClick={() => item.id === selected ? onInspect(item) : onChoose(item)}>
        <span className="vehicle-choice-art">
          {item.craft ? <FleetPortrait craft={item.craft}/> : <HeroPortrait hero={item.id} cacheOnly showStyleStatus={false}/>}
        </span>
        <span className="vehicle-choice-name">{item.name}</span>
        <span className="vehicle-choice-caption" aria-hidden="true">
          <span>{item.craft && item.name.toLowerCase().includes(item.type.toLowerCase())
            ? item.group + " · " + Math.round(item.craft.dimensions[2] * 3.28084) + " ft"
            : item.type}</span>
          <span className="vehicle-access" data-main={main === item.id}>
            {main === item.id ? "✓ Main" : item.access === "garage" ? "Garage" : item.access === "trial" ? "Trial" : "Preview"}
          </span>
        </span>
      </button>)}
      {!visible.length && <div className="vehicle-empty"><strong>No matching vehicles</strong>
        <button type="button" onClick={() => {
          onPosition({ query: "", group: "", access: "", page: 0 });
          field.current?.focus();
        }}>Clear filters</button>
      </div>}
    </div>
    <div className="vehicle-pages" data-controller-row>
      {pages > 1 && <button type="button" aria-label="Previous vehicles" onClick={() => move(query, (page + pages - 1) % pages)}>‹</button>}
      <span role="status" aria-live="polite">{results.length ? <>{start + 1}–{start + visible.length} of {results.length}</> : "0 results"}</span>
      {pages > 1 && <button type="button" aria-label="Next vehicles" onClick={() => move(query, (page + 1) % pages)}>›</button>}
    </div>
  </aside>;
}
