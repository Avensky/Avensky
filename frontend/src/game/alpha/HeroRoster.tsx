import {MenuTabButton} from "../../components/menus/MenuTabButton";
import { HEROES } from "../../store/alpha/alphaStore";
import { VEHICLE_CLASSES, type VehicleFilter } from "./vehicleDirectory";
import { ControlGlyph } from "../../components/controller";
import { useMenuInputDevice } from "../../components/controller/useMenuInputDevice";
import { HeroPortrait } from "./HeroPortrait";
import { careerFilters, heroMatchesFilter } from "./heroRoleFilters";

export function HeroRoster({
  selected,
  main,
  filter,
  busy,
  onChoose,
  unavailable = {},
  onFilter,
  allowBoats = false,
  showFilters = true,
}: {
  selected: string | null;
  main?: string | null;
  filter: VehicleFilter;
  busy: boolean;
  onChoose: (hero: string) => void;
  unavailable?: Record<string, string>;
  onFilter: (filter: VehicleFilter) => void;
  allowBoats?: boolean;
  showFilters?: boolean;
}) {
  const inputDevice = useMenuInputDevice();
  const visibleHeroes = HEROES.filter((hero) => heroMatchesFilter(hero, filter, allowBoats));
  return (
    <aside className="hero-roster" data-input-device={inputDevice} aria-label="Vehicle selection">
      {showFilters&&<HeroRoleTabs filter={filter} onFilter={onFilter} allowBoats={allowBoats}/>}
      <div
        className="hero-roster-grid"
        data-controller-grid
        data-controller-row
        data-controller-columns="3"
        role="group"
        aria-label={
          filter === "all" ? "All vehicles" : `${filter.toUpperCase()} vehicles`
        }
      >
        {visibleHeroes.length === 0 && <span className="hero-roster-empty" role="status">NO VEHICLES IN THIS CLASS</span>}
        {visibleHeroes.map(
          (hero) => (
            <button
              key={hero.id}
              type="button"
              className="hero-portrait-card menu-panel-frame"
              data-hero={hero.id}
              data-role={hero.role}
              data-grid-item
              aria-label={`${hero.name} · ${hero.role.toUpperCase()}${unavailable[hero.id] ? ` · ${unavailable[hero.id]}` : ""}`}
              title={unavailable[hero.id] ?? `${hero.name} · ${hero.role.toUpperCase()}`}
              aria-pressed={selected === hero.id}
              disabled={busy || Boolean(unavailable[hero.id])}
              data-unavailable={Boolean(unavailable[hero.id])}
              onFocus={(event) => event.currentTarget.scrollIntoView?.({ block: "nearest", inline: "nearest" })}
              onClick={() => onChoose(hero.id)}
            >
              <HeroPortrait hero={hero.id} cacheOnly />
              {unavailable[hero.id] && <span className="hero-role-full">ROLE FULL</span>}
              {main===hero.id&&<span className="hero-main-portrait-badge"><ControlGlyph controller="X" keyboard="X"/> MAIN</span>}
            </button>
          ),
        )}
      </div>
    </aside>
  );
}

/** One contiguous class rail above the shared translucent selector row. */
export function HeroRoleTabs({
  filter,
  onFilter,
  allowBoats = false,
}: {
  filter: VehicleFilter;
  onFilter: (filter: VehicleFilter) => void;
  allowBoats?: boolean;
}) {
  return (
    <nav
      className="hero-role-tabs"
      role="tablist"
      aria-label="Vehicle class"
      data-controller-row
      data-controller-tab-only
    >
      {careerFilters(allowBoats).map((role) => (
        <MenuTabButton
          key={role}
          data-role-filter
          selected={filter === role}
          tabIndex={filter === role ? 0 : -1}
          onFocus={(event) => {
            event.currentTarget.scrollIntoView?.({ block: "nearest", inline: "nearest" });
            onFilter(role);
          }}
          onClick={(event) => {
            event.currentTarget.focus({ preventScroll: true });
            onFilter(role);
          }}
        >
          {VEHICLE_CLASSES[role].toUpperCase()}
        </MenuTabButton>
      ))}
    </nav>
  );
}
