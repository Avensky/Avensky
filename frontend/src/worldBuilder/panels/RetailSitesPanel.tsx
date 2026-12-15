import { dealerId, retailDirectory } from "../generation/dealerLocations";
import { dealerPlans } from "../generation/dealerPlans";
import { RepairPreview } from "./RepairPreview";
import { useEffect, useMemo, useState } from "react";
import { WorldButton } from "../components/WorldEditorChrome";
import type { WorldLayout } from "../document/layoutDocument";
import { createDealerRun, demoSpec, newTrial, trialPose } from "../generation/dealerTrial";
import { displayCar, regionalPreview, reserveRetailSite, retailCenter } from "../generation/retailPreview";
import { retailSites, type RetailSite } from "../generation/retailSites";
import { useValleyPreview } from "../state/excavationPreview";
import { useLayoutStore } from "../state/layoutStore";
import { useWorldEditorNavigation } from "../state/worldEditorNavigation";
import { vehicleAsset, type VehicleAssetId } from "../vehicles/vehicleCatalog";
import { DealerTrialPanel } from "./DealerTrialPanel";

type Visit = {
  base: WorldLayout; site: RetailSite; review: ReturnType<typeof regionalPreview>;
  preview: NonNullable<ReturnType<typeof useValleyPreview.getState>["preview"]>;
  drive?: ReturnType<typeof createDealerRun>;
  service: boolean;
};

export function RetailSitesPanel({ doc }: { doc: WorldLayout }) {
  const outlets=useMemo(()=>retailDirectory(doc.objects).filter(p=>p.installed),[doc.objects]);
  const [outletId,setOutletId]=useState("cycle");
  const outlet=outlets.find(p=>p.id===outletId) ?? outlets[0];
  const [site, setSite] = useState(retailSites[0]);
  const [design, setDesign] = useState("");
  const plan = dealerPlans.find(p => p.site === (design || site.id));
  const [offer, setOffer] = useState<VehicleAssetId>();
  const [dream, setDream] = useState<{ site: RetailSite; car: VehicleAssetId }>();
  const [visit, setVisit] = useState<Visit | null>(null);
  const [error, setError] = useState("");
  const current = visit?.base === doc && visit.site === site ? visit : null;
  const car = offer ?? site.stock[0];
  const home = retailCenter(doc, site);
  const position = current ? { x: current.review.center[0], z: current.review.center[2] } : home;
  const active = useValleyPreview(s => s.preview);

  useEffect(() => {
    if (!current) return;
    const cancel = (event: Event) => { event.preventDefault(); setVisit(null); };
    window.addEventListener("avenlab:cancel-authoring", cancel);
    return () => {
      window.removeEventListener("avenlab:cancel-authoring", cancel);
      if (useValleyPreview.getState().preview === current.preview) useValleyPreview.setState({ preview: null });
    };
  }, [current]);

  function preview(view: "plan" | "3d", x = position.x, z = position.z,
    choice: VehicleAssetId | undefined = car, mode: "lot" | "test" | "inspect" | "service" = "lot",
    designId = plan?.site) {
    const test = mode === "test", service = mode === "service";
    try {
      const state = useLayoutStore.getState();
      const other = useValleyPreview.getState().preview;
      if (state.doc !== doc || (other && other !== current?.preview)) throw Error("Close the other review first.");
      const study = designId && site.stock.length && !test ? { design: designId, service } : undefined;
      const review = regionalPreview(doc, site, x, z, choice, test, study);
      const drive = test && choice ? createDealerRun(newTrial(choice)) : undefined;
      const driver = drive && choice ? { item: displayCar(choice, "demo-car", 0, 17, 90),
        center: review.center, onMove: drive.onMove, pose: () => trialPose(drive.read().distance, site.yaw) } : undefined;
      // No candidate objects go into the saved document, even while testing.
      const overlay = { base: doc, doc, addedPieces: review.addedPieces, retail: { driver } };
      useWorldEditorNavigation.setState({ scopeId: null, restoreCamera: false });
      const display = mode === "inspect" || service
        ? review.addedPieces.find(item => item.id.endsWith("-display-" + choice)) : undefined;
      useLayoutStore.setState({ focusedPlace: { name: display?.name ?? site.name, center: display?.position ?? review.center,
        radius: service ? 7 : display ? 4 : site.stock.length ? 34 : 92 }, focus: "place", selected: null, selectedSpawn: null,
        placing: null, tool: "select", view, cameraRevision: state.cameraRevision + 1 });
      useValleyPreview.setState({ preview: overlay });
      setVisit({ site, base: doc, review, preview: overlay, drive, service });
      setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to show this site."); }
  }

  function locate(row: boolean) {
    if (!outlet) return;
    const target=doc.objects.find(o=>o.id===dealerId(outlet));
    if (!target || useLayoutStore.getState().doc!==doc) return;
    setVisit(null); setError("");
    useWorldEditorNavigation.setState({scopeId:null, restoreCamera:false});
    useLayoutStore.setState(state=>({
      focusedPlace:row ? {name:"Mile of Cars",center:[562,5,393] as [number,number,number],radius:256}
        : {name:outlet.name,center:target.position,radius:33},
      focus:"place",view:row?"plan":"3d",selected:null,selectedSpawn:null,
      placing:null,tool:"select",cameraRevision:state.cameraRevision+1,
    }));
  }

  function reserve() {
    const state = useLayoutStore.getState();
    if (!current || current.base !== state.doc || useValleyPreview.getState().preview !== current.preview) return;
    try {
      const updated = reserveRetailSite(doc, site, current.review.bounds);
      state.commit(updated, site.name + " planning area saved to the draft. Undo restores the previous area.");
      setVisit(null);
      setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to reserve this area."); }
  }

  if (current?.service && active === current.preview) return <>
    <RepairPreview car={vehicleAsset(car)?.label ?? car} leave={() => preview("3d")}/>
    {error && <p role="alert">{error}</p>}
  </>;

  if (current?.drive && active === current.preview) return <>
    <DealerTrialPanel run={current.drive} showroom={site.name} goal={dream?.site === site && dream.car === car} leave={() => preview("3d")}/>
    {error && <p role="alert">{error}</p>}
  </>;

  return <>
    {outlet && <section className="ww-route" aria-label="Dealers in this world">
      <label className="ww-field">Dealers in this world
        <select value={outlet.id} onChange={event=>setOutletId(event.target.value)}>
          {outlets.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      <p className="ww-note">{outlet.area} · Stop inside the gold lines for repairs.
        {outlet.bikes && " Motorcycle displays are static."}</p>
      <div className="ww-route-actions">
        <WorldButton onPress={()=>locate(false)}>Visit in 3D</WorldButton>
        {outlets.some(o=>o.id==="cycle") && <WorldButton onPress={()=>locate(true)}>Mile of Cars map</WorldButton>}
      </div>
    </section>}
    {dream && (dream.site !== site || dream.car !== car) &&
      <WorldButton onPress={() => {
        setVisit(null); setDesign(""); setSite(dream.site); setOffer(dream.car); setError("");
      }}>My dream car · {vehicleAsset(dream.car)?.label} · {dream.site.name}</WorldButton>}
    <label className="ww-field">Full mall or showroom study
      <select value={site.id} onChange={e => {
        setSite(retailSites.find(entry => entry.id === e.target.value)!);
        setVisit(null); setDesign(""); setOffer(undefined); setError("");
      }}>
        {retailSites.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
    </label>
    <strong>{site.area}</strong>
    {site.stock.length ? <>
      <label className="ww-field">Building study
        <select value={plan?.site} onChange={e => {
          const id = e.target.value;
          setDesign(id);
          preview("3d", position.x, position.z, car, "lot", id);
        }}>
          {dealerPlans.map(p => <option key={p.site} value={p.site}>{p.name}{p.site === site.id ? " · local" : ""}</option>)}
        </select>
      </label>
      <p className="ww-note">{plan?.detail} Concept brief · {plan?.concept}. Catalog cars stand in for prototypes.</p>
      <label className="ww-field">For sale · sample prices
        <select value={car} onChange={e => {
          const id = site.stock.find(id => id === e.target.value)!;
          setOffer(id);
          preview("3d", position.x, position.z, id);
        }}>
          {site.stock.map(id => <option key={id} value={id}>
            {vehicleAsset(id)?.label} · {demoSpec(id).price.toLocaleString("en-US")} AVB
          </option>)}
        </select>
      </label>
      <WorldButton onPress={() => preview("3d", position.x, position.z, car, "inspect")}>
        Inspect {vehicleAsset(car)?.label} up close
      </WorldButton>
      <WorldButton selected={dream?.site === site && dream.car === car}
        onPress={() => setDream(dream?.site === site && dream.car === car ? undefined : { site, car })}>
        {dream?.site === site && dream.car === car ? "★ Dream car · unpin" : "☆ Pin dream car for this visit"}
      </WorldButton>
      <WorldButton className="ww-primary" onPress={() => preview("3d", position.x, position.z, car, "test")}>
        Test drive · {vehicleAsset(car)?.label}
      </WorldButton>
      <WorldButton onPress={() => preview("3d", position.x, position.z, car, "service")}>
        Repair service · preview
      </WorldButton>
      <p className="ww-note">Test drives switch to a closed course. Stop in the gold bay for a key handover preview. No account purchase.</p>
    </> : <p className="ww-note">22 units · 128 surface spaces. Walk up either ramp to the marquee above the fountain.</p>}
    <div className="ww-route-actions">
      <WorldButton onPress={() => preview("plan")}>Show on map</WorldButton>
      <WorldButton onPress={() => preview("3d")}>View in 3D</WorldButton>
    </div>
    <p className="ww-note">Proposed footprint · {site.width} × {site.depth} m · X {position.x.toFixed(1)} Z {position.z.toFixed(1)}</p>
    {current && active === current.preview && <>
      <div className="ww-route-curves">
        {([["West", -5, 0], ["East", 5, 0], ["North", 0, -5], ["South", 0, 5]] as const).map(([direction, dx, dz]) =>
          <WorldButton key={direction} onPress={() => preview("plan", position.x + dx, position.z + dz)}>{direction} 5 m</WorldButton>)}
      </div>
      <WorldButton onPress={() => preview("plan", site.x, site.z)}>Reset to proposed site</WorldButton>
      <p className="ww-note">Raised preview over {(current.review.high - current.review.low).toFixed(1)} m of sampled relief. Check grading and clearances after moving. Only the bounding area is saved.</p>
      <WorldButton onPress={reserve}>Reserve area in draft</WorldButton>
      <WorldButton onPress={() => setVisit(null)}>Close preview</WorldButton>
    </>}
    {error && <p role="alert" className="ww-route-error">{error}</p>}
  </>;
}
