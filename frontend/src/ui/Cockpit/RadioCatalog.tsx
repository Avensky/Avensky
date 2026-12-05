import { useMemo, useState } from "react";
import { radioStations, tuneRadioStation, useRadioStore } from "../../store/radio/radioStore";
import { REVIEW_ID } from "../../store/radio/review";

const normalize = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const pageSize = 24;

function catalogRows() {
  const seen = new Set<string>();
  return radioStations.flatMap(station => station.tracks.flatMap((track, i) => {
    // Shared broadcast beds appear only once in the catalog.
    if (seen.has(track.id)) return [];
    seen.add(track.id);
    const preview = station.id === REVIEW_ID;
    const category = preview ? track.content.split(" · ")[0] : station.label;
    const search = normalize([track.title, track.artist, preview ? "Discovery" : station.name, category, preview ? String(i + 1) : ""].join(" "));
    return [{ track, station, preview, category, search, number: i + 1 }];
  }));
}

export function RadioCatalog() {
  const rows = useMemo(() => catalogRows(), []);
  const [filter, setFilter] = useState("All");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const current = useRadioStore(s => s.credits?.id);
  const previews = rows.filter(row => row.preview).length;
  const terms = normalize(query.trim()).split(/\s+/);
  const matches = rows.filter(row => (filter === "All" || row.preview === (filter === "Previews"))
    && terms.every(term => row.search.includes(term)));
  const start = page * pageSize;
  const end = Math.min(start + pageSize, matches.length);
  return <section className="radio-catalog" aria-label="Radio catalog">
    <div className="catalog-filters">
      {["All", "Full tracks", "Previews"].slice(0, previews ? 3 : 2).map((name, i) =>
        <button type="button" key={name} aria-pressed={filter === name}
          onClick={() => { setFilter(name); setPage(0); }}>
          {name} {[rows.length, rows.length - previews, previews][i]}
        </button>)}
    </div>
    <input type="search" aria-label="Search radio catalog" placeholder="Song, artist, genre or preview number"
      value={query} onChange={event => { setQuery(event.target.value); setPage(0); }} />
    <div className="catalog-pager">
      <button type="button" disabled={!page} onClick={() => setPage(page - 1)}>Previous</button>
      <span role="status">{matches.length ? `${start + 1}–${end} of ${matches.length}` : "No matches"}</span>
      <button type="button" disabled={end >= matches.length} onClick={() => setPage(page + 1)}>Next</button>
    </div>
    <div className="catalog-rows" key={JSON.stringify([query, filter, page])}>
      {matches.slice(start, end).map(({ track, preview, station, category, number }) =>
        <button type="button" key={track.id} aria-current={current === track.id ? "true" : undefined}
          onClick={() => void tuneRadioStation(station.id, track.id)}>
          <span>{track.title}</span><small>{track.artist} · {category}</small>
          <b>{preview ? `Preview #${number}` : "Full"}</b>
        </button>)}
    </div>
  </section>;
}
