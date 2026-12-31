import { memo, useMemo } from "react";
import { GameButton } from "../../components/GameButton";
import { MenuIcon } from "../../components/menus/MenuIcon";
import type { GarageStation } from "../preview/garageStations";
import type { CharacterChoice } from "./characterCatalog";
import { CHARACTER_PERSONALITIES, type CharacterPersonality } from "./characterPersonality";
import { COCKPIT_TAKES, cockpitTakesForWheel } from "./cockpitEmotes";
import { EMOTE_GROUPS, findGaragePreviewEmote, garagePreviewCollection, type EmoteGroup } from "./garageEmotes";
import { availableFinderEmotes, matchesEmote } from "./emoteFinder";
import { GARAGE_LEAN_ID, GARAGE_LEAN_NAME } from "./garageLean";
import { MAKEUP_EMOTES, MIRROR_MAKEUP_EMOTES } from "./mirrorCheck";
import { MotionThumbnail } from "./MotionThumbnail";

export type PreviewEmoteGroup = EmoteGroup | CharacterPersonality | "Best" | "All" | "Personality" | "Favorites" | "Gestures";
export type PreviewEmote = { id: string; name: string };

export const CharacterEmoteList = memo(function CharacterEmoteList({
  choice, group, search, station, insideCar, disabled, mirrorAvailable, leanAvailable, selectedId, favorites = [],
  onSearch, onSelect, onFavorite,
}: {
  choice: CharacterChoice;
  group?: PreviewEmoteGroup;
  search: string;
  station: GarageStation | null;
  insideCar: boolean;
  disabled: boolean;
  mirrorAvailable: boolean;
  leanAvailable: boolean;
  selectedId?: string;
  favorites?: string[];
  onSearch: (search: string) => void;
  onSelect: (emote: PreviewEmote) => void;
  onFavorite?: (id: string) => void;
}) {
  const bag = Boolean(choice.prop);
  const road = station?.kind === "wheel";
  const query = search.trim().toLowerCase();
  const finder = !insideCar && (group === "Gestures" || group === "All");
  const useCatalog = finder && (group === "All" || Boolean(query));
  const personality = CHARACTER_PERSONALITIES.find(item =>
    item.id === (group === "Personality" ? choice.appearance?.personality ?? "friendly" : group));
  const label = insideCar ? (road ? "Driving emotes" : "Station emotes") : `${personality?.label ?? group} emotes`;
  const picked = useMemo<readonly PreviewEmote[]>(() => {
    if (useCatalog) return availableFinderEmotes(bag);
    if (insideCar) {
      if (!road) return COCKPIT_TAKES.filter(take => take.id === "086").map(take => ({ ...take, name: "Check surroundings" }));
      return cockpitTakesForWheel(Boolean(station.steeringParts), Boolean(station.drivingSet));
    }
    if (personality) return personality.emotes.flatMap(id => findGaragePreviewEmote(id, bag) ?? []);
    if (group === "Favorites") return favorites.flatMap(id => findGaragePreviewEmote(id, bag) ?? []);
    if (group === "Gestures") return garagePreviewCollection("Best", bag);
    if (group === "Best" || EMOTE_GROUPS.includes(group as EmoteGroup)) return garagePreviewCollection(group as EmoteGroup | "Best", bag);
    return [];
  }, [insideCar, group, bag, road, station, personality, favorites, useCatalog]);
  const terms = query.match(/[\p{L}\p{N}]+/gu) ?? [];
  const favoritable = new Set(picked.map(item => item.id));
  const showGarageActions = !insideCar && (group === "Garage" || useCatalog);
  const visible = [
    ...(showGarageActions && mirrorAvailable ? MIRROR_MAKEUP_EMOTES : []),
    ...(showGarageActions && leanAvailable ? [{ id: GARAGE_LEAN_ID, name: GARAGE_LEAN_NAME }] : []),
    ...picked,
    ...(showGarageActions ? MAKEUP_EMOTES : []),
  ].filter(item => `${item.id} ${item.name}`.toLowerCase().includes(query) ||
    (finder && terms.length > 0 && matchesEmote(item, terms)));

  return <>
    {insideCar && <h2>{label}</h2>}
    <div className="character-emote-results">
      <label className="character-emote-search" data-controller-row>Search emotes<input type="search" className="menu-control" value={search}
        placeholder={finder ? "Action, object, name or ID…" : "Name or number…"} onChange={event => onSearch(event.target.value)} /></label>
      <small>{visible.length} emotes</small>
      <div className="character-emotes motion-tile-grid" aria-label={label} data-controller-row data-controller-columns="auto">
        {visible.map(item => <div key={item.id} className="character-emote-row motion-tile">
          <GameButton variant="custom" pressFeedback className="menu-control motion-card" data-emote-id={item.id}
            disabled={disabled} aria-label={item.name} aria-pressed={selectedId === item.id} onPress={() => onSelect(item)}>
            <MotionThumbnail id={item.id} />
            <span className="emote-name">{item.name}</span>
          </GameButton>
          {onFavorite && !insideCar && favoritable.has(item.id) && <button type="button" className="menu-control character-emote-favorite"
            aria-label={`${favorites.includes(item.id) ? "Remove favorite" : "Favorite"} ${item.name}`} aria-pressed={favorites.includes(item.id)}
            onClick={() => onFavorite(item.id)}><MenuIcon name="heart" /></button>}
        </div>)}
      </div>
      {!visible.length && <p role="status">{finder && query === "bag" && !bag ? "Equip the bag to preview its motions."
        : group === "Favorites" && !query ? "Favorite a gesture to add it here." : "No emotes match this filter."}</p>}
    </div>
  </>;
});
