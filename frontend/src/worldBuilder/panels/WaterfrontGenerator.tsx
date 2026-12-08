import { useEffect, useRef, useState, type ReactNode } from "react";
import { WorldButton } from "../components/WorldEditorChrome";
import { parseLayout, type LayoutObject, type WorldLayout } from "../document/layoutDocument";
import { addScopeMembers, scopeObjects } from "../document/layoutScopes";
import { sourceSpawns } from "../document/spawnDocument";
import { waterfrontNames, type WaterfrontStyle } from "../generation/waterfrontDistrict";
import { furnishWaterfront, isWaterfrontGround } from "../generation/waterfrontPlanting";
import { useBuilderStore } from "../state/builderStore";
import { useValleyPreview } from "../state/excavationPreview";
import { useLayoutStore } from "../state/layoutStore";
import { useWorldEditorNavigation } from "../state/worldEditorNavigation";
import { LandscapePlacement } from "./LandscapePlacement";

type Review = {base: WorldLayout; doc: WorldLayout; addedPieces: LayoutObject[]; site: LayoutObject};
const descriptions: Record<WaterfrontStyle, {district: string; planting: string}> = {
  "yacht-basin": {district:"A sheltered basin with finger piers and a waterfront promenade.", planting:"Palms, benches and bike racks in the park. Parasols on the upper beach."},
  "marina-cove": {district:"A small-craft dock and launch ramp beside a public beach.", planting:"Shade trees, picnic areas and bike racks in the park. Parasols on the upper beach."},
  "dune-beach": {district:"An open coast with a walking trail through the backdunes.", planting:"Sparse coastal grasses on sand, with Torrey pines on grassy ground."},
};

function framePatch(id: string) {
  useWorldEditorNavigation.setState({restoreCamera:false});
  useLayoutStore.setState(state => ({selected:id, selectedSpawn:null, placing:null, focus:"selected",
    view:"3d", cameraRevision:state.cameraRevision + 1}));
}

function ShoreFurnishings({base, sites, style, seed, valid, children}: {
  base: WorldLayout; sites: LayoutObject[]; style: WaterfrontStyle; seed: number; valid: boolean; children: ReactNode;
}) {
  const selected = useLayoutStore(state => state.selected);
  const index = Math.max(0, sites.findIndex(object => object.id === selected));
  const site = sites[index];
  const [review, setReview] = useState<Review|null>(null);
  const [message, setMessage] = useState<{text: string; context: string}|null>(null);
  const context = JSON.stringify([site?.id, style, seed]);
  const report = (text: string) => setMessage({text, context});
  const actions = useRef<HTMLDivElement>(null);
  if (review && (review.base !== base || review.site.id !== site?.id)) {
    setReview(null);
    report("The layout or selected patch changed. Preview the furnishings again.");
  }
  useEffect(() => {
    if (!review) return;
    useValleyPreview.setState({preview: review});
    const cancel = (event: Event) => { event.preventDefault(); setReview(null); };
    window.addEventListener("avenlab:cancel-authoring", cancel);
    actions.current?.querySelector<HTMLElement>('[aria-label="Cancel furnishings preview"]')?.focus({preventScroll:true});
    return () => {
      window.removeEventListener("avenlab:cancel-authoring", cancel);
      if (useValleyPreview.getState().preview === review) useValleyPreview.setState({preview:null});
    };
  }, [review]);

  function preview() {
    if (!site || !valid) return;
    try {
      const map = useBuilderStore.getState().doc;
      const spawns = base.spawns ?? (map ? sourceSpawns(map) : []);
      const addedPieces = furnishWaterfront(base.objects, style, seed, site.id, spawns.map(s => s.position));
      if (!addedPieces.length) { report("No additional furnishings fit on this patch."); return; }
      const owner = base.groups?.find(group => group.objectIds.includes(site.id));
      const doc = parseLayout(addScopeMembers({...base, objects:[...base.objects, ...addedPieces]},
        owner?.id ?? null, addedPieces.map(piece => piece.id)));
      framePatch(site.id);
      setMessage(null); setReview({base, doc, addedPieces, site});
    } catch (error) { report(error instanceof Error ? error.message : "Cannot preview furnishings."); }
  }
  function apply() {
    const state = useLayoutStore.getState();
    if (!review || state.doc !== base || useValleyPreview.getState().preview !== review) return;
    state.commit(review.doc, "Added waterfront furnishings to " + review.site.name + ".");
    setReview(null);
    report("Added " + review.addedPieces.length + " editable pieces to " + review.site.name + ".");
  }
  if (review) return <div className="ww-route" ref={actions}>
    <p role="status">{review.addedPieces.length} new pieces on {review.site.name}</p>
    <div className="ww-card-grid">
      <WorldButton label="Cancel furnishings preview" onPress={() => setReview(null)}>Cancel</WorldButton>
      <WorldButton className="ww-primary" onPress={apply}>Apply furnishings</WorldButton>
    </div>
  </div>;
  return <div className="ww-route">
    {children}
    {sites.length ? <>
      <label className="ww-field">Sand or grass patch
        <select value={site.id} onChange={event => framePatch(event.target.value)}>
          {sites.map(object => <option key={object.id} value={object.id}>{object.name}</option>)}
        </select>
      </label>
      {sites.length > 1 && <div className="ww-card-grid">
        <WorldButton onPress={() => framePatch(sites[(index + sites.length - 1) % sites.length].id)}>Previous patch</WorldButton>
        <WorldButton onPress={() => framePatch(sites[(index + 1) % sites.length].id)}>Next patch</WorldButton>
      </div>}
    </> : <p className="ww-note">Choose an area containing a solid sand or grass terrain patch.</p>}
    <WorldButton className="ww-primary" disabled={!site || !valid} onPress={preview}>Preview furnishings</WorldButton>
    {message?.context === context && <p role="status">{message.text}</p>}
  </div>;
}

export function WaterfrontGenerator({base, enter, create}: {
  base: WorldLayout; enter: (id:string) => void; create: (style:WaterfrontStyle, seed:number) => void;
}) {
  const [existing, chooseExisting] = useState(false);
  const [style, chooseStyle] = useState<WaterfrontStyle>("yacht-basin");
  const [value, changeSeed] = useState("17");
  const scope = useWorldEditorNavigation(state => state.scopeId);
  const seed = Number(value);
  const valid = /^\d{1,10}$/.test(value) && seed <= 0xffffffff;
  const settings = <>
    <div className="ww-card-grid">
      <WorldButton selected={!existing} onPress={() => chooseExisting(false)}>New waterfront</WorldButton>
      <WorldButton selected={existing} onPress={() => chooseExisting(true)}>Furnish existing shore</WorldButton>
    </div>
    <h3>Waterfront style</h3>
    <div className="ww-card-grid">{(Object.keys(waterfrontNames) as WaterfrontStyle[]).map(id =>
      <WorldButton key={id} selected={style===id} onPress={() => chooseStyle(id)}>{waterfrontNames[id]}</WorldButton>)}</div>
    <p className="ww-note">{descriptions[style][existing ? "planting" : "district"]}</p>
    <label className="ww-field">Layout seed
      <input inputMode="numeric" maxLength={10} value={value} onChange={event => changeSeed(event.target.value)}/>
    </label>
    <WorldButton onPress={() => changeSeed(String(valid ? (seed+1)>>>0 : 17))}>Next seed</WorldButton>
    {!valid && <p role="alert">Enter a whole number from 0 to 4294967295.</p>}
  </>;
  if (existing) {
    const area = base.groups?.some(group => group.id === scope) ? scope : null;
    const sites = scopeObjects(base, area, {recursive:true}).filter(isWaterfrontGround);
    return <ShoreFurnishings base={base} sites={sites} style={style} seed={seed} valid={valid}>{settings}</ShoreFurnishings>;
  }
  return <LandscapePlacement base={base} enter={enter} name={waterfrontNames[style]} recipe={{kind:"waterfront",style,seed}} disabled={!valid}>
    {settings}
    <WorldButton disabled={!valid} onPress={() => create(style, seed)}>Create separate project</WorldButton>
  </LandscapePlacement>;
}
