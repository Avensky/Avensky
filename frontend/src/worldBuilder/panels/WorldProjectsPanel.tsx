import { useEffect, useRef, useState } from "react";
import { useMenuPressOwner } from "../../components/menus/useMenuPressOwner";
import { ScreenNotice } from "../../components/menus/ScreenNotice";
import { useUIStore } from "../../store/menus/uiStore";
import { refreshInstalledWorlds, useWorldCatalog } from "../../store/selection/worldCatalog";
import { WorldPortraitCard } from "../../game/preview/WorldPortraitCard";
import { useGarageEditor } from "../garage/garageEditorState";
import { finishBuilderEdits, createWorldProject, openWorldProject, removeWorldProject, renameWorldProject, migrateLegacyWorldProjects } from "../state/builderActions";
import { useWorldProjectStore } from "../state/worldProjectStore";
import { harborLoopMap, HARBOR_LOOP_ID } from "../generation/harborLoop";
import { parseMapText, type MapDocument } from "../document/mapDocument";
import { HARBOR_LOOP_COVER, WorldEditorHeader, WorldTile, WorldButton, WorldInputHints } from "../components/WorldEditorChrome";
import { moveWorldFocus, useWorldMenuActions } from "../state/worldMenuActions";
import { Icon } from "../components/EditorArtwork";
import "../worldWorkspace.css";

export function WorldProjectsPanel() {
  const root = useRef<HTMLElement>(null), busyRef = useRef(false);
  const [tab, setTab] = useState("Projects"), [page, setPage] = useState<"list" | "create" | "manage" | "delete">("list");
  const [selected, setSelected] = useState<string | null>(null), [name, setName] = useState("Harbor Loop");
  const [template, setTemplate] = useState(HARBOR_LOOP_ID), [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  const projects = useWorldProjectStore(s => s.projects), projectStatus = useWorldProjectStore(s => s.status);
  const maps = useWorldCatalog(s => s.maps), catalogStatus = useWorldCatalog(s => s.status);
  const project = projects.find(p => p.id === selected);
  const press = useMenuPressOwner(".ww-panel-scroll, .ww-tabs");
  useEffect(() => {
    useWorldProjectStore.getState().refresh();
    void refreshInstalledWorlds();
    void migrateLegacyWorldProjects();
    root.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
  }, []);
  useEffect(() => { if (!projects.some(p => p.id === selected)) setSelected(projects[0]?.id ?? null); }, [projects, selected]);
  const back = () => {
    if (busyRef.current) return;
    if (page !== "list") { setPage("list"); return; }
    if (!finishBuilderEdits()) { setMessage("The draft could not be saved. Keep this page open and export it from the editor."); return; }
    const ui = useUIStore.getState();
    if (ui.screen === "world_builder") { ui.setScreen("main"); useGarageEditor.setState({ page: "projects" }); }
    else ui.setOverlay("pause");
  };
  const change = (value: string) => { if (!busyRef.current) { setTab(value); setPage("list"); } };
  const keydown = useWorldMenuActions(root, action => {
    if (busyRef.current) return;
    if (action === "back") back();
    else if (action === "previous_tab" || action === "next_tab") {
      if (page !== "list") return;
      change(tab === "Projects" ? "Library" : "Projects");
    } else moveWorldFocus(root.current, action);
  });
  const run = async (work: () => Promise<unknown>) => {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true); setMessage("");
    try { await work(); } catch (error) { setMessage(error instanceof Error ? error.message : "Could not open this world."); }
    finally { busyRef.current = false; setBusy(false); }
  };
  const newProject = (mapId = HARBOR_LOOP_ID, title = "Harbor Loop") => {
    setTemplate(mapId); setName(title); setPage("create"); setTab("Projects"); setMessage("");
  };
  const create = () => void run(async () => {
    if (!name.trim()) throw Error("Give your world a name.");
    let source: MapDocument;
    if (template === HARBOR_LOOP_ID) source = harborLoopMap();
    else {
      if (!maps.some(map => map.id === template)) throw Error("Choose an installed world template.");
      const response = await fetch("/world-builder/" + template + "_colliders.json");
      if (!response.ok) throw Error("This world template is unavailable. Try again.");
      source = parseMapText(await response.text(), template);
    }
    await createWorldProject({ name: name.trim(), source, template: template === HARBOR_LOOP_ID ? "harbor-loop" : "installed" });
  });
  const open = () => { if (project) void run(() => openWorldProject(project.id)); };
  return <main ref={root} className="game-ui menu-surface world-workspace ww-projects" aria-label="World projects" onKeyDown={keydown} {...press}>
    <div className="ww-project-backdrop" aria-hidden="true"><img src={HARBOR_LOOP_COVER} alt="" /></div>
    <WorldEditorHeader tabs={["Projects", "Library"]} active={tab} change={change} back={back} backLabel={page === "list" ? "Back to World Editor" : "Back to world projects"}
      actions={[{ id: "new", label: "New", disabled: busy, press: () => newProject() }, { id: "open", label: page === "create" ? "Create" : "Open", disabled: busy || (page !== "create" && !project), press: page === "create" ? create : open }]} />
    <section className="ww-world-title" aria-label="Harbor Loop concept">
      <small>COAST • CITY • OPEN WATER</small><h1>Harbor Loop</h1>
      <p>Our coastal world, from the bay to each building.</p><span>Concept artwork · editable test layout inside</span>
    </section>
    <aside className="ww-panel" id="world-work-panel" role="tabpanel" aria-labelledby={"world-tab-" + tab.toLowerCase()} aria-busy={busy}>
      <header className="ww-panel-heading"><small>WORLD EDITOR</small><h2>{page === "create" ? "Create World" : page === "manage" ? "World Details" : page === "delete" ? "Delete draft?" : tab === "Projects" ? "World Projects" : "World Library"}</h2></header>
      <div className="ww-panel-scroll" inert={busy}>
        {page === "list" && tab === "Projects" && <>
          <div className="ww-card-grid">
            <WorldTile title="Create World" detail="Start from a template" onPress={() => newProject()}><img src={HARBOR_LOOP_COVER} alt=""/><span className="ww-add-mark">+</span></WorldTile>
            {projects.map(entry => <WorldTile key={entry.id} title={entry.name} detail={entry.kind === "saved-world-draft" ? "Saved-world draft" : "Device draft"} selected={selected === entry.id} onPress={() => setSelected(entry.id)}>
              {entry.mapId === HARBOR_LOOP_ID ? <img src={HARBOR_LOOP_COVER} alt=""/> : <Icon name="layers"/>}
            </WorldTile>)}
          </div>
          {!projects.length && <p className="ww-note">Create a Harbor Loop draft to start shaping the harbor, blocks and buildings.</p>}
          {project && <div className="ww-action-row"><WorldButton onPress={open}>Open World</WorldButton><WorldButton onPress={() => { setName(project.name); setPage("manage"); }}>Details</WorldButton></div>}
          <p className="ww-note">Drafts are saved on this device. Use Test &amp; Save inside a world for the existing server test and saved-world controls.</p>
        </>}
        {page === "list" && tab === "Library" && <>
          <WorldTile title="Harbor Loop" detail="3.1 km water and flight space" onPress={() => newProject()}><img src={HARBOR_LOOP_COVER} alt=""/></WorldTile>
          <div className="ww-card-grid">{maps.filter(map => map.id !== HARBOR_LOOP_ID).map(map => <WorldTile key={map.id} title={map.name} detail="Installed template" onPress={() => newProject(map.id, map.name)}><WorldPortraitCard map={map}/></WorldTile>)}</div>
          {!maps.length && <p className="ww-note">{catalogStatus || "Discovering installed templates…"}</p>}
        </>}
        {page === "create" && <form onSubmit={event => { event.preventDefault(); create(); }}>
          <img className="ww-cover" src={HARBOR_LOOP_COVER} alt="Harbor Loop concept with a curved bridge, harbor, lake and hills"/>
          <label className="ww-field">World name<input autoFocus maxLength={80} value={name} onChange={event => setName(event.target.value)}/></label>
          <div className="ww-facts"><span>Template</span><strong>{template === HARBOR_LOOP_ID ? "Harbor Loop" : maps.find(map => map.id === template)?.name}</strong>
            {template === HARBOR_LOOP_ID && <><span>Test area</span><strong>3,072 × 3,072 m</strong><span>Starting detail</span><strong>Harbor district</strong></>}</div>
          <p className="ww-note">Creates an independent, editable device draft. The cover is the selected concept; the starting map is a physical test layout.</p>
          <WorldButton onPress={create} disabled={!name.trim()}>Create World</WorldButton>
        </form>}
        {page === "manage" && project && <>
          <label className="ww-field">World name<input autoFocus maxLength={80} value={name} onChange={event => setName(event.target.value)}/></label>
          <WorldButton onPress={() => void run(async () => { renameWorldProject(project.id, name.trim()); setPage("list"); })} disabled={!name.trim()}>Save Name</WorldButton>
          <WorldButton className="ww-danger" onPress={() => setPage("delete")}>Delete Device Draft</WorldButton>
        </>}
        {page === "delete" && project && <>
          <p>Delete <strong>{project.name}</strong> from this device? Its local edits will be removed. An installed or server-saved world is not deleted.</p>
          <div className="ww-action-row"><WorldButton onPress={() => setPage("manage")}>Keep Draft</WorldButton><WorldButton className="ww-danger" onPress={() => void run(async () => { removeWorldProject(project.id); setSelected(null); setPage("list"); })}>Delete Draft</WorldButton></div>
        </>}
      </div>
      {(busy || message || projectStatus) && <div className="ww-panel-status" role="status">{busy ? "Opening world…" : message || projectStatus}</div>}
    </aside>
    <footer className="ww-footer"><WorldInputHints/><ScreenNotice message={message}/></footer>
  </main>;
}
