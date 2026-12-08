import { TimesSquareCredit } from "../models/TimesSquareCredit";
import { TIMES_SQUARE_MAP } from "../../store/selection/worldCatalogCore";
import { usesCityDetail } from "../../world/cityWorlds";
import { TriCityDetailInstall } from "../models/TriCityDetailInstall";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { stagingAssetsEnabled } from "../../assets/runtimeAssets";
import { useMenuPressOwner } from "../../components/menus/useMenuPressOwner";
import { useUIStore } from "../../store/menus/uiStore";
import { refreshInstalledWorlds, useWorldCatalog } from "../../store/selection/worldCatalog";
import { WorldPortraitCard } from "../../game/preview/WorldPortraitCard";
import { useGarageEditor } from "../garage/garageEditorState";
import { finishBuilderEdits, createWorldProject, openWorldProject, removeWorldProject, renameWorldProject, migrateLegacyWorldProjects } from "../state/builderActions";
import { useWorldProjectStore } from "../state/worldProjectStore";
import { worldProjectErrorMessage } from "../state/worldProjectErrors";
import { harborLoopMap, HARBOR_LOOP_ID } from "../generation/harborLoop";
import { stagingFlightMap, STAGING_FLIGHT_NAME, STAGING_FLIGHT_TEMPLATE } from "../generation/stagingFlightMap";
import { parseMapText, type MapDocument } from "../document/mapDocument";
import { HARBOR_LOOP_COVER, WorldEditorHeader, WorldTile, WorldButton, WorldInputHints } from "../components/WorldEditorChrome";
import { moveWorldFocus, useWorldMenuActions } from "../state/worldMenuActions";
import { Icon } from "../components/EditorArtwork";
import "../worldWorkspace.css";

const StagingModelLibrary = import.meta.env.MODE === "staging"
  ? lazy(() => import("./StagingModelLibrary")) : null;

export function WorldProjectsPanel() {
  const root = useRef<HTMLElement>(null), busyRef = useRef(false);
  const mounted = useRef(false), operation = useRef(0);
  const [tab, setTab] = useState("Projects"), [page, setPage] = useState<"list" | "create" | "manage" | "delete">("list");
  const [modelsOpen, setModelsOpen] = useState(false);
  const [selected, setSelected] = useState<string | null>(null), [name, setName] = useState("Harbor Loop");
  const [template, setTemplate] = useState(HARBOR_LOOP_ID), [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  const [refreshing, setRefreshing] = useState(true), [busyLabel, setBusyLabel] = useState("Opening world…");
  const projects = useWorldProjectStore(s => s.projects), projectStatus = useWorldProjectStore(s => s.status);
  const maps = useWorldCatalog(s => s.maps), catalogStatus = useWorldCatalog(s => s.status);
  const project = projects.find(p => p.id === selected);
  const templateMap = maps.find(map => map.id === template);
  const flightTemplate = stagingAssetsEnabled && template === STAGING_FLIGHT_TEMPLATE;
  const press = useMenuPressOwner(".ww-panel-scroll, .ww-tabs");
  useEffect(() => {
    const currentOperation = operation;
    mounted.current = true;
    let cancelled = false;
    void (async () => {
      try {
        await useWorldProjectStore.getState().refresh();
        if (!cancelled) await migrateLegacyWorldProjects();
      } catch (error) {
        if (!cancelled && !busyRef.current) setMessage(worldProjectErrorMessage(error));
      } finally { if (!cancelled) setRefreshing(false); }
    })();
    void refreshInstalledWorlds();
    root.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
    return () => { cancelled = true; mounted.current = false; currentOperation.current++; };
  }, []);
  useEffect(() => { if (!projects.some(p => p.id === selected)) setSelected(projects[0]?.id ?? null); }, [projects, selected]);
  const back = () => {
    if (busyRef.current) return;
    if (page !== "list") { setPage("list"); return; }
    void run(async current => {
      const before = useUIStore.getState();
      if (!await finishBuilderEdits()) throw Error(useWorldProjectStore.getState().status || "The draft could not be saved. Keep this page open and export it from the editor.");
      const ui = useUIStore.getState();
      if (!current() || ui.screen !== before.screen || ui.overlay !== before.overlay) return;
      if (ui.screen === "world_builder") { ui.setScreen("main"); useGarageEditor.setState({ page: "projects" }); }
      else ui.setOverlay("pause");
    }, "Saving draft…");
  };
  const change = (value: string) => { if (!busyRef.current) { setTab(value); setPage("list"); } };
  const closeModels = () => {
    setModelsOpen(false);
    requestAnimationFrame(() => root.current?.querySelector<HTMLElement>("#world-staging-models")?.focus());
  };
  const keydown = useWorldMenuActions(root, action => {
    if (busyRef.current) return;
    if (modelsOpen) {
      if (action === "back") closeModels();
      else moveWorldFocus(root.current, action);
      return;
    }
    if (action === "back") back();
    else if (action === "previous_tab" || action === "next_tab") {
      if (page !== "list") return;
      change(tab === "Projects" ? "Library" : "Projects");
    } else moveWorldFocus(root.current, action);
  });
  const run = async (work: (current: () => boolean) => Promise<unknown>, label = "Opening world…") => {
    if (busyRef.current) return;
    const token = ++operation.current, current = () => mounted.current && token === operation.current;
    busyRef.current = true; setBusy(true); setBusyLabel(label); setMessage("");
    try { await work(current); } catch (error) { if (current()) setMessage(worldProjectErrorMessage(error)); }
    finally { if (current()) { busyRef.current = false; setBusy(false); } }
  };
  const newProject = (mapId = HARBOR_LOOP_ID, title = "Harbor Loop") => {
    if (busyRef.current) return;
    setTemplate(mapId); setName(title); setPage("create"); setTab("Projects"); setMessage("");
  };
  const create = () => void run(async current => {
    if (!name.trim()) throw Error("Give your world a name.");
    let source: MapDocument;
    if (flightTemplate) source = stagingFlightMap();
    else if (template === HARBOR_LOOP_ID) source = harborLoopMap();
    else {
      if (!maps.some(map => map.id === template)) throw Error("Choose an installed world template.");
      const response = await fetch("/world-builder/" + template + "_colliders.json");
      if (!response.ok) throw Error("This world template is unavailable. Try again.");
      source = parseMapText(await response.text(), template);
    }
    if (!current()) return;
    await createWorldProject({ name: name.trim(), source, template: template === HARBOR_LOOP_ID || flightTemplate ? "harbor-loop" : "installed" });
  }, "Creating world…");
  const open = () => { if (project) void run(() => openWorldProject(project.id)); };
  return <main ref={root} className="game-ui menu-surface world-workspace ww-projects" aria-label="World projects" onKeyDown={keydown} {...press}>
    <div className="ww-project-backdrop" aria-hidden="true"><img src={HARBOR_LOOP_COVER} alt="" /></div>
    <WorldEditorHeader tabs={["Projects", "Library"]} active={tab} change={change} back={back} backLabel={page === "list" ? "Back to World Editor" : "Back to world projects"}
      actions={[{ id: "new", label: "New draft", disabled: busy, press: () => newProject() }, { id: "open", label: page === "create" ? "Create draft" : "Open", disabled: busy || (page !== "create" && !project), press: page === "create" ? create : open }]} />
    <section className="ww-world-title" aria-label="Harbor Loop concept">
      <small>COAST • CITY • OPEN WATER</small><h1>Harbor Loop</h1>
      <p>Our coastal world, from the bay to each building.</p><span>Concept artwork · editable test layout inside</span>
    </section>
    <aside className="ww-panel" id="world-work-panel" role="tabpanel" aria-labelledby={"world-tab-" + tab.toLowerCase()} aria-busy={busy}>
      <header className="ww-panel-heading"><small>WORLD EDITOR</small><h2>{page === "create" ? "Create local draft" : page === "manage" ? "World Details" : page === "delete" ? "Delete draft?" : tab === "Projects" ? "World Projects" : "World Library"}</h2></header>
      <div className="ww-panel-scroll" inert={busy}>
        {page === "list" && tab === "Projects" && <>
          <div className="ww-card-grid">
            <WorldTile title="Create local draft" detail="Start from a map template" onPress={() => newProject()}><img src={HARBOR_LOOP_COVER} alt=""/><span className="ww-add-mark">+</span></WorldTile>
            {projects.map(entry => <WorldTile key={entry.id} title={entry.name} detail={entry.kind === "saved-world-draft" ? "Saved-world draft" : "Device draft"} selected={selected === entry.id} onPress={() => setSelected(entry.id)}>
              {entry.mapId === HARBOR_LOOP_ID ? <img src={HARBOR_LOOP_COVER} alt=""/> : <Icon name="layers"/>}
            </WorldTile>)}
          </div>
          {!projects.length && <p className="ww-note">Create a Harbor Loop draft to start shaping the harbor, blocks and buildings.</p>}
          {project && <div className="ww-action-row"><WorldButton onPress={open}>Open World</WorldButton><WorldButton onPress={() => { setName(project.name); setPage("manage"); }}>Details</WorldButton></div>}
          <p className="ww-note">Drafts are saved on this device. Use Test &amp; Save inside a world for the existing server test and saved-world controls.</p>
        </>}
        {page === "list" && tab === "Library" && <>
          {StagingModelLibrary && stagingAssetsEnabled && <WorldButton id="world-staging-models" onPress={() => setModelsOpen(true)}>Staging models</WorldButton>}
          {stagingAssetsEnabled && <WorldTile title={STAGING_FLIGHT_NAME} detail="Runway, helipad and launch berths"
            onPress={() => newProject(STAGING_FLIGHT_TEMPLATE, STAGING_FLIGHT_NAME)}><img src={HARBOR_LOOP_COVER} alt=""/></WorldTile>}
          <WorldTile title="Harbor Loop" detail="3.1 km water and flight space" onPress={() => newProject()}><img src={HARBOR_LOOP_COVER} alt=""/></WorldTile>
          <div className="ww-card-grid">{maps.filter(map => map.id !== HARBOR_LOOP_ID).map(map => <WorldTile key={map.id} title={map.name} detail="Installed template" onPress={() => newProject(map.id, map.name)}><WorldPortraitCard map={map}/></WorldTile>)}</div>
          {!maps.length && <p className="ww-note">{catalogStatus || "Discovering installed templates…"}</p>}
        </>}
        {page === "create" && <form onSubmit={event => { event.preventDefault(); create(); }}>
          {template === HARBOR_LOOP_ID || flightTemplate
            ? <img className="ww-cover" src={HARBOR_LOOP_COVER} alt="Harbor Loop concept with a curved bridge, harbor, lake and hills"/>
            : templateMap && <WorldPortraitCard map={templateMap}/>}
          <label className="ww-field">Draft name<input autoFocus maxLength={80} value={name} onChange={event => setName(event.target.value)}/></label>
          {usesCityDetail(template) && <TriCityDetailInstall worldId={template}/>}
          {template === TIMES_SQUARE_MAP && <TimesSquareCredit/>}
          <div className="ww-facts"><span>Template</span><strong>{flightTemplate ? STAGING_FLIGHT_NAME : template === HARBOR_LOOP_ID ? "Harbor Loop" : templateMap?.name}</strong>
            {template === HARBOR_LOOP_ID && <><span>Test area</span><strong>3,072 × 3,072 m</strong><span>Starting detail</span><strong>Harbor district</strong></>}</div>
          <p className="ww-note">Creates an independent, editable device draft. {template === HARBOR_LOOP_ID ? "The cover is the selected concept; the starting map is a physical test layout." : "The preview shows the selected template's map geometry."}</p>
          <WorldButton onPress={create} disabled={!name.trim()}>Create local draft</WorldButton>
        </form>}
        {page === "manage" && project && <>
          <label className="ww-field">World name<input autoFocus maxLength={80} value={name} onChange={event => setName(event.target.value)}/></label>
          <WorldButton onPress={() => void run(async current => { await renameWorldProject(project.id, name.trim()); if (current()) setPage("list"); }, "Saving name…")} disabled={!name.trim()}>Save Name</WorldButton>
          <WorldButton className="ww-danger" onPress={() => setPage("delete")}>Delete Device Draft</WorldButton>
        </>}
        {page === "delete" && project && <>
          <p>Delete <strong>{project.name}</strong> from this device? Its local edits will be removed. An installed or server-saved world is not deleted.</p>
          <div className="ww-action-row"><WorldButton onPress={() => setPage("manage")}>Keep Draft</WorldButton><WorldButton className="ww-danger" onPress={() => void run(async current => { await removeWorldProject(project.id); if (current()) { setSelected(null); setPage("list"); } }, "Deleting draft…")}>Delete Draft</WorldButton></div>
        </>}
      </div>
      {(busy || refreshing || message || projectStatus) && <div className="ww-panel-status" role="status">{busy ? busyLabel : message || (refreshing ? "Loading projects…" : projectStatus)}</div>}
    </aside>
    {modelsOpen && StagingModelLibrary && <Suspense fallback={<div className="ww-panel-status" role="status">Opening model library…</div>}>
      <StagingModelLibrary onClose={closeModels}/>
    </Suspense>}
    <footer className="ww-footer"><WorldInputHints/></footer>
  </main>;
}
