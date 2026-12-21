import { GlobeControls } from "../orbit/GlobeControls";
import { orbit, reducedMotion } from "../orbit/orbitState";
import { garageCategories, isShopId, MAX_GARAGE_EXTRAS, shopModel, type ShopModel } from "../../game/preview/garageShop";
import { shopAvailable } from "../../game/preview/useShopObject";
import { HARBOR_WORKSHOP_LAYOUT, HARBOR_WORKSHOP_LIFTS_LAYOUT } from "../../game/preview/harborWorkshopLayout";
import { GarageShopArtwork, GarageCategoryArtwork } from "./GarageShopArtwork";
import { ScreenNotice } from "../../components/menus/ScreenNotice";
import { useScreenNotice } from "../../components/menus/useScreenNotice";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { GameButton } from "../../components/GameButton";
import { ControlGlyph, type ControlGlyphProps } from "../../components/controller/ControlGlyph";
import { useMenuInputDevice } from "../../components/controller/useMenuInputDevice";
import { AngledGameTab } from "../../components/menus/MenuTabButton";
import { AngledHeaderLeft } from "../../components/menus/AngledHeaderLeft";
import { trapMenuFocus } from "../../components/menus/menuFocus";
import { useMenuPressOwner } from "../../components/menus/useMenuPressOwner";
import type { MenuAction } from "../../controls/inputRouting";
import { notifyGarageEdit } from "../../game/dialogue/garageDialogueRuntime";
import { GarageEntryHeader } from "../../game/welcome/GarageEntryHeader";
import { GarageBrandTab } from "../../game/welcome/GarageBrandTab";
import { garageSettingsRows } from "../../game/menus/garageSettingsRows";
import { DEFAULT_GARAGE_LAYOUT, GARAGE_PROP_IDS, garageLabel, garagePose, garageObjectIds,
  placeGarageObject, removeGarageObject, findGarageSpace, garagePlacementError, type GarageObjectId, type GaragePropPose, type GarageRoomLayout } from "../../game/preview/garageServiceLayout";
import { isGaragePropOnParkedCar } from "../../game/preview/garageParkingCamera";
import { useUIStore } from "../../store/menus/uiStore";
import { usePersonalGarage } from "../../store/social/personalGarage";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { Icon } from "../components/EditorArtwork";
import { useGarageEditor, selectGarageProp, openGarageRoom } from "./garageEditorState";
import { useWorldProjectStore } from "../state/worldProjectStore";
import { GaragePlacementSurface } from "./GaragePlacementSurface";
import { GarageTileArtwork, type GarageArtworkKind } from "./GarageTileArtwork";
import "../../components/menus/sceneTabHeader.css";
import "./garageEditor.css";

const close = () => useGarageEditor.setState({ page: null, selected: null, cameraProp: null });
function openProjects() {
  close();
  useWorldProjectStore.setState({ view: "projects" });
  useUIStore.getState().setScreen("world_builder");
}

function useEditorActions(route: (action: MenuAction) => void) {
  useEffect(() => {
    const listener = (event: Event) => { event.preventDefault(); route((event as CustomEvent<MenuAction>).detail); };
    window.addEventListener("avenlab:main-menu-action", listener);
    return () => window.removeEventListener("avenlab:main-menu-action", listener);
  }, [route]);
}

function Tool({ label, children, press, disabled = false, selected = false, focusKey, ...glyph }: ControlGlyphProps & {
  label: string; children: ReactNode; press: () => void; disabled?: boolean; selected?: boolean; focusKey?: string;
}) {
  return <GameButton variant="custom" className="garage-edit-control chamfered-frame" aria-label={label}
    title={label} disabled={disabled} selected={selected} data-garage-focus={focusKey} onPress={press}>
    <ControlGlyph {...glyph}/>{children}
  </GameButton>;
}

function ProjectPicker() {
  const [choice, setChoice] = useState(1);
  const flight = useRef<number | null>(null);
  const cancel = () => {
    if (flight.current !== null) window.clearTimeout(flight.current);
    flight.current = null;
    orbit.setState({ entering: null });
  };
  useEffect(() => cancel, []);
  const back = () => flight.current === null ? close() : cancel();
  const enter = () => {
    if (flight.current !== null) return;
    if (reducedMotion() || typeof window.WebGL2RenderingContext === "undefined") return openProjects();
    orbit.setState({ entering: performance.now() });
    flight.current = window.setTimeout(() => { cancel(); openProjects(); }, 1100);
  };
  const garage = () => { cancel(); openGarageRoom(); };
  const root = useRef<HTMLElement>(null);
  const backButton = () => root.current?.querySelector<HTMLElement>(".garage-entry-brand");
  useEffect(() => { root.current?.focus({ preventScroll: true }); }, []);
  const route = (a: MenuAction) => {
    if (a === "back") back();
    else if (a === "previous_tab" || a === "next_tab")
      (document.activeElement === backButton() ? root.current : backButton())?.focus({ preventScroll: true });
    else if (a === "activate") {
      if (document.activeElement === backButton()) back();
      else if (document.activeElement instanceof window.HTMLButtonElement && root.current?.contains(document.activeElement))
        document.activeElement.click();
      else (choice === 0 ? garage : enter)();
    }
    else if (["up", "left", "down", "right"].includes(a)) {
      root.current?.focus({ preventScroll: true });
      setChoice(a === "up" || a === "left" ? 0 : 1);
    }
  };
  useEditorActions(route);
  return <main ref={root} tabIndex={-1} className="game-ui menu-surface garage-editor orbit-picker" aria-label="World Editor" onKeyDown={trapMenuFocus}>
    <GarageEntryHeader showBrand backAction={{ label: "Back to Garage", busy: false, onBack: back }} />
    <GlobeControls enter={enter}/>
    <div className="orbit-label">EARTH · 2100<strong>SoCal–Baja</strong>ONLY ACTIVE REGION</div>
    <section className="garage-project-choices" aria-label="World Editor destinations">
      <Tool label="Edit garage" press={garage} selected={choice === 0}><Icon name="translate"/>Edit garage</Tool>
      <Tool label="World updates" press={enter} selected={choice === 1}><Icon name="layers"/>SoCal–Baja →</Tool>
    </section>
  </main>;
}

const sections = ["Overview", "Objects", "Layout", "Utilities"] as const;
type Section = typeof sections[number];
type Panel = Section | "stock" | "catalog" | "picker" | "placement" | "floor" | "lighting" | "neon" | "reflections" | "theme" | "leave";
type View = { section: Section; panel: Panel; category?: number; returnFocus?: string };
type History = { past: GarageRoomLayout[]; future: GarageRoomLayout[] };
const settingGroups: Partial<Record<Panel, string[]>> = {
  floor: ["floorFinish", "floorReflections", "reflectionStrength"],
  lighting: ["rackBrightness", "workBrightness", "ceilingBrightness", "exposure"],
  neon: ["accentBrightness", "bloom", "bloomStrength", "bloomRadius", "bloomThreshold"],
  reflections: ["environmentReflections", "floorReflections", "reflectionStrength"],
  theme: ["theme"],
};
const titles: Partial<Record<Panel, string>> = {
  catalog: "Add Object", picker: "Edit Object", placement: "Placement", floor: "Floor",
  lighting: "Lighting", neon: "Neon Sign", reflections: "Reflections", theme: "Garage Theme", leave: "Leave editor?",
};
const catalog = garageCategories.map(group => ({ ...group, models: group.models.filter(shopAvailable) }));
const layoutAvailable = (layout: GarageRoomLayout) => garageObjectIds(layout)
  .every(id => !isShopId(id) || shopAvailable(shopModel(id)));
const neutralSelection = () => useGarageEditor.setState({ selected: null, cameraProp: null });
const usable = (element: HTMLElement) => element.getAttribute("aria-disabled") !== "true" && !element.hasAttribute("disabled");
function focusControl(element: HTMLElement | null | undefined) {
  element?.focus({ preventScroll: true });
  element?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
}

function RoomEditor() {
  const { layout, savedLayout, status, error } = usePersonalGarage();
  const selected = useGarageEditor(s => s.selected);
  const [trail, setTrail] = useState<View[]>([{ section: "Overview", panel: "Overview" }]);
  const view = trail[trail.length - 1];
  const [history, setHistory] = useState<History>({ past: [], future: [] });
  const [focusKey, setFocusKey] = useState("add");
  const activationOrigin = useRef<string | null>(null);
  const editSession = useRef<{ layout: GarageRoomLayout; history: History } | null>(null);
  const settings = usePreferencesStore(s => s.garageEffects);
  const contrast = usePreferencesStore(s => s.highContrast);
  const device = useMenuInputDevice();
  const pressOwner = useMenuPressOwner(".garage-edit-content, .garage-editor-tabs");
  const reportPlacement = useScreenNotice();
  const historyOwner = usePersonalGarage.getState().owner;
  const active = useRef(true);
  const root = useRef<HTMLElement>(null);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      const state = usePersonalGarage.getState();
      if (state.owner === historyOwner && state.layout !== state.savedLayout) state.revert();
    };
  }, [historyOwner]);
  const busy = status === "saving";
  const disabled = !savedLayout || busy || status === "loading";
  const dirty = Boolean(savedLayout && JSON.stringify(layout) !== JSON.stringify(savedLayout));
  const editing = view.panel === "placement" && selected !== null;
  const withPlan = view.section === "Layout" || editing;
  const record = (previous: GarageRoomLayout) => {
    if (JSON.stringify(previous) === JSON.stringify(usePersonalGarage.getState().layout)) return;
    setHistory(items => ({ past: [...items.past.slice(-23), previous], future: [] }));
  };
  const rows = garageSettingsRows(settings, contrast, patch => {
    const prefs = usePreferencesStore.getState();
    const before = prefs.garageEffects;
    prefs.update({ garageEffects: patch });
    const after = usePreferencesStore.getState().garageEffects;
    const changed = (Object.keys(patch) as (keyof typeof before)[]).some(key => before[key] !== after[key]);
    if (!changed) return;
    const panel = view.panel;
    if (panel === "floor" || (panel === "reflections" && !("environmentReflections" in patch))) notifyGarageEdit("floor");
    else if (panel === "theme" || panel === "neon" || panel === "lighting") notifyGarageEdit(panel);
  })
    .filter(row => settingGroups[view.panel]?.includes(row.id.replace("garage-", "")));
  const findFocus = (key: string) => root.current?.querySelector<HTMLElement>(`[data-garage-focus="${key}"]`);
  useEffect(() => {
    if (focusKey === "stage") root.current?.focus({ preventScroll: true });
    else focusControl(findFocus(focusKey) ?? root.current?.querySelector<HTMLElement>(".garage-edit-content [data-garage-focus]:not([aria-disabled=true])"));
  }, [focusKey, view]);
  function section(section: Section) {
    if (busy) return;
    finishPlacement();
    neutralSelection();
    setTrail([{ section, panel: section }]);
    setFocusKey(`tab-${section}`);
    reportPlacement("");
  }
  function openPanel(section: Section, panel: Panel, focus = "first", category?: number) {
    const origin = activationOrigin.current ?? focusKey;
    neutralSelection();
    setTrail(items => [...items, { section, panel, category, returnFocus: origin }]);
    setFocusKey(focus);
    reportPlacement("");
  }
  function returnToProjects() {
    useGarageEditor.setState({ page: "projects", selected: null, cameraProp: null });
  }
  function finishPlacement(cancel = false) {
    const before = editSession.current;
    if (cancel && before && !busy) {
      usePersonalGarage.getState().setLayout(before.layout);
      setHistory(before.history);
    }
    editSession.current = null;
  }
  function back(cancelPlacement = true) {
    if (busy) return;
    if (view.panel === "placement") finishPlacement(cancelPlacement);
    neutralSelection();
    if (trail.length > 1) {
      setTrail(items => items.slice(0, -1));
      setFocusKey(view.returnFocus ?? "first");
    } else if (view.section !== "Overview") {
      setTrail([{ section: "Overview", panel: "Overview" }]);
      setFocusKey(view.section === "Layout" ? "layout" : view.section === "Utilities" ? "utilities" : "edit");
    } else if (dirty) openPanel("Overview", "leave", "keep-editing");
    else returnToProjects();
    reportPlacement("");
  }
  async function save(leave = false) {
    if (disabled) return;
    if (!dirty) { if (leave) returnToProjects(); return; }
    const owner = usePersonalGarage.getState().owner;
    try {
      await usePersonalGarage.getState().save();
      if (active.current && owner === usePersonalGarage.getState().owner && useGarageEditor.getState().page === "room") {
        // Saving is a checkpoint; Back must not subsequently cancel back past it.
        editSession.current = editing ? { layout: usePersonalGarage.getState().layout, history } : null;
        reportPlacement("Garage saved.");
        notifyGarageEdit("layout");
        if (leave) returnToProjects();
      }
    } catch { /* The store retains the draft and exposes the server error. */ }
  }
  function chooseObject(id: GarageObjectId, reframe = true) {
    if (disabled) return;
    if (view.panel !== "placement") {
      const origin = activationOrigin.current ?? focusKey;
      editSession.current = { layout: usePersonalGarage.getState().layout, history };
      setTrail(items => [...items, { section: view.section === "Layout" ? "Layout" : "Objects", panel: "placement", returnFocus: origin }]);
    }
    selectGarageProp(id, reframe);
    setFocusKey("stage");
    reportPlacement("");
  }
  function addObject(model: ShopModel) {
    if (disabled) return;
    const state = usePersonalGarage.getState();
    const result = findGarageSpace(state.layout, model.code, isGaragePropOnParkedCar);
    if (!result) {
      reportPlacement(Object.keys(state.layout.extras ?? {}).length >= MAX_GARAGE_EXTRAS
        ? "Remove a prop before adding another." : "Make space for this prop or move your vehicle.");
      return;
    }
    // Start the placement session before changing the draft so Cancel removes the new copy.
    chooseObject(result.id);
    state.setLayout(result.layout);
    record(state.layout);
  }
  function removeObject() {
    if (disabled || !selected || !isShopId(selected)) return;
    const state = usePersonalGarage.getState();
    state.setLayout(removeGarageObject(state.layout, selected));
    record(state.layout);
    back(false);
  }
  function changeItem(delta: number) {
    const id = useGarageEditor.getState().selected;
    const ids = garageObjectIds(layout);
    const i = id ? ids.indexOf(id) : 0;
    selectGarageProp(ids[(i + delta + ids.length) % ids.length]);
    reportPlacement("");
  }
  function cycleHeader(delta: number) {
    const controls = [findFocus("back"), ...sections.map(name => findFocus(`tab-${name}`)), findFocus("undo"), findFocus("redo"), findFocus("save")]
      .filter((element): element is HTMLElement => Boolean(element && usable(element)));
    let i = controls.indexOf(document.activeElement as HTMLElement);
    if (i < 0) i = controls.indexOf(findFocus(`tab-${view.section}`)!);
    const next = controls[(i + delta + controls.length) % controls.length];
    const target = next?.dataset.garageSection as Section | undefined;
    if (target) section(target);
    else if (next) setFocusKey(next.dataset.garageFocus!);
    focusControl(next);
  }
  const move = useCallback((id: GarageObjectId, pose: GaragePropPose) => {
    const state = usePersonalGarage.getState();
    if (!state.savedLayout || state.status === "saving" || state.status === "loading") return false;
    const old = garagePose(state.layout, id);
    if (!old) return false;
    if (old.x === pose.x && old.z === pose.z && old.yaw === pose.yaw) return false;
    const next = placeGarageObject(state.layout, id, pose);
    const message = garagePlacementError(next) ||
      (isGaragePropOnParkedCar(id, pose) ? "Leave room for your parked vehicle." : "");
    reportPlacement(message);
    if (message) return false;
    state.setLayout(next);
    return true;
  }, [reportPlacement]);
  function shift(dx: number, dz: number, turn = 0) {
    const layout = usePersonalGarage.getState().layout, id = useGarageEditor.getState().selected;
    if (!id || disabled || view.panel !== "placement") return;
    const current = garagePose(layout, id);
    if (!current) return;
    const angle = current.yaw + turn * Math.PI / 12;
    const yaw = turn ? Math.atan2(Math.sin(angle), Math.cos(angle)) : current.yaw;
    if (move(id, { x: current.x + dx * .25, z: current.z + dz * .25, yaw })) record(layout);
  }
  function undo() {
    const previous = history.past.at(-1);
    if (disabled || !previous) return;
    const current = usePersonalGarage.getState().layout;
    if (selected && !garagePose(previous, selected)) back(false);
    usePersonalGarage.getState().setLayout(previous);
    setHistory(items => ({ past: items.past.slice(0, -1), future: [current, ...items.future].slice(0, 24) }));
    reportPlacement("");
  }
  function redo() {
    const next = history.future[0];
    if (disabled || !next) return;
    const current = usePersonalGarage.getState().layout;
    if (selected && !garagePose(next, selected)) back(false);
    usePersonalGarage.getState().setLayout(next);
    setHistory(items => ({ past: [...items.past.slice(-23), current], future: items.future.slice(1) }));
    reportPlacement("");
  }
  const needsReload = status === "error";
  function reload() {
    reportPlacement("");
    void usePersonalGarage.getState().reload().then(() => {
      if (editing) back(false);
      setHistory({ past: [], future: [] }); editSession.current = null;
    }).catch(() => {});
  }
  function applyLayout(next: GarageRoomLayout, notice: string) {
    if (disabled) return;
    if (garageObjectIds(next).some(id => isGaragePropOnParkedCar(id, garagePose(next, id)!))) {
      reportPlacement("Move your parked vehicle before changing the layout."); return;
    }
    const previous = usePersonalGarage.getState().layout;
    usePersonalGarage.getState().setLayout(next);
    record(previous);
    reportPlacement(notice);
  }
  function browse(action: MenuAction) {
    const controls = Array.from(root.current?.querySelectorAll<HTMLElement>(".garage-edit-content [data-garage-focus]") ?? []).filter(usable);
    if (!controls.length) return;
    const current = document.activeElement as HTMLElement;
    const i = controls.indexOf(current);
    const columns = current?.closest(".garage-edit-grid") ? 2 : 1;
    const delta = action === "up" ? -columns : action === "down" ? columns : action === "left" ? -1 : 1;
    const next = controls[i < 0 ? 0 : (i + delta + controls.length) % controls.length];
    setFocusKey(next.dataset.garageFocus!);
    focusControl(next);
  }
  const route = (a: MenuAction) => {
    if (busy) return;
    if (a === "back") { back(); return; }
    if (editing && a === "next_tab" && document.activeElement === root.current) {
      focusControl(findFocus("stage-control"));
      return;
    }
    if (a === "previous_tab" || a === "next_tab") { cycleHeader(a === "previous_tab" ? -1 : 1); return; }
    const focused = document.activeElement as HTMLElement;
    const header = focused?.closest(".garage-editor-header");
    if (a === "activate") {
      if (focused === root.current && editing) back(false);
      else if (root.current?.contains(focused)) focused.click();
      return;
    }
    if (header) {
      if (a === "left" || a === "right") cycleHeader(a === "left" ? -1 : 1);
      else if (a === "up" || a === "down") {
        if (editing) { setFocusKey("stage"); root.current?.focus({ preventScroll: true }); }
        else browse("down");
      }
      return;
    }
    if (editing && (a === "previous_option" || a === "next_option")) {
      shift(0, 0, a === "previous_option" ? 1 : -1);
      return;
    }
    if (focused === root.current && editing) {
      if (a === "left" || a === "right") shift(a === "left" ? -1 : 1, 0);
      if (a === "up" || a === "down") shift(0, a === "up" ? -1 : 1);
      return;
    }
    const row = rows.find(row => row.id === focused?.closest<HTMLElement>("[data-garage-setting]")?.dataset.garageSetting);
    if (row && (a === "left" || a === "right")) { if (!row.disabled) row.action?.(a === "left" ? -1 : 1); return; }
    browse(a === "previous_option" ? "left" : a === "next_option" ? "right" : a);
  };
  useEditorActions(route);
  function tile(id: string, label: string, artwork: GarageArtworkKind | ShopModel | number, press: () => void, description?: string, unavailable = false) {
    return <GameButton key={id} variant="custom" pressFeedback className="garage-edit-tile chamfered-frame"
      data-garage-focus={id} aria-label={label} selected={focusKey === id} disabled={unavailable || busy}
      onPress={() => {
        // Touch does not focus GameButton, so retain the actual opening tile.
        activationOrigin.current = id;
        try { press(); } finally { activationOrigin.current = null; }
      }}>
      {typeof artwork === "number" ? <GarageCategoryArtwork index={artwork}/> :
        typeof artwork === "string" ? <GarageTileArtwork kind={artwork}/> : <GarageShopArtwork model={artwork}/>}<span className="garage-edit-tile-label"><strong>{label}</strong>{description && <small>{description}</small>}</span>
    </GameButton>;
  }
  const category = view.category === undefined ? undefined : catalog[view.category];
  const title = view.panel === "placement" && selected ? garageLabel(selected) : category?.label ?? titles[view.panel] ?? view.panel;
  return <main ref={root} tabIndex={-1} className="game-ui menu-surface garage-editor garage-room-editor" aria-label="Personal garage editor"
    data-with-plan={withPlan || undefined} data-editing-object={editing || undefined} data-preserve-touch-layout
    {...pressOwner} onFocusCapture={event => {
      const key = (event.target as HTMLElement).dataset.garageFocus;
      if (key) setFocusKey(key);
    }}
    onKeyDown={e => {
      trapMenuFocus(e);
      if (e.code === "KeyZ" && !e.repeat) { e.preventDefault(); e.stopPropagation(); if (e.shiftKey) redo(); else undo(); }
    }}>
    <header className="garage-entry-header angled-tab-header garage-editor-header">
      <AngledHeaderLeft leading={<GarageBrandTab onPress={() => back()} disabled={busy}
        aria-label={trail.length > 1 ? "Back" : "Back to World Editor"} data-garage-focus="back"/>}>
        <nav className="angled-header-tabs garage-editor-tabs" role="tablist" aria-label="Garage sections">
          {sections.map(name => <AngledGameTab key={name} id={`garage-tab-${name}`} data-garage-section={name} data-garage-focus={`tab-${name}`}
            aria-controls="garage-section-panel" selected={view.section === name} disabled={busy} onPress={() => section(name)}>{name}</AngledGameTab>)}
        </nav>
      </AngledHeaderLeft>
      <nav className="garage-entry-actions garage-editor-actions" aria-label="Garage actions" data-garage-undo={!disabled && history.past.length > 0 || undefined}>
        {([['undo', 'Undo', undo, disabled || !history.past.length], ['redo', 'Redo', redo, disabled || !history.future.length], ['save', busy ? 'Saving…' : 'Save', () => void save(), disabled || !dirty]] as const)
          .map(([id, label, press, unavailable]) => <GameButton key={id} variant="custom" pressFeedback
            className="garage-entry-action joined-header-action" aria-label={id === "save" ? "Save layout" : label} title={label}
            data-garage-focus={id} disabled={unavailable} onPress={press}><Icon name={id}/><span className="garage-edit-action-label">{label}</span></GameButton>)}
      </nav>
    </header>
    <GaragePlacementSurface selected={selected} layout={layout} disabled={disabled} editing={editing} showPlan={withPlan}
      onSelect={chooseObject} move={move} record={record}/>
    <aside className="garage-edit-panel" id="garage-section-panel" role="tabpanel" aria-labelledby={`garage-tab-${view.section}`}>
      <header className="garage-edit-panel-heading"><small>EDIT GARAGE</small><h1>{title}</h1></header>
      <div className="garage-edit-content">
      {view.panel === "Overview" && <div className="garage-edit-grid">
        {tile("add", "Add Object", "add", () => openPanel("Objects", "catalog"))}
        {tile("edit", "Edit Object", "edit", () => openPanel("Objects", "picker"))}
        {tile("layout", "Layout", "layout", () => openPanel("Layout", "Layout"))}
        {tile("utilities", "Utilities", "utilities", () => openPanel("Utilities", "Utilities"))}
      </div>}
      {view.panel === "Objects" && <div className="garage-edit-grid">
        {tile("add", "Add Object", "add", () => openPanel("Objects", "catalog"))}
        {tile("edit", "Edit Object", "edit", () => openPanel("Objects", "picker"))}
      </div>}
      {view.panel === "catalog" && <>
        <div className="garage-edit-grid">{catalog.map((group, index) => group.models.length > 0 &&
          tile(`category-${index}`, group.label, index, () => openPanel("Objects", "stock", "first", index),
            group.models.length === 1 ? "1 prop" : `${group.models.length} props`))}</div>
        <p className="garage-edit-note">Stations already in your garage</p>
        <div className="garage-edit-grid">{GARAGE_PROP_IDS.map(id => tile(`object-${id}`, garageLabel(id), id,
          () => chooseObject(id), "In garage · Edit placement", disabled))}</div>
      </>}
      {category && <>
        <p className="garage-edit-note">{Object.keys(layout.extras ?? {}).length} / {MAX_GARAGE_EXTRAS} added · Select a prop to place it</p>
        <div className="garage-edit-grid">{category.models.map(model =>
          tile(`add-${model.code}`, model.label, model, () => addObject(model),
            model.size.map(n => Number(n.toFixed(2))).join(" × ") + " m", disabled))}</div>
      </>}
      {view.panel === "picker" && <div className="garage-edit-grid">{garageObjectIds(layout).map(id =>
        tile(`object-${id}`, garageLabel(id), isShopId(id) ? shopModel(id) : id, () => chooseObject(id),
          isShopId(id) && !shopAvailable(shopModel(id)) ? "Model unavailable" : undefined, disabled))}</div>}
      {view.panel === "Layout" && <div className="garage-edit-grid">
        {tile("arrange", "Arrange Objects", "edit", () => openPanel("Layout", "picker"))}
        {layoutAvailable(HARBOR_WORKSHOP_LAYOUT) && tile("harbor-workshop", "Harbor Workshop", "harbor-workshop",
          () => applyLayout(HARBOR_WORKSHOP_LAYOUT, "Harbor Workshop is in your draft. Save to keep it."),
          "Preview the layout · Undo available", disabled)}
        {layoutAvailable(HARBOR_WORKSHOP_LIFTS_LAYOUT) && tile("harbor-workshop-lifts", "Harbor Workshop with Lifts", "harbor-workshop-lifts",
          () => applyLayout(HARBOR_WORKSHOP_LIFTS_LAYOUT, "The lift layout is in your draft. Save to keep it."),
          "AE86 and Camaro display bays", disabled)}
        {tile("floor", "Floor", "floor", () => openPanel("Layout", "floor"))}
        {tile("reflections", "Reflections", "reflections", () => openPanel("Layout", "reflections"))}
        {tile("reset-layout", "Reset Layout", "layout",
          () => applyLayout(DEFAULT_GARAGE_LAYOUT, "Default layout restored. Undo is available."), "Undo available", disabled)}
      </div>}
      {view.panel === "Utilities" && <div className="garage-edit-grid">
        {tile("lighting", "Lighting", "lighting", () => openPanel("Utilities", "lighting"))}
        {tile("neon", "Neon Sign", "neon", () => openPanel("Utilities", "neon"))}
        {tile("reflections", "Reflections", "reflections", () => openPanel("Utilities", "reflections"))}
        {tile("theme", "Garage Theme", "theme", () => openPanel("Utilities", "theme"))}
      </div>}
      {rows.length > 0 && <><p className="garage-edit-note">Appearance saves automatically on this device.</p>{rows.map(row => <div key={row.id} className="garage-edit-setting" data-garage-setting={row.id}>
        <label>{row.label}</label><div>
          <GameButton variant="custom" className="garage-edit-control chamfered-frame" data-garage-focus={`${row.id}-previous`} aria-label={`Decrease ${row.label}`} disabled={row.disabled || busy} onPress={() => row.action?.(-1)}>‹</GameButton>
          <output aria-live="polite">{row.value}</output>
          <GameButton variant="custom" className="garage-edit-control chamfered-frame" data-garage-focus={`${row.id}-next`} aria-label={`Increase ${row.label}`} disabled={row.disabled || busy} onPress={() => row.action?.(1)}>›</GameButton>
        </div>
      </div>)}</>}
      {editing && <section className="garage-edit-tools" aria-label="Furniture placement">
      <div className="garage-edit-item">
        <Tool label="Previous item" focusKey="tool-previous" press={() => changeItem(-1)} disabled={disabled}>‹</Tool>
        <Tool label="Move object" focusKey="stage-control" press={() => { setFocusKey("stage"); root.current?.focus({ preventScroll: true }); }} disabled={disabled}>Move · Rotate</Tool>
        <Tool label="Next item" focusKey="tool-next" press={() => changeItem(1)} disabled={disabled}>›</Tool>
      </div>
      <div className="garage-edit-move">
        <Tool label="Rotate counterclockwise" focusKey="tool-rotate-left" controller="LT" keyboard="1" press={() => shift(0, 0, 1)} disabled={disabled}><Icon name="rotate"/></Tool>
        <Tool label="Move up" focusKey="tool-up" press={() => shift(0, -1)} disabled={disabled}>↑</Tool>
        <Tool label="Rotate clockwise" focusKey="tool-rotate-right" controller="RT" keyboard="3" press={() => shift(0, 0, -1)} disabled={disabled}><Icon name="rotate"/></Tool>
        <Tool label="Move left" focusKey="tool-left" press={() => shift(-1, 0)} disabled={disabled}>←</Tool>
        <Tool label="Move down" focusKey="tool-down" press={() => shift(0, 1)} disabled={disabled}>↓</Tool>
        <Tool label="Move right" focusKey="tool-right" press={() => shift(1, 0)} disabled={disabled}>→</Tool>
      </div>
      <div className="garage-edit-footer">
        <Tool label="Cancel placement" focusKey="tool-cancel" controller="B" press={() => back(true)} disabled={busy}>Cancel</Tool>
        <Tool label="Confirm placement" focusKey="tool-confirm" controller="A" press={() => back(false)} disabled={disabled}>Confirm</Tool>
      </div>
      {isShopId(selected) && <Tool label="Remove object" focusKey="tool-remove" press={removeObject} disabled={disabled}>Remove</Tool>}
      </section>}
      {view.panel === "leave" && <div className="garage-edit-grid">
        {tile("keep-editing", "Keep Editing", "edit", () => back())}
        {tile("save-leave", "Save and Leave", "layout", () => void save(true), undefined, disabled)}
        {tile("discard-leave", "Discard Changes", "layout", () => { usePersonalGarage.getState().revert(); returnToProjects(); }, undefined, busy)}
      </div>}
      {needsReload && <GameButton variant="custom" className="garage-edit-control chamfered-frame" data-garage-focus="reload" aria-label="Reload saved layout" onPress={reload}>Reload saved layout</GameButton>}
      </div>
    </aside>
    <footer className="garage-editor-hints" data-input-device={device}>
      {editing ? <span><ControlGlyph controller="RB" keyboard="E"/>Tools</span> :
        <span><ControlGlyph controller={["LB", "RB"]} keyboard="Q / E"/>Tabs</span>}
      {editing && <span><ControlGlyph controller={["LT", "RT"]} keyboard="1 / 3"/>Rotate</span>}
      <span><ControlGlyph controller="A"/>{editing ? "Confirm" : "Select"}</span>
      <span><ControlGlyph controller="B"/>Back</span>
    </footer>
    <ScreenNotice message={error || (!savedLayout && status !== "error" ? "Loading your garage…" : "")} />
  </main>;
}

export default function GarageEditor() {
  const page = useGarageEditor(s => s.page);
  const owner = usePersonalGarage(s => s.owner);
  return page === "room" ? <RoomEditor key={owner}/> : <ProjectPicker />;
}
