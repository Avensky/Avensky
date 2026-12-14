import { streetAccessConnections, streetAccessKits, type StreetAccessConnection } from "../generation/streetAccess";
import { districtKits } from "../generation/districtKits";
import { resourceSites } from "../industry/resources";
import { industrialModel } from "../industry/catalog";
import { useIndustry } from "../industry/privateIndustry";
import { IndustryInstaller } from "../industry/Industry";
import { parkKits } from "../generation/parkKits";
import { circleKits } from "../generation/roundabouts";
import { turningStreetTemplates } from "../generation/turningStreets";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { assetAvailable, stagingAssetsEnabled } from "../../assets/runtimeAssets";
import { WorldButton, WorldGeometryPicture } from "../components/WorldEditorChrome";
import type { LayoutObject, V3, WorldLayout } from "../document/layoutDocument";
import { selectionBounds } from "../document/layoutScopes";
import { placeSceneKit, reusableSceneGroups, sceneKits, sceneTemplate } from "../generation/sceneKits";
import { stagingSceneryFor } from "../props/stagingScenery";
import { useValleyPreview } from "../state/excavationPreview";
import { useLayoutStore } from "../state/layoutStore";
import { activeWorldProjectId, useWorldProjectStore } from "../state/worldProjectStore";
import "./excavationTools.css";

type PlacementContext = { selectionRevision: number; parentId: string | null; base: WorldLayout };
type Review = PlacementContext & { doc: WorldLayout; groupId: string; addedPieces: LayoutObject[]; driveway?: StreetAccessConnection; origin: V3; yaw: number };

// Selection can change before the replacement layout arrives or React renders.
function isCurrentPlacement(base: WorldLayout, selectionRevision: number) {
  const { doc, projectId } = useLayoutStore.getState();
  return doc === base && projectId === activeWorldProjectId(base.map_id) &&
    selectionRevision === useWorldProjectStore.getState().selectionRevision;
}

export function SceneKitPlacement({ base, parentId, enter, streetsOnly = false }: {
  base: WorldLayout; parentId: string | null; enter: (id: string) => void; streetsOnly?: boolean;
}) {
  const [kitId, setKitId] = useState(streetsOnly ? turningStreetTemplates[0].id : sceneKits[0].id);
  const [coordinates, setCoordinates] = useState(() => {
    const { cursor, placementYaw } = useLayoutStore.getState();
    return [...cursor, placementYaw].map(String);
  });
  const [review, setReview] = useState<Review | null>(null);
  const selectionRevision = useWorldProjectStore(s => s.selectionRevision);
  const [picking, setPicking] = useState<PlacementContext | null>(null);
  const activePick = useRef<PlacementContext | null>(null);
  const pickId = useId(), previewId = useId();
  const returnFocus = useRef<string | null>(null);
  useEffect(() => {
    if (picking) document.getElementById(pickId)?.focus({ preventScroll: true });
    else if (!review && returnFocus.current) {
      document.getElementById(returnFocus.current)?.focus({ preventScroll: true });
      returnFocus.current = null;
    }
  }, [picking, review, pickId]);
  const [error, setError] = useState("");
  const cancelRef = useRef<HTMLDivElement>(null);
  const samples = useMemo(() => streetsOnly ? [] : reusableSceneGroups(base), [base, streetsOnly]);
  const currentKit = kitId.startsWith("group:") && !samples.some(s => "group:" + s.id === kitId) ? sceneKits[0].id : kitId;
  const kit = useMemo(() => sceneTemplate(base, currentKit), [base, currentKit]);
  const bounds = useMemo(() => selectionBounds({ ...base, objects: kit.objects }, kit.objects.map(o => o.id))!, [base, kit]);
  const services=useMemo(()=>[...new Set(resourceSites(kit.objects).map(s=>s.service))],[kit]);
  const usesPack=kit.objects.some(o=>industrialModel(o.piece));
  const art=useIndustry(usesPack);
  const detailedArtMissing = kit.objects.some(member => {
    if(industrialModel(member.piece)&&art.file)return false;
    const staged = stagingSceneryFor(member.piece);
    return staged && (!stagingAssetsEnabled || !staged.urls.some(assetAvailable));
  });
  const currentBuilding = base.groups?.find(g => g.id === parentId && g.kind === "building");
  const pending = review ?? picking;
  if (pending && (base !== pending.base || parentId !== pending.parentId || selectionRevision !== pending.selectionRevision)) {
    setReview(null);
    setPicking(null);
    setError("The map changed. Preview this placement again.");
  }
  const adjust = useCallback(() => {
    // A second input can arrive before React removes the confirmation button.
    if (useValleyPreview.getState().preview === review) useValleyPreview.setState({ preview: null });
    returnFocus.current = previewId;
    setReview(null);
  }, [review, previewId]);
  useEffect(() => {
    if (!review || base !== review.base) return;
    useValleyPreview.setState({ preview: review });
    const cancel = (e: Event) => { e.preventDefault(); adjust(); };
    window.addEventListener("avenlab:cancel-authoring", cancel);
    cancelRef.current?.querySelector<HTMLElement>('button, [role="button"]')?.focus({ preventScroll: true });
    return () => {
      window.removeEventListener("avenlab:cancel-authoring", cancel);
      if (useValleyPreview.getState().preview === review) useValleyPreview.setState({ preview: null });
    };
  }, [base, review, adjust]);

  const finishPick = useCallback((context: PlacementContext, focusId: string) => {
    if (activePick.current !== context) return false;
    activePick.current = null;
    returnFocus.current = focusId;
    setPicking(null);
    return true;
  }, []);
  useEffect(() => {
    if (!picking) return;
    const picked = (event: Event) => {
      if (!isCurrentPlacement(picking.base, picking.selectionRevision) || !finishPick(picking, previewId)) return;
      const [x, z] = (event as CustomEvent<[number, number]>).detail;
      event.preventDefault();
      setCoordinates(values => [String(x), values[1], String(z), values[3]]);
      setError("");
    };
    const cancel = (e: Event) => { if (finishPick(picking, pickId)) e.preventDefault(); };
    window.addEventListener("avenlab:pick-scene-site", picked);
    window.addEventListener("avenlab:cancel-authoring", cancel);
    return () => {
      window.removeEventListener("avenlab:pick-scene-site", picked);
      window.removeEventListener("avenlab:cancel-authoring", cancel);
    };
  }, [picking, pickId, previewId, finishPick]);

  function preview() {
    try {
      const [x, y, z, yaw] = coordinates.map(value => value.trim() ? Number(value) : NaN);
      const { magnet, magnetRadius } = useLayoutStore.getState();
      if (!isCurrentPlacement(base, selectionRevision)) {
        setError("Project changed. Wait for the map to load and preview again.");
        return;
      }
      const placement = placeSceneKit(base, currentKit, parentId, [x, y, z], yaw, magnet ? magnetRadius : 0);
      const { layout, groupId, origin, yaw: placedYaw } = placement;
      const addedPieces = layout.objects.slice(base.objects.length);
      const driveway = streetAccessKits.some(entry => entry.id === currentKit)
        ? streetAccessConnections(addedPieces).find(connection => connection.kind === "driveway")
        : undefined;
      useLayoutStore.setState({ placing: null, selected: null, view: "plan" });
      setReview({ selectionRevision, parentId, base, doc: layout, groupId, origin, yaw: placedYaw, addedPieces, driveway });
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to place this scene.");
    }
  }
  function apply() {
    const state = useLayoutStore.getState();
    if (!review || !isCurrentPlacement(review.base, review.selectionRevision) ||
        useValleyPreview.getState().preview !== review) return;
    state.commit(review.doc, "Placed " + kit.name + ". Undo removes this placement.");
    enter(review.groupId);
  }
  function editCoordinate(i: number, value: string) {
    setCoordinates(values => values.map((v, j) => j === i ? value : v));
    setError("");
  }
  return <div className="ww-route ww-scene-kit">
    <label className="ww-route-field">Scene
      <select value={currentKit} disabled={!!review} onChange={e => { setKitId(e.target.value); setError(""); }}>
        <optgroup label="Street junctions">{[...turningStreetTemplates,...circleKits].map(entry =>
          <option key={entry.id} value={entry.id}>{entry.name}</option>)}</optgroup>
        <optgroup label="Street access and parking">{streetAccessKits.map(entry =>
          <option key={entry.id} value={entry.id}>{entry.name}</option>)}</optgroup>
        {!streetsOnly && <><optgroup label="Freight, industry and city services">{districtKits.filter(k=>!k.id.startsWith("park-")).map(entry =>
          <option key={entry.id} value={entry.id}>{entry.name}</option>)}</optgroup>
        <optgroup label="Parks and lake drives">{[...districtKits.filter(k=>k.id.startsWith("park-")),...parkKits].map(entry =>
          <option key={entry.id} value={entry.id}>{entry.name}</option>)}</optgroup>
        <optgroup label="Scene kits">{sceneKits.map(entry =>
          <option key={entry.id} value={entry.id}>{entry.name}</option>)}</optgroup></>}
        {samples.length > 0 && <optgroup label="Copy from this map">{samples.map(group =>
          <option key={group.id} value={"group:" + group.id}>{group.name} · {group.objectIds.length} pieces ({group.id})</option>)}</optgroup>}
      </select>
    </label>
    {!!services.length && <p className="ww-route-note">Resource sites · {services.join(" · ")}</p>}
    {usesPack && <IndustryInstaller/>}
    <WorldGeometryPicture objects={kit.objects} label={kit.name + " arrangement"}/>
    <div className="ww-route-summary"><strong>{kit.objects.length} editable pieces</strong>
      <span>{Math.ceil(bounds.max[0] - bounds.min[0])} × {Math.ceil(bounds.max[2] - bounds.min[2])} m</span></div>
    <p className="ww-route-note">{kit.use}</p>
    {detailedArtMissing && <p className="ww-route-note">Some models use simplified shapes in this build. The saved scene retains their detailed asset IDs.</p>}
    {review ? <>
      <div className="ww-route-summary"><span>X {+review.origin[0].toFixed(2)} · Y {+review.origin[1].toFixed(2)} · Z {+review.origin[2].toFixed(2)} · {+review.yaw.toFixed(1)}°</span></div>
      {review.driveway && <div className="ww-route-summary" data-connection-id={review.driveway.id}>
        <strong>Driveway mouth · {review.driveway.width} m wide</strong>
        <span>X {+review.driveway.position[0].toFixed(2)} · Y {+review.driveway.position[1].toFixed(2)} · Z {+review.driveway.position[2].toFixed(2)} · outward {+review.driveway.yaw.toFixed(1)}°</span>
      </div>}
      <div className="ww-route-actions" ref={cancelRef}>
        <WorldButton onPress={adjust}>Adjust placement</WorldButton>
        <WorldButton className="ww-primary" onPress={apply}>{kit.sourceId ? "Place copy" : currentBuilding ? "Add to building" : "Place scene"}</WorldButton>
      </div>
    </> : picking ? <>
      <p className="ww-route-note" role="status">Click or tap the plan to set the scene anchor.</p>
      <WorldButton id={pickId} onPress={() => { finishPick(picking, pickId); }}>Cancel site selection</WorldButton>
    </> : <>
      <div className="ww-route-curves">{["X (m)", "Y (m)", "Z (m)", "Rotation (°)"].map((label, i) =>
        <label key={label} className="ww-route-field">{label}
          <input type="number" step={i === 3 ? 15 : 1} value={coordinates[i]}
            onChange={e => editCoordinate(i, e.target.value)}/>
        </label>)}</div>
      <div className="ww-route-actions"><WorldButton id={pickId} onPress={() => {
        const context = { base, parentId, selectionRevision };
        activePick.current = context;
        useLayoutStore.setState({ view: "plan", placing: null, navigation: "orbit" });
        setPicking(context);
      }}>Pick on plan</WorldButton>
      <WorldButton onPress={() => {
        const cursor: V3 = useLayoutStore.getState().cursor;
        setCoordinates([...cursor.map(String), coordinates[3]]); setError("");
      }}>Use editor cursor</WorldButton></div>
      <WorldButton id={previewId} className="ww-primary" onPress={preview}>Preview on plan</WorldButton>
    </>}
    {error && <p className="ww-route-error" role="alert">{error}</p>}
  </div>;
}
