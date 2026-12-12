import { TimesSquareCredit } from "../models/TimesSquareCredit";
import { worldTemplateGroups } from "../../store/selection/worldTemplates";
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
import { districtSurvey } from "../generation/unifiedSurvey";
import districtAtlas from "../generation/unifiedDistrictAtlas.json";
import "../worldWorkspace.css";

const StagingModelLibrary = import.meta.env.MODE === "staging"
  ? lazy(() => import("./StagingModelLibrary")) : null;

const regionalCovers: Record<string, {image:string; detail:string}> = {
  binational_practice: {image:new URL("../../assets/worlds/san-diego-baja.webp",import.meta.url).href, detail:"Harbor Loop · Coronado · Silver Strand · Tijuana · Tecate · Ensenada · Concept art"},
  mini_san_diego: {image:new URL("../../assets/worlds/mini-san-diego-satellite.webp",import.meta.url).href, detail:"City-scale streets, bay bridge and La Jolla coastline."},
};
const mapCover = (mapId:string) => mapId === HARBOR_LOOP_ID || mapId === STAGING_FLIGHT_TEMPLATE
  ? HARBOR_LOOP_COVER : regionalCovers[mapId]?.image;

const harborTemplate = { id: HARBOR_LOOP_ID, name:"Harbor Loop", desc:"Coastal workshop, open water and flight space." };
const flightTemplateMap = { id: STAGING_FLIGHT_TEMPLATE, name:STAGING_FLIGHT_NAME, desc:"Runway, helipad and launch berths." };

export function WorldProjectsPanel() {
  const root = useRef<HTMLElement>(null), busyRef = useRef(false);
  const mounted = useRef(false), operation = useRef(0);
  const [tab, setTab] = useState("Projects"), [page, setPage] = useState<"list" | "create" | "manage" | "delete">("list");
  const [districtId, setDistrictId] = useState<string>("downtown");
  const [modelsOpen, setModelsOpen] = useState(false), [showTestMaps, setShowTestMaps] = useState(false);
  const [selected, setSelected] = useState<string | null>(null), [name, setName] = useState("Harbor Loop");
  const [template, setTemplate] = useState(HARBOR_LOOP_ID), [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  const [refreshing, setRefreshing] = useState(true), [busyLabel, setBusyLabel] = useState("Opening world…");
  const projects = useWorldProjectStore(s => s.projects), projectStatus = useWorldProjectStore(s => s.status);
  const district = districtAtlas.districts.find(entry => entry.id === districtId) ?? districtAtlas.districts[0];
  const references = tab === "Districts" ? districtSurvey(district.id) : [];
  const maps = useWorldCatalog(s => s.maps), catalogStatus = useWorldCatalog(s => s.status);
  const project = projects.find(p => p.id === selected);
  const groups = worldTemplateGroups([harborTemplate, ...maps.filter(map => map.id !== HARBOR_LOOP_ID)]);
  const testGroup = groups.find(group => group.label === "Test maps" || group.label === "Archive");
  const archive = testGroup?.label === "Archive";
  const visibleGroups = groups.filter(group => group !== testGroup || showTestMaps);
  const flightTemplate = stagingAssetsEnabled && template === STAGING_FLIGHT_TEMPLATE;
  const templateMap = flightTemplate ? flightTemplateMap
    : groups.flatMap(group => group.maps).find(map => map.id === template);
  const firstTemplate = maps.find(map => map.id === "binational_practice") ?? harborTemplate;
  const hasTestMaps = Boolean(testGroup || stagingAssetsEnabled);
  const featuredId = page === "create" ? template : tab === "Projects" && project ? project.mapId : firstTemplate.id;
  const featuredCover = mapCover(featuredId);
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
      const tabs = ["Projects", "Districts", "Templates"];
      change(tabs[(tabs.indexOf(tab) + (action === "previous_tab" ? 2 : 1)) % tabs.length]);
    } else moveWorldFocus(root.current, action);
  });
  const run = async (work: (current: () => boolean) => Promise<unknown>, label = "Opening world…") => {
    if (busyRef.current) return;
    const token = ++operation.current, current = () => mounted.current && token === operation.current;
    busyRef.current = true; setBusy(true); setBusyLabel(label); setMessage("");
    try { await work(current); } catch (error) { if (current()) setMessage(worldProjectErrorMessage(error)); }
    finally { if (current()) { busyRef.current = false; setBusy(false); } }
  };
  const newProject = (map = firstTemplate) => {
    if (busyRef.current) return;
    setTemplate(map.id); setName(map.name); setPage("create"); setMessage("");
  };
  const selectTemplate = (id: string) => {
    const map = stagingAssetsEnabled && showTestMaps && id === STAGING_FLIGHT_TEMPLATE ? flightTemplateMap : visibleGroups.flatMap(group => group.maps).find(entry => entry.id === id);
    if (!map) return;
    if (!name.trim() || name === templateMap?.name) setName(map.name);
    setTemplate(map.id); setMessage("");
  };
  const toggleTestMaps = () => {
    if (showTestMaps && (flightTemplate || testGroup?.maps.some(map => map.id === template))) selectTemplate(firstTemplate.id);
    setShowTestMaps(!showTestMaps);
  };
  const create = () => void run(async current => {
    if (!name.trim()) throw Error("Give your world a name.");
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
  }, "Creating world…");
  const open = () => { if (project) void run(() => openWorldProject(project.id)); };
  return <main ref={root} className="game-ui menu-surface world-workspace ww-projects" aria-label="World projects" onKeyDown={keydown} {...press}>
    <div className="ww-project-backdrop" aria-hidden="true">{featuredCover && <img src={featuredCover} alt=""/>}</div>
    <WorldEditorHeader tabs={["Projects", "Districts", "Templates"]} active={tab} change={change} back={back} backLabel={page === "list" ? "Back to World Editor" : "Back to world projects"}
      actions={[{ id: "new", label: "New draft", disabled: busy, press: () => newProject() }, { id: "open", label: page === "create" ? "Create draft" : "Open", disabled: busy || (page === "create" ? !templateMap || !name.trim() : tab !== "Projects" || !project), press: page === "create" ? create : open }]} />
    {featuredCover && <section className="ww-world-title" aria-label="Current map">
      <h1>{page === "create" ? templateMap?.name : tab === "Projects" && project ? project.name : firstTemplate.name}</h1>
      {regionalCovers[featuredId] && <p>{regionalCovers[featuredId].detail}</p>}
    </section>}
    <aside className="ww-panel" id="world-work-panel" role="tabpanel" aria-labelledby={"world-tab-" + tab.toLowerCase()} aria-busy={busy}>
      <header className="ww-panel-heading"><small>WORLD EDITOR</small><h2>{page === "create" ? "Create local draft" : page === "manage" ? "World Details" : page === "delete" ? "Delete draft?" : tab === "Projects" ? "World Projects" : tab === "Districts" ? "District atlas" : "Map templates"}</h2></header>
      <div className="ww-panel-scroll" inert={busy}>
        {page === "list" && tab === "Projects" && <>
          <div className="ww-card-grid">
            <WorldTile title="Create local draft" detail="Choose a starting map" onPress={() => newProject()}><img src={mapCover(firstTemplate.id)} alt=""/><span className="ww-add-mark">+</span></WorldTile>
            {projects.map(entry => <WorldTile key={entry.id} title={entry.name} detail={entry.kind === "saved-world-draft" ? "Saved-world draft" : "Device draft"} selected={selected === entry.id} onPress={() => setSelected(entry.id)}>
              {mapCover(entry.mapId) ? <img src={mapCover(entry.mapId)} alt=""/> : <Icon name="layers"/>}
            </WorldTile>)}
          </div>
          {project && <div className="ww-action-row"><WorldButton onPress={open}>Open World</WorldButton><WorldButton onPress={() => { setName(project.name); setPage("manage"); }}>Details</WorldButton></div>}
          <p className="ww-note">Drafts are saved on this device. Open a draft and choose Test &amp; Save to try it on a server.</p>
        </>}
        {page === "list" && tab === "Districts" && <>
          <p className="ww-note">One regional world. Choose a district to inspect its survey and planned connections.</p>
          <div className="ww-card-grid" aria-label="San Diego–Baja districts">
            {districtAtlas.districts.map(entry => <WorldButton key={entry.id}
              onPress={() => setDistrictId(entry.id)}>{districtId === entry.id ? "● " : ""}{entry.label}</WorldButton>)}
          </div>
          <section aria-label="Selected district details">
            <h3>{district.label}</h3>
            <p className="ww-note">Build phase {district.milestone} · {district.zone.replaceAll("_", " ")}</p>
            {references.length > 0 && <>
              <h3>Survey references</h3>
              <p className="ww-note">Approximate locations in the regional survey. Heights use game scale and can differ from edited roads.</p>
              <ul>{references.map(site => <li key={site.id}>
                <strong>{site.name}</strong> · sector {site.sector.join(", ")} · {site.cover}
                {site.y !== null && <> · {site.y.toFixed(1)} m</>}
              </li>)}</ul>
            </>}
            <h3>Places to build</h3>
            <ul>{district.places.map(place => <li key={place}>{place}</li>)}</ul>
            <h3>Planned streets and access</h3>
            <ul>{district.roads.map(road => <li key={road}>{road}</li>)}</ul>
            <h3>Build checks</h3>
            <ul>{district.needs.map(need => <li key={need}>{need}</li>)}</ul>
            <h3>Road connections</h3>
            <div className="ww-action-row">
              {district.connections.map(id => {
                const destination = districtAtlas.districts.find(entry => entry.id === id);
                return destination ? <WorldButton key={id} onPress={() => setDistrictId(id)}>{destination.label}</WorldButton> : null;
              })}
            </div>
            <p className="ww-note">Open a draft in Projects to edit geometry. Test Drive runs in an isolated editor session.</p>
          </section>
        </>}
        {page === "list" && tab === "Templates" && <>
          {visibleGroups.map(group => <section key={group.label} aria-label={group.label}>
            <h3>{group.label}</h3><div className="ww-card-grid">
              {group.maps.map(map => regionalCovers[map.id]
                ? <WorldTile key={map.id} title={map.name} detail={regionalCovers[map.id].detail} onPress={() => newProject(map)}>
                  <img src={regionalCovers[map.id].image} alt=""/></WorldTile>
                : <WorldButton key={map.id} onPress={() => newProject(map)}>{map.name}</WorldButton>)}
            </div>
          </section>)}
          {hasTestMaps && <WorldButton expanded={showTestMaps} onPress={toggleTestMaps}>{archive ? (showTestMaps ? "Hide archive" : "Show archive") : (showTestMaps ? "Hide test maps" : "Show test maps")}</WorldButton>}
          {showTestMaps && stagingAssetsEnabled && <WorldButton onPress={() => newProject(flightTemplateMap)}>{STAGING_FLIGHT_NAME}</WorldButton>}
          {StagingModelLibrary && stagingAssetsEnabled && <WorldButton id="world-staging-models" onPress={() => setModelsOpen(true)}>Staging models</WorldButton>}
          {!maps.length && <p className="ww-note">{catalogStatus || "Discovering installed templates…"}</p>}
        </>}
        {page === "create" && <form onSubmit={event => { event.preventDefault(); create(); }}>
          <label className="ww-field">Starting map<select autoFocus value={template} onChange={event => selectTemplate(event.target.value)}>
            {!templateMap && <option value={template} disabled>Map unavailable</option>}
            {visibleGroups.map(group => <optgroup key={group.label} label={group.label}>
              {group.maps.map(map => <option key={map.id} value={map.id}>{map.name}</option>)}
            </optgroup>)}
            {showTestMaps && stagingAssetsEnabled && <optgroup label="Staging"><option value={STAGING_FLIGHT_TEMPLATE}>{STAGING_FLIGHT_NAME}</option></optgroup>}
          </select></label>
          {hasTestMaps && <WorldButton expanded={showTestMaps} onPress={toggleTestMaps}>{archive ? (showTestMaps ? "Hide archive" : "Show archive") : (showTestMaps ? "Hide test maps" : "Show test maps")}</WorldButton>}
          {template === HARBOR_LOOP_ID || flightTemplate
            ? <img className="ww-cover" src={HARBOR_LOOP_COVER} alt="Harbor Loop concept artwork"/>
            : templateMap && <WorldPortraitCard map={templateMap}/>}
          <label className="ww-field">Draft name<input maxLength={80} value={name} onChange={event => setName(event.target.value)}/></label>
          {usesCityDetail(template) && <TriCityDetailInstall worldId={template}/>}
          {template === TIMES_SQUARE_MAP && <TimesSquareCredit/>}
          {template === HARBOR_LOOP_ID && <p className="ww-note">3,072 × 3,072 m coastal workshop with open water and flight space.</p>}
          {flightTemplate && <p className="ww-note">{flightTemplateMap.desc}</p>}
          <WorldButton onPress={create} disabled={!name.trim() || !templateMap}>Create local draft</WorldButton>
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
