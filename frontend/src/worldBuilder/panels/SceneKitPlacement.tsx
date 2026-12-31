import { furnishings, furnishingFor } from "../generation/furnishing";
import { circleKits } from "../generation/roundabouts";
import { turningStreetTemplates } from "../generation/turningStreets";
import { useEffect, useMemo, useRef, useState } from "react";
import { assetAvailable, stagingAssetsEnabled } from "../../assets/runtimeAssets";
import { WorldButton, WorldGeometryPicture } from "../components/WorldEditorChrome";
import type { LayoutObject, V3, WorldLayout } from "../document/layoutDocument";
import { selectionBounds } from "../document/layoutScopes";
import { previewSceneKit, reusableSceneGroups, sceneKits, sceneTemplate, SHOPPING_MALL_SCENE_ID } from "../generation/sceneKits";
import { buildStreetBlock, streetPresets, streetRecipe, type StreetRecipe } from "../generation/streetBlock";
import { previewStreetBlock } from "../generation/placeStreetBlock";
import { StreetBlockControls } from "./StreetBlockControls";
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
import "./excavationTools.css";

type Review = { previewOnly?: string; base: WorldLayout; doc: WorldLayout; groupId: string; addedPieces: LayoutObject[]; origin: V3; yaw: number; parentId: string | null };
const streetId = "street-block";
const streetKey = "avensky.street-block.v1";
const noObjects: LayoutObject[] = [];

function streetChoice(recipe: StreetRecipe) {
  try { return {recipe, template: buildStreetBlock(recipe)}; }
  catch (e) { return {recipe, error: e instanceof Error ? e.message : "Check the street settings."}; }
}

function lastStreetChoice() {
  try {
    const value = localStorage.getItem(streetKey);
    if (value) {
      const restored = streetChoice(streetRecipe(JSON.parse(value)));
      if (restored.template) return restored;
    }
  } catch { /* Invalid settings and unavailable storage both use the first preset. */ }
  return streetChoice(streetPresets[0].recipe);
}

export function SceneKitPlacement({ base, parentId, enter, startStreet = false }: {
  base: WorldLayout; parentId: string | null; enter: (id: string) => void; startStreet?: boolean;
}) {
  const [kitId, setKitId] = useState(startStreet ? streetId : sceneKits[0].id);
  const [choice, setChoice] = useState(() => startStreet ? lastStreetChoice() : null);
  const [coordinates, setCoordinates] = useState(() => {
    const { cursor, placementYaw } = useLayoutStore.getState();
    return [...cursor, placementYaw].map(String);
  });
  const [review, setReview] = useState<Review | null>(null);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState("");
  const cancelRef = useRef<HTMLDivElement>(null);
  const samples = useMemo(() => reusableSceneGroups(base), [base]);
  const currentKit = kitId.startsWith("group:") && !samples.some(s => "group:" + s.id === kitId) ? sceneKits[0].id : kitId;
  const street = currentKit === streetId ? choice : null;
  useEffect(() => {
    if (!street?.template) return;
    try { localStorage.setItem(streetKey, JSON.stringify(street.recipe)); }
    catch { /* Keep the street editable if device storage is unavailable. */ }
  }, [street]);
  const kit = useMemo(() => street ? street.template : sceneTemplate(base, currentKit), [base, currentKit, street]);
  const objects = kit?.objects ?? noObjects;
  const furniture = furnishingFor(currentKit);
  const usesMall = objects.some(member => member.model?.asset === SHOPPING_MALL_ID);
  const mallDeliveryAvailable = shoppingMallDeliveryAvailable();
  const mallReady = useShoppingMallReady(usesMall);
  const mallPending = usesMall && !mallReady;
  const usesCornerHotel = usesCornerHotelAccess(objects);
  const cornerHotelDelivered = cornerHotelAccessDelivered();
  const cornerHotelReady = useCornerHotelAccessReady(usesCornerHotel);
  const cornerHotelPending = usesCornerHotel && !cornerHotelReady;
  const bounds = useMemo(() => street ? null : selectionBounds({ ...base, objects }, objects.map(o => o.id)), [base, objects, street]);
  const detailedArtMissing = objects.some(member => {
    const staged = stagingSceneryFor(member.piece);
    return staged && (!stagingAssetsEnabled || !staged.urls.some(assetAvailable));
  });
  const house16Ready = useHouse16Ready();
  const house16 = includesHouse16(objects);
  const housePending = house16 && !house16Ready;
  const loftArtMissing = objects.some(member => member.model &&
    isLoftInterior13Asset(member.model.asset) && !assetAvailable(modelAsset(member.model.asset)!.lods[0].url));
  const currentBuilding = base.groups?.find(g => g.id === parentId && g.kind === "building");
  if (review && (base !== review.base || parentId !== review.parentId)) {
    setReview(null);
    setError("The map changed. Preview this placement again.");
  }
  useEffect(() => {
    if (!review || base !== review.base || parentId !== review.parentId) return;
    useValleyPreview.setState({ preview: review });
    const cancel = (e: Event) => { e.preventDefault(); setReview(null); };
    window.addEventListener("avenlab:cancel-authoring", cancel);
    cancelRef.current?.querySelector<HTMLElement>('button, [role="button"]')?.focus({ preventScroll: true });
    return () => {
      window.removeEventListener("avenlab:cancel-authoring", cancel);
      if (useValleyPreview.getState().preview === review) useValleyPreview.setState({ preview: null });
    };
  }, [base, parentId, review]);

  useEffect(() => {
    if (!picking) return;
    const picked = (event: Event) => {
      const [x, z] = (event as CustomEvent<[number, number]>).detail;
      event.preventDefault();
      setCoordinates(values => [String(x), values[1], String(z), values[3]]);
      setPicking(false); setError("");
    };
    const cancel = (e: Event) => { e.preventDefault(); setPicking(false); };
    window.addEventListener("avenlab:pick-scene-site", picked);
    window.addEventListener("avenlab:cancel-authoring", cancel);
    return () => {
      window.removeEventListener("avenlab:pick-scene-site", picked);
      window.removeEventListener("avenlab:cancel-authoring", cancel);
    };
  }, [picking]);

  function preview(findNearby = false) {
    if (!kit || review) return;
    try {
      if (house16 && !house16Available()) throw Error("Choose House16.glb before previewing.");
      if (loftArtMissing) throw Error("The loft model pack is not available in this build yet.");
      if (usesCornerHotel && !cornerHotelAccessAvailable()) throw Error("Corner Hotel is not ready to place yet.");
      if (usesMall && !shoppingMallAvailable()) throw Error("The shopping mall is not ready to place yet.");
      const [x, y, z, yaw] = coordinates.map(value => value.trim() ? Number(value) : NaN);
      const { magnet, magnetRadius } = useLayoutStore.getState();
      const placement = street?.template
        ? previewStreetBlock(base, street.template, parentId, [x, y, z], yaw, magnet ? magnetRadius : 0)
        : previewSceneKit(base, currentKit, parentId, [x, y, z], yaw, magnet ? magnetRadius : 0, findNearby);
      const { layout, groupId, origin, yaw: placedYaw } = placement;
      useLayoutStore.setState({ placing: null, selected: null, view: "plan" });
      if (findNearby) setCoordinates([...origin, placedYaw].map(String));
      setPicking(false);
      setReview({ base, doc: layout, groupId, parentId, origin, yaw: placedYaw, previewOnly: placement.previewOnly?.reason,
        addedPieces: placement.previewOnly?.objects ?? layout.objects.slice(base.objects.length) });
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to place this scene.");
    }
  }
  function apply() {
    const state = useLayoutStore.getState();
    if (!kit || review?.parentId !== parentId) return;
    if ((house16 && !house16Available()) || loftArtMissing || !review || review.previewOnly || state.doc !== review.base || useValleyPreview.getState().preview !== review) return;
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
  return <div className="ww-route ww-scene-kit" data-street={!!street}>
    <label className="ww-route-field">Scene
      <select value={currentKit} disabled={!!review || picking} onChange={e => {
        if (e.target.value === streetId && !choice) setChoice(lastStreetChoice());
        setKitId(e.target.value);
        setError("");
      }}>
        <optgroup label="Furnish a room">{furnishings.map(entry =>
          <option key={entry.id} value={entry.id}>{entry.name}</option>)}</optgroup>
        <optgroup label="Street junctions">
          <option value={streetId}>Streets &amp; blocks</option>
          {[...turningStreetTemplates, ...circleKits].map(entry =>
          <option key={entry.id} value={entry.id}>{entry.name}</option>)}</optgroup>
        <optgroup label="Scene kits">{sceneKits.filter(entry => !furnishingFor(entry.id)).map(entry =>
          <option key={entry.id} value={entry.id} disabled={(entry.id === SHOPPING_MALL_SCENE_ID && !mallDeliveryAvailable)
            || (entry.id === CORNER_HOTEL_ACCESS && !cornerHotelDelivered)}>{entry.name}</option>)}</optgroup>
        {samples.length > 0 && <optgroup label="Copy from this map">{samples.map(group =>
          <option key={group.id} value={"group:" + group.id} disabled={(!mallDeliveryAvailable && base.objects.some(member => group.objectIds.includes(member.id) && member.model?.asset === SHOPPING_MALL_ID))
            || (!cornerHotelDelivered && usesCornerHotelAccess(base.objects.filter(member => group.objectIds.includes(member.id))))}>{group.name} · {group.objectIds.length} pieces ({group.id})</option>)}</optgroup>}
      </select>
    </label>
    {street?.template && <div className="ww-route-summary" role="status" aria-label="Street dimensions">
      <strong>{street.template.spaces} parking {street.template.spaces === 1 ? "space" : "spaces"}</strong>
      <span>{+street.template.width.toFixed(2)} m wide · {+street.template.length.toFixed(2)} m total</span>
    </div>}
    {street && !review && !picking && <StreetBlockControls recipe={street.recipe} valid={!!kit} yaw={Number(coordinates[3]) || 0}
      change={(value, plan) => {
        setChoice(plan ?? streetChoice(value));
        if (plan?.yaw !== undefined) editCoordinate(3, String(plan.yaw));
        setError("");
      }}/>}
    {street?.error && <p className="ww-route-error" role="alert">{street.error}</p>}
    {kit && !(street && (picking || review)) && <>
      <WorldGeometryPicture objects={objects} label={kit.name + " arrangement"}/>
      <div className="ww-route-summary"><strong>{objects.length} editable pieces</strong>
        {bounds && <span>{Math.ceil(bounds.max[0] - bounds.min[0])} × {Math.ceil(bounds.max[2] - bounds.min[2])} m</span>}</div>
      <p className="ww-route-note">{kit.use}</p>
    </>}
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
      {review.previewOnly && <p className="ww-route-note" role="status">{review.previewOnly}</p>}
      <div className="ww-route-actions" ref={cancelRef}>
        <WorldButton onPress={() => setReview(null)}>Adjust placement</WorldButton>
        <WorldButton className="ww-primary" disabled={!kit || !!review.previewOnly || housePending || loftArtMissing || mallPending || cornerHotelPending} onPress={apply}>{street ? "Place street" : kit?.sourceId ? "Place copy" : currentBuilding ? "Add to building" : "Place scene"}</WorldButton>
      </div>
    </> : picking ? <>
      <p className="ww-route-note" role="status">Click or tap the plan to set the scene anchor.</p>
      <WorldButton onPress={() => setPicking(false)}>Cancel site selection</WorldButton>
    </> : <>
      <div className="ww-route-curves">{["X (m)", "Y (m)", "Z (m)", "Rotation (°)"].map((label, i) =>
        <label key={label} className="ww-route-field">{label}
          <input type="number" step={i === 3 ? 15 : 1} value={coordinates[i]}
            onChange={e => editCoordinate(i, e.target.value)}/>
        </label>)}</div>
      <div className="ww-route-actions"><WorldButton onPress={() => {
        useLayoutStore.setState({ view: "plan", placing: null, navigation: "orbit" }); setPicking(true);
      }}>Pick on plan</WorldButton>
      <WorldButton onPress={() => {
        const cursor: V3 = useLayoutStore.getState().cursor;
        setCoordinates([...cursor.map(String), coordinates[3]]); setError("");
      }}>Use editor cursor</WorldButton></div>
      <WorldButton className="ww-primary" disabled={!kit || housePending || loftArtMissing || mallPending || cornerHotelPending} onPress={() => preview()}>Preview on plan</WorldButton>
      {furniture && <WorldButton disabled={loftArtMissing} onPress={() => preview(true)}>Find nearby space</WorldButton>}
    </>}
    {error && <p className="ww-route-error" role="alert">{error}</p>}
  </div>;
}
