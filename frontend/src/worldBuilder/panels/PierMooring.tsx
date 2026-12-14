import { useEffect, useState } from "react";
import { WorldButton } from "../components/WorldEditorChrome";
import { pieceById, type WorldLayout } from "../document/layoutDocument";
import { scopeObjects } from "../document/layoutScopes";
import { isMooringPier, mooringFleet, previewPierMooring } from "../generation/pierMooring";
import { useBuilderStore } from "../state/builderStore";
import { useValleyPreview } from "../state/excavationPreview";
import { useLayoutStore } from "../state/layoutStore";
import { useWorldEditorNavigation } from "../state/worldEditorNavigation";

export function PierMooring({base}:{base:WorldLayout}) {
  const scope = useWorldEditorNavigation(s => s.scopeId);
  const selected = useLayoutStore(s => s.selected);
  const area = base.groups?.some(g => g.id === scope) ? scope : null;
  const piers = scopeObjects(base,area,{recursive:true}).filter(isMooringPier);
  const [pierId, choosePier] = useState(selected);
  const pier = piers.find(p => p.id === pierId) ?? piers[0];
  const [vessel, chooseVessel] = useState<string>(mooringFleet[0]);
  const [review, setReview] = useState<ReturnType<typeof previewPierMooring> | null>(null);
  const [error, report] = useState("");
  useEffect(() => {
    const cancel = () => setReview(null);
    window.addEventListener("avenlab:cancel-authoring",cancel);
    return () => {
      window.removeEventListener("avenlab:cancel-authoring",cancel);
      if (review && useValleyPreview.getState().preview === review) useValleyPreview.setState({preview:null});
    };
  },[review]);
  const active = review?.base === base && review.pier.id === pier?.id ? review : null;
  if (review && !active) setReview(null);
  function preview() {
    if (!pier) return;
    try {
      const result = previewPierMooring(base,pier.id,vessel,useBuilderStore.getState().doc?.surface.road_y);
      useWorldEditorNavigation.setState({restoreCamera:false});
      useLayoutStore.setState(s => ({selected:pier.id,selectedSpawn:null,placing:null,focus:"selected",view:"3d",cameraRevision:s.cameraRevision+1}));
      useValleyPreview.setState({preview:result}); setReview(result); report("");
    } catch(e) { report(e instanceof Error ? e.message : "Unable to fit this vessel."); }
  }
  function apply() {
    const state = useLayoutStore.getState();
    if (!active || state.doc !== active.base || useValleyPreview.getState().preview !== active) {
      setReview(null); report("The layout changed. Preview the berth again."); return;
    }
    const boat = active.addedPieces[0];
    state.commit(active.doc,"Moored "+boat.name+" at "+active.pier.name+".");
    useLayoutStore.setState({selected:boat.id,selectedSpawn:null,focus:"selected"});
    setReview(null); report("");
  }
  if (!pier) return <p className="ww-note">Add a solid pier or quay wall, or select a district that contains one.</p>;
  return <div className="ww-route">
    <label className="ww-field">Pier or quay
      <select value={pier.id} disabled={!!active} onChange={e => {choosePier(e.target.value); report("");}}>
        {piers.map(p => <option key={p.id} value={p.id}>{p.name} · {Math.round(Math.max(p.size[0],p.size[2]))} m</option>)}
      </select>
    </label>
    <label className="ww-field">Vessel
      <select value={vessel} disabled={!!active} onChange={e => {chooseVessel(e.target.value); report("");}}>
        {mooringFleet.map(id => <option key={id} value={id}>{pieceById(id)?.label}</option>)}
      </select>
    </label>
    {active ? <>
      <p role="status">{active.addedPieces[0].name} alongside {pier.name} · {Math.round(active.length)} m of clear departure beyond the bow.</p>
      <div className="ww-card-grid">
        <WorldButton onPress={() => setReview(null)}>Cancel berth</WorldButton>
        <WorldButton className="ww-primary" onPress={apply}>Moor vessel</WorldButton>
      </div>
    </> : <WorldButton className="ww-primary" onPress={preview}>Preview berth</WorldButton>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
