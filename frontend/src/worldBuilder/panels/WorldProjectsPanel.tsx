import { TimesSquareCredit } from "../models/TimesSquareCredit";
import { regionalWorld, worldTemplateGroups } from "../../store/selection/worldTemplates";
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
import { useWorldProjectStore, type WorldProjectSummary } from "../state/worldProjectStore";
import { worldProjectOverview, worldProjectKindLabel, worldProjectUpdatedLabel } from "../state/worldProjectOverview";
import { worldProjectErrorMessage } from "../state/worldProjectErrors";
import { harborLoopMap, HARBOR_LOOP_ID } from "../generation/harborLoop";
import { stagingFlightMap, STAGING_FLIGHT_NAME, STAGING_FLIGHT_TEMPLATE } from "../generation/stagingFlightMap";
import { parseMapText, type MapDocument } from "../document/mapDocument";
import { HARBOR_LOOP_COVER, WorldEditorHeader, WorldButton, WorldInputHints } from "../components/WorldEditorChrome";
import { worldTabId } from "../components/worldEditorIds";
import { moveWorldFocus, useWorldMenuActions } from "../state/worldMenuActions";
import { Icon } from "../components/EditorArtwork";
import { districtSurvey } from "../generation/unifiedSurvey";
import districtAtlas from "../generation/unifiedDistrictAtlas.json";
import "../worldWorkspace.css";
import "./worldProjectsOverview.css";

const StagingModelLibrary = import.meta.env.MODE === "staging"
  ? lazy(() => import("./StagingModelLibrary")) : null;
const regionalCover = new URL("../../assets/worlds/san-diego-baja.webp", import.meta.url).href;
const harborTemplate = { id: HARBOR_LOOP_ID, name: "Harbor Loop", desc: "Archived coastal workshop." };
const flightTemplateMap = { id: STAGING_FLIGHT_TEMPLATE, name: STAGING_FLIGHT_NAME, desc: "Runway, helipad and launch berths." };
const PalmExit = lazy(()=>import("./PalmExit"));
const RealStreets = lazy(()=>import("./RealStreets"));

type Page = "list" | "create" | "manage" | "delete" | "clear-archive";

export function WorldProjectsPanel() {
  const root = useRef<HTMLElement>(null), busyRef = useRef(false);
  const mounted = useRef(false), operation = useRef(0);
  const inspectionReturn = useRef<HTMLElement | null>(null);
  const inspectionReturnId = useRef("");
  const [tab, setTab] = useState("My world"), [page, setPage] = useState<Page>("list");
  const previousPage = useRef<Page>("list");
  const [palmOpen,setPalmOpen]=useState(false);
  const [streetTools,setStreetTools] = useState(false);
  const [districtId, setDistrictId] = useState("downtown");
  const [showTemplates, setShowTemplates] = useState(false), [showTestMaps, setShowTestMaps] = useState(false);
  const [showSurvey, setShowSurvey] = useState(false);
  const [inspectionPieceId, setInspectionPieceId] = useState<string>();
  const [selected, setSelected] = useState<string | null>(null), [name, setName] = useState("San Diego–Baja");
  const [template, setTemplate] = useState(regionalWorld), [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  const [archiveDeleteIds, setArchiveDeleteIds] = useState<string[]>([]);
  const [refreshing, setRefreshing] = useState(true), [busyLabel, setBusyLabel] = useState("Opening world…");
  const projects = useWorldProjectStore(s => s.projects), projectStatus = useWorldProjectStore(s => s.status);
  const activeProjectId = useWorldProjectStore(s => s.activeProjectId);
  const overview = worldProjectOverview(projects, activeProjectId);
  const project = projects.find(entry => entry.id === selected);
  const maps = useWorldCatalog(s => s.maps), catalogStatus = useWorldCatalog(s => s.status);
  const groups = worldTemplateGroups([harborTemplate, ...maps.filter(map => map.id !== HARBOR_LOOP_ID)]);
  const testGroups = groups.filter(group => group.label === "Test maps" || group.label === "Archive");
  const visibleGroups = groups.filter(group => !testGroups.includes(group) || showTestMaps);
  const firstTemplate = maps.find(map => map.id === regionalWorld);
  const flightTemplate = stagingAssetsEnabled && template === STAGING_FLIGHT_TEMPLATE;
  const templateMap = flightTemplate ? flightTemplateMap : groups.flatMap(group => group.maps).find(map => map.id === template);
  const inspectionAvailable = Boolean(StagingModelLibrary && stagingAssetsEnabled);
  const tabs = ["My world", ...(inspectionAvailable ? ["Inspect items"] : []), "Districts", "Archive"];
  const district = districtAtlas.districts.find(entry => entry.id === districtId) ?? districtAtlas.districts[0];
  const references = tab === "Districts" ? districtSurvey(district.id) : [];
  const press = useMenuPressOwner(".ww-project-scroll, .ww-project-workspace, .ww-project-intro, .ww-staging-options, .ww-tabs");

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

  useEffect(() => {
    const before = previousPage.current;
    previousPage.current = page;
    const focusId = page === "delete" ? "world-keep-draft" : page === "clear-archive" ? "world-keep-old-drafts"
      : page === "manage" && before === "delete" ? "world-project-delete"
      : page === "list" && before !== "list" ? before === "clear-archive" ? "world-delete-old-drafts" : worldTabId(tab)
      : "";
    if (!focusId) return;
    const frame = requestAnimationFrame(() => {
      (document.getElementById(focusId) ?? document.getElementById(worldTabId(tab)))?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [page, tab]);

  const run = async (work: (current: () => boolean) => Promise<unknown>, label = "Opening world…") => {
    if (busyRef.current) return;
    const token = ++operation.current, current = () => mounted.current && token === operation.current;
    busyRef.current = true; setBusy(true); setBusyLabel(label); setMessage("");
    try { await work(current); } catch (error) { if (current()) setMessage(worldProjectErrorMessage(error)); }
    finally { if (current()) { busyRef.current = false; setBusy(false); } }
  };
  const change = (value: string) => {
    if (busyRef.current) return;
    setTab(value); setPage("list"); setMessage("");
  };
  const focusMyWorld = () => requestAnimationFrame(() => {
    const previous = inspectionReturn.current;
    if (previous?.isConnected) previous.focus();
    else if (inspectionReturnId.current) document.getElementById(inspectionReturnId.current)?.focus();
    else root.current?.querySelector<HTMLElement>("#" + worldTabId("My world"))?.focus();
    inspectionReturn.current = null;
    inspectionReturnId.current = "";
  });
  const closeInspection = () => { change("My world"); focusMyWorld(); };
  const inspect = (pieceId?: string) => {
    if (busyRef.current || !inspectionAvailable) return;
    inspectionReturn.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    inspectionReturnId.current = inspectionReturn.current?.id ?? "";
    setInspectionPieceId(pieceId); change("Inspect items");
  };
  const changeTab = (value: string) => {
    setInspectionPieceId(undefined);
    change(value);
  };
  const back = () => {
    if (busyRef.current) return;
    if (page !== "list") { setPage(page === "delete" ? "manage" : "list"); return; }
    if (tab !== "My world") { closeInspection(); return; }
    void run(async current => {
      const before = useUIStore.getState();
      if (!await finishBuilderEdits()) throw Error(useWorldProjectStore.getState().status || "The draft could not be saved. Keep this page open and export it from the editor.");
      const ui = useUIStore.getState();
      if (!current() || ui.screen !== before.screen || ui.overlay !== before.overlay) return;
      if (ui.screen === "world_builder") { ui.setScreen("main"); useGarageEditor.setState({ page: "projects" }); }
      else ui.setOverlay("pause");
    }, "Saving draft…");
  };
  const keydown = useWorldMenuActions(root, action => {
    if (busyRef.current) return;
    if (action === "back") back();
    else if (action === "previous_tab" || action === "next_tab") {
      if (page !== "list") return;
      changeTab(tabs[(tabs.indexOf(tab) + (action === "previous_tab" ? tabs.length - 1 : 1)) % tabs.length]);
    } else moveWorldFocus(root.current, action);
  });
  const newProject = (map = firstTemplate) => {
    if (busyRef.current || !map) return;
    setTemplate(map.id); setName(map.name); setShowTestMaps(map.id !== regionalWorld);
    setPage("create"); setMessage("");
  };
  const selectTemplate = (id: string) => {
    const map = stagingAssetsEnabled && showTestMaps && id === STAGING_FLIGHT_TEMPLATE
      ? flightTemplateMap : visibleGroups.flatMap(group => group.maps).find(entry => entry.id === id);
    if (!map) return;
    if (!name.trim() || name === templateMap?.name) setName(map.name);
    setTemplate(map.id); setMessage("");
  };
  const toggleTestMaps = () => {
    if (showTestMaps && template !== regionalWorld && firstTemplate) {
      setTemplate(firstTemplate.id);
      if (!name.trim() || name === templateMap?.name) setName(firstTemplate.name);
    }
    setShowTestMaps(!showTestMaps);
  };
  const create = () => void run(async current => {
    if (!name.trim()) throw Error("Give your draft a name.");
    let source: MapDocument;
    if (flightTemplate) source = stagingFlightMap();
    else if (template === HARBOR_LOOP_ID) source = harborLoopMap();
    else {
      if (!templateMap) throw Error("Choose an installed world template.");
      const response = await fetch("/world-builder/" + template + "_colliders.json");
      if (!response.ok) throw Error("This world template is unavailable. Try again.");
      source = parseMapText(await response.text(), template);
    }
    if (!current()) return;
    await createWorldProject({ name: name.trim(), source, template: template === HARBOR_LOOP_ID || flightTemplate ? "harbor-loop" : "installed" });
  }, "Creating draft…");
  const open = (id: string) => void run(() => openWorldProject(id));
  const manage = (entry: WorldProjectSummary) => { setSelected(entry.id); setName(entry.name); setPage("manage"); };
  const deleteArchived = () => void run(async current => {
    for (const id of archiveDeleteIds) {
      if (!current()) return;
      const entry = useWorldProjectStore.getState().projects.find(candidate => candidate.id === id);
      // Recheck each captured ID. A regional draft is never part of this action.
      if (!entry || entry.mapId === regionalWorld) continue;
      await removeWorldProject(id);
    }
    if (current()) { setSelected(null); setArchiveDeleteIds([]); setPage("list"); }
  }, "Deleting old drafts…");
  const projectRows = (entries: WorldProjectSummary[], archived = false) => <div className="ww-project-list">
    {entries.map(entry => <article className="ww-project-row" key={entry.id}>
      <WorldButton className="ww-project-open" label={"Open " + entry.name} onPress={() => open(entry.id)}>
        <span className="ww-project-row-icon" aria-hidden="true"><Icon name="layers"/></span>
        <span className="ww-project-row-copy">
          <strong>{entry.name}</strong>
          <span>{worldProjectKindLabel(entry)}{archived ? " · " + (maps.find(map => map.id === entry.mapId)?.name ?? entry.mapId.replaceAll("_", " ")) : " · San Diego–Baja"}</span>
          <small>{worldProjectUpdatedLabel(entry.updatedAt)}</small>
        </span>
        <span className="ww-project-row-action">{archived ? "Open draft" : "Open update"} <span aria-hidden="true">↗</span></span>
      </WorldButton>
      <WorldButton className="ww-project-manage" label={"Details for " + entry.name} onPress={() => manage(entry)}>Manage</WorldButton>
    </article>)}
  </div>;

  const createLabel = template === regionalWorld ? "Create update draft" : "Create local draft";
  const heading = page === "create" ? createLabel : page === "manage" ? "Draft details"
    : page === "delete" ? "Delete draft?" : page === "clear-archive" ? "Delete old drafts?"
    : tab === "My world" ? "My world" : tab === "Archive" ? "Archived maps" : tab === "Districts" ? "District atlas" : "Inspect items";
  return <main ref={root} className="game-ui menu-surface world-workspace ww-projects" aria-label="World updates" onKeyDown={keydown} {...press}>
    <div className="ww-project-backdrop" aria-hidden="true"><img src={regionalCover} alt=""/></div>
    <WorldEditorHeader tabs={tabs} active={tab} change={changeTab} back={back}
      backLabel={page !== "list" ? "Back to " + tab : tab !== "My world" ? "Back to My world" : "Back to Garage"} actions={[]}/>
    <div className={"ww-project-workspace" + (tab === "Inspect items" && page === "list" ? " ww-project-workspace-inspect" : "")}>
      {tab === "Inspect items" && page === "list" && StagingModelLibrary ? <section id="world-work-panel" role="tabpanel"
        aria-labelledby={worldTabId(tab)} className="ww-project-inspection">
        <Suspense fallback={<div className="ww-project-loading" role="status">Opening item previews…</div>}>
          <StagingModelLibrary embedded initialPieceId={inspectionPieceId} onClose={closeInspection}/>
        </Suspense>
      </section> : <>
        <section className="ww-project-intro" aria-label="World editor overview">
          <p className="ww-project-eyebrow">ONE CONNECTED WORLD</p>
          <h1>San Diego–Baja</h1>
          <p>Prepare updates to the shared San Diego–Baja world.</p>
          <div className="ww-project-start-actions">
            <WorldButton className="ww-project-cta ww-project-cta-primary" disabled={busy || refreshing || (!overview.primary && !firstTemplate)}
              onPress={() => overview.primary ? open(overview.primary.id) : newProject()}>
              <Icon name="layers"/><span><strong>{overview.primary ? "Continue update" : "Start an update"}</strong>
                <small>{overview.primary ? overview.primary.name : "Prepare a San Diego–Baja update"}</small></span>
            </WorldButton>
            {inspectionAvailable && <>
              <WorldButton id="world-inspect-items" className="ww-project-cta" onPress={() => inspect()}>
                <Icon name="search"/><span><strong>Inspect items</strong><small>Click an item to open its 3D preview</small></span>
              </WorldButton>
              <WorldButton id="world-inspect-mall" className="ww-project-mall-link" onPress={() => inspect("prefab-shopping-mall-galleria")}>
                Inspect shopping mall <span aria-hidden="true">↗</span>
              </WorldButton>
            </>}
          </div>
          <p className="ww-project-concept">Background: San Diego–Baja concept art</p>
        </section>
        <section className="ww-project-panel" id="world-work-panel" role="tabpanel" aria-labelledby={worldTabId(tab)} aria-busy={busy}>
          <header className="ww-panel-heading"><small>WORLD EDITOR</small><h2>{heading}</h2></header>
          <div className="ww-project-scroll" inert={busy}>
            {page === "list" && tab === "My world" && <>
              <div className="ww-project-section-heading"><div><h3>Update drafts</h3><p>Working copies for changes to the shared world.</p></div>
                <WorldButton onPress={() => newProject()} disabled={refreshing || !firstTemplate}>Create update draft</WorldButton></div>
              <WorldButton expanded={palmOpen} onPress={()=>setPalmOpen(open=>!open)}>I-5 South · Exit 5A to Palm</WorldButton>
              {palmOpen && <Suspense fallback={<p role="status">Opening Exit 5A…</p>}><PalmExit run={run}/></Suspense>}
              <WorldButton expanded={streetTools} onPress={()=>setStreetTools(open=>!open)}>Real streets · Palm & Barrio Logan</WorldButton>
              {streetTools && <Suspense fallback={<p role="status">Opening street tools…</p>}><RealStreets run={run}/></Suspense>}
              {overview.current.length > 0 ? projectRows(overview.current) : <div className="ww-project-empty">
                <h3>Start a San Diego–Baja update</h3><p>Your update drafts will appear here.</p>
                {!firstTemplate && <p role="status">{catalogStatus || "Loading the regional starting map…"}</p>}
              </div>}
              <p className="ww-project-save-note"><strong>Update drafts stay in this browser.</strong> Test &amp; Save checks your edits in an editor session and can save to an existing shared world.</p>
              {import.meta.env.MODE === "staging" && <p className="ww-project-save-note">Final walking and driving tests: <strong>Garage → Enter World</strong> on staging.</p>}
              {overview.archived.length > 0 && <WorldButton onPress={() => change("Archive")} className="ww-project-archive-link">
                View {overview.archived.length} old {overview.archived.length === 1 ? "draft" : "drafts"} in Archive
              </WorldButton>}
            </>}
            {page === "list" && tab === "Archive" && <>
              <p className="ww-project-description">Older maps are kept here so My world stays focused on San Diego–Baja.</p>
              {overview.archived.length > 0 ? <>
                <div className="ww-project-section-heading"><h3>Old map drafts · {overview.archived.length}</h3>
                  <WorldButton id="world-delete-old-drafts" className="ww-danger" onPress={() => { setArchiveDeleteIds(overview.archived.map(entry => entry.id)); setPage("clear-archive"); }}>Delete old drafts</WorldButton></div>
                {projectRows(overview.archived, true)}
              </> : <p className="ww-project-empty">No old map drafts remain in this browser.</p>}
              <WorldButton expanded={showTemplates} controls="world-archived-templates" onPress={() => setShowTemplates(value => !value)}>Map templates</WorldButton>
              {showTemplates && <section id="world-archived-templates" className="ww-project-template-list">
                <p>Starting points for separate local experiments.</p>
                {groups.map(group => <section key={group.label} aria-label={group.label}><h3>{group.label}</h3><div className="ww-action-row">
                  {group.maps.map(map => <WorldButton key={map.id} onPress={() => newProject(map)}>{map.name}</WorldButton>)}
                </div></section>)}
                {stagingAssetsEnabled && <WorldButton onPress={() => newProject(flightTemplateMap)}>{STAGING_FLIGHT_NAME}</WorldButton>}
              </section>}
            </>}
            {page === "list" && tab === "Districts" && <>
              <p className="ww-project-description">Places within the same world. Choose a district to see its plan and connections.</p>
              <div className="ww-district-choices" aria-label="San Diego–Baja districts">
                {districtAtlas.districts.map(entry => <WorldButton key={entry.id} selected={districtId === entry.id}
                  onPress={() => setDistrictId(entry.id)}>{entry.label}</WorldButton>)}
              </div>
              <section className="ww-project-district-detail" aria-label="Selected district details">
                <h3>{district.label}</h3><p>Build phase {district.milestone} · {district.zone.replaceAll("_", " ")}</p>
                <h4>Places to build</h4><ul>{district.places.map(place => <li key={place}>{place}</li>)}</ul>
                <h4>Planned streets and access</h4><ul>{district.roads.map(road => <li key={road}>{road}</li>)}</ul>
                <h4>Road connections</h4><div className="ww-action-row">{district.connections.map(id => {
                  const destination = districtAtlas.districts.find(entry => entry.id === id);
                  return destination ? <WorldButton key={id} onPress={() => setDistrictId(id)}>{destination.label}</WorldButton> : null;
                })}</div>
                <WorldButton expanded={showSurvey} controls="world-district-survey" onPress={() => setShowSurvey(value => !value)}>Survey references and build checks</WorldButton>
                {showSurvey && <div id="world-district-survey">
                  {references.length > 0 && <><p>Approximate survey positions; edited roads can differ.</p><ul>{references.map(site => <li key={site.id}>
                    <strong>{site.name}</strong> · sector {site.sector.join(", ")} · {site.cover}{site.y !== null && <> · {site.y.toFixed(1)} m</>}
                  </li>)}</ul></>}
                  <ul>{district.needs.map(need => <li key={need}>{need}</li>)}</ul>
                </div>}
              </section>
            </>}
            {page === "create" && <form onSubmit={event => { event.preventDefault(); create(); }}
              hidden={busy} aria-busy={busy} style={busy ? { display: "none" } : undefined}>
              <label className="ww-field">Starting map<select autoFocus value={template} onChange={event => selectTemplate(event.target.value)}>
                {!templateMap && <option value={template} disabled>Map unavailable</option>}
                {visibleGroups.map(group => <optgroup key={group.label} label={group.label}>{group.maps.map(map => <option key={map.id} value={map.id}>{map.name}</option>)}</optgroup>)}
                {showTestMaps && stagingAssetsEnabled && <optgroup label="Staging"><option value={STAGING_FLIGHT_TEMPLATE}>{STAGING_FLIGHT_NAME}</option></optgroup>}
              </select></label>
              <WorldButton expanded={showTestMaps} onPress={toggleTestMaps}>{showTestMaps ? "Hide archived templates" : "Show archived templates"}</WorldButton>
              {template === HARBOR_LOOP_ID || flightTemplate ? <img className="ww-cover" src={HARBOR_LOOP_COVER} alt="Harbor Loop concept artwork"/> : templateMap && <WorldPortraitCard map={templateMap}/>}
              <label className="ww-field">{template === regionalWorld ? "Update name" : "Draft name"}<input maxLength={80} value={name} onChange={event => setName(event.target.value)}/></label>
              {usesCityDetail(template) && <TriCityDetailInstall worldId={template}/>}
              {template === TIMES_SQUARE_MAP && <TimesSquareCredit/>}
              {flightTemplate && <p>{flightTemplateMap.desc}</p>}
              <WorldButton className="ww-project-confirm" onPress={create} disabled={!name.trim() || !templateMap}>{createLabel}</WorldButton>
            </form>}
            {page === "manage" && project && <>
              <p className="ww-project-description">{worldProjectKindLabel(project)} · {worldProjectUpdatedLabel(project.updatedAt)}</p>
              <label className="ww-field">{project.mapId === regionalWorld ? "Update name" : "Draft name"}<input autoFocus maxLength={80} value={name} onChange={event => setName(event.target.value)}/></label>
              <WorldButton onPress={() => void run(async current => { await renameWorldProject(project.id, name.trim()); if (current()) setPage("list"); }, "Saving name…")} disabled={!name.trim()}>Save Name</WorldButton>
              <WorldButton id="world-project-delete" className="ww-danger" onPress={() => setPage("delete")}>Delete Device Draft</WorldButton>
            </>}
            {page === "delete" && project && <>
              <p>Delete <strong>{project.name}</strong> from this browser? Its local edits will be removed. Shared worlds remain saved on the server.</p>
              <div className="ww-action-row"><WorldButton id="world-keep-draft" onPress={() => setPage("manage")}>Keep Draft</WorldButton>
                <WorldButton className="ww-danger" onPress={() => void run(async current => { await removeWorldProject(project.id); if (current()) { setSelected(null); setPage("list"); } }, "Deleting draft…")}>Delete Draft</WorldButton></div>
            </>}
            {page === "clear-archive" && <>
              <p>Delete these {archiveDeleteIds.length} old map drafts from this browser? Their local edits will be removed. Your San Diego–Baja drafts and server-saved worlds are kept.</p>
              <ul>{archiveDeleteIds.map(id => <li key={id}>{projects.find(entry => entry.id === id)?.name ?? "Draft already removed"}</li>)}</ul>
              <div className="ww-action-row"><WorldButton id="world-keep-old-drafts" onPress={() => setPage("list")}>Keep drafts</WorldButton>
                <WorldButton className="ww-danger" onPress={deleteArchived}>Delete archived drafts</WorldButton></div>
            </>}
            {(page === "manage" || page === "delete") && !project && <p role="status">This draft is no longer available. Use Back to return to your drafts.</p>}
          </div>
          {(busy || refreshing || message || projectStatus) && <div className="ww-panel-status" role="status">{busy ? busyLabel : message || (refreshing ? "Loading projects…" : projectStatus)}</div>}
        </section>
      </>}
    </div>
    <footer className="ww-footer"><WorldInputHints/></footer>
  </main>;
}
