import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { WorldButton } from "../components/WorldEditorChrome";
import type { WorldLayout } from "../document/layoutDocument";
import { threeCityBuildings } from "../generation/threeCityBuildings";
import { threeCityParkingAssignment } from "../generation/threeCityParking";
import { threeCityParkingLots } from "../generation/threeCityParkingLots";
import { threeCityStreetFood } from "../generation/threeCityStreetFood";

const categories = ["All buildings", "Housing", "Player properties", "Facilities", "Street food"] as const;
type Category = typeof categories[number];
const pageSize = 10;
const searchText = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function ThreeCityDirectory({doc, selected, frame}: {
  doc: WorldLayout;
  selected: string | null;
  frame: (id: string) => void;
}) {
  const [category, setCategory] = useState<Category>("All buildings");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [inspected, setInspected] = useState<string | null>(null);
  const summary = useRef<HTMLParagraphElement>(null);
  const turningPage = useRef(false);
  const entries = useMemo(() => {
    const lots = threeCityParkingLots(doc);
    const buildings = threeCityBuildings(doc).map(building => ({
      kind: building.kind, venue: building.venue, lot: building.parkingGroupId ? lots.get(building.parkingGroupId) : undefined,
      id: building.id, name: building.name, use: building.role, housing: building.residential, property: building.playerProperty,
      district: building.district, address: building.address, parking: building.parking.join(", "),
      bay: building.playerProperty ? threeCityParkingAssignment(doc.objects, building.id) : null,
    }));
    const food = threeCityStreetFood(doc.objects).map(stall => ({
      id: stall.id, name: stall.name, kind: "stall", venue:undefined, lot:undefined, use: "Street food", housing: false, property: false, district: stall.district,
      address: stall.block, parking: stall.parkingRequirement, bay: null,
    }));
    return [...buildings, ...food].map(entry => ({
      ...entry, searchName: searchText(entry.name),
      searchTerms: searchText([entry.name, entry.use, entry.district, entry.address, entry.venue,
        entry.parking, entry.bay?.bayName, entry.lot?.name].join(" ")),
    }));
  }, [doc]);

  const matches = useMemo(() => {
    const phrase = searchText(query.trim());
    const terms = phrase.split(/\s+/);
    const kind = category === "Facilities" ? "facility" : category === "Street food" ? "stall" : "building";
    const found = entries.filter(entry => {
      if (entry.kind !== kind) return false;
      if (category === "Housing" && !entry.housing) return false;
      if (category === "Player properties" && !entry.property) return false;
      return terms.every(term => entry.searchTerms.includes(term));
    });
    if (!phrase) return found;
    // A mall's own name must win over dozens of shops that share its address.
    const rank = (name: string) => name===phrase ? 0 : name.startsWith(phrase) ? 1 : 2;
    return found.sort((a, b) => rank(a.searchName) - rank(b.searchName));
  }, [category, entries, query]);
  const pages = Math.ceil(matches.length / pageSize);
  const current = Math.min(page, Math.max(0, pages - 1));
  const visible = matches.slice(current * pageSize, (current + 1) * pageSize);
  const nouns = category === "Facilities" ? ["facility", "facilities"] : category === "Street food" ? ["stall", "stalls"] : ["building", "buildings"];
  const unit = nouns[matches.length === 1 ? 0 : 1];

  useLayoutEffect(() => {
    if (!turningPage.current) return;
    turningPage.current = false;
    summary.current?.focus({preventScroll:true});
    summary.current?.scrollIntoView({block:"start"});
  }, [current]);

  const turnPage = (next: number) => {
    turningPage.current = true;
    setPage(next);
  };

  return <div className="ww-directory">
    <label className="ww-field">Find a property or stall
      <input type="search" value={query} placeholder="Name, block, use or parking"
        onChange={event => { setQuery(event.target.value); setPage(0); }}/>
    </label>
    <div className="ww-action-row" role="group" aria-label="Directory filter">
      {categories.map(value => <WorldButton key={value} selected={category===value}
        onPress={() => { setCategory(value); setPage(0); }}>{value}</WorldButton>)}
    </div>
    <p ref={summary} className="ww-note" role="status" tabIndex={-1}>
      {visible.length ? `${current * pageSize + 1}–${current * pageSize + visible.length} of ${matches.length} ${unit}` : `No matching ${unit}.`}
    </p>
    <ol className="ww-directory-results" start={current * pageSize + 1}>
      {visible.map(entry => {
        const {bay, lot} = entry;
        const inspecting = selected===entry.id ||
          (inspected===entry.id && (selected===bay?.bayId || selected===lot?.id));
        return <li key={entry.id}>
          <WorldButton selected={inspecting} onPress={() => { setInspected(entry.id); frame(entry.id); }}
            label={"Frame "+entry.name} describedBy={"directory-details-"+entry.id} className="ww-directory-result">
            <strong>{entry.name}</strong>
            <span className="ww-directory-details" id={"directory-details-"+entry.id}>
              <span>{entry.use}{entry.property && " · Player property"} · {entry.district}{!entry.name.endsWith(" · "+entry.address) && " · "+entry.address}</span>
              {entry.venue && <span>Inside {entry.venue}</span>}
              <span>Parking needed · {entry.parking}</span>
              {lot && <span>Shared lot · {lot.name} · {lot.bays} marked {lot.bays===1 ? "bay" : "bays"}</span>}
              {entry.property && <span>{bay ? "Assigned bay · "+bay.bayName : "Needs a parking assignment"}</span>}
            </span>
          </WorldButton>
          {inspecting && lot && <WorldButton selected={selected===lot.id} onPress={() => frame(lot.id)}>Frame shared lot</WorldButton>}
          {inspecting && bay && <WorldButton selected={selected===bay.bayId} onPress={() => frame(bay.bayId)}>Frame assigned bay</WorldButton>}
        </li>;
      })}
    </ol>
    {pages>1 && <div className="ww-action-row" role="group" aria-label="Directory pages">
      <WorldButton disabled={current===0} onPress={() => turnPage(current-1)}>Previous page</WorldButton>
      <WorldButton disabled={current===pages-1} onPress={() => turnPage(current+1)}>Next page</WorldButton>
    </div>}
  </div>;
}
