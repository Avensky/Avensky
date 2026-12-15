import { useState } from "react";
import type { WorldLayout } from "../document/layoutDocument";
import { WorldButton } from "../components/WorldEditorChrome";
import { locateSanDiegoPlace, placesOnMap, type PlaceCategory, type PlaceMap } from "../generation/sanDiegoPlaces";
import { useLayoutStore } from "../state/layoutStore";
import { useWorldEditorNavigation } from "../state/worldEditorNavigation";

const categories: PlaceCategory[] = ["Yacht clubs", "Golf courses"];

export function SanDiegoPlacesPanel({ doc, map }: { doc: WorldLayout; map: PlaceMap }) {
  const [category, setCategory] = useState<PlaceCategory>("Yacht clubs");
  const [chosen, setChosen] = useState("");
  const places = placesOnMap(map, category);
  const site = places.find(candidate => candidate.id === chosen) ?? places[0];

  const court = map === "binational_practice" && doc.objects.find(o => o.id==="logan-court-deck");
  function focusCourt() {
    if (!court) return;
    const [x,y,z] = court.position;
    useWorldEditorNavigation.setState({scopeId:null,restoreCamera:false});
    useLayoutStore.setState(state => ({
      focusedPlace: {name:"Barrio Logan · Logan Court", center:[x,y+court.size[1],z],radius:48},
      focus:"place", selected:null, selectedSpawn:null, placing:null, tool:"select",
      cameraRevision:state.cameraRevision+1,
    }));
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

  return <section className="ww-route" aria-label="San Diego place directory">
    {court && <WorldButton onPress={focusCourt}>Barrio Logan · Homes and apartments</WorldButton>}
    <div className="ww-action-row" role="group" aria-label="Place category">
      {categories.map(type => (
        <WorldButton key={type} selected={type === category} onPress={() => setCategory(type)}>{type}</WorldButton>
      ))}
    </div>
    {site && <>
      <label className="ww-field">Place on this map
        <select value={site.id} onChange={event => setChosen(event.target.value)}>
          {places.map(candidate => <option value={candidate.id} key={candidate.id}>{candidate.name}</option>)}
        </select>
      </label>
      <p>{site.address}</p>
      <p className="ww-note">
        {site.id === "sd-yacht-club" && map === "binational_practice" ? "Modeled basin in the regional template" : "Geographic reference"} · {site.approach}
      </p>
      <p className="ww-note">{site.character}</p>
      <WorldButton className="ww-primary" onPress={locate}>Locate in this draft</WorldButton>
      <a href={"/previews/binational-atlas.html?place=" + encodeURIComponent(site.id)} target="_blank" rel="noreferrer">Open place in regional atlas</a>
    </>}
  </section>;
}
