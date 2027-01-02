import { useMemo, useState } from "react";
import { MenuTabButton } from "../../components/menus/MenuTabButton";
import { SecondaryTabRow } from "../../components/menus/SecondaryTabRow";
import { MenuLoadingStatus } from "../../components/menus/MenuLoadingStatus";
import { ensureRadioPreviews, fullCollections, playRadioStation, radioStations, tuneRadioStation, useRadioStore } from "../../store/radio/radioStore";
import { isFullCollection, trackCategory } from "../../store/radio/lineup";
import { REVIEW_ID, isPreview, previewNumber } from "../../store/radio/review";

import { useCabinTime } from "../../store/telemetry/cabinClock";
import { scheduleAt } from "../../store/radio/schedule";

function StationSchedule({ id }: { id: string | null }) {
  useCabinTime();
  if (!id || id === REVIEW_ID) return null;
  const block = scheduleAt(new Date().getHours(), id);
  return <div className="catalog-schedule">
    <strong>On air · {block.name}</strong>
    <span>{String(block.nextHour).padStart(2, "0")}:00 · {block.next}</span>
  </div>;
}

const normalize = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const pageSize = 24;

type View = "Full tracks" | "Stations" | "Previews";

function catalogRows(view: View, stationId: string) {
  const groups = view === "Full tracks" ? fullCollections : radioStations;
  // Each recording already has exactly one program outside Discovery.
  return groups.filter(s => stationId ? s.id === stationId : s.id !== REVIEW_ID)
    .flatMap(station => station.tracks.filter(track => view !== "Previews" || isPreview(track)).map(track => {
      const number = previewNumber(track.id);
      const category = trackCategory(track);
      const search = normalize([track.title, track.artist, station.name, station.label, category, number ?? ""].join(" "));
      return { track, station, category, search, number };
    }));
}

export function RadioCatalog() {
  const [view, setView] = useState<View>("Full tracks");
  const [stationId, setStationId] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const tuned = useRadioStore(s => s.stationId);
  const current = useRadioStore(s => s.credits?.id);
  const status = useRadioStore(s => s.previews);
  const full = view === "Full tracks";
  const groups = full ? fullCollections : radioStations;
  const waiting = !full && status !== "off" && status !== "ready";
  const options = useMemo(() => waiting ? [] : groups.map(s => ({
    id: s.id, label: full ? s.label : s.name,
    count: view === "Previews" ? s.tracks.filter(isPreview).length : s.tracks.length,
  })), [waiting, groups, full, view]);
  const rows = useMemo(() => waiting ? [] : catalogRows(view, stationId), [view, stationId, waiting]);
  const matches = useMemo(() => {
    if (!query.trim()) return rows;
    const terms = normalize(query.trim()).split(/\s+/);
    return rows.filter(row => terms.every(term => row.search.includes(term)));
  }, [query, rows]);
  const start = page * pageSize;
  const end = Math.min(start + pageSize, matches.length);
  function choose(next: View) {
    if (next === view) return;
    if (next !== "Full tracks" && status !== "off") void ensureRadioPreviews();
    if (full || next === "Full tracks") setStationId("");
    setView(next);
    setQuery("");
    setPage(0);
  }
  return <section className="radio-catalog" aria-label="Radio catalog">
    <SecondaryTabRow navigation="arrows" aria-label="Radio library">
      {(["Full tracks", "Stations", "Previews"] as const).map(name =>
        name === "Previews" && status === "off" ? null :
        <MenuTabButton key={name} selected={view === name} onClick={() => choose(name)}>{name}</MenuTabButton>)}
    </SecondaryTabRow>
    {waiting ? status === "failed"
      ? <button type="button" className="menu-control" onClick={() => void ensureRadioPreviews()}>Retry preview catalog</button>
      : <MenuLoadingStatus>Loading radio catalog…</MenuLoadingStatus>
    : <>
      <div className="catalog-stations">
        <select aria-label={full ? "Browse by collection" : "Browse by station"} value={stationId} onChange={event => {
          setStationId(event.target.value); setPage(0); setQuery("");
        }}>
          <option value="">{full ? "All collections" : "All stations"}</option>
          {options.map(s => <option key={s.id} value={s.id}>{s.label} · {s.count}</option>)}
        </select>
        {view !== "Previews" && <button className="menu-control" type="button" disabled={!stationId}
          onClick={() => void playRadioStation(stationId)}>{full ? "Play collection" : "Tune in"}</button>}
      </div>
      {view === "Stations" && <StationSchedule id={stationId || (isFullCollection(tuned) ? null : tuned)} />}
      <input type="search" aria-label="Search radio catalog" placeholder={full ? "Song, artist or genre" : "Song, artist, genre or preview number"}
        value={query} onChange={event => { setQuery(event.target.value); setPage(0); }} />
      <div className="catalog-pager">
        <button className="menu-control" type="button" disabled={!page} onClick={() => setPage(page - 1)}>Previous</button>
        <span role="status">{matches.length ? `${start + 1}–${end} of ${matches.length}` : "No matches"}</span>
        <button className="menu-control" type="button" disabled={end >= matches.length} onClick={() => setPage(page + 1)}>Next</button>
      </div>
      <div className="catalog-rows" key={JSON.stringify([view, stationId, query, page])}>
        {matches.slice(start, end).map(({ track, station, category, number }) =>
          <button className="menu-control" type="button" key={track.id} aria-current={current === track.id}
            onClick={() => void tuneRadioStation(station.id, track.id)}>
            <span>{track.title}</span><small>{track.artist} · {category}{!full && station.label !== category ? " · " + station.label : ""}</small>
            <b>{number ? `Preview #${number}` : "Full"}</b>
          </button>)}
      </div>
    </>}
  </section>;
}
