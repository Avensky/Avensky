import { streetAccessConnections, streetAccessKits, type StreetAccessConnection } from "../generation/streetAccess";
import { districtKits } from "../generation/districtKits";
import { resourceSites } from "../industry/resources";
import { industrialModel } from "../industry/catalog";
import { useIndustry } from "../industry/privateIndustry";
import { IndustryInstaller } from "../industry/Industry";
import { parkKits } from "../generation/parkKits";
import { circleKits } from "../generation/roundabouts";
import { furnishings, furnishingFor } from "../generation/furnishing";
import { turningStreetTemplates } from "../generation/turningStreets";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { assetAvailable, stagingAssetsEnabled } from "../../assets/runtimeAssets";
import { WorldButton, WorldGeometryPicture } from "../components/WorldEditorChrome";
import type { LayoutObject, V3, WorldLayout } from "../document/layoutDocument";
import { selectionBounds } from "../document/layoutScopes";
import { placeSceneKit, reusableSceneGroups, sceneKits, sceneTemplate, SHOPPING_MALL_SCENE_ID } from "../generation/sceneKits";
import { shoppingMallAvailable, shoppingMallDeliveryAvailable, useShoppingMallReady } from "../models/shoppingMallArt";
import { SHOPPING_MALL_ID } from "../models/shoppingMallCatalog";
import { stagingSceneryFor } from "../props/stagingScenery";
import { modelAsset } from "../models/modelCatalog";
import { includesHouse16 } from "../models/modernHouse16";
import { house16Available, house16Delivered, loadHouse16, useHouse16Ready } from "../models/modernHouse16Art";
import { isLoftInterior13Asset } from "../models/loftInterior13";
import { CORNER_HOTEL_ACCESS, usesCornerHotelAccess } from "../models/cornerHotelAccess";
import { cornerHotelAccessAvailable, cornerHotelAccessDelivered, useCornerHotelAccessReady } from "../models/cornerHotelAccessArt";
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
  const furniture = furnishingFor(currentKit);
  const usesMall = kit.objects.some(member => member.model?.asset === SHOPPING_MALL_ID);
  const mallDeliveryAvailable = shoppingMallDeliveryAvailable();
  const mallReady = useShoppingMallReady(usesMall);
  const mallPending = usesMall && !mallReady;
  const usesCornerHotel = usesCornerHotelAccess(kit.objects);
  const cornerHotelDelivered = cornerHotelAccessDelivered();
  const cornerHotelReady = useCornerHotelAccessReady(usesCornerHotel);
  const cornerHotelPending = usesCornerHotel && !cornerHotelReady;
  const bounds = useMemo(() => selectionBounds({ ...base, objects: kit.objects }, kit.objects.map(o => o.id))!, [base, kit]);
  const services=useMemo(()=>[...new Set(resourceSites(kit.objects).map(s=>s.service))],[kit]);
  const usesPack=kit.objects.some(o=>industrialModel(o.piece));
  const art=useIndustry(usesPack);
  const detailedArtMissing = kit.objects.some(member => {
    if(industrialModel(member.piece)&&art.file)return false;
    const staged = stagingSceneryFor(member.piece);
    return staged && (!stagingAssetsEnabled || !staged.urls.some(assetAvailable));
  });
  const house16Ready = useHouse16Ready();
  const house16 = includesHouse16(kit.objects);
  const housePending = house16 && !house16Ready;
  const loftArtMissing = kit.objects.some(member => member.model &&
    isLoftInterior13Asset(member.model.asset) && !assetAvailable(modelAsset(member.model.asset)!.lods[0].url));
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

  function preview(findNearby = false) {
    try {
      if (house16 && !house16Available()) throw Error("Choose House16.glb before previewing.");
      if (loftArtMissing) throw Error("The loft model pack is not available in this build yet.");
      if (usesCornerHotel && !cornerHotelAccessAvailable()) throw Error("Corner Hotel is not ready to place yet.");
      if (usesMall && !shoppingMallAvailable()) throw Error("The shopping mall is not ready to place yet.");
      const [x, y, z, yaw] = coordinates.map(value => value.trim() ? Number(value) : NaN);
      const { magnet, magnetRadius } = useLayoutStore.getState();
      if (!isCurrentPlacement(base, selectionRevision)) {
        setError("Project changed. Wait for the map to load and preview again.");
        return;
      }
      const placement = placeSceneKit(base, currentKit, parentId, [x, y, z], yaw, magnet ? magnetRadius : 0, findNearby);
      const { layout, groupId, origin, yaw: placedYaw } = placement;
      const addedPieces = layout.objects.slice(base.objects.length);
      const driveway = streetAccessKits.some(entry => entry.id === currentKit)
        ? streetAccessConnections(addedPieces).find(connection => connection.kind === "driveway")
        : undefined;
      useLayoutStore.setState({ placing: null, selected: null, view: "plan" });
      if (findNearby) setCoordinates([...origin, placedYaw].map(String));
      setPicking(null);
      setReview({ selectionRevision, parentId, base, doc: layout, groupId, origin, yaw: placedYaw, addedPieces, driveway });
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to place this scene.");
    }
  }
  function apply() {
    const state = useLayoutStore.getState();
    if ((house16 && !house16Available()) || loftArtMissing || !review || !isCurrentPlacement(review.base, review.selectionRevision) || useValleyPreview.getState().preview !== review) return;
    if (usesCornerHotel && !cornerHotelAccessAvailable()) {
      setError("Corner Hotel is not ready to place yet.");
      return;
    }
    if (usesMall && !shoppingMallAvailable()) {
      setError("The shopping mall is not ready to place yet.");
      return;
    }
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
        {!streetsOnly && <optgroup label="Furnish a room">{furnishings.map(entry =>
          <option key={entry.id} value={entry.id}>{entry.name}</option>)}</optgroup>}
        <optgroup label="Street junctions">{[...turningStreetTemplates,...circleKits].map(entry =>
          <option key={entry.id} value={entry.id}>{entry.name}</option>)}</optgroup>
        <optgroup label="Street access and parking">{streetAccessKits.map(entry =>
          <option key={entry.id} value={entry.id}>{entry.name}</option>)}</optgroup>
        {!streetsOnly && <><optgroup label="Freight, industry and city services">{districtKits.filter(k=>!k.id.startsWith("park-")).map(entry =>
          <option key={entry.id} value={entry.id}>{entry.name}</option>)}</optgroup>
        <optgroup label="Parks and lake drives">{[...districtKits.filter(k=>k.id.startsWith("park-")),...parkKits].map(entry =>
          <option key={entry.id} value={entry.id}>{entry.name}</option>)}</optgroup>
        <optgroup label="Scene kits">{sceneKits.filter(entry => !furnishingFor(entry.id)).map(entry =>
          <option key={entry.id} value={entry.id} disabled={(entry.id === SHOPPING_MALL_SCENE_ID && !mallDeliveryAvailable)
            || (entry.id === CORNER_HOTEL_ACCESS && !cornerHotelDelivered)}>{entry.name}</option>)}</optgroup>
        {samples.length > 0 && <optgroup label="Copy from this map">{samples.map(group =>
          <option key={group.id} value={"group:" + group.id} disabled={(!mallDeliveryAvailable && base.objects.some(member => group.objectIds.includes(member.id) && member.model?.asset === SHOPPING_MALL_ID))
            || (!cornerHotelDelivered && usesCornerHotelAccess(base.objects.filter(member => group.objectIds.includes(member.id))))}>{group.name} · {group.objectIds.length} pieces ({group.id})</option>)}</optgroup>}
        </>}
      </select>
    </label>
    {!!services.length && <p className="ww-route-note">Resource sites · {services.join(" · ")}</p>}
    {usesPack && <IndustryInstaller/>}
    <WorldGeometryPicture objects={kit.objects} label={kit.name + " arrangement"}/>
    <div className="ww-route-summary"><strong>{kit.objects.length} editable pieces</strong>
      <span>{Math.ceil(bounds.max[0] - bounds.min[0])} × {Math.ceil(bounds.max[2] - bounds.min[2])} m</span></div>
    <p className="ww-route-note">{kit.use}</p>
    {furniture && <p className="ww-route-note">{review
      ? "Standing spaces checked. Confirm floor support and the route to the door."
      : "Check this spot or try nearby positions up to 1 m away at the same height."}</p>}
    {mallPending && <p className="ww-route-note">Shopping mall is not ready to place yet.</p>}
    {cornerHotelPending && <p className="ww-route-note" role="status">Corner Hotel is not ready to place yet.</p>}
    {detailedArtMissing && <p className="ww-route-note">Some models use simplified shapes in this build. The saved scene retains their detailed asset IDs.</p>}
    {house16 && !house16Delivered() && (housePending ?
      <label className="ww-route-field">Open House16.glb for this tab
        <input type="file" accept=".glb" onChange={async event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (!file) return;
          setError("");
          try { await loadHouse16(file); }
          catch (error) { setError(error instanceof Error ? error.message : "Could not open this file."); }
        }}/>
        <span>The file stays on your device. Only the prepared 19.8 MB file works here.</span>
      </label> :
      <p className="ww-route-note" role="status">House 16 is ready in this tab. You can edit the draft. Live testing requires the private release.</p>)}
    {loftArtMissing && <p className="ww-route-note" role="status">Loft Interior 13 is awaiting its model pack. Placement is unavailable in this build.</p>}
    {review ? <>
      <div className="ww-route-summary"><span>X {+review.origin[0].toFixed(2)} · Y {+review.origin[1].toFixed(2)} · Z {+review.origin[2].toFixed(2)} · {+review.yaw.toFixed(1)}°</span></div>
      {review.driveway && <div className="ww-route-summary" data-connection-id={review.driveway.id}>
        <strong>Driveway mouth · {review.driveway.width} m wide</strong>
        <span>X {+review.driveway.position[0].toFixed(2)} · Y {+review.driveway.position[1].toFixed(2)} · Z {+review.driveway.position[2].toFixed(2)} · outward {+review.driveway.yaw.toFixed(1)}°</span>
      </div>}
      <div className="ww-route-actions" ref={cancelRef}>
        <WorldButton onPress={adjust}>Adjust placement</WorldButton>
        <WorldButton className="ww-primary" disabled={housePending || loftArtMissing || mallPending || cornerHotelPending} onPress={apply}>{kit.sourceId ? "Place copy" : currentBuilding ? "Add to building" : "Place scene"}</WorldButton>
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
      <WorldButton id={previewId} className="ww-primary" disabled={housePending || loftArtMissing || mallPending || cornerHotelPending} onPress={() => preview()}>Preview on plan</WorldButton>
      {furniture && <WorldButton disabled={loftArtMissing} onPress={() => preview(true)}>Find nearby space</WorldButton>}
    </>}
    {error && <p className="ww-route-error" role="alert">{error}</p>}
  </div>;
}
