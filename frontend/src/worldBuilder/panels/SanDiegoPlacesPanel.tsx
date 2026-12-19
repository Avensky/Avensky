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

  const [district, setDistrict] = useState("");
  const [districtOpen, setDistrictOpen] = useState(false);
  const districts = map === "binational_practice" ? doc.objects.filter(o =>
    ["logan-court-deck", "sd-core-heights-ne", "sd-core-skyline", "sd-core-east-village",
     "sd-core-italy", "sd-core-hillcrest", "sd-core-balboa", "sd-core-animal",
     "sd-core-lookout", "bin-city-heights"].includes(o.id)) : [];
  const target = districts.find(o=>o.id===district) ?? districts[0];
  const showDistrict = districtOpen && !!target;
  function recallTrail() {
    // This is a camera target only. Never install a road or GPS stop on the water.
    useWorldEditorNavigation.setState({ scopeId: null, restoreCamera: false });
    useLayoutStore.setState(state => ({
      focusedPlace: { name: "Old marsh trail · Sweetwater", center: [263,0,1002], radius: 76 },
      focus: "place", selected: null, selectedSpawn: null, placing: null, tool: "select",
      cameraRevision: state.cameraRevision + 1,
    }));
  }
  function focusDistrict() {
    if (!target) return;
    const [x,y,z] = target.position;
    useWorldEditorNavigation.setState({ scopeId: null, restoreCamera: false });
    useLayoutStore.setState(state => ({
      focusedPlace: { name: target.name, center:[x,y+target.size[1],z],
        radius: Math.max(48,Math.max(target.size[0],target.size[2])*.75) },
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
    <div className="ww-action-row" role="group" aria-label="Place category">
      {categories.map(type => (
        <WorldButton key={type} selected={!showDistrict && type === category}
          onPress={() => {setDistrictOpen(false);setCategory(type);}}>{type}</WorldButton>
      ))}
      {target && <WorldButton selected={showDistrict} onPress={()=>setDistrictOpen(true)}>Central San Diego</WorldButton>}
    </div>
    {showDistrict && target && <>
      <label className="ww-field">Neighborhood or landmark
        <select aria-label="Neighborhood or landmark" value={target.id} onChange={event=>setDistrict(event.target.value)}>
          {districts.map(o=><option key={o.id} value={o.id}>{o.id==="bin-city-heights" ? "Logan Heights · race start" : o.name}</option>)}
        </select>
      </label>
      <WorldButton className="ww-primary" onPress={focusDistrict}>View neighborhood</WorldButton>
    </>}
    {!showDistrict && site && <>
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
    {map === "binational_practice" && doc.objects.some(o => o.id === "south-bay-coast-bike-i5-0") &&
      <details>
        <summary>Sweetwater · Old marsh trail</summary>
        <p className="ww-note">The old trail is under the bay now. The two bike paths meet by Marshlight Yacht Club on the north bank.</p>
        <WorldButton onPress={recallTrail}>View former trail</WorldButton>
      </details>}
  </section>;
}
