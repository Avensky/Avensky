import { useEffect, useMemo, useState } from "react";
import { WorldButton } from "../components/WorldEditorChrome";
import type { LayoutObject, WorldLayout } from "../document/layoutDocument";
import { arrivalFirstGuestsAt, yachtArrivalSites } from "../generation/yachtArrivalRehearsal";
import { useLayoutStore } from "../state/layoutStore";
import { useWorldEditorNavigation } from "../state/worldEditorNavigation";
import { useYachtArrivalPreview } from "../state/yachtArrivalPreview";

function frameArrival(item: LayoutObject) {
  useWorldEditorNavigation.setState({restoreCamera:false});
  useLayoutStore.setState(s => ({selected:item.id,selectedSpawn:null,placing:null,wireframe:false,view:"3d",
    focus:"selected",cameraRevision:s.cameraRevision+1}));
}

export function YachtArrivalControls({base, onlySiteId}:{base:WorldLayout;onlySiteId?:string}) {
  const sites = useMemo(() => yachtArrivalSites(base).filter(site =>
    !onlySiteId || site.id.startsWith("geo-yacht-"+onlySiteId+"-")), [base,onlySiteId]);
  const [chosen, choose] = useState("");
  const site = sites.find(s => s.id === chosen) ?? sites[0];
  const session = useYachtArrivalPreview(s => s.session);
  const status = useYachtArrivalPreview(s => s.status);
  useEffect(() => () => {
    if (useYachtArrivalPreview.getState().session?.doc === base) useYachtArrivalPreview.getState().stop();
  },[base]);
  if (!site) return null;
  const active = session?.doc === base && session.site.id === site.id;
  const preview = useYachtArrivalPreview.getState();
  function play() {
    frameArrival(site.dock);
    preview.start(base,site);
  }
  function unload() {
    frameArrival(site.gate);
    if (!active) preview.start(base,site);
    preview.seek(arrivalFirstGuestsAt(site));
  }
  return <section className="ww-route" aria-label="Restaurant guest arrivals">
    <h3>Restaurant guest arrivals</h3>
    {sites.length > 1 && <label className="ww-field">Guest landing
      <select value={site.id} onChange={event => {preview.stop(); choose(event.target.value);}}>
        {sites.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
    </label>}
    <div className="ww-card-grid">
      {active ? <WorldButton onPress={preview.stop}>Stop arrivals</WorldButton>
        : <WorldButton onPress={play}>Preview yacht arrivals</WorldButton>}
      <WorldButton onPress={unload}>Watch guests unload</WorldButton>
    </div>
    {active && <p role="status" className="ww-note">{status}</p>}
  </section>;
}
