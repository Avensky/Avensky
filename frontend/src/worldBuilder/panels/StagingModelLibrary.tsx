import { OrbitControls, PerspectiveCamera } from "@react-three/drei";
import { Canvas, useFrame, useLoader } from "@react-three/fiber";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { AnimationMixer, Box3, Group, Mesh, Vector3, type Object3D } from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { embeddedTextureImages } from "../../assets/embeddedTextureImages";
import { aircraftTiers, createAircraftReader } from "../../assets/aircraftTransfer";
import { assetAvailable, assetReleaseId, assetUrl } from "../../assets/runtimeAssets";
import { AssetBoundary } from "../../components/debugger/AssetBoundary";
import { GameButton } from "../../components/GameButton";
import { useMenuPressOwner } from "../../components/menus/useMenuPressOwner";
import { disposeVehicleAsset } from "../../game/preview/disposeVehicleAsset";
import { prepareHarborRib } from "../../vehicles/harborRibModel";
import { stagingCraftModels } from "../../vehicles/stagingCraftModels";
import catalog from "../../../scripts/staging-world-models.json";
import { WorldButton } from "../components/WorldEditorChrome";
import { MODEL_ASSETS } from "../models/modelCatalog";
import { GarageGLTFLoader } from "../models/garageLoader";
import { shoppingMallDeliveryAvailable, useShoppingMallReady } from "../models/shoppingMallArt";
import { fittedCityBuildings, timesSquareFit } from "../models/timesSquareFit.mjs";
import { TimesSquarePickSurfaces } from "../props/TimesSquareSurfaces";
import { timesSquareModel } from "../props/timesSquareSource";
import { useEditorPalette } from "../state/editorPreferences";
import { ModelPreviewStage } from "./ModelPreviewStage";
import {
  filterInspectionEntries, inspectionCatalog, inspectionDimensions, inspectionObject,
  MALL_PREVIEW_PIECE, type InspectionEntry, type InspectionModel,
} from "./inspectionCatalog";
import "./stagingModelLibrary.css";

type LoadResult = { model: InspectionModel; gltf: GLTF | null; scene: Object3D | null; size?: number[] };
type PrefabEntry = Extract<InspectionEntry, { kind: "prefab" }>;
const PieceModel = lazy(() => import("../scene/LayoutMeshes").then(module => ({default:module.PieceModel})));

function PreviewModel({ gltf, scene, animate, children }: { gltf: GLTF; scene: Object3D; animate: boolean; children?: ReactNode }) {
  const mixer = useMemo(() => new AnimationMixer(scene), [scene]);
  const framing = useMemo(() => {
    const bounds = new Box3().setFromObject(scene);
    if (bounds.isEmpty()) return { scale: 1, position: new Vector3() };
    const size = bounds.getSize(new Vector3());
    const scale = 3 / Math.max(size.x, size.y, size.z, 0.001);
    return { scale, position: bounds.getCenter(new Vector3()).multiplyScalar(-scale) };
  }, [scene]);
  useEffect(() => {
    const clip = gltf.animations[0];
    if (!clip) return;
    const action = mixer.clipAction(clip);
    action.play();
    return () => { action.stop(); mixer.uncacheRoot(scene); };
  }, [gltf, mixer, scene]);
  useFrame((_, delta) => { if (animate) mixer.update(Math.min(delta, 0.1)); });
  return <group position={framing.position} scale={framing.scale}><primitive object={scene}/>{children}</group>;
}

async function inspectionBytes(url: string, signal: AbortSignal) {
  const response = await fetch(assetUrl(url), { signal, credentials: "same-origin" });
  if (!response.ok) throw new Error("Could not load the selected model.");
  return response.arrayBuffer();
}

function ModelPreview({ model, readAircraft }: { model: InspectionModel; readAircraft?: ReturnType<typeof createAircraftReader> }) {
  const [result, setResult] = useState<LoadResult | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [view, setView] = useState(0);
  const [paused, setPaused] = useState(false);
  const [buildingId, setBuildingId] = useState("");
  const building = fittedCityBuildings.get(buildingId);
  const palette = useEditorPalette();
  useEffect(() => {
    const controller = new AbortController();
    let owned: GLTF | undefined;
    const timeout = setTimeout(() => {
      controller.abort();
      setResult({model, gltf:null, scene:null});
    }, 45000);
    void (async () => {
      try {
        const bytes = readAircraft ? (await readAircraft(model.url, controller.signal)).bytes
          : await inspectionBytes(model.url, controller.signal);
        if (controller.signal.aborted) return;
        const gltf = await new GLTFLoader().register(embeddedTextureImages).parseAsync(bytes, "");
        if (controller.signal.aborted) { disposeVehicleAsset(gltf.scene); return; }
        owned = gltf;
        const scene = model.placement?.id === "stage-harbor-rib" ? prepareHarborRib(gltf.scene) : gltf.scene;
        setResult({ model, gltf, scene, size: new Box3().setFromObject(scene).getSize(new Vector3()).toArray() });
      } catch {
        if (owned) { disposeVehicleAsset(owned.scene); owned = undefined; }
        if (!controller.signal.aborted) setResult({ model, gltf: null, scene: null });
      } finally {
        clearTimeout(timeout);
      }
    })();
    return () => { clearTimeout(timeout); controller.abort(); if (owned) disposeVehicleAsset(owned.scene); };
  }, [model, attempt, readAircraft]);
  const current = result?.model === model ? result : null;
  const gltf = current?.gltf;
  const backdrop = model.url === timesSquareModel.url;
  const animated = Boolean(gltf?.animations.length);
  const animate = animated && !paused;
  return <>
    <div className="ww-staging-viewport" aria-label={"3D preview of " + model.label} aria-busy={!current}>
      {!current && <p role="status">Loading {model.label}…</p>}
      {current && !gltf && <div role="alert">
        <p>Could not load {model.label}. You can retry or choose another item.</p>
        <WorldButton onPress={() => { setResult(null); setAttempt(value => value + 1); }}>Retry preview</WorldButton>
      </div>}
      {gltf && current?.scene && <Canvas frameloop={animate ? "always" : "demand"} dpr={[1, 1.5]} gl={{ antialias: true }}
        fallback={<p>3D preview is unavailable on this device.</p>}>
        <color attach="background" args={[palette.background]}/>
        <PerspectiveCamera key={"camera-" + view} makeDefault position={backdrop ? [2.5, 1.9, 3] : [4, 3, 4.8]} fov={43} near={0.02} far={100}/>
        <OrbitControls key={"orbit-" + view} makeDefault minDistance={backdrop ? .15 : 1.2} maxDistance={15}/>
        <hemisphereLight args={["#f1f6ff", "#39465a", 2]}/>
        <directionalLight position={[3, 5, 4]} intensity={3}/>
        <PreviewModel gltf={gltf} scene={current.scene} animate={animate}>
          {backdrop && <TimesSquarePickSurfaces building={buildingId} onPick={setBuildingId}/>}
        </PreviewModel>
      </Canvas>}
    </div>
    <div className="ww-staging-view-controls" aria-label="Preview controls">
      <span className="ww-staging-view-label">Materials</span>
      <WorldButton disabled={!gltf} onPress={() => setView(value => value + 1)}>Reset view</WorldButton>
      {animated && <WorldButton onPress={() => setPaused(value => !value)}>{paused ? "Play motion" : "Pause motion"}</WorldButton>}
    </div>
    <p className="ww-staging-hint">Drag to orbit · Scroll or pinch to zoom</p>
    {!model.placement?.size && current?.size && <p className="ww-staging-dimensions">Source model: {inspectionDimensions(current.size)}</p>}
    {backdrop && gltf && <div className="ww-city-measurement">
      <label className="ww-field">Building
        <select value={buildingId} onChange={event => setBuildingId(event.target.value)}>
          <option value="">Choose a building or tap its walls</option>
          {timesSquareFit.buildings.map(row => <option key={row.id} value={row.id}>{row.label}</option>)}
        </select>
      </label>
      {building && <output aria-live="polite">
        {(building.max[0] - building.min[0]).toFixed(1)} m wide × {(building.max[2] - building.min[2]).toFixed(1)} m deep × {(building.max[1] - building.min[1]).toFixed(1)} m high
        <br/>Base {(building.min[1] - timesSquareFit.streetY).toFixed(2)} m · Top {(building.max[1] - timesSquareFit.streetY).toFixed(2)} m relative to the street
      </output>}
    </div>}
    {model.credit && <p className="ww-staging-credit">
      <a href={model.credit.source} target="_blank" rel="noreferrer">{model.credit.author}</a>
      {" · "}<a href={model.credit.licenseUrl} target="_blank" rel="noreferrer">{model.credit.license}</a>
      {" · "}{model.credit.changes}
    </p>}
  </>;
}

function PrefabScene({ entry, collision, cutaway, site, view, onReady }: {
  entry: PrefabEntry; collision: boolean; cutaway: boolean; site: boolean; view: number; onReady: () => void;
}) {
  const item = useMemo(() => inspectionObject(entry.asset, cutaway), [entry.asset, cutaway]);
  const root = useRef<Group>(null), reported = useRef(false);
  const mall = entry.id === MALL_PREVIEW_PIECE;
  // Frame the building first. The mall's native bounds also include a much
  // larger plaza; the explicit plaza view preserves that complete extent.
  const bounds = entry.asset.bounds;
  const center: [number, number, number] = mall && !site ? [0, 8, 0]
    : bounds.min.map((n, i) => (n + bounds.max[i]) / 2) as [number, number, number];
  const span = mall && !site ? 128 : Math.max(...entry.asset.size, 1);
  useFrame(() => {
    if (reported.current || collision || !root.current) return;
    let visible = false;
    root.current.traverse(node => {
      if (node instanceof Mesh && node.visible
        && (node.name.startsWith("prefab-visual-") || typeof node.userData.avenskyRole === "string")) visible = true;
    });
    if (visible) { reported.current = true; onReady(); }
  });
  return <>
    <ModelPreviewStage key={view + ":" + site} center={center} span={span}/>
    <group ref={root} scale={item.size}>
      <PieceModel item={item} wireframe={collision} collisionOnly={collision} forceDetail/>
    </group>
  </>;
}

function PrefabPreview({ entry, retry }: { entry: PrefabEntry; retry: () => void }) {
  const [collision, setCollision] = useState(false);
  const [cutaway, setCutaway] = useState(false);
  const [site, setSite] = useState(false);
  const [view, setView] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [slow, setSlow] = useState(false);
  const mall = entry.id === MALL_PREVIEW_PIECE;
  const mallReady = useShoppingMallReady(mall);
  const renderable = !mall || mallReady;
  const loading = !renderable || (!collision && !loaded);
  const ready = useCallback(() => setLoaded(true), []);
  const canCutaway = mall || entry.asset.colliders.some(shape => shape.role === "roof" && shape.indices.length > 0);
  useEffect(() => {
    if (!loading) return;
    const timer = setTimeout(() => setSlow(true), 45000);
    return () => clearTimeout(timer);
  }, [loading]);
  const tryAgain = () => {
    // Clear only this selection's loader error; shared runtime resources and
    // every document remain owned by their existing caches/stores.
    if (!mall && !entry.asset.id.startsWith("lsp-")) {
      for (const lod of entry.asset.lods) if (assetAvailable(lod.url)) useLoader.clear(GarageGLTFLoader, assetUrl(lod.url));
    }
    retry();
  };
  return <>
    <div className="ww-staging-viewport" aria-label={"3D preview of " + entry.label} aria-busy={loading && !failed}>
      {renderable && !failed && <AssetBoundary resetKey={entry.id} fallback={null} onError={() => setFailed(true)}>
        <Canvas frameloop="demand" dpr={[1, 1.5]} gl={{ antialias: true }}
          fallback={<p>3D preview is unavailable on this device.</p>}>
          <Suspense fallback={null}>
            <PrefabScene entry={entry} collision={collision} cutaway={cutaway} site={site} view={view} onReady={ready}/>
          </Suspense>
        </Canvas>
      </AssetBoundary>}
      {(loading || failed) && <div className="ww-staging-load-state" role={failed ? "alert" : "status"}>
        <p>{failed ? "The preview could not be displayed." : slow ? "The preview is taking longer than expected."
          : mall && !mallReady ? "Preparing shopping mall…" : "Loading " + entry.label + "…"}</p>
        {(failed || slow) && <WorldButton onPress={tryAgain}>Retry preview</WorldButton>}
      </div>}
    </div>
    <div className="ww-staging-view-controls" aria-label="Preview controls">
      <WorldButton selected={!collision} onPress={() => setCollision(false)}>Materials</WorldButton>
      <WorldButton selected={collision} disabled={!renderable} onPress={() => setCollision(true)}>Collision surfaces</WorldButton>
      {canCutaway && <WorldButton selected={cutaway} onPress={() => setCutaway(value => !value)}>Roof cutaway</WorldButton>}
      {mall && <WorldButton selected={site} onPress={() => setSite(value => !value)}>Include plaza</WorldButton>}
      <WorldButton onPress={() => setView(value => value + 1)}>Reset view</WorldButton>
    </div>
    <p className="ww-staging-hint">Drag to orbit · Scroll or pinch to zoom{collision ? " · Blue: floors · Green: walls and roofs" : ""}</p>
  </>;
}

function InspectionPreview({ entry }: { entry: InspectionEntry }) {
  const [attempt, setAttempt] = useState(0);
  const [tier, setTier] = useState(0);
  const variants = entry.kind === "model" ? entry.variants.filter(model => assetAvailable(model.url)) : [];
  const model = variants[tier] ?? variants[0];
  // This component is keyed by entry. Switching aircraft releases the old block,
  // while a detail change can dispose the old scene and retain just its images.
  const readAircraft = useMemo(() => {
    if (assetReleaseId && entry.kind === "model" && entry.variants.every(v => aircraftTiers.some(t => t.url === v.url))) {
      return createAircraftReader(assetReleaseId);
    }
  }, [entry]);
  return <>
    <header className="ww-staging-item-heading">
      <p>{entry.collection}</p><h3>{entry.label}</h3>
      <p>{entry.description}</p>
      {entry.size && <p className="ww-staging-dimensions">{inspectionDimensions(entry.size)}</p>}
    </header>
    {!entry.available ? <div className="ww-staging-viewport ww-staging-unavailable" role="status">
      <p>This item is not available in this release. Choose another item to inspect.</p>
    </div> : entry.kind === "prefab" ? <PrefabPreview key={attempt} entry={entry} retry={() => setAttempt(value => value + 1)}/>
      : model && <>
        {variants.length > 1 && <label className="ww-field ww-staging-detail">Detail
          <select value={variants.indexOf(model)} onChange={event => setTier(Number(event.target.value))}>
            {variants.map((variant, index) => <option key={variant.url} value={index}>
              {readAircraft ? ["Full detail", "Medium detail", "Far detail"][variant.lod ?? index]
                : variant.lod === 0 ? "Full detail" : "Reduced detail " + (variant.lod ?? index)}
            </option>)}
          </select>
        </label>}
        <ModelPreview key={model.url} model={model} readAircraft={readAircraft}/>
      </>}
  </>;
}

export type StagingModelLibraryProps = {
  onClose: () => void;
  embedded?: boolean;
  initialPieceId?: string;
};

function InspectionLibrary({ onClose, embedded = false, initialPieceId }: StagingModelLibraryProps) {
  const root = useRef<HTMLElement>(null), dialog = useRef<HTMLDialogElement>(null);
  const preview = useRef<HTMLElement>(null);
  const entries = useMemo(() => inspectionCatalog(MODEL_ASSETS,
    [...catalog, ...stagingCraftModels, timesSquareModel,
      ...(assetReleaseId && /^[a-f0-9]{64}$/.test(assetReleaseId) ? aircraftTiers.filter(row => assetAvailable(row.url)) : [])], assetAvailable, shoppingMallDeliveryAvailable()), []);
  const [category, setCategory] = useState("All items");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(initialPieceId ?? "");
  const categories = ["All items", ...new Set(entries.map(entry => entry.category))];
  const shown = filterInspectionEntries(entries, category, query);
  const entry = entries.find(item => item.id === selected);
  const press = useMenuPressOwner(".ww-staging-models, .ww-staging-content, .ww-staging-cards, .ww-staging-categories");
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const element = dialog.current;
    if (!embedded) element?.showModal();
    const frame = requestAnimationFrame(() => {
      const area = root.current;
      (area?.querySelector<HTMLElement>('[data-inspection-item][aria-pressed="true"]')
        ?? area?.querySelector<HTMLElement>("[data-inspection-item]")
        ?? area?.querySelector<HTMLElement>('[role="button"]'))?.focus({preventScroll:true});
    });
    return () => {
      cancelAnimationFrame(frame); element?.close();
      if (previous?.isConnected) previous.focus({preventScroll:true});
    };
  }, [embedded]);
  const select = (item: InspectionEntry) => {
    setSelected(item.id);
    if (window.matchMedia?.("(max-width: 760px)").matches) requestAnimationFrame(() => preview.current?.scrollIntoView({block:"start"}));
  };
  const content = <>
    <header className="ww-staging-header">
      <div><h2 id="staging-models-title">Inspect items</h2><p>Click an item to inspect its model directly. Final walking and driving tests start at staging Garage → Enter World.</p></div>
      <WorldButton id="inspection-close" onPress={onClose} label={embedded ? "Back to My world" : "Close item inspector"}>{embedded ? "My world" : "Close"}</WorldButton>
    </header>
    <div className="ww-staging-content">
      <section className="ww-staging-browser" aria-label="Item library">
        <label className="ww-staging-search">Search items
          <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Mall, bed, tree, boat…" autoComplete="off"/>
        </label>
        <nav className="ww-staging-categories" aria-label="Item categories">
          {categories.map(value => <WorldButton key={value} selected={category === value} onPress={() => setCategory(value)}>{value}</WorldButton>)}
        </nav>
        <p className="ww-staging-count" role="status">{shown.length} {shown.length === 1 ? "item" : "items"}{query ? " matching “" + query + "”" : ""}</p>
        <div className="ww-staging-cards">
          {shown.map(item => <GameButton key={item.id} variant="custom" pressFeedback
            className="ww-staging-card" data-inspection-item={item.id} selected={selected === item.id}
            aria-label={"Inspect " + item.label} aria-pressed={selected === item.id} onPress={() => select(item)}>
            <span className="ww-staging-card-category">{item.collection}</span>
            <strong>{item.label}</strong>
            <span>{item.id === MALL_PREVIEW_PIECE ? "Shops · escalators · food court" : item.category}</span>
            {item.size && <small>{inspectionDimensions(item.size)}</small>}
            {!item.available && <small className="ww-staging-availability">Not available in this release</small>}
          </GameButton>)}
          {!shown.length && <p className="ww-staging-empty">No items match. Try a different search or category.</p>}
        </div>
      </section>
      <section ref={preview} className="ww-staging-preview" aria-label="Item preview">
        {entry ? <InspectionPreview key={entry.id} entry={entry}/> : <div className="ww-staging-viewport ww-staging-empty-preview">
          <div><h3>Choose an item to inspect</h3><p>Select a card to open its materials, dimensions and available view controls.</p></div>
        </div>}
      </section>
    </div>
  </>;
  const keyboard = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onClose(); }
  };
  return embedded
    ? <section ref={root} className="ww-staging-models ww-staging-embedded" aria-labelledby="staging-models-title" onKeyDown={keyboard} {...press}>{content}</section>
    : <dialog ref={element => { dialog.current = element; root.current = element; }} className="ww-staging-models" role="dialog"
      aria-labelledby="staging-models-title" onKeyDown={keyboard} {...press}
      onCancel={event => { event.preventDefault(); onClose(); }}>{content}</dialog>;
}

export default function StagingModelLibrary(props: StagingModelLibraryProps) {
  return <InspectionLibrary key={props.initialPieceId ?? "browse"} {...props}/>;
}
