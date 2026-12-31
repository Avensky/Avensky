import sanDiegoMap from "../../assets/worlds/mini-san-diego-drive-map.webp";
import threeCitiesMap from "../../assets/worlds/three-cities-street-map.webp";
import { useId, useRef } from "react";
import { cityTreeFiles } from "./cityTreeFiles";
import { cityModelCount, installCityModels, useCityKitStatus } from "./triCityArt";

export function TriCityDetailInstall({ worldId }: { worldId?: string }) {
  const streetMap = worldId === "mini_san_diego" ? sanDiegoMap : threeCitiesMap;
  const picker = useRef<HTMLInputElement>(null);
  const description = useId();
  const { hashes, busy, message } = useCityKitStatus();
  const trees = cityTreeFiles.filter(tree => hashes.has(tree.hash)).length;
  if (worldId === "binational_practice") return <a className="menu-control" data-selection-action href="/previews/binational-atlas.html" target="_blank" rel="noreferrer">Open regional atlas</a>;
  return (
    <div className="tri-city-detail">
      <button type="button" className="menu-control" data-selection-action disabled={busy}
        aria-describedby={description} onClick={() => picker.current?.click()}>
        {hashes.size ? "Add or verify city models" : "Load detailed city models"}
      </button>
      <a className="menu-control" href={streetMap} target="_blank" rel="noreferrer">View street map</a>
      {worldId === "mini_san_diego" && <a className="menu-control" data-selection-action
        href="/previews/geographic-city.html?view=sunset&amp;time=1170" target="_blank" rel="noreferrer">Open geographic camera</a>}
      <input ref={picker} type="file" accept=".zip,.glb" multiple hidden aria-label="American Cities model files"
        onChange={event => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          void installCityModels(files);
        }}/>
      <p id={description} className="alpha-status" role="status">
        {message || `${hashes.size - trees} of ${cityModelCount} city models and ${trees} of ${cityTreeFiles.length} tree files on this device. Choose Avensky-American-Cities.zip or individual GLBs.`}
      </p>
    </div>
  );
}
