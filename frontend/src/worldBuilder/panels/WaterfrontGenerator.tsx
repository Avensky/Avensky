import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { WorldButton } from "../components/WorldEditorChrome";
import { MAX_LAYOUT_OBJECTS, MAX_LAYOUT_PARTS, parseLayout, type LayoutObject, type WorldLayout } from "../document/layoutDocument";
import { scopeObjects } from "../document/layoutScopes";
import { sourceSpawns } from "../document/spawnDocument";
import { isWorkingHarborStyle, shorelineNames, waterfrontNames, type ShorelineStyle, type WaterfrontStyle } from "../generation/waterfrontDistrict";
import { isWaterfrontGround, planWaterfrontAreaFurnishings, planWaterfrontPatchFurnishings, waterfrontAreaSites } from "../generation/waterfrontPlanting";
import { useBuilderStore } from "../state/builderStore";
import { useValleyPreview } from "../state/excavationPreview";
import { useLayoutStore } from "../state/layoutStore";
import { useWorldEditorNavigation } from "../state/worldEditorNavigation";
import { YachtArrivalControls } from "./YachtArrivalControls";
import { waterfrontWorkflows, stylesForWaterfrontWorkflow, workflowForWaterfrontStyle, type WaterfrontWorkflow } from "../generation/waterfrontWorkflows";
import { PierMooring } from "./PierMooring";
import { LandscapePlacement } from "./LandscapePlacement";

type Review = {
  base: WorldLayout; doc: WorldLayout; addedPieces: LayoutObject[];
  area: string | null; selectedSite?: string; target: string; capacity: string; parking: string;
};
const descriptions: Record<ShorelineStyle, {district: string; planting: string}> = {
  "yacht-basin": {district:"Parallel docks with double-sided slips, a separate superyacht berth and a waterfront promenade.", planting:"Palms, benches and bike racks in the park. Parasols on the upper beach."},
  "marina-cove": {district:"Two docks with double-sided slips and a public launch ramp beside the beach.", planting:"Shade trees, picnic areas and bike racks in the park. Parasols on the upper beach."},
  "dune-beach": {district:"An open coast with a walking trail through the backdunes.", planting:"Sparse coastal grasses on sand, with Torrey pines on grassy ground."},
};

const harborDescriptions = {
  "yacht-club-landing":"A coastal clubhouse with changing rooms, showers, dining, a pool, tennis and sailing facilities. Visiting yachts arrive beside the terrace and member docks.",
  "cruise-terminal": "Berth two passenger liners on opposite sides of a pier with clear approaches to open water.",
  "cargo-terminal": "Place a container ship alongside a freight quay with a shoreside loading area.",
  "fishing-harbor": "Moor the two fishing boats and the working trawler at piers spaced for their hulls and gear.",
  "superyacht-quay": "Give each yacht a quayside berth sized to its length and beam.",
};

function framePatch(id: string) {
  useWorldEditorNavigation.setState({restoreCamera:false});
  useLayoutStore.setState(state => ({selected:id, selectedSpawn:null, placing:null, focus:"selected",
    view:"3d", cameraRevision:state.cameraRevision + 1}));
}

function ShoreFurnishings({base, area, style, seed, valid, includeParking, children}: {
  base: WorldLayout; area: string | null; style: ShorelineStyle; seed: number; valid: boolean; includeParking: boolean; children: ReactNode;
}) {
  const selected = useLayoutStore(state => state.selected);
  const sites = useMemo(() => scopeObjects(base,area,{recursive:true}).filter(isWaterfrontGround), [base,area]);
  const scopeIds = useMemo(() => new Set(sites.map(item => item.id)), [sites]);
  const shoreCount = useMemo(() => waterfrontAreaSites(base.objects,scopeIds).length, [base,scopeIds]);
  const index = Math.max(0, sites.findIndex(object => object.id === selected));
  const site = sites[index];
  const [review, setReview] = useState<Review|null>(null);
  const [message, setMessage] = useState<{text: string; context: string; doc: WorldLayout}|null>(null);
  const context = JSON.stringify([area, site?.id, style, seed, includeParking]);
  const report = (text: string, doc = base) => setMessage({text, context, doc});
  const full = base.objects.length >= MAX_LAYOUT_OBJECTS;
  const actions = useRef<HTMLDivElement>(null);
  if (review && (review.base !== base || review.area !== area || (review.selectedSite && review.selectedSite !== site?.id))) {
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

  function preview(allShores: boolean) {
    if (!site || !valid || full) return;
    try {
      const map = useBuilderStore.getState().doc;
      const starts = (base.spawns ?? (map ? sourceSpawns(map) : [])).map(s => s.position);
      const plan = allShores ? planWaterfrontAreaFurnishings(base.objects,style,seed,scopeIds,starts,includeParking)
        : planWaterfrontPatchFurnishings(base.objects,style,seed,site.id,starts,includeParking);
      const results = plan.sites;
      const changed = results.filter(result => result.addedPieces.length);
      const addedPieces = changed.flatMap(result => result.addedPieces);
      const limits = plan.limits.map(limit => limit === "objects" ? MAX_LAYOUT_OBJECTS.toLocaleString() + "-piece" : MAX_LAYOUT_PARTS.toLocaleString() + "-shape");
      const capacity = plan.capacityLimited ? addedPieces.length + " of " + plan.possibleCount + " proposed pieces fit within the " +
        limits.join(" and ") + (limits.length === 1 ? " limit." : " limits.") : "";
      const bays = addedPieces.filter(piece => piece.piece === "parking-bay").length;
      const parking = !includeParking ? "" : plan.parkingLots
        ? plan.parkingLots + (plan.parkingLots === 1 ? " new visitor lot" : " new visitor lots") + " with " + bays + " bays."
        : plan.capacityLimited ? "This preview contains no new visitor lot."
        : "No additional visitor lot fits here. Parking needs clear, gently graded grass beside a suitable access road.";
      if (!changed.length) {
        report([capacity || (allShores ? "No additional furnishings fit on this area's shores." : "No additional furnishings fit on this patch."), parking].filter(Boolean).join(" "));
        return;
      }
      const members = new Map(changed.map(result => [result.site.id,result.addedPieces.map(piece => piece.id)]));
      const groups = base.groups?.map(group => {
        const additions = group.objectIds.flatMap(id => members.get(id) ?? []);
        return additions.length ? {...group,objectIds:[...group.objectIds,...additions]} : group;
      });
      const doc = parseLayout({...base, groups, objects:[...base.objects, ...addedPieces]});
      const target = allShores ? changed.length + " of " + results.length + (results.length === 1 ? " shoreline patch" : " shoreline patches") : site.name;
      if (allShores) {
        useWorldEditorNavigation.setState({restoreCamera:false});
        useLayoutStore.setState(state => ({placing:null, focus:"layout", view:"3d", cameraRevision:state.cameraRevision+1}));
      } else framePatch(site.id);
      setMessage(null); setReview({base, doc, addedPieces, area, selectedSite:allShores ? undefined : site.id, target, capacity, parking});
    } catch (error) { report(error instanceof Error ? error.message : "Cannot preview furnishings."); }
  }
  function apply() {
    const state = useLayoutStore.getState();
    if (!review) return;
    if (state.doc !== review.base || useValleyPreview.getState().preview !== review) {
      setReview(null);
      report("The preview changed. Preview the furnishings again.", state.doc ?? base);
      return;
    }
    state.commit(review.doc, "Added waterfront furnishings to " + review.target + ".");
    setReview(null);
    report("Added " + review.addedPieces.length + " editable pieces to " + review.target + ".", useLayoutStore.getState().doc ?? review.doc);
  }
  if (review) return <div className="ww-route" ref={actions}>
    <p role="status">{review.addedPieces.length} new pieces on {review.target}</p>
    {review.parking && <p className="ww-note">{review.parking}</p>}
    {review.capacity && <p className="ww-note">{review.capacity}</p>}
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
    <WorldButton className="ww-primary" disabled={!site || !valid || full} onPress={() => preview(false)}>Preview furnishings</WorldButton>
    {shoreCount > 0 && <WorldButton disabled={!valid || full} onPress={() => preview(true)}>Preview all shores in this area</WorldButton>}
    {full && <p role="status">All {MAX_LAYOUT_OBJECTS.toLocaleString()} layout piece slots are in use.</p>}
    {message?.context === context && message.doc === base && <p role="status">{message.text}</p>}
  </div>;
}

export function WaterfrontGenerator({base, enter, create, initialStyle, referenceSite}: {
  base: WorldLayout; enter: (id:string) => void;
  create: (style:WaterfrontStyle, seed:number, includeParking:boolean) => void;
  initialStyle?: WaterfrontStyle; referenceSite?: string;
}) {
  const [mode, chooseMode] = useState<"new" | "furnish" | "berth">("new");
  const existing = mode === "furnish";
  const [selectedStyle, chooseStyle] = useState<WaterfrontStyle>(initialStyle ?? "yacht-basin");
  const [workflow, chooseWorkflow] = useState<WaterfrontWorkflow>(
    () => workflowForWaterfrontStyle(initialStyle ?? "yacht-basin"));
  const style = existing && isWorkingHarborStyle(selectedStyle) ? "yacht-basin" : selectedStyle;
  const working = isWorkingHarborStyle(style);
  const canAddParking = style === "marina-cove" || style === "yacht-basin";
  const [newParking, setNewParking] = useState(true);
  const [shoreParking, setShoreParking] = useState(false);
  const includeParking = canAddParking && (existing ? shoreParking : newParking);
  const [value, changeSeed] = useState("17");
  const scope = useWorldEditorNavigation(state => state.scopeId);
  const seed = Number(value);
  const valid = /^\d{1,10}$/.test(value) && seed <= 0xffffffff;
  const available = existing ? Object.keys(shorelineNames) as WaterfrontStyle[] : stylesForWaterfrontWorkflow(workflow);
  const purpose = waterfrontWorkflows.find(item => item.id === workflow)!;
  const remaining = Math.max(0, MAX_LAYOUT_OBJECTS - base.objects.length);

  const modes = <div className="ww-card-grid" role="group" aria-label="Waterfront task">
    <WorldButton selected={mode === "new"} onPress={() => chooseMode("new")}>Build new waterfront</WorldButton>
    <WorldButton selected={existing} onPress={() => chooseMode("furnish")}>Furnish existing shore</WorldButton>
    <WorldButton selected={mode === "berth"} onPress={() => chooseMode("berth")}>Moor at a pier</WorldButton>
  </div>;
  if (mode === "berth") return <>{modes}<PierMooring base={base}/><YachtArrivalControls base={base}/></>;

  const settings = <>
    {modes}
    {!existing && <>
      {referenceSite && <p role="status" className="ww-note">Design reference: {referenceSite}. This is a separate editable district, not an automatic replacement of the real-world club or its existing map model.</p>}
      <h3>1 · Choose waterfront use</h3>
      <div className="ww-card-grid" role="group" aria-label="Waterfront use">
        {waterfrontWorkflows.map(item => <WorldButton key={item.id} selected={workflow === item.id}
          onPress={() => { chooseWorkflow(item.id); chooseStyle(item.styles[0]); }}>{item.label}</WorldButton>)}
      </div>
      <p className="ww-note">{purpose.detail}</p>
      <h3>2 · Choose layout</h3>
    </>}
    {existing && <h3>Choose furnishing style</h3>}
    <div className="ww-card-grid" role="group" aria-label="Waterfront layout">
      {available.map(id =>
        <WorldButton key={id} selected={style === id} onPress={() => chooseStyle(id)}>{waterfrontNames[id]}</WorldButton>)}
    </div>
    <p className="ww-note">{working ? harborDescriptions[style] : descriptions[style][existing ? "planting" : "district"]}</p>
    {canAddParking && <WorldButton selected={includeParking}
      onPress={() => existing ? setShoreParking(!includeParking) : setNewParking(!includeParking)}>Include visitor parking</WorldButton>}
    <label className="ww-field">Layout seed
      <input inputMode="numeric" maxLength={10} value={value} onChange={event => changeSeed(event.target.value)}/>
    </label>
    <WorldButton onPress={() => changeSeed(String(valid ? (seed+1)>>>0 : 17))}>Next seed</WorldButton>
    {!valid && <p role="alert">Enter a whole number from 0 to 4294967295.</p>}
    {!existing && <>
      <h3>3 · Preview and place</h3>
      <p className="ww-note">Preview before committing. New waterfront chunks grow beside the active district; selecting a geographic reference never silently moves or overwrites its modeled site.</p>
      {remaining < 80 && <p role="status" className="ww-note">{remaining.toLocaleString()} free layout piece slots. Consider Create separate project if this regional map is near capacity; existing boats and districts stay intact.</p>}
    </>}
  </>;
  if (existing && !working) {
    const area = base.groups?.some(group => group.id === scope) ? scope : null;
    return <ShoreFurnishings base={base} area={area} style={style} seed={seed} valid={valid} includeParking={includeParking}>{settings}</ShoreFurnishings>;
  }
  return <LandscapePlacement base={base} enter={enter} name={waterfrontNames[style]} recipe={{kind:"waterfront",style,seed,...(includeParking && {includeParking})}} disabled={!valid || remaining === 0} childrenBeforeAction>
    {settings}
    <WorldButton disabled={!valid} onPress={() => create(style, seed, includeParking)}>Create separate project</WorldButton>
    <YachtArrivalControls base={base}/>
  </LandscapePlacement>;
}
