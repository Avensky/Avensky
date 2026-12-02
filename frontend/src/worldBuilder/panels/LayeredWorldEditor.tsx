import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useMenuPressOwner } from "../../components/menus/useMenuPressOwner";
import { isTypingTarget } from "../../controls/inputRouting";
import { ScreenNotice } from "../../components/menus/ScreenNotice";
import { useUIStore } from "../../store/menus/uiStore";
import { useBuilderStore } from "../state/builderStore";
import { layoutAction, useLayoutStore } from "../state/layoutStore";
import { useWorldProjectStore } from "../state/worldProjectStore";
import { useWorldEditorNavigation } from "../state/worldEditorNavigation";
import { closeWorldBuilder, loadStandaloneBuilder, returnToWorldProjects, saveActiveWorldProject } from "../state/builderActions";
import { createScope, deleteScope, renameScope, scopeBounds, scopeChildKind, scopeChildren, scopeObjects, scopeParent, scopePath } from "../document/layoutScopes";
import { footprint, initialMapLayout, layoutJSON, parseLayoutText, pieceById, PIECES, type Piece, type V3, type WorldLayout } from "../document/layoutDocument";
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
import "../layoutEditor.css";
import "../universalEditor.css";
import "../worldWorkspace.css";

const PiecePreview = lazy(() => import("./PiecePreview"));
const TABS = ["Overview", "Landscape", "Routes", "Build", "Tools"] as const;
type Section = typeof TABS[number];
type Panel = "home" | "catalog" | "selection" | "excavation" | "details" | "test";
type Catalog = "all" | "terrain" | "water" | "greenery" | "roads" | "bridges" | "buildings" | "structures" | "props" | "boats";
type Dialog = "add-scope" | "rename-scope" | "delete-scope" | "delete-object" | "reset" | null;
const plural = (kind: string) => kind === "district" ? "Districts" : kind === "block" ? "Blocks" : "Buildings";
function download(name: string, contents: string) {
  const url = URL.createObjectURL(new Blob([contents], { type: "application/json" }));
  const link = document.createElement("a"); link.href = url; link.download = name; link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}
function catalogMatches(piece: Piece, category: Catalog) {
  const text = (piece.id + " " + piece.label + " " + piece.collection).toLowerCase();
  if (category === "all") return true;
  if (category === "terrain") return /mountain|hill|ground|floor|terrain/.test(text);
  if (category === "water") return /canal|waterfall|water/.test(text);
  if (category === "bridges") return /bridge|viaduct|ramp/.test(text);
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

export function LayeredWorldEditor({ planOnly = false, modelReference = true }: { planOnly?: boolean; modelReference?: boolean }) {
  const root = useRef<HTMLElement>(null), file = useRef<HTMLInputElement>(null), importSequence = useRef(0);
  const returnFocus = useRef<string | null>(null);
  const s = useLayoutStore(), source = useBuilderStore(state => state.doc), loading = useBuilderStore(state => state.loadingMap);
  const projectId = useWorldProjectStore(state => state.activeProjectId);
  const scopeId = useWorldEditorNavigation(state => state.scopeId);
  const [section, setSection] = useState<Section>("Overview"), [panel, setPanel] = useState<Panel>("home");
  const [hidden, setHidden] = useState(false), [catalog, setCatalog] = useState<Catalog>("all"), [search, setSearch] = useState("");
  const [preview, setPreview] = useState<string | null>(null), [dialog, setDialog] = useState<Dialog>(null), [name, setName] = useState("");
  const [resetExample, setResetExample] = useState(false), [routeKind, setRouteKind] = useState<"tunnel" | "canal" | "trolley">("tunnel");
  const palette = useEditorPalette(), press = useMenuPressOwner(".ww-panel-scroll, .ww-tabs, .ww-breadcrumbs");
  const doc = s.doc, currentScope = doc?.groups?.find(group => group.id === scopeId);
  const validScope = currentScope?.id ?? null;
  const children = useMemo(() => doc ? scopeChildren(doc, validScope) : [], [doc, validScope]);
  const objects = useMemo(() => doc ? scopeObjects(doc, validScope, { recursive: true }) : [], [doc, validScope]);
  const directObjects = useMemo(() => doc ? scopeObjects(doc, validScope) : [], [doc, validScope]);
  const path = useMemo(() => doc ? scopePath(doc, validScope) : [], [doc, validScope]);
  const item = doc?.objects.find(object => object.id === s.selected);
  const kind = doc ? scopeChildKind(doc, validScope) : null;
  const library = useMemo(() => PIECES.filter(piece => catalogMatches(piece, catalog) &&
    (piece.label + " " + piece.collection).toLowerCase().includes(search.toLowerCase())), [catalog, search]);
  const cancelImport = useCallback(() => { importSequence.current++; }, []);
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
  useEffect(() => {
    if (source) layoutAction(() => useLayoutStore.getState().initialize(source.map_id, initialMapLayout(source.map_id, source.authored_layout), sourceSpawns(source)));
    else if (useUIStore.getState().screen === "world_builder") void loadStandaloneBuilder();
  }, [source]);
  useEffect(() => {
    setSection("Overview"); setPanel("home"); setHidden(false);
    useLayoutStore.setState({ wireframe: false, placing: null, tool: "select" });
  }, [projectId]);
  useEffect(() => {
    if (scopeId && !currentScope) useWorldEditorNavigation.setState({ scopeId: null });
  }, [scopeId, currentScope]);
  useEffect(() => {
    if (!doc || doc === s.saved) return;
    const timer = window.setTimeout(() => saveActiveWorldProject(), 1500);
    return () => window.clearTimeout(timer);
  }, [doc, s.saved]);
  useEffect(() => {
    const save = () => { saveActiveWorldProject(); };
    window.addEventListener("pagehide", save);
    return () => { cancelImport(); window.removeEventListener("pagehide", save); save(); };
  }, [cancelImport]);
  const setStatus = (status: string) => useLayoutStore.setState({ status });
  const focus = (selected = false) => {
    useWorldEditorNavigation.setState({ restoreCamera: false });
    useLayoutStore.setState({ focus: selected ? "selected" : "layout", cameraRevision: useLayoutStore.getState().cameraRevision + 1 });
  };
  const enter = (id: string | null) => {
    const state = useLayoutStore.getState();
    if (!state.doc) return;
    returnFocus.current = validScope && scopeParent(state.doc, validScope) === id ? validScope : null;
    const bounds = scopeBounds(state.doc, id);
    window.dispatchEvent(new Event("avenlab:cancel-authoring", { cancelable: true }));
    useWorldEditorNavigation.setState({ scopeId: id, restoreCamera: true });
    useLayoutStore.setState({ selected: null, selectedSpawn: null, placing: null, tool: "select", focus: "layout",
      ...(bounds ? { cursor: [(bounds.min[0] + bounds.max[0]) / 2, source?.surface.road_y ?? 0, (bounds.min[2] + bounds.max[2]) / 2] as V3 } : {}),
      cameraRevision: state.cameraRevision + 1 });
    setSection("Overview"); setPanel("home"); setHidden(false);
  };
  const switchSection = (value: string) => {
    setSection(value as Section); setPanel("home"); setHidden(false); setSearch("");
    useLayoutStore.setState({ placing: null });
  };
  const openCatalog = (category: Catalog) => { setCatalog(category); setSearch(""); setPanel("catalog"); setHidden(false); };
  const back = () => {
    if (preview) { setPreview(null); return; }
    if (dialog) { setDialog(null); return; }
    const cancel = new Event("avenlab:cancel-authoring", { cancelable: true }); window.dispatchEvent(cancel);
    if (cancel.defaultPrevented) return;
    if (s.placing) { useLayoutStore.setState({ placing: null }); return; }
    if (panel !== "home") { setPanel("home"); return; }
    if (hidden) { setHidden(false); return; }
    if (section !== "Overview") { switchSection("Overview"); return; }
    if (validScope && doc) { enter(scopeParent(doc, validScope)); return; }
    if (useUIStore.getState().screen === "world_builder") returnToWorldProjects();
    else closeWorldBuilder();
  };
  const keydown = useWorldMenuActions(root, action => {
    if (action === "back") { back(); return; }
    if (dialog || preview) { moveWorldFocus(root.current, action); return; }
    if (action === "previous_tab" || action === "next_tab") {
      const next = TABS[(TABS.indexOf(section) + (action === "previous_tab" ? -1 : 1) + TABS.length) % TABS.length];
      switchSection(next); return;
    }
    if (action === "previous_option" || action === "next_option") {
      if (s.placing || item) layoutAction(() => s.rotate(action === "previous_option" ? -1 : 1));
      return;
    }
    moveWorldFocus(root.current, action);
  });
  const choose = (piece: Piece) => {
    useLayoutStore.setState({ placing: piece.id, selected: null, selectedSpawn: null, navigation: "orbit",
      status: "Position " + piece.label + ", then tap the world or choose Place Here. Back finishes placement." });
  };
  const importFile = async (selected: File) => {
    const token = ++importSequence.current, original = useLayoutStore.getState().doc;
    try {
      if (selected.size > 2 * 1024 * 1024) throw Error("Choose a layout file under 2 MiB for live testing.");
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
  const camera = (command: string) => window.dispatchEvent(new CustomEvent("avenlab:world-camera", { detail: command }));
  const summaryTile = (title: string, category: Catalog, pattern: RegExp) => {
    const representative = PIECES.find(piece => pattern.test(piece.id));
    return <WorldTile key={title} title={title} onPress={() => openCatalog(category)}>{representative ? <PrefabPortrait piece={representative}/> : <Icon name="layers"/>}</WorldTile>;
  };
  const selectionControls = () => item && <>
    <WorldGeometryPicture objects={[item]} label={item.name}/><h3>{item.name}</h3>
    <div className="ww-action-row"><WorldButton onPress={() => focus(true)}>Frame Object</WorldButton><WorldButton onPress={() => { setPanel("details"); }}>Details</WorldButton></div>
    {(["position", "size"] as const).map(group => <fieldset className="ww-step-group" key={group}><legend>{group === "position" ? "Position" : "Size"} · metres</legend>
      {(["X", "Y", "Z"] as const).map((axis, index) => <div className="ww-step-row" key={axis}><span>{axis}</span>
        <WorldButton label={"Decrease " + group + " " + axis} disabled={item.locked} onPress={() => layoutAction(() => {
          const next = [...item[group]] as V3; next[index] -= s.snap; s.update({ [group]: next });
        })}>−</WorldButton><output>{Number(item[group][index].toFixed(2))}</output>
        <WorldButton label={"Increase " + group + " " + axis} disabled={item.locked} onPress={() => layoutAction(() => {
          const next = [...item[group]] as V3; next[index] += s.snap; s.update({ [group]: next });
        })}>+</WorldButton></div>)}
    </fieldset>)}
    <div className="ww-action-row"><WorldButton label="Rotate object left" disabled={item.locked} onPress={() => layoutAction(() => s.rotate(-1))}>↶ Rotate</WorldButton><WorldButton label="Rotate object right" disabled={item.locked} onPress={() => layoutAction(() => s.rotate(1))}>Rotate ↷</WorldButton></div>
    <div className="ww-action-row"><WorldButton disabled={item.locked} onPress={() => layoutAction(s.duplicate)}>Duplicate</WorldButton><WorldButton className="ww-danger" disabled={item.locked} onPress={() => setDialog("delete-object")}>Delete</WorldButton></div>
  </>;
  return <main ref={root} className="game-ui menu-surface world-workspace" data-panel-hidden={hidden} aria-label="World layout editor"
    style={editorPaletteCSS(palette)} {...press} onKeyDown={event => {
      if (dialog || preview) {
        if ((event.ctrlKey || event.metaKey) && ["KeyZ", "KeyY", "KeyS"].includes(event.code) && (!isTypingTarget(event.target) || event.code === "KeyS")) {
          event.preventDefault(); event.stopPropagation();
        } else keydown(event);
        return;
      }
      if ((event.ctrlKey || event.metaKey) && !event.repeat && ["KeyZ", "KeyY", "KeyS"].includes(event.code) && (!isTypingTarget(event.target) || event.code === "KeyS")) {
        event.preventDefault(); event.stopPropagation();
        if (event.code === "KeyS") saveActiveWorldProject();
        else if (event.code === "KeyY" || event.shiftKey) s.redo(); else s.undo();
      } else keydown(event);
    }}>
    <WorldEditorHeader tabs={TABS} active={section} change={switchSection} back={back} backLabel="Back one world editing level"
      actions={[{ id: "undo", label: "Undo", icon: "undo", disabled: !s.past.length || !!loading, press: s.undo },
        { id: "redo", label: "Redo", icon: "redo", disabled: !s.future.length || !!loading, press: s.redo },
        { id: "save", label: "Save", icon: "save", disabled: !doc || !!loading, press: () => { saveActiveWorldProject(); } }]} />
    <div className="ww-breadcrumbs" aria-label="Editing location">
      <WorldButton onPress={() => enter(null)} selected={!validScope}>{doc?.title ?? "World"}</WorldButton>
      {path.map(group => <WorldButton key={group.id} selected={group.id === validScope} onPress={() => enter(group.id)}>{group.name}</WorldButton>)}
    </div>
    <section className="ww-stage" aria-label="World canvas">
      {(planOnly || s.view === "plan") && <LayoutPlan key={s.cameraRevision + "-" + validScope}/>}
      {!doc && <div className="ww-stage-message"><h2>Opening world</h2><p>{useBuilderStore.getState().status}</p><WorldButton onPress={() => void loadStandaloneBuilder()}>Retry</WorldButton></div>}
    </section>
    <div className="ww-view-controls" role="toolbar" aria-label="World camera">
      <WorldButton label="Fit current area" onPress={() => focus()}><Icon name="fit"/></WorldButton>
      <WorldButton label="Toggle map plan" selected={planOnly || s.view === "plan"} onPress={() => useLayoutStore.setState({ view: s.view === "plan" && !planOnly ? "3d" : "plan" })}>Plan</WorldButton>
      <WorldButton label="Orbit camera left" onPress={() => camera("left")}>↶</WorldButton><WorldButton label="Orbit camera right" onPress={() => camera("right")}>↷</WorldButton>
      <WorldButton label="Zoom camera in" onPress={() => camera("in")}>+</WorldButton><WorldButton label="Zoom camera out" onPress={() => camera("out")}>−</WorldButton>
      <WorldButton label={hidden ? "Show editing panel" : "Hide editing panel"} onPress={() => setHidden(!hidden)}>{hidden ? "Tools" : "Hide"}</WorldButton>
    </div>
    {!hidden && <aside className="ww-panel" id="world-work-panel" role="tabpanel" aria-labelledby={"world-tab-" + section.toLowerCase()} aria-busy={!!loading}>
      <header className="ww-panel-heading"><small>{currentScope?.kind ?? "WORLD"} · {s.doc === s.saved ? "SAVED DRAFT" : "EDITING"}</small><h2>{panel === "catalog" ? "Add " + catalog : panel === "selection" ? "Edit Object" : panel === "excavation" ? "Shape Route" : panel === "test" ? "Test & Save" : panel === "details" ? "Object Details" : section === "Overview" ? currentScope?.name ?? "World Overview" : section}</h2></header>
      <div className="ww-panel-scroll" inert={!!loading || !!dialog || !!preview}>
        {doc && panel !== "details" && <MiniMap doc={doc} scope={validScope} open={() => useLayoutStore.setState({ view: "plan", cameraRevision: s.cameraRevision + 1 })}/>}
        {panel === "home" && section === "Overview" && <>
          {kind && <h3>{plural(kind)}</h3>}
          <div className="ww-card-grid">{children.map(group => <WorldTile key={group.id} id={"world-scope-" + group.id} title={group.name} detail={group.kind} onPress={() => enter(group.id)}>
            <WorldGeometryPicture objects={doc ? scopeObjects(doc, group.id, { recursive: true }) : []} label={group.name}/>
          </WorldTile>)}
          {kind && <WorldTile title={"Add " + kind} onPress={() => { setName("New " + kind); setDialog("add-scope"); }}><span className="ww-plus">+</span></WorldTile>}</div>
          {validScope && <WorldButton onPress={() => { setName(currentScope?.name ?? ""); setDialog("rename-scope"); }}>Manage Area</WorldButton>}
          {!!directObjects.length && <><h3>{currentScope?.kind === "building" ? "Building contents" : "Objects"}</h3><div className="ww-object-list">
            {directObjects.map(object => <WorldButton key={object.id} selected={s.selected === object.id} onPress={() => { s.select(object.id); }}>{object.name}</WorldButton>)}
          </div></>}
          {item && <div className="ww-selection-card"><strong>{item.name}</strong><WorldButton onPress={() => { setPanel("selection"); focus(true); }}>Edit Object</WorldButton></div>}
          <WorldButton onPress={() => { setSection("Build"); openCatalog(currentScope?.kind === "building" ? "structures" : "buildings"); }}>Add Object</WorldButton>
          {!validScope && doc?.map_id === "harbor_loop" && <p className="ww-note">3.1 km test area · harbor district, carrier deck and open water. Helicopter piloting and moving-carrier dynamics remain future work.</p>}
        </>}
        {panel === "home" && section === "Landscape" && <><div className="ww-card-grid">
          {summaryTile("Landforms", "terrain", /mountain-segment-standard/)}{summaryTile("Water Pieces", "water", /canal-section/)}
          {summaryTile("Planting", "greenery", /tree/)}
          <WorldTile title="Carve Waterway" onPress={() => { setRouteKind("canal"); setPanel("excavation"); }}><Icon name="pan"/></WorldTile>
        </div><p className="ww-note">Place editable landforms or cut supported terrain with the route tools. Freeform sculpting and lake shoreline brushes are planned next.</p></>}
        {panel === "home" && section === "Routes" && <><div className="ww-card-grid">
          {summaryTile("Roads", "roads", /^road$/)}{summaryTile("Bridges", "bridges", /bridge-span/)}
          <WorldTile title="Tunnels & Cuts" onPress={() => { setRouteKind("tunnel"); setPanel("excavation"); }}><Icon name="layers"/></WorldTile>
          <WorldTile title="Trolley" onPress={() => { setRouteKind("trolley"); setPanel("excavation"); }}><Icon name="translate"/></WorldTile>
        </div><p className="ww-note">Preview the route and its collision cut before applying. The lakeside racing loop is the next route to author.</p></>}
        {panel === "home" && section === "Build" && <div className="ww-card-grid">
          {summaryTile("Buildings", "buildings", /repair-shop/)}{summaryTile("Structure", "structures", /^wall$/)}
          {summaryTile("Props", "props", /^crate$/)}{summaryTile("Boats & Carrier", "boats", /big-e|carrier/)}
          <WorldTile title="All Pieces" onPress={() => openCatalog("all")}><Icon name="layers"/></WorldTile>
        </div>}
        {panel === "home" && section === "Tools" && <>
          <div className="ww-card-grid"><WorldTile title="Test & Save" onPress={() => setPanel("test")}><Icon name="save"/></WorldTile>
            <WorldTile title="Detailed Tools" onPress={() => setPanel("details")}><Icon name="layers"/></WorldTile>
            <WorldTile title="Export Layout" onPress={() => { if (doc) download(doc.map_id + ".layout.json", layoutJSON(doc)); }}><Icon name="export"/></WorldTile>
            <WorldTile title="Import Layout" onPress={() => file.current?.click()}><Icon name="duplicate"/></WorldTile></div>
          <WorldButton selected={s.wireframe} onPress={() => useLayoutStore.setState({ wireframe: !s.wireframe })}>Collision View</WorldButton>
          <WorldButton onPress={() => { if (doc && source) layoutAction(() => download(source.map_id + "_colliders.json", mapExport({ ...source, authored_layout: doc }))); }}>Export World</WorldButton>
          <WorldButton onPress={() => returnToWorldProjects()}>World Projects</WorldButton>
        </>}
        {panel === "catalog" && !s.placing && <>
          <label className="ww-field"><span>Find a piece</span><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search…" aria-label="Search world pieces"/></label>
          <div className="ww-card-grid">{library.map(piece => <WorldTile key={piece.id} title={piece.label} selected={s.placing === piece.id} onPress={() => choose(piece)}><PrefabPortrait piece={piece}/></WorldTile>)}</div>
          {!library.length && <p className="ww-note">No pieces match.</p>}
        </>}
        {s.placing && panel === "catalog" && <div className="ww-placement-controls"><h3>{pieceById(s.placing)?.label}</h3>
          {pieceById(s.placing) && <PrefabPortrait piece={pieceById(s.placing)!}/>}
          <label className="ww-field">Construction level<select value={s.placementLevel} onChange={event => s.setPlacementLevel(event.target.value as typeof s.placementLevel)}>{LAYOUT_LEVELS.map(level => <option key={level.id} value={level.id}>{level.label} · {level.elevation}m</option>)}</select></label>
          {(["X", "Z"] as const).map((axis, index) => <div className="ww-step-row" key={axis}><span>{axis}</span>
            <WorldButton label={"Move placement " + axis + " back"} onPress={() => { const cursor = [...s.cursor] as V3; cursor[index * 2] -= s.snap; useLayoutStore.setState({ cursor }); }}>−</WorldButton><output>{s.cursor[index * 2].toFixed(1)}</output>
            <WorldButton label={"Move placement " + axis + " forward"} onPress={() => { const cursor = [...s.cursor] as V3; cursor[index * 2] += s.snap; useLayoutStore.setState({ cursor }); }}>+</WorldButton></div>)}
          <div className="ww-action-row"><WorldButton onPress={() => layoutAction(() => s.place(s.cursor))}>Place Here</WorldButton><WorldButton onPress={() => useLayoutStore.setState({ placing: null })}>Done</WorldButton></div>
        </div>}
        {panel === "selection" && (selectionControls() || <p className="ww-note">Select an object in the world.</p>)}
        {panel === "excavation" && <ExcavationTools key={routeKind} initialKind={routeKind}/>}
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
      <footer className="ww-panel-footer"><WorldButton onPress={() => setHidden(true)}>Hide Panel</WorldButton>{panel !== "home" && <WorldButton onPress={back}>Back</WorldButton>}</footer>
    </aside>}
    <input ref={file} type="file" accept=".json" hidden onChange={event => { const selected = event.target.files?.[0]; if (selected) void importFile(selected); event.target.value = ""; }}/>
    <footer className="ww-footer"><WorldInputHints/><ScreenNotice message={s.status}/></footer>
    {preview && <Suspense fallback={null}><PiecePreview pieceId={preview} onClose={() => setPreview(null)} onPlace={() => { const piece = pieceById(preview); if (piece) choose(piece); setPreview(null); }}/></Suspense>}
    {dialog && <div className="ww-modal-shade"><section className="ww-dialog" role="dialog" aria-modal="true" aria-label={dialog.replaceAll("-", " ")}>
      <h2>{dialog === "add-scope" ? "Add " + kind : dialog === "rename-scope" ? "Manage Area" : dialog === "delete-scope" ? "Remove Area" : dialog === "reset" ? "Replace this layout?" : "Delete object?"}</h2>
      {(dialog === "add-scope" || dialog === "rename-scope") && <label className="ww-field">Name<input autoFocus value={name} maxLength={80} onChange={event => setName(event.target.value)}/></label>}
      {dialog === "delete-object" && <p>Remove {item?.name} from this draft? Undo can restore it.</p>}
      {dialog === "delete-scope" && <p>{objects.length} objects are inside this area. You can keep the objects and remove only the grouping.</p>}
      {dialog === "reset" && <p>The current layout will be replaced. Undo restores it.</p>}
      <div className="ww-action-row"><WorldButton onPress={() => setDialog(null)}>Cancel</WorldButton>
        {dialog === "add-scope" && <WorldButton disabled={!name.trim()} onPress={addScope}>Create</WorldButton>}
        {dialog === "rename-scope" && <><WorldButton disabled={!name.trim()} onPress={() => layoutAction(() => { if (doc && validScope) s.commit(renameScope(doc, validScope, name.trim()), "Area renamed."); setDialog(null); })}>Save Name</WorldButton><WorldButton className="ww-danger" onPress={() => setDialog("delete-scope")}>Remove Area</WorldButton></>}
        {dialog === "delete-scope" && <><WorldButton onPress={() => removeScope(false)}>Keep Objects</WorldButton><WorldButton className="ww-danger" disabled={objects.some(object => object.locked)} onPress={() => removeScope(true)}>Delete Area & Objects</WorldButton></>}
        {dialog === "delete-object" && <WorldButton className="ww-danger" onPress={() => { layoutAction(s.remove); setDialog(null); setPanel("home"); }}>Delete</WorldButton>}
        {dialog === "reset" && <WorldButton onPress={() => { layoutAction(() => s.newLayout(resetExample, source?.surface.road_y)); useWorldEditorNavigation.getState().reset(); setDialog(null); }}>Replace</WorldButton>}
      </div>
    </section></div>}
  </main>;
}
