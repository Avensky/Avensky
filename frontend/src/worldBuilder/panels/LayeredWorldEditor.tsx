import { RoomPaint } from "./RoomPaint";
import { paintable } from "../document/roomFinishes";
import { sceneryInPalette } from "../props/sceneryInPalette.ts";
import { AssetBoundary } from "../../components/debugger/AssetBoundary";
import { WestRidgePlacement } from "./WestRidgePlacement";
import { depotId, waterfrontId } from "../generation/depotWaterfront";
import { westRidgeId } from "../generation/westRidge";
import { GeographicGenerator, DistrictPicture } from "./GeographicGenerator";
import { ParcelGenerator, ParcelPicture } from "./ParcelGenerator";
import { cityParcels } from "../generation/cityParcels";
import { RegionalGenerator, RegionalPicture } from "./RegionalGenerator";
import { regionalDrive, regionalMap } from "../generation/regionalDrive";
import { CoastalRoutePilot } from "./CoastalRoutePilot";
import { createCoastalRouteProject, driveVerifiedCoastalRoute, resumeCoastalRoutePilot } from "../state/coastalRoutePilot";
import { DowntownGenerator, DowntownPicture } from "./DowntownGenerator";
import { downtownCircuit } from "../generation/downtownCircuit";
import { CrossingGenerator, CrossingPicture } from "./CrossingGenerator";
import { waterCrossings } from "../generation/waterCrossings";
import { AirfieldGenerator, AirfieldPicture } from "./AirfieldGenerator";
import { airfieldCircuit } from "../generation/airfieldCircuit";
import { SceneKitPlacement } from "./SceneKitPlacement";
import { ParkingGenerator, ParkingPicture } from "./ParkingGenerator";
import { parkingStructure } from "../generation/parkingStructure";
import { LandTools } from "./LandTools";
import { TunnelCatalog } from "../tunnels/TunnelCatalog";
import type { TunnelFamily } from "../tunnels/tunnelFamilies";
import { PassGenerator, SnapTransport, TransportInstaller } from "./TransportTools";
import { alpineCircuit } from "../generation/alpineCircuit";
import { mountainPass } from "../generation/mountainPass";
import { CityChunk, CityPicture } from "./LandscapePlacement";
import { ConnectDistricts, RoadPlan } from "./DistrictTools";
import { StormRouteTile, StormRouteTools } from "./StormRouteTools";
import { isStormStrip } from "../document/tornadoRoute";
import { LandscapePicture } from "../components/LandscapePicture";
import { FenceInstaller } from "../fences/FenceLibrary";
import { isFence } from "../fences/catalog";
import { RiverValleyTools } from "./RiverValleyTools";
import { valleyMap } from "../generation/riverValley";
import { ThreeCityDirectory } from "./ThreeCityDirectory";
import { THREE_CITIES_WORLD } from "../models/triCityArt";
import { WaterfrontGenerator } from "./WaterfrontGenerator";
import { waterfrontDistrict } from "../generation/waterfrontDistrict";
import { PondGenerator } from "./PondGenerator";
import { parkPond } from "../generation/parkPond";
import { LakeGenerator } from "./LakeGenerator";
import { lakeAster, lakeMap } from "../generation/lakeAster";
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useMenuPressOwner } from "../../components/menus/useMenuPressOwner";
import { isTypingTarget } from "../../controls/inputRouting";
import { useUIStore } from "../../store/menus/uiStore";
import { useBuilderStore } from "../state/builderStore";
import { layoutAction, useLayoutStore } from "../state/layoutStore";
import { useWorldProjectStore } from "../state/worldProjectStore";
import { worldProjectErrorMessage } from "../state/worldProjectErrors";
import { useWorldEditorNavigation } from "../state/worldEditorNavigation";
import { createWorldProject, closeWorldBuilder, loadStandaloneBuilder, returnToWorldProjects, saveActiveWorldProject } from "../state/builderActions";
import { createScope, deleteScope, renameScope, scopeBounds, scopeChildKind, scopeChildren, scopeObjects, scopeParent, scopePath } from "../document/layoutScopes";
import { MAX_LAYOUT_BYTES, footprint, initialMapLayout, layoutJSON, parseLayoutText, pieceById, PIECES, type Piece, type V3, type WorldLayout } from "../document/layoutDocument";
import { sourceSpawns } from "../document/spawnDocument";
import { mapExport } from "../document/mapDocument";
import { LAYOUT_LEVELS, layoutLevel } from "../document/layoutLevels";
import { editorPaletteCSS, useEditorPalette } from "../state/editorPreferences";
import { LayoutPlan } from "../scene/LayoutPlan";
import { LayoutInspector } from "./LayoutInspector";
import { EditorWorldControls } from "./EditorWorldControls";
import { ExcavationTools } from "./ExcavationTools";
import { PrefabPortrait } from "../components/PrefabPortrait";
import { moveWorldFocus, useWorldMenuActions } from "../state/worldMenuActions";
import { Icon } from "../components/EditorArtwork";
import { WorldEditorHeader, WorldButton, WorldTile, WorldGeometryPicture, WorldInputHints } from "../components/WorldEditorChrome";
import { WorldViewControls } from "../components/WorldViewControls";
import { adjustWorldViewZoom } from "../components/worldViewInput";
import { WorldTransformControls } from "../components/WorldTransformControls";
import "../layoutEditor.css";
import "../universalEditor.css";
import "../worldWorkspace.css";

import { useInstalledTransportPieces } from "../models/transportArt";
import { PieceCatalogPage } from "./PieceCatalogPage";
import { StreetDrivewayDetails } from "./StreetDrivewayDetails";
import { SectorStreetReview, type StreetReviewHandoff } from "./SectorStreetReview";
import { propUses } from "../props/cityCuration";
import { works } from "../industry/catalog";
import { useIndustry } from "../industry/privateIndustry";
import { IndustryInstaller } from "../industry/Industry";
import { PropAlternatives } from "./PropAlternatives";
import { searchWorldProps, worldProp } from "../props/worldPropCatalog";
import { plantType } from "../planting/catalog";
import { PlantPicker } from "../planting/PlantPicker";
import { stagingSceneryFor } from "../props/stagingScenery";
import { assetAvailable, stagingAssetsEnabled } from "../../assets/runtimeAssets";
import { house16Door, isModernHouse16 } from "../models/modernHouse16";
import { house16Available, useHouse16Ready } from "../models/modernHouse16Art";
import { isLoftInterior13Asset } from "../models/loftInterior13";
import { isCornerHotelAccessAsset, usesCornerHotelAccess } from "../models/cornerHotelAccess";
import { cornerHotelAccessAvailable, useCornerHotelAccessReady } from "../models/cornerHotelAccessArt";
import { modelAsset } from "../models/modelCatalog";
import { shoppingMallAvailable, useShoppingMallReady } from "../models/shoppingMallArt";
import { SHOPPING_MALL_ID, usesShoppingMall } from "../models/shoppingMallCatalog";

const SanDiegoPlacesPanel = lazy(() => import("./SanDiegoPlacesPanel").then(module => ({default:module.SanDiegoPlacesPanel})));
const PiecePreview = lazy(() => import("./PiecePreview"));
const TABS = ["World", "Generate", "Connect", "Build", "Shop", "Items", "Test"] as const;
type Section = typeof TABS[number];
type Panel = "inspect" | "places" | "waterfront" | "directory" | "scene-kits" | "west-ridge" | "geography" | "crossings" | "parcels" | "regional" | "coastal-route" | "downtown" | "airfield" | "parking" | "grass" | "survey" | "auto-trolley" | "alpine" | "pass" | "city" | "plan" | "links" | "storm" | "valley" | "pond" | "lake" | "home" | "catalog" | "selection" | "excavation" | "details" | "test";
type Catalog = "tunnels" | "parking" | "transport" | "strips" | "road-rails" | "all" | "terrain" | "water" | "greenery" | "roads" | "bridges" | "buildings" | "structures" | "props" | "boats";
type Dialog = "add-scope" | "rename-scope" | "delete-scope" | "delete-object" | "reset" | "status" | null;
const plural = (kind: string) => kind === "district" ? "Districts" : kind === "block" ? "Blocks" : "Buildings";
const routineStatuses = new Set(["Project saved in this browser.", "Project ready · saved in this browser.",
  "World ready · local draft.", "World restored · local draft.", "Layout updated.", "Undid last edit.", "Redid last edit.",
  "Saved in this browser. Export a file to keep a portable copy.", "Choose a piece, then click the ground to place it."]);
const editorUpdate = (message: string) => message && !routineStatuses.has(message) ? message : "";
function download(name: string, contents: string) {
  const url = URL.createObjectURL(new Blob([contents], { type: "application/json" }));
  const link = document.createElement("a"); link.href = url; link.download = name; link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}
const palettePieces = new Map(PIECES.map(piece => [piece.id, piece]));
function paletteAvailable(id: string) {
  const model = palettePieces.get(id)?.model;
  if (model && isModernHouse16(model.asset)) return house16Available();
  if (model && isCornerHotelAccessAsset(model.asset)) return cornerHotelAccessAvailable();
  if (model && (isLoftInterior13Asset(model.asset) || model.asset.startsWith("gray-house-"))) return assetAvailable(modelAsset(model.asset)!.lods[0].url);
  if (id === "prefab-" + SHOPPING_MALL_ID) return shoppingMallAvailable();
  const stage = stagingSceneryFor(id);
  return sceneryInPalette(stage, stagingAssetsEnabled, assetAvailable);
}
function catalogMatches(piece: Piece, category: Catalog) {
  const text = (piece.id + " " + piece.label + " " + piece.collection).toLowerCase();
  if (category === "transport") return !!piece.model?.asset.startsWith("wb-");
  if (category === "parking") return piece.collection==="Parking";
  if (category === "all") return true;
  if (category === "road-rails") return isFence(piece.id);
  if (category === "strips") return piece.id === "terrain-sand" || piece.id === "terrain-mud";
  if (category === "terrain") return /mountain|hill|ground|floor|terrain/.test(text);
  if (category === "water") return /canal|waterfall|water/.test(text);
  if (category === "bridges") return worldProp(piece.id)?.family.startsWith("bridge-") || /ramp/.test(text) && piece.category === "jumps";
  if (category === "props") return piece.category === "props" || piece.category === "city-props";
  if (category === "buildings") return ["buildings", "garages", "prefabs"].includes(piece.category);
  if (category === "structures") return piece.category === "structures" || /wall|floor|roof|stairs/.test(text);
  if (category === "boats") return piece.category === "boats" || /carrier|destroyer|naval/.test(text);
  return piece.category === category;
}

function MiniMap({ doc, scope, open }: { doc: WorldLayout; scope: string | null; open: () => void }) {
  const objects = useMemo(() => scopeObjects(doc, scope, { recursive: true }), [doc, scope]);
  const bounds = useMemo(() => scopeBounds(doc, scope), [doc, scope]);
  if (!bounds) return null;
  const [x, , z] = bounds.min, width = Math.max(20, bounds.max[0] - x), depth = Math.max(20, bounds.max[2] - z);
  return <WorldButton className="ww-minimap" onPress={open} label="Open floor plan or map">
    <span>{doc.groups?.find(group => group.id === scope)?.kind === "building" ? "Building plan" : "Map"}</span>
    <svg viewBox={[x - 4, z - 4, width + 8, depth + 8].join(" ")} role="img" aria-label="Current section plan">
      {objects.filter(object => object.piece !== "harbor-seabed").map(object => <polygon key={object.id} points={footprint(object).map(point => point.join(",")).join(" ")}
        fill={object.color} stroke="currentColor" strokeWidth=".4" vectorEffect="non-scaling-stroke"/>)}
    </svg>
  </WorldButton>;
}

export function LayeredWorldEditor({ planOnly = false, modelReference = true, streetAcceptance }: {
  planOnly?: boolean;
  modelReference?: boolean;
  streetAcceptance?: StreetReviewHandoff;
}) {
  const root = useRef<HTMLElement>(null), file = useRef<HTMLInputElement>(null), importSequence = useRef(0);
  const returnFocus = useRef<string | null>(null);
  const detailOrigin = useRef<"home" | "selection">("home");
  const panelReturnFocus = useRef<HTMLElement | null>(null), wasHidden = useRef(false);
  const wasStatusDialog = useRef(false);
  const wasMapOpen = useRef(false);
  const mounted = useRef(false), persistenceGeneration = useRef(0), pendingWrites = useRef(0), navigationPending = useRef(false);
  const s = useLayoutStore(), source = useBuilderStore(state => state.doc), loading = useBuilderStore(state => state.loadingMap);
  const projectId = useWorldProjectStore(state => state.activeProjectId);
  const scopeId = useWorldEditorNavigation(state => state.scopeId);
  const [section, setSection] = useState<Section>("World"), [panel, setPanel] = useState<Panel>("home");
  const [hidden, setHidden] = useState(false), [catalog, setCatalog] = useState<Catalog>("all"), [search, setSearch] = useState("");
  const [tunnelFamily, setTunnelFamily] = useState<TunnelFamily>("all"), [drivable, setDrivable] = useState(false);
  const [mapOpen, setMapOpen] = useState(false), [cameraOpen, setCameraOpen] = useState(false);
  const [preview, setPreview] = useState<string | null>(null), [dialog, setDialog] = useState<Dialog>(null), [name, setName] = useState("");
  const [update, setUpdate] = useState(() => editorUpdate(s.status));
  const [saving, setSaving] = useState(false), [leaving, setLeaving] = useState(false);
  const [resetExample, setResetExample] = useState(false), [routeKind, setRouteKind] = useState<"road" | "tunnel" | "canal" | "trolley">("tunnel");
  const palette = useEditorPalette(), press = useMenuPressOwner(".ww-panel-scroll, .ww-tabs, .ww-breadcrumbs, .ww-view-controls");
  const doc = s.doc, currentScope = doc?.groups?.find(group => group.id === scopeId);
  const validScope = currentScope?.id ?? null;
  const children = useMemo(() => doc ? scopeChildren(doc, validScope) : [], [doc, validScope]);
  const objects = useMemo(() => doc ? scopeObjects(doc, validScope, { recursive: true }) : [], [doc, validScope]);
  const [itemLimit,setItemLimit] = useState(60);
  const matchesInArea = useMemo(() => section === "Items" && panel === "home"
    ? objects.filter(o=>o.name.toLowerCase().includes(search.trim().toLowerCase())) : [],
    [objects,section,panel,search]);
  const directObjects = useMemo(() => doc ? scopeObjects(doc, validScope) : [], [doc, validScope]);
  const path = useMemo(() => doc ? scopePath(doc, validScope) : [], [doc, validScope]);
  const item = doc?.objects.find(object => object.id === s.selected);
  const hinge = house16Door(item, doc?.objects ?? []);
  const houseReady = useHouse16Ready();
  const kind = doc ? scopeChildKind(doc, validScope) : null;
  const transport = useInstalledTransportPieces();
  const pack=useIndustry(panel==="catalog"&&catalog==="props");
  const installed=useMemo(()=>pack.file?new Set([...transport,...works.models.map(m=>m.id)]):transport,[transport,pack.file]);
  const [useFilter,setUseFilter]=useState("");
  const [allVersions,setAllVersions]=useState(false);
  const [plantFilter,setPlantFilter]=useState("");
  const mallReady = useShoppingMallReady(usesShoppingMall(doc?.objects) || (panel === "catalog" && (catalog === "all" || catalog === "buildings")));
  const cornerHotelReady = useCornerHotelAccessReady(usesCornerHotelAccess(doc?.objects) || panel === "catalog");
  const library = useMemo(() => panel !== "catalog" ? [] : searchWorldProps(search, {
    installed, include: entry => {
      const piece = palettePieces.get(entry.id);
      if (!piece || !catalogMatches(piece, catalog)) return false;
      if (catalog==="props" && ((useFilter && entry.use!==useFilter) || (!allVersions && !search.trim() && entry.status!=="Preferred"))) return false;
      if (catalog==="greenery" && plantFilter && plantType(entry.id)!==plantFilter) return false;
      return (piece.model?.asset === SHOPPING_MALL_ID ? mallReady : paletteAvailable(entry.id));
    },
  }).map(entry => palettePieces.get(entry.id)!), [panel, catalog, search, installed, mallReady, cornerHotelReady, houseReady, plantFilter, useFilter, allVersions]);
  const inspectPieces = useMemo(() => {
    const query = search.trim().toLowerCase();
    return PIECES.filter(piece => paletteAvailable(piece.id) && (!query ||
      `${piece.label} ${piece.collection ?? ""} ${piece.id}`.toLowerCase().includes(query)));
  }, [search]);
  const cancelImport = useCallback(() => { importSequence.current++; }, []);
  useEffect(() => {
    const generation = persistenceGeneration;
    mounted.current = true;
    return () => { mounted.current = false; generation.current++; };
  }, []);
  const saveDraft = useCallback(async () => {
    const generation = persistenceGeneration.current, project = useWorldProjectStore.getState().activeProjectId;
    pendingWrites.current++;
    if (mounted.current) setSaving(true);
    try { return await saveActiveWorldProject(); }
    catch (error) {
      if (mounted.current && generation === persistenceGeneration.current && project === useWorldProjectStore.getState().activeProjectId)
        useLayoutStore.setState({ status: worldProjectErrorMessage(error) });
      return false;
    } finally {
      if (generation === persistenceGeneration.current) {
        pendingWrites.current = Math.max(0, pendingWrites.current - 1);
        if (mounted.current) setSaving(pendingWrites.current > 0);
      }
    }
  }, []);
  useEffect(() => {
    const message = editorUpdate(s.status);
    // Routine autosave must not cover the header or erase an unread error.
    if (message) setUpdate(message);
  }, [s.status]);
  useLayoutEffect(() => {
    if (dialog === "status") root.current?.querySelector<HTMLElement>('.ww-dialog [role="button"]')?.focus();
    else if (wasStatusDialog.current) {
      const next = root.current?.querySelector<HTMLElement>('[aria-label="Read editor update"]')
        ?? root.current?.querySelector<HTMLElement>('.ww-tabs [aria-selected="true"]');
      next?.focus({ preventScroll: true });
    }
    wasStatusDialog.current = dialog === "status";
  }, [dialog]);
  useLayoutEffect(() => {
    const scroll = root.current?.querySelector<HTMLElement>(".ww-panel-scroll");
    if (scroll) scroll.scrollTop = 0;
    const returning = returnFocus.current ? document.getElementById("world-scope-" + returnFocus.current) : null;
    returnFocus.current = null;
    if (returning) {
      returning.focus({ preventScroll: true });
      returning.scrollIntoView({ block: "nearest" });
    } else if (root.current && !root.current.contains(document.activeElement)) {
      const next = root.current.querySelector<HTMLElement>('.ww-panel-scroll .ww-tile')
        ?? root.current.querySelector<HTMLElement>('.ww-panel-scroll [role="button"]')
        ?? root.current.querySelector<HTMLElement>('.ww-tabs [aria-selected="true"]');
      next?.focus({ preventScroll: true });
    }
  }, [section, panel, validScope, projectId]);
  useLayoutEffect(() => {
    if (hidden) {
      if (document.activeElement instanceof HTMLElement && document.activeElement.closest(".ww-panel")) panelReturnFocus.current = document.activeElement;
      root.current?.querySelector<HTMLElement>('[aria-label="Show editing panel"]')?.focus({ preventScroll: true });
    } else if (wasHidden.current && panelReturnFocus.current?.isConnected) panelReturnFocus.current.focus({ preventScroll: true });
    wasHidden.current = hidden;
  }, [hidden]);
  useLayoutEffect(() => {
    if (mapOpen || wasMapOpen.current) root.current?.querySelector<HTMLElement>(".ww-map-toggle")?.focus({ preventScroll: true });
    wasMapOpen.current = mapOpen;
  }, [mapOpen]);
  useEffect(() => useLayoutStore.subscribe((next, previous) => {
    // A direct world tap uses the same store action as Place Here. Once it
    // commits a piece, give that object the editor instead of another ghost.
    if (panel === "catalog" && next.placing && next.selected && next.selected !== previous.selected) {
      useLayoutStore.setState({ placing: null, tool: "translate", status: "Object added. Move, rotate or resize it." });
      setPanel("selection");
    }
  }), [panel]);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        if (source) await useLayoutStore.getState().initialize(source.map_id, initialMapLayout(source.map_id, source.authored_layout), sourceSpawns(source));
        else if (useUIStore.getState().screen === "world_builder") await loadStandaloneBuilder();
      } catch (error) {
        if (!cancelled && source === useBuilderStore.getState().doc && projectId === useWorldProjectStore.getState().activeProjectId)
          useLayoutStore.setState({ status: worldProjectErrorMessage(error, "Could not open this draft.") });
      }
    })();
    return () => { cancelled = true; };
  }, [source, projectId]);
  useEffect(() => {
    persistenceGeneration.current++; pendingWrites.current = 0; navigationPending.current = false;
    setSaving(false); setLeaving(false);
    const coastal = stagingAssetsEnabled && resumeCoastalRoutePilot(projectId);
    setSection(coastal ? "Generate" : "World"); setPanel(coastal ? "coastal-route" : "home");
    setHidden(false); setMapOpen(false); setCameraOpen(false);
    useLayoutStore.setState({ wireframe: false, placing: null, tool: "select" });
  }, [projectId]);
  useEffect(() => {
    if (scopeId && !currentScope) useWorldEditorNavigation.setState({ scopeId: null });
  }, [scopeId, currentScope]);
  useEffect(() => {
    if (!doc || doc === s.saved) return;
    const timer = window.setTimeout(() => { if (!navigationPending.current) void saveDraft(); }, 1500);
    return () => window.clearTimeout(timer);
  }, [doc, s.saved, projectId, saveDraft]);
  useEffect(() => {
    const save = () => { void saveDraft(); };
    const visibility = () => { if (document.hidden) save(); };
    window.addEventListener("pagehide", save);
    document.addEventListener("visibilitychange", visibility);
    return () => { cancelImport(); window.removeEventListener("pagehide", save); document.removeEventListener("visibilitychange", visibility); save(); };
  }, [cancelImport, saveDraft]);
  const setStatus = (status: string) => useLayoutStore.setState({ status });
  const navigate = async (work: () => Promise<boolean>) => {
    if (navigationPending.current) return;
    const generation = persistenceGeneration.current;
    navigationPending.current = true; setLeaving(true);
    useLayoutStore.setState({ placing: null, tool: "select", navigation: "orbit" });
    try {
      const complete = await work();
      if (!complete && mounted.current && generation === persistenceGeneration.current)
        setUpdate(useWorldProjectStore.getState().status || "The draft could not be saved. Keep editing or export a copy.");
    } catch (error) {
      if (mounted.current && generation === persistenceGeneration.current) setStatus(worldProjectErrorMessage(error));
    } finally {
      if (generation === persistenceGeneration.current) {
        navigationPending.current = false;
        if (mounted.current) setLeaving(false);
      }
    }
  };
  const focus = (selected = false) => {
    useWorldEditorNavigation.setState({ restoreCamera: false });
    useLayoutStore.setState({ focus: selected ? "selected" : "layout", cameraRevision: useLayoutStore.getState().cameraRevision + 1 });
  };
  const enter = (id: string | null) => {
    if (navigationPending.current) return;
    const state = useLayoutStore.getState();
    if (!state.doc) return;
    returnFocus.current = validScope && scopeParent(state.doc, validScope) === id ? validScope : null;
    const bounds = scopeBounds(state.doc, id);
    window.dispatchEvent(new Event("avenlab:cancel-authoring", { cancelable: true }));
    useWorldEditorNavigation.setState({ scopeId: id, restoreCamera: true });
    useLayoutStore.setState({ selected: null, selectedSpawn: null, placing: null, tool: "select", focus: "layout",
      ...(bounds ? { cursor: [(bounds.min[0] + bounds.max[0]) / 2, source?.surface.road_y ?? 0, (bounds.min[2] + bounds.max[2]) / 2] as V3 } : {}),
      cameraRevision: state.cameraRevision + 1 });
    setSection("World"); setPanel("home"); setHidden(false); setMapOpen(false); setCameraOpen(false);
  };
  useEffect(() => useLayoutStore.subscribe((next, previous) => {
    if (section !== "Build" || (panel !== "home" && panel !== "selection") ||
        next.placing || !next.selected || next.selected === previous.selected) return;
    const hit = next.doc?.objects.find(o => o.id === next.selected);
    if (hit && paintable(hit)) {
      setPanel("selection");
      setHidden(false);
    }
  }), [section, panel]);
  const switchSection = (value: string) => {
    if (navigationPending.current) return;
    setSection(value as Section); setPanel("home"); setHidden(false); setSearch(""); setMapOpen(false); setCameraOpen(false);
    useLayoutStore.setState({ placing: null, tool: "select", navigation: "orbit" });
  };
  const openCatalog = (category: Catalog) => {
    if (category === "tunnels" && panel !== "selection") { setTunnelFamily("all"); setDrivable(false); }
    setCatalog(category); setSearch(""); setPanel("catalog"); setHidden(false);
    useLayoutStore.setState({ placing: null, tool: "select", navigation: "orbit" });
  };
  const back = () => {
    if (navigationPending.current) return;
    if (preview) { setPreview(null); return; }
    if (dialog) { setDialog(null); return; }
    if (mapOpen) { setMapOpen(false); return; }
    if (cameraOpen) { setCameraOpen(false); return; }
    if (hidden) { setHidden(false); return; }
    const cancel = new Event("avenlab:cancel-authoring", { cancelable: true }); window.dispatchEvent(cancel);
    if (cancel.defaultPrevented) return;
    if (s.placing) { useLayoutStore.setState({ placing: null, tool: "select" }); return; }
    if (panel !== "home") {
      const next = panel === "details" && detailOrigin.current === "selection" && item ? "selection" : "home";
      if (next === "home") useLayoutStore.setState({ tool: "select", navigation: "orbit" });
      setPanel(next); return;
    }
    if (section !== "World") { switchSection("World"); return; }
    if (validScope && doc) { enter(scopeParent(doc, validScope)); return; }
    void navigate(useUIStore.getState().screen === "world_builder" ? returnToWorldProjects : closeWorldBuilder);
  };
  const keydown = useWorldMenuActions(root, action => {
    if (navigationPending.current) return;
    if (action === "back") { back(); return; }
    if (dialog || preview) { moveWorldFocus(root.current, action); return; }
    if (mapOpen) { moveWorldFocus(root.current?.querySelector<HTMLElement>(".ww-map-dock") ?? null, action); return; }
    if (adjustWorldViewZoom(action)) return;
    if (action === "previous_tab" || action === "next_tab") {
      const current = TABS.indexOf(section);
      const next = current < 0 ? (action === "previous_tab" ? TABS.at(-1)! : TABS[0])
        : TABS[(current + (action === "previous_tab" ? -1 : 1) + TABS.length) % TABS.length];
      switchSection(next); return;
    }
    if (action === "previous_option" || action === "next_option") {
      if (s.placing || item) layoutAction(() => s.rotate(action === "previous_option" ? -1 : 1));
      return;
    }
    moveWorldFocus(root.current, action);
  });
  const choose = (piece: Piece) => {
    if (piece.model && isCornerHotelAccessAsset(piece.model.asset) && !cornerHotelAccessAvailable()) {
      useLayoutStore.setState({ status: "Corner Hotel is not ready to place yet." });
      return;
    }
    useLayoutStore.setState({ placing: piece.id, selected: null, selectedSpawn: null, navigation: "orbit",
      status: "Position " + piece.label + ", then tap the world or choose Place Here. Cancel removes the unplaced preview." });
  };
  const finishPlacement = () => {
    useLayoutStore.setState({ placing: null, tool: "select" });
    setPanel("catalog");
  };
  const placeHere = () => {
    if (!layoutAction(() => useLayoutStore.getState().place(useLayoutStore.getState().cursor))) return;
    useLayoutStore.setState({ placing: null, tool: "translate" });
    setPanel("selection");
  };
  const importFile = async (selected: File) => {
    const token = ++importSequence.current, original = useLayoutStore.getState().doc;
    try {
      if (selected.size > MAX_LAYOUT_BYTES) throw Error("Choose a layout file under 8 MiB.");
      const layout = parseLayoutText(await selected.text(), original?.map_id);
      if (token !== importSequence.current || original !== useLayoutStore.getState().doc) return;
      useLayoutStore.getState().commit(layout, "Layout imported. Undo restores the previous draft.");
      useWorldEditorNavigation.getState().reset(); focus();
    } catch (error) { setStatus(error instanceof Error ? error.message : "Could not import layout."); }
  };
  const addScope = () => layoutAction(() => {
    const state = useLayoutStore.getState();
    if (!state.doc || !kind) return;
    const half = kind === "district" ? 150 : kind === "block" ? 45 : 12, [x, y, z] = state.cursor;
    const next = createScope(state.doc, { name: name.trim(), kind, parentId: validScope,
      bounds: { min: [x - half, y, z - half], max: [x + half, y + (kind === "building" ? 12 : 50), z + half] } });
    state.commit(next, "Added " + kind + "."); setDialog(null); enter(next.groups!.at(-1)!.id);
  });
  const removeScope = (deleteObjects: boolean) => layoutAction(() => {
    if (!doc || !validScope) return;
    const parent = scopeParent(doc, validScope);
    s.commit(deleteScope(doc, validScope, { deleteObjects }), deleteObjects ? "Area removed. Undo is available." : "Grouping removed; all objects retained.");
    setDialog(null); enter(parent);
  });
  const summaryTile = (title: string, category: Catalog, pattern: RegExp) => {
    const representative = PIECES.find(piece => pattern.test(piece.id));
    const scenes = {terrain:"hills",water:"water",greenery:"forest",roads:"road",bridges:"bridge"} as const;
    const scene = Object.hasOwn(scenes,category) ? scenes[category as keyof typeof scenes] : undefined;
    return <WorldTile key={title} title={title} onPress={() => openCatalog(category)}>{scene ? <LandscapePicture scene={scene}/> : representative ? <PrefabPortrait piece={representative}/> : <Icon name="layers"/>}</WorldTile>;
  };
  const selectionControls = () => item && <>
    <div className="ww-object-heading"><WorldGeometryPicture objects={[item]} label={item.name}/><h3>{item.name}</h3></div>
    {isStormStrip(item) && <WorldButton onPress={() => { setSection("Connect"); setPanel("storm"); }}>Storm Route</WorldButton>}
    <WorldTransformControls key={item.id}/>
    <div className="ww-action-row"><WorldButton onPress={() => focus(true)}>Frame Object</WorldButton><WorldButton onPress={() => { detailOrigin.current = "selection"; setPanel("details"); }}>Details</WorldButton></div>
    <div className="ww-action-row"><WorldButton disabled={item.locked} onPress={() => layoutAction(s.duplicate)}>Duplicate</WorldButton><WorldButton className="ww-danger" disabled={item.locked} onPress={() => setDialog("delete-object")}>Delete</WorldButton></div>
  </>;
  return <main ref={root} className="game-ui menu-surface world-workspace" data-panel-hidden={hidden} aria-label="World layout editor"
    style={editorPaletteCSS(palette)} {...press} onKeyDown={event => {
      if (navigationPending.current) { event.preventDefault(); event.stopPropagation(); return; }
      if (dialog || preview) {
        if ((event.ctrlKey || event.metaKey) && ["KeyZ", "KeyY", "KeyS"].includes(event.code) && (!isTypingTarget(event.target) || event.code === "KeyS")) {
          event.preventDefault(); event.stopPropagation();
        } else keydown(event);
        return;
      }
      if ((event.ctrlKey || event.metaKey) && !event.repeat && ["KeyZ", "KeyY", "KeyS"].includes(event.code) && (!isTypingTarget(event.target) || event.code === "KeyS")) {
        event.preventDefault(); event.stopPropagation();
        if (event.code === "KeyS") { if (!pendingWrites.current) void saveDraft(); }
        else if (event.code === "KeyY" || event.shiftKey) s.redo(); else s.undo();
      } else keydown(event);
    }}>
    <WorldEditorHeader tabs={TABS} active={section} change={switchSection} back={back} backLabel="Back one world editing level"
      actions={[{ id: "undo", label: "Undo", icon: "undo", disabled: !s.past.length || !!loading || leaving, press: s.undo },
        { id: "redo", label: "Redo", icon: "redo", disabled: !s.future.length || !!loading || leaving, press: s.redo },
        { id: "save", label: "Save", icon: "save", disabled: !doc || !!loading || saving || leaving, press: () => { if (!pendingWrites.current) void saveDraft(); } }]} />
    <div className="ww-breadcrumbs" aria-label="Editing location" inert={leaving}>
      <WorldButton onPress={() => enter(null)} selected={!validScope}>{doc?.title ?? "World"}</WorldButton>
      {path.map(group => <WorldButton key={group.id} selected={group.id === validScope} onPress={() => enter(group.id)}>{group.name}</WorldButton>)}
    </div>
    <section className="ww-stage" aria-label="World canvas">
      {(planOnly || s.view === "plan") && <LayoutPlan key={s.cameraRevision + "-" + validScope}/>}
      {!doc && <div className="ww-stage-message"><h2>Opening world</h2><p>{useBuilderStore.getState().status}</p><WorldButton onPress={() => void loadStandaloneBuilder()}>Retry</WorldButton></div>}
    </section>
    {doc && <div className="ww-map-dock" data-expanded={mapOpen} data-world-input-owner={mapOpen ? "map" : undefined} inert={leaving}>
      <WorldButton className="ww-map-toggle" label={mapOpen ? "Hide area map" : "Show area map"} expanded={mapOpen} controls="world-area-map" onPress={() => setMapOpen(!mapOpen)}><Icon name="layers"/>Map</WorldButton>
      {mapOpen && <div id="world-area-map"><MiniMap doc={doc} scope={validScope} open={() => { useLayoutStore.setState({ view: "plan", cameraRevision: s.cameraRevision + 1 }); setMapOpen(false); }}/></div>}
    </div>}
    <WorldViewControls planOnly={planOnly} hidden={hidden} cameraOpen={cameraOpen} disabled={leaving || !!dialog || !!preview || mapOpen}
      fit={() => focus()} togglePanel={() => setHidden(!hidden)} toggleCamera={() => setCameraOpen(!cameraOpen)}/>
    <aside className="ww-panel" id="world-work-panel" role="tabpanel" aria-labelledby={"world-tab-" + section.toLowerCase()} aria-busy={!!loading || leaving}
      hidden={hidden} inert={hidden || !!dialog || !!preview || mapOpen || leaving}>
      <header className="ww-panel-heading" data-has-update={!!update}><small>{currentScope?.kind ?? "WORLD"} · {saving || leaving ? "SAVING DRAFT" : s.doc === s.saved ? "SAVED DRAFT" : "EDITING"}</small><h2>{panel === "places" ? "San Diego places" : panel === "waterfront" ? "Marinas & Beaches" : panel === "directory" ? "Building directory" : panel === "scene-kits" ? "Scene Kits" : panel === "west-ridge" ? "West Ridge Library Square" : panel === "geography" ? "Geographic District" : panel === "crossings" ? "Water Crossings" : panel === "parcels" ? "City Parcels" : panel === "regional" ? "Regional Drive" : panel === "coastal-route" ? "Coastal Route" : panel === "downtown" ? "Downtown Circuit" : panel === "airfield" ? "Airfield Circuit" : panel === "parking" ? "Parking Structure" : panel === "grass" ? "Grass Creator" : panel === "auto-trolley" ? "Auto Trolley" : panel === "survey" ? "Auto Road" : panel === "alpine" ? "Alpine Circuit" : panel === "pass" ? "Summit Crossing" : panel === "city" ? "City grid" : panel === "plan" ? "Import chunk plan" : panel === "links" ? "Connect districts" : panel === "storm" ? "Storm Route" : panel === "valley" ? "River Valley" : panel === "pond" ? "Park Ponds" : panel === "lake" ? "Lake Aster" : panel === "catalog" ? catalog==="road-rails" ? "Road Rails" : "Add " + catalog : panel === "selection" ? "Edit Object" : panel === "excavation" ? "Shape Route" : panel === "test" ? "Test & Save" : panel === "details" ? "Object Details" : section === "World" ? currentScope?.name ?? "World Overview" : section}</h2>
        {update && <><span className="ww-status-announcement" role="status" aria-atomic="true">{update}</span><WorldButton className="ww-status-trigger" label="Read editor update" onPress={() => setDialog("status")}>{/unavailable|could not|cannot|invalid|failed|rejected|limit|error/i.test(update) ? "Review" : "Update"}</WorldButton></>}
      </header>
      <div className="ww-panel-scroll" inert={!!loading || !!dialog || !!preview}>
        {panel === "home" && (section === "Connect" || section === "Test") && doc && s.selected &&
          <StreetDrivewayDetails doc={doc} streetId={s.selected}/>}
        {panel === "home" && section === "Test" && doc && source && s.selected &&
          <SectorStreetReview doc={doc} source={source} streetId={s.selected} acceptance={streetAcceptance}/>}
        {panel === "places" && doc && (doc.map_id === "binational_practice" || doc.map_id === "mini_san_diego") &&
          <Suspense fallback={<p role="status">Opening places…</p>}><SanDiegoPlacesPanel doc={doc} map={doc.map_id}/></Suspense>}
        {panel === "directory" && doc && <ThreeCityDirectory doc={doc} selected={s.selected} frame={id => {
          const target = doc.objects.find(object => object.id === id);
          if (!target) return;
          const owner = doc.groups?.find(group => group.objectIds.includes(id));
          useWorldEditorNavigation.setState({scopeId: owner?.id ?? null, restoreCamera:false});
          useLayoutStore.setState({selected:id, selectedSpawn:null, placing:null, tool:"select", navigation:"orbit", cursor:target.position});
          focus(true);
        }}/>}
        {panel === "home" && section === "World" && <>
          {doc && !validScope && <RoadPlan doc={doc}/>}
          {doc && (!validScope || currentScope?.kind==="district") && <div className="ww-card-grid">
            <WorldButton className="ww-primary" onPress={()=>switchSection("Generate")}>Shape land</WorldButton>
            {scopeChildren(doc,null).length>1 && <WorldButton onPress={()=>{switchSection("Connect");setPanel("links");}}>Connect districts</WorldButton>}
          </div>}
          {(doc?.map_id === "binational_practice" || doc?.map_id === "mini_san_diego") &&
            <WorldButton onPress={() => setPanel("places")}>San Diego places</WorldButton>}
          {doc?.map_id===THREE_CITIES_WORLD && <WorldButton onPress={() => setPanel("directory")}>Building directory</WorldButton>}
          {kind && <h3>{plural(kind)}</h3>}
          <div className="ww-card-grid">{children.map(group => <WorldTile key={group.id} id={"world-scope-" + group.id} title={group.name} detail={group.kind} onPress={() => enter(group.id)}>
            <WorldGeometryPicture objects={doc ? scopeObjects(doc, group.id, { recursive: true }) : []} label={group.name}/>
          </WorldTile>)}
          {kind && <WorldTile title={"Add " + kind} detail="Empty area" onPress={() => { setName("New " + kind); setDialog("add-scope"); }}><span className="ww-plus">+</span></WorldTile>}</div>
          {validScope && <WorldButton onPress={() => { setName(currentScope?.name ?? ""); setDialog("rename-scope"); }}>Manage Area</WorldButton>}
          {item && <div className="ww-selection-card"><strong>{item.name}</strong><WorldButton onPress={() => { useLayoutStore.setState({ tool: "translate", navigation: "orbit" }); setPanel("selection"); focus(true); }}>Edit Object</WorldButton></div>}
          {!!directObjects.length && <><h3>{currentScope?.kind === "building" ? "Building contents" : "Objects"}</h3><div className="ww-object-list">
            {directObjects.map(object => <WorldButton key={object.id} selected={s.selected === object.id} onPress={() => { s.select(object.id); }}>{object.name}</WorldButton>)}
          </div></>}
          <WorldButton onPress={() => { setSection("Build"); openCatalog(currentScope?.kind === "building" ? "structures" : "buildings"); }}>Add Object</WorldButton>

        </>}
        {panel === "home" && section === "Generate" && <>
          <section aria-label="Shorelines and parks"><h3>Shorelines and parks</h3><div className="ww-card-grid ww-samples">
            <WorldTile title="Marinas & Beaches" detail="Clubs, berths, beaches + parking" onPress={() => setPanel("waterfront")}><LandscapePicture scene="water"/></WorldTile>
            <WorldTile title="Park Ponds" detail="Water + footbridge" onPress={() => setPanel("pond")}><LandscapePicture scene="water"/></WorldTile>
            <WorldTile title="Grass Creator" detail="Lawn, meadow or dry" onPress={()=>setPanel("grass")}><LandscapePicture scene="hills"/></WorldTile>
            {summaryTile("Planting", "greenery", /tree/)}
            <WorldTile title="Carve Waterway" onPress={() => { setRouteKind("canal"); setPanel("excavation"); }}><LandscapePicture scene="cut"/></WorldTile>
            {summaryTile("Water Pieces", "water", /canal-section/)}
          </div></section>
          <section aria-label="Districts and buildings"><h3>Districts and buildings</h3><div className="ww-card-grid ww-samples">
            {doc?.base === "replace" && [depotId, waterfrontId].every(id => doc.groups?.some(group => group.id === id && group.kind === "district")) &&
              !doc.groups?.some(group => group.id === westRidgeId) &&
              <WorldTile title="West Ridge Library Square" detail="Preview waterfront addition" onPress={() => setPanel("west-ridge")}><Icon name="layers"/></WorldTile>}
            <WorldTile title="Geographic District" detail="San Diego + GeoJSON" onPress={()=>setPanel("geography")}><DistrictPicture/></WorldTile>
            <WorldTile title="City grid" detail="4 or 9 blocks" onPress={()=>setPanel("city")}><CityPicture/></WorldTile>
            <WorldTile title="City Parcels" detail="Shops + basement access" onPress={()=>setPanel("parcels")}><ParcelPicture/></WorldTile>
            <WorldTile title="Parking Structure" detail="Spiral ramps · 2–7 levels" onPress={()=>setPanel("parking")}><ParkingPicture above={3} below={2}/></WorldTile>
            <WorldTile title="Import chunk plan" detail="JSON" onPress={()=>setPanel("plan")}><Icon name="duplicate"/></WorldTile>
          </div></section>
          <section aria-label="Roads and terrain"><h3>Roads and terrain</h3><div className="ww-card-grid ww-samples">
            <WorldTile title="Inspect Items" detail="Read-only asset metadata" onPress={() => { setSearch(""); setPanel("inspect"); }}><Icon name="layers"/></WorldTile>
            {stagingAssetsEnabled && <WorldTile title="Coastal Route" detail="Harbor to hillside test course" onPress={() => setPanel("coastal-route")}><LandscapePicture scene="road"/></WorldTile>}
            <WorldTile title="Regional Drive" detail="Three connected circuits" onPress={()=>setPanel("regional")}><RegionalPicture/></WorldTile>
            <WorldTile title="Downtown Circuit" detail="Tunnel + basement garage" onPress={()=>setPanel("downtown")}><DowntownPicture/></WorldTile>
            <WorldTile title="Water Crossings" detail="Lift, overpass + tunnel" onPress={()=>setPanel("crossings")}><CrossingPicture/></WorldTile>
            <WorldTile title="Airfield Circuit" detail="Waterfront lap + rooftop" onPress={()=>setPanel("airfield")}><AirfieldPicture/></WorldTile>
            <WorldTile title="Alpine Circuit" detail="Mountain loop + garage" onPress={()=>setPanel("alpine")}><LandscapePicture scene="alpine"/></WorldTile>
            <WorldTile title="Summit Crossing" detail="Underpass + ridge trail" onPress={()=>setPanel("pass")}><LandscapePicture scene="bridge"/></WorldTile>
            <WorldTile title="Lake Aster" detail="Lake circuit" onPress={() => setPanel("lake")}><LandscapePicture scene="lake"/></WorldTile>
            <WorldTile title="River Valley" detail={doc?.valley ? "Edit bends and peaks" : "Shape a river road"} onPress={() => setPanel("valley")}><LandscapePicture scene="river"/></WorldTile>
            {summaryTile("Landforms", "terrain", /mountain-segment-standard/)}
          </div></section>
        </>}
        {panel === "home" && section === "Connect" && <><div className="ww-card-grid ww-samples">
          {doc && <WorldTile title="Street Kits" detail="Junctions, driveways and parking" onPress={() => setPanel("scene-kits")}><LandscapePicture scene="road"/></WorldTile>}
          {doc && <WorldTile title={scopeChildren(doc,null).length>1?"Connect districts":"Generate district"} detail={scopeChildren(doc,null).length>1?"Two-way link":"Need two districts"} onPress={()=>{
            if(scopeChildren(doc,null).length>1) setPanel("links");else switchSection("Generate");
          }}><LandscapePicture scene="bridge"/></WorldTile>}
          {summaryTile("Roads", "roads", /^road$/)}{summaryTile("Bridges", "bridges", /bridge-span/)}
          <WorldTile title="Tunnel Pieces" onPress={()=>openCatalog("tunnels")}><LandscapePicture scene="tunnel"/></WorldTile>
          <WorldTile title="Transport Kits" onPress={()=>openCatalog("transport")}><LandscapePicture scene="road"/></WorldTile>
          <WorldTile title="Road Rails" detail="Fence kit" onPress={()=>openCatalog("road-rails")}><LandscapePicture scene="rail"/></WorldTile>
          <WorldTile title="Auto Road" detail="Pick two points" onPress={()=>setPanel("survey")}><LandscapePicture scene="road"/></WorldTile>
          <WorldTile title="Scenic Roads" detail="Sweep, S or hairpin" onPress={() => { setRouteKind("road"); setPanel("excavation"); }}><LandscapePicture scene="hills"/></WorldTile>
          <WorldTile title="Tunnels & Cuts" onPress={() => { setRouteKind("tunnel"); setPanel("excavation"); }}><LandscapePicture scene="tunnel"/></WorldTile>
          <WorldTile title="Storm Route" detail={doc?.tornadoRoute ? "Edit tornado path" : "Sand or mud"} onPress={() => setPanel("storm")}><StormRouteTile/></WorldTile>
          <WorldTile title="Auto Trolley" detail="Fit track to terrain" onPress={()=>setPanel("auto-trolley")}><LandscapePicture scene="trolley"/></WorldTile>
          <WorldTile title="Trolley" onPress={() => { setRouteKind("trolley"); setPanel("excavation"); }}><LandscapePicture scene="trolley"/></WorldTile>
        </div><p className="ww-note">Choose two districts or lay individual roads, rails and crossings.</p></>}
        {(panel === "selection" || (panel === "home" && section === "Build")) && doc && item && paintable(item) &&
          <RoomPaint key={"finish-" + item.id} doc={doc} item={item}/>}
        {panel === "home" && section === "Items" && <>
          <label className="ww-field"><span>Placed in this area</span>
            <input type="search" value={search} onChange={e=>{setItemLimit(60);setSearch(e.target.value);}} placeholder="Find an item"/>
          </label>
          <div className="ww-card-grid">
            {matchesInArea.slice(0,itemLimit).map(o=>
              <WorldButton key={o.id} selected={s.selected===o.id} onPress={()=>{s.select(o.id);setPanel("selection");}}>{o.name}</WorldButton>)}
          </div>
          {matchesInArea.length>itemLimit && <WorldButton onPress={()=>setItemLimit(n=>n+60)}>Show more</WorldButton>}
          {!matchesInArea.length && <p className="ww-note">{objects.length ? "No matches in this area." : "No items placed here yet."}</p>}
        </>}
        {panel === "home" && section === "Shop" && <>
          <p className="ww-note">Browse pieces for your draft. No purchases.</p>
          <div className="ww-card-grid ww-samples">
            {summaryTile("Props", "props", /^crate$/)}{summaryTile("Boats & Carrier", "boats", /big-e|carrier/)}
            <WorldTile title="All Pieces" onPress={() => openCatalog("all")}><Icon name="layers"/></WorldTile>
          </div>
        </>}
        {panel === "home" && section === "Build" && <>
          {(!item || !paintable(item)) && <p className="ww-note">Tap a wall, floor or ceiling for finishes.</p>}
          <div className="ww-card-grid ww-samples">
          {summaryTile("Buildings", "buildings", /repair-shop/)}{summaryTile("Structure", "structures", /^wall$/)}
          <WorldTile title="Scene Kits" onPress={() => setPanel("scene-kits")}><Icon name="layers"/></WorldTile>
          <WorldTile title="Tunnels" onPress={()=>openCatalog("tunnels")}><LandscapePicture scene="tunnel"/></WorldTile>
          <WorldTile title="Parking" onPress={()=>openCatalog("parking")}><Icon name="layers"/></WorldTile>
          <WorldTile title="Grass" onPress={()=>setPanel("grass")}><LandscapePicture scene="hills"/></WorldTile>
          </div>
        </>}
        {panel === "home" && section === "Test" && <>
          {doc && <RoadPlan doc={doc} check/>}
          <div className="ww-card-grid"><WorldTile title="Test & Save" onPress={() => setPanel("test")}><Icon name="save"/></WorldTile>
            {stagingAssetsEnabled && <WorldTile title="Coastal Route" detail="Drive the verified course" onPress={() => setPanel("coastal-route")}><LandscapePicture scene="road"/></WorldTile>}
            <WorldTile title="Detailed Tools" onPress={() => { detailOrigin.current = "home"; setPanel("details"); }}><Icon name="layers"/></WorldTile>
            <WorldTile title="Export Layout" onPress={() => { if (doc) download(doc.map_id + ".layout.json", layoutJSON(doc)); }}><Icon name="export"/></WorldTile>
            <WorldTile title="Import Layout" onPress={() => file.current?.click()}><Icon name="duplicate"/></WorldTile></div>
          <WorldButton selected={s.wireframe} onPress={() => useLayoutStore.setState({ wireframe: !s.wireframe })}>Collision View</WorldButton>
          <WorldButton onPress={() => { if (doc && source) layoutAction(() => download(source.map_id + "_colliders.json", mapExport({ ...source, authored_layout: doc }))); }}>Export World</WorldButton>
          <WorldButton onPress={() => { void navigate(returnToWorldProjects); }}>World updates</WorldButton>
        </>}
        {panel === "inspect" && <>
          <label className="ww-field"><span>Find an item</span><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search item metadata…" aria-label="Search inspect items"/></label>
          <PieceCatalogPage key={search} pieces={inspectPieces}>{piece => <WorldTile key={piece.id} title={piece.label}
            detail={`${piece.collection ?? "AvenLab Core"} · ${piece.size.map(value => value.toFixed(1)).join(" × ")} m`}
            onPress={() => setPreview(piece.id)}><PrefabPortrait piece={piece}/></WorldTile>}</PieceCatalogPage>
          {!inspectPieces.length && <p className="ww-note">No items match.</p>}
        </>}
        {panel === "catalog" && !s.placing && catalog === "tunnels" &&
          <TunnelCatalog pieces={library} search={search} onSearch={setSearch} family={tunnelFamily}
            onFamily={next => { setTunnelFamily(next); setSearch(""); }} drivable={drivable}
            onDrivable={setDrivable} choose={choose}/>}
        {panel === "catalog" && !s.placing && catalog !== "tunnels" && <>
          {["parking","transport","bridges"].includes(catalog) && <TransportInstaller/>}
          {catalog==="road-rails" && <FenceInstaller/>}
          {catalog==="props" && <>
            <IndustryInstaller/>
            <label className="ww-field">Prop use<select value={useFilter} onChange={e=>setUseFilter(e.target.value)}>
              <option value="">All uses</option>{propUses.map(use=><option key={use}>{use}</option>)}
            </select></label>
            <label className="ww-field"><input type="checkbox" checked={allVersions} onChange={e=>setAllVersions(e.target.checked)}/>
              Include variants and manual props</label>
            {search.trim()&&<p className="ww-note">Search includes every version.</p>}
          </>}
          {catalog==="greenery" && <PlantPicker value={plantFilter} change={setPlantFilter}/>}
          <label className="ww-field"><span>Find a piece</span><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search…" aria-label="Search world pieces"/></label>
          <PieceCatalogPage key={JSON.stringify([catalog, search,plantFilter,useFilter,allVersions])} pieces={library}>{piece => <WorldTile key={piece.id} title={piece.label} detail={catalog==="props" ? worldProp(piece.id)?.use : catalog==="greenery" || piece.model?.asset.startsWith("wb-") ? piece.collection : undefined} selected={s.placing === piece.id} onPress={() => choose(piece)}><AssetBoundary fallback={<Icon name="layers"/>}><PrefabPortrait piece={piece}/></AssetBoundary></WorldTile>}</PieceCatalogPage>
          {!library.length && <p className="ww-note">No pieces match.</p>}
        </>}
        {s.placing && panel === "catalog" && <div className="ww-placement-controls">
          <div className="ww-object-heading">{pieceById(s.placing) && <PrefabPortrait piece={pieceById(s.placing)!}/>}<h3>{pieceById(s.placing)?.label}</h3></div>
          <PropAlternatives id={s.placing} installed={installed.has(s.placing)} available={paletteAvailable} choose={choose}/>
          <WorldTransformControls key={s.placing} placement/>
          <p className="ww-note">Position the preview, then place it. Each placed object can be undone.</p>
        </div>}
        {panel==="selection" && doc && item?.model && <SnapTransport key={item.id} doc={doc} item={item} focus={()=>focus(true)}/>}
        {panel === "selection" && (selectionControls() || <p className="ww-note">Select an object in the world.</p>)}
        {panel === "storm" && doc && source && <StormRouteTools doc={doc} source={source} selected={s.selected}
          edit={id => { s.select(id); setPanel("selection"); focus(true); }} add={() => openCatalog("strips")}/>}
        {doc && (panel==="survey" || panel==="auto-trolley" || panel==="grass") && <LandTools key={panel} trolley={panel==="auto-trolley"} base={doc} grass={panel==="grass"}/>}
        {panel === "excavation" && <ExcavationTools compact key={routeKind} initialKind={routeKind} scenicStart={routeKind==="road"}/>}
        {(panel==="city" || panel==="plan") && doc && <CityChunk key={panel} base={doc} enter={enter} importPlan={panel==="plan"}/>}
        {panel==="links" && doc && <ConnectDistricts base={doc} initial={path[0]?.id} enter={enter}/>}
        {panel === "valley" && doc && <RiverValleyTools base={doc} enter={enter} done={()=>setPanel("home")} create={layout=>{
          void navigate(async()=>{
            await createWorldProject({name:layout.title,source:valleyMap(layout),layout,template:"river-valley-v1"});
            return true;
          });
        }}/>}
        {panel==="parcels" && doc && <ParcelGenerator create={recipe=>{
          void navigate(async()=>{
            const layout=cityParcels(recipe);
            await createWorldProject({name:layout.title,source:lakeMap(layout,"Exchange Avenue shops and Civic Center parking"),
              layout,template:["parcels",recipe.seed,recipe.shops,recipe.below,recipe.start,recipe.split?"split":"joined",recipe.furnished?"furnished":"clear"].join("-")+(recipe.diagonal?"-diagonal":"")});
            return true;
          });
        }}/>}
        {panel==="coastal-route" && stagingAssetsEnabled && <CoastalRoutePilot action={async (mode, map) => {
          await navigate(async () => {
            if (mode === "drive") await driveVerifiedCoastalRoute(map);
            else await createCoastalRouteProject(map);
            return true;
          });
        }}/>}
        {panel==="regional" && doc && <RegionalGenerator create={start=>{
          void navigate(async()=>{
            const layout=regionalDrive(start);
            await createWorldProject({name:layout.title,source:regionalMap(layout),layout,template:"regional-"+start});
            return true;
          });
        }}/>}
        {panel==="downtown" && doc && <DowntownGenerator create={recipe=>{
          void navigate(async()=>{
            const layout=downtownCircuit(recipe);
            await createWorldProject({name:layout.title,source:lakeMap(layout,"Civic Center, Exchange tunnel and Market bends"),
              layout,template:"downtown-"+recipe.seed+"-"+recipe.below+"-"+recipe.start});
            return true;
          });
        }}/>}
        {panel === "west-ridge" && doc && <WestRidgePlacement base={doc} enter={enter} cancel={() => setPanel("home")}/>}
        {panel==="geography" && doc && <GeographicGenerator create={({layout,description})=>{
          void navigate(async()=>{
            await createWorldProject({name:layout.title,source:lakeMap(layout,description),
              layout,template:"district-"+description});
            return true;
          });
        }}/>}
        {panel==="crossings" && doc && <CrossingGenerator base={doc} enter={enter} create={recipe=>{
          void navigate(async()=>{
            const layout=waterCrossings(recipe);
            await createWorldProject({name:layout.title,source:lakeMap(layout,"Drawbridge, ship channel and underwater tunnel"),
              layout,template:["crossings",recipe.depth,recipe.airDraft,recipe.grade,recipe.start,recipe.shore??"Marina"].join("-")});
            return true;
          });
        }}/>}
        {panel==="airfield" && doc && <AirfieldGenerator create={recipe=>{
          void navigate(async()=>{
            const layout=airfieldCircuit(recipe);
            await createWorldProject({name:layout.title,source:lakeMap(layout,"Terminal straight, marina, inlet viaduct and spiral parking"),
              layout,template:"airfield-"+recipe.levels+"-"+recipe.start});
            return true;
          });
        }}/>}
        {panel === "scene-kits" && doc && <SceneKitPlacement streetsOnly={section === "Connect"} base={doc} parentId={validScope} enter={enter}/>}
        {panel==="parking" && doc && <ParkingGenerator base={doc} enter={enter} create={recipe=>{
          void navigate(async()=>{
            const layout=parkingStructure(recipe);
            await createWorldProject({name:layout.title,source:lakeMap(layout,"Spiral parking plaza with a rooftop and reserved bays"),
              layout,template:"parking-"+recipe.above+"-"+recipe.below});
            return true;
          });
        }}/>}
        {(panel==="pass" || panel==="alpine") && doc && <PassGenerator circuit={panel==="alpine"} done={()=>enter(null)} create={recipe=>{
          void navigate(async()=>{
            const circuit=panel==="alpine";
            const layout=circuit ? alpineCircuit(recipe) : mountainPass(recipe);
            const description=circuit ? "Mountain loop with a viaduct, tunnel and garage"
              : recipe.ridgeLoop ? "Viaduct, tunnel and underpass with a ridge trail back to the garage"
              : "Parking decks, viaduct and a mountain underpass";
            await createWorldProject({name:layout.title,source:lakeMap(layout,description),layout,
              template:[circuit?"alpine":"summit",recipe.biome,recipe.seed,recipe.levels,Number(recipe.flicker)].join("-")
                +(recipe.outerRidges?"-outer":"")+(recipe.openForest?"-open":"")+(recipe.switchbacks?"-switchbacks":"")+(recipe.ridgeLoop?"-ridge":"")});
            return true;
          });
        }}/>}
        {panel === "waterfront" && doc && <WaterfrontGenerator base={doc} enter={enter} create={(style, seed, includeParking) => {
          void navigate(async () => {
            const layout = waterfrontDistrict(style, seed, includeParking);
            await createWorldProject({name:layout.title, source:lakeMap(layout, layout.title + " waterfront district"), layout,
              template:"waterfront-"+style+"-"+seed});
            return true;
          });
        }}/>}
        {panel === "pond" && doc && <PondGenerator base={doc} enter={enter} create={style => {
          void navigate(async () => {
            const layout = parkPond(style);
            await createWorldProject({name:layout.title, source:lakeMap(layout,"Pond garden with a walkable footbridge"), layout,
              template:"park-pond-"+style});
            return true;
          });
        }}/>}
        {panel === "lake" && doc && <LakeGenerator base={doc} enter={enter} create={recipe => {
          void navigate(async () => {
            const layout = lakeAster(recipe);
            await createWorldProject({ name:layout.title, source:lakeMap(layout), layout,
              template:"lake-aster-"+recipe.seed+"-"+recipe.relief+"-"+recipe.forest });
            return true;
          });
        }}/>}
        {panel === "test" && <EditorWorldControls/>}
        {panel === "details" && <>
          <div className="ww-action-row" role="toolbar" aria-label="Edit tools">
            <WorldButton label="Pan view" selected={s.navigation === "pan"} onPress={() => useLayoutStore.setState({ navigation: s.navigation === "pan" ? "orbit" : "pan", placing: null })}><Icon name="pan"/>Pan</WorldButton>
            {(["select", "translate", "rotate", "scale"] as const).map(tool => {
              const label = tool === "translate" ? "Move" : tool[0].toUpperCase() + tool.slice(1);
              return <WorldButton key={tool} label={label + " tool"} selected={!s.placing && s.navigation !== "pan" && s.tool === tool}
                onPress={() => useLayoutStore.setState({ tool, placing: null, navigation: "orbit" })}><Icon name={tool}/>{label}</WorldButton>;
            })}
          </div>
          <label className="ww-field">Construction level<select aria-label="Construction level" value={s.placementLevel} onChange={event => s.setPlacementLevel(event.target.value as typeof s.placementLevel)}>{LAYOUT_LEVELS.map(level => <option key={level.id} value={level.id}>{level.label} · {level.elevation}m</option>)}</select></label>
          {item && hinge && <div className="ww-action-row" role="group" aria-label="Door position">
            <WorldButton disabled={item.locked} onPress={() => layoutAction(() => s.update({ yaw: hinge.open }))}>Open door</WorldButton>
            <WorldButton disabled={item.locked} onPress={() => layoutAction(() => s.update({ yaw: hinge.closed }))}>Close door</WorldButton>
          </div>}
          <WorldButton label="Snap selected piece to construction level" disabled={!item || item.locked} onPress={() => layoutAction(() => {
            if (item) s.update({ position: [item.position[0], layoutLevel(s.placementLevel).elevation, item.position[2]] });
          })}>Snap Height to Level</WorldButton>
          <div className="ww-action-row">
            <label className="ww-field">Grid snap<select aria-label="Grid snap" value={s.snap} onChange={event => useLayoutStore.setState({ snap: Number(event.target.value) })}>{[.25, .5, 1, 2, 5].map(value => <option key={value} value={value}>{value} m</option>)}</select></label>
            <label className="ww-field">Rotation snap<select aria-label="Rotation snap" value={s.angleSnap} onChange={event => useLayoutStore.setState({ angleSnap: Number(event.target.value) })}>{[5, 15, 45, 90].map(value => <option key={value} value={value}>{value}°</option>)}</select></label>
          </div>
          <LayoutInspector planOnly={planOnly} modelReference={modelReference} setPreview={setPreview}
          projectAction={action => { setResetExample(action === "example"); setDialog("reset"); }} importFile={importFile}
          exportLayout={() => { if (doc) download(doc.map_id + ".layout.json", layoutJSON(doc)); }}/>
        </>}
      </div>
      <footer className="ww-panel-footer">
        {s.placing && panel === "catalog" ? <><WorldButton label="Cancel placement" onPress={finishPlacement}>Cancel</WorldButton><WorldButton onPress={placeHere}>Place Here</WorldButton></>
          : panel === "selection" ? <><WorldButton onPress={() => openCatalog(catalog)}>Add Another</WorldButton><WorldButton onPress={() => { useLayoutStore.setState({ tool: "select" }); setPanel("home"); }}>Done</WorldButton></>
          : <><WorldButton onPress={() => setHidden(true)}>Hide Panel</WorldButton>{panel !== "home" && <WorldButton onPress={back}>Back</WorldButton>}</>}
      </footer>
    </aside>
    <input ref={file} type="file" accept=".json" hidden onChange={event => { const selected = event.target.files?.[0]; if (selected) void importFile(selected); event.target.value = ""; }}/>
    <footer className="ww-footer"><WorldInputHints/></footer>
    {preview && <Suspense fallback={null}><PiecePreview pieceId={preview} onClose={() => setPreview(null)}
      onPlace={panel === "inspect" ? undefined : () => { const piece = pieceById(preview); if (piece) choose(piece); setPreview(null); }}/></Suspense>}
    {dialog && <div className="ww-modal-shade"><section className="ww-dialog" role="dialog" aria-modal="true" aria-label={dialog === "status" ? "Editor update" : dialog.replaceAll("-", " ")}>
      <h2>{dialog === "status" ? "Editor update" : dialog === "add-scope" ? "Add " + kind : dialog === "rename-scope" ? "Manage Area" : dialog === "delete-scope" ? "Remove Area" : dialog === "reset" ? "Replace this layout?" : "Delete object?"}</h2>
      {dialog === "status" && <p>{update}</p>}
      {(dialog === "add-scope" || dialog === "rename-scope") && <label className="ww-field">Name<input autoFocus value={name} maxLength={80} onChange={event => setName(event.target.value)}/></label>}
      {dialog === "delete-object" && <p>Remove {item?.name} from this draft? Undo can restore it.</p>}
      {dialog === "delete-scope" && <p>{objects.length} objects are inside this area. You can keep the objects and remove only the grouping.</p>}
      {dialog === "reset" && <p>The current layout will be replaced. Undo restores it.</p>}
      <div className="ww-action-row"><WorldButton onPress={() => setDialog(null)}>{dialog === "status" ? "Back" : "Cancel"}</WorldButton>
        {dialog === "status" && <WorldButton onPress={() => { setUpdate(""); setDialog(null); }}>Dismiss Update</WorldButton>}
        {dialog === "add-scope" && <WorldButton disabled={!name.trim()} onPress={addScope}>Create</WorldButton>}
        {dialog === "rename-scope" && <><WorldButton disabled={!name.trim()} onPress={() => layoutAction(() => { if (doc && validScope) s.commit(renameScope(doc, validScope, name.trim()), "Area renamed."); setDialog(null); })}>Save Name</WorldButton><WorldButton className="ww-danger" onPress={() => setDialog("delete-scope")}>Remove Area</WorldButton></>}
        {dialog === "delete-scope" && <><WorldButton onPress={() => removeScope(false)}>Keep Objects</WorldButton><WorldButton className="ww-danger" disabled={objects.some(object => object.locked)} onPress={() => removeScope(true)}>Delete Area & Objects</WorldButton></>}
        {dialog === "delete-object" && <WorldButton className="ww-danger" onPress={() => { layoutAction(s.remove); setDialog(null); setPanel("home"); }}>Delete</WorldButton>}
        {dialog === "reset" && <WorldButton onPress={() => { layoutAction(() => s.newLayout(resetExample, source?.surface.road_y)); useWorldEditorNavigation.getState().reset(); setDialog(null); }}>Replace</WorldButton>}
      </div>
    </section></div>}
  </main>;
}
