import { useEffect, useState } from "react";
import type { WorldLayout } from "../document/layoutDocument";
import { WorldButton } from "../components/WorldEditorChrome";
import { locateSanDiegoPlace, placesOnMap, type PlaceCategory, type PlaceMap } from "../generation/sanDiegoPlaces";
import {
  previewRegionalYachtClub, regionalClubHeadings, regionalClubOffsets, type RegionalClubHeading,
  type RegionalClubOffset, type RegionalClubPlacement,
} from "../generation/yachtClubSitePlacement";
import { useValleyPreview } from "../state/excavationPreview";
import { useLayoutStore } from "../state/layoutStore";
import { useWorldEditorNavigation } from "../state/worldEditorNavigation";
import { YachtArrivalControls } from "./YachtArrivalControls";
import { YachtClubVisitorAccess } from "./YachtClubVisitorAccess";

const categories: PlaceCategory[] = ["Yacht clubs", "Golf courses"];
const directions: Record<RegionalClubHeading, string> = {
  0:"South",90:"East",180:"North",270:"West",
};

export function SanDiegoPlacesPanel({ doc, map, onPlanClub }: {
  doc: WorldLayout; map: PlaceMap; onPlanClub?: (name: string) => void;
}) {
  const [category, setCategory] = useState<PlaceCategory>("Yacht clubs");
  const [chosen, setChosen] = useState("");
  const [heading, setHeading] = useState<RegionalClubHeading>(0);
  const [offset, setOffset] = useState<RegionalClubOffset>(0);
  const [review, setReview] = useState<RegionalClubPlacement|null>(null);
  const [error, setError] = useState("");
  const places = placesOnMap(map, category);
  const site = places.find(candidate => candidate.id === chosen) ?? places[0];
  const current = review?.base === doc && review.siteId === site?.id ? review : null;

  function cancelReview() {
    setReview(null);
    if (useValleyPreview.getState().preview === review)
      useValleyPreview.setState({ preview:null });
  }
  useEffect(() => {
    if (!review) return;
    useValleyPreview.setState({preview:review});
    const cancel = (event:Event) => {event.preventDefault();setReview(null);};
    window.addEventListener("avenlab:cancel-authoring",cancel);
    return () => {
      window.removeEventListener("avenlab:cancel-authoring",cancel);
      if (useValleyPreview.getState().preview === review)
        useValleyPreview.setState({preview:null});
    };
  },[review]);
  // Discard stale previews during render, before any apply action can target
  // a changed draft. Preview-effect cleanup releases the previous ghost.
  if (review && review.base !== doc) {
    setReview(null);
    setError("The map changed. Preview this site again.");
  }

  function locate() {
    if (!site) return;
    const focusedPlace = locateSanDiegoPlace(doc, map, category, site.id);
    if (!focusedPlace) return;
    useWorldEditorNavigation.setState({ scopeId: null, restoreCamera: false });
    useLayoutStore.setState(state => ({
      focusedPlace, focus: "place", selected: null, selectedSpawn: null, placing: null,
      tool: "select", cameraRevision: state.cameraRevision + 1,
    }));
  }
  function previewPlacement() {
    if (!site || category !== "Yacht clubs") return;
    cancelReview();
    try {
      const result=previewRegionalYachtClub(doc,map,site.id,heading,offset);
      locate();
      useLayoutStore.setState({view:"3d"});
      setError("");
      setReview(result);
    } catch(e) {
      setError(e instanceof Error ? e.message : "Cannot fit this club at the geographic reference.");
    }
  }
  function applyPlacement() {
    const state=useLayoutStore.getState();
    if (!current || state.doc !== current.base || useValleyPreview.getState().preview !== current) {
      cancelReview();
      setError("The map or preview changed. Preview again before applying.");
      return;
    }
    state.commit(current.doc,"Added "+current.name+" to the geographic draft. Undo removes the club.");
    cancelReview();
    setError("");
  }
  function chooseSite(id:string) {
    cancelReview();
    setChosen(id);
    setHeading(0);
    setOffset(0);
    setError("");
  }
  function shift(delta:number) {
    cancelReview();
    const index=regionalClubOffsets.indexOf(offset);
    setOffset(regionalClubOffsets[Math.max(0,Math.min(index+delta,regionalClubOffsets.length-1))]);
    setError("");
  }
  const modeled=site?.id === "sd-yacht-club" && map === "binational_practice" &&
    doc.objects.some(o=>o.id === "bin-marina-sdyc-quay");

  return <section className="ww-route" aria-label="San Diego place directory">
    <div className="ww-action-row" role="group" aria-label="Place category">
      {categories.map(type => (
        <WorldButton key={type} selected={type === category} onPress={() => {
          cancelReview();setCategory(type);setChosen("");setError("");
        }}>{type}</WorldButton>
      ))}
    </div>
    {site && <>
      <label className="ww-field">Place on this map
        <select value={site.id} onChange={event => chooseSite(event.target.value)}>
          {places.map(candidate => <option value={candidate.id} key={candidate.id}>{candidate.name}</option>)}
        </select>
      </label>
      <p>{site.address}</p>
      <p className="ww-note">
        {modeled ? "Modeled basin in the regional template" : "Geographic reference"} · {site.approach}
      </p>
      <p className="ww-note">{site.character}</p>
      <WorldButton className="ww-primary" onPress={locate}>Locate in this draft</WorldButton>
      {category === "Yacht clubs" && <>
        <h3>Preview a club at this location</h3>
        <p className="ww-note">Author a compact 1:8 clubhouse, visiting-yacht landing and member docks using the geographic reference. Headings are suggestions, not surveyed quay alignments. Preview checks modeled land, water, occupied geometry and the live map budget.</p>
        {modeled ? <p role="status" className="ww-note">The installed San Diego Yacht Club already occupies this site. Select its existing dock and clubhouse to edit it; a second copy will not be placed.</p> : <>
          <div role="group" className="ww-card-grid" aria-label="Waterfront heading">
            {regionalClubHeadings.map(value =>
              <WorldButton key={value} selected={heading===value} onPress={() => {
                cancelReview();setHeading(value);setError("");
              }}>{directions[value]}</WorldButton>)}
          </div>
          <div className="ww-card-grid">
            <WorldButton disabled={offset===regionalClubOffsets[0]} onPress={() => shift(-1)}>Shift toward land</WorldButton>
            <WorldButton disabled={offset===regionalClubOffsets.at(-1)} onPress={() => shift(1)}>Shift toward water</WorldButton>
          </div>
          <p className="ww-note" role="status">Seaward: {directions[heading]} · shoreline offset {offset} game m</p>
          {current ? <>
            <p role="status">{current.addedPieces.length} editable parts · compact regional scale · original map unchanged</p>
            <div className="ww-card-grid">
              <WorldButton label="Cancel yacht club preview" onPress={cancelReview}>Cancel preview</WorldButton>
              <WorldButton className="ww-primary" onPress={applyPlacement}>Place club at map pin</WorldButton>
            </div>
          </> : <WorldButton className="ww-primary" onPress={previewPlacement}>Preview club at map pin</WorldButton>}
          {error && <p role="alert">{error}</p>}
        </>}
      </>}
      {category === "Yacht clubs" && !current && <>
        <YachtArrivalControls base={doc} onlySiteId={site.id}/>
        <YachtClubVisitorAccess key={site.id} base={doc} siteId={site.id}/>
      </>}
      {category === "Yacht clubs" && onPlanClub && <>
        <p className="ww-note">For a full-sized design, use this club as a reference in a separate editable district. That workflow does not overwrite geographic scenery.</p>
        <WorldButton onPress={() => {cancelReview();locate();onPlanClub(site.name);}}>Design a similar yacht club</WorldButton>
      </>}
      <a href={"/previews/binational-atlas.html?place=" + encodeURIComponent(site.id)} target="_blank" rel="noreferrer">Open place in regional atlas</a>
    </>}
  </section>;
}
