import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import catalog from "../../../../packages/dialogue-catalog/catalog.v1.json";
import { WHEELS, commandsForWheel, type Wheel } from "../../../../packages/dialogue-catalog/tactical.mjs";
import { GameButton } from "../../components/GameButton";
import { ControlGlyph } from "../../components/controller/ControlGlyph";
import { MenuShortcuts } from "../../components/controller/MenuShortcuts";
import { useMenuInputDevice } from "../../components/controller/useMenuInputDevice";
import { MenuIcon, type MenuIconName } from "../../components/menus/MenuIcon";
import { trapMenuFocus } from "../../components/menus/menuFocus";
import { useMenuPressOwner } from "../../components/menus/useMenuPressOwner";
import { clearScreenNotices } from "../../components/menus/useScreenNotice";
import { useCombatStore } from "../../combat/combatStore";
import { dismissCombatNotices } from "../../combat/combatNoticeStore";
import { requestSocial } from "../../net/socialClient";
import { useNetworkStore } from "../../store/session/networkStore";
import { isSocialIntent } from "../../game/dialogue/socialSpeech";
import { hubEnabled, nearbyListenerIds, useHubStore } from "../../game/hub/hubStore";
import { useHubTransitionStore } from "../../game/hub/hubTransitionStore";
import { useHubQuestStore } from "../../game/hub/hubQuestStore";
import { useUriStore } from "../../game/hub/uriPrologueStore";
import { useUIStore } from "../../store/menus/uiStore";
import { useMissionRadioStore } from "../../store/missions/missionRadioStore";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { useGameStore } from "../../store/presentation/gameStore";
import { useMotionView } from "../../store/session/networkViews";
import { useSocialStore } from "../../store/social/socialStore";
import { useWorldStore } from "../../store/world/worldStore";
import type { MenuAction } from "../../controls/inputRouting";
import { Minimap } from "../Minimap/Minimap";
import { activateContextAction, contextualActions } from "./contextActions";
import { CommsRadialWheel } from "./CommsRadialWheel";
import { radialNeighbor } from "./radialGeometry";
import { openTactical, previewTacticalCommand, tacticalInputAllowed, tacticalSession, useTacticalStore, type TacticalActionId, type TacticalEntry } from "./tacticalStore";
import "./tactical.css";

const labels: Record<Wheel, string> = { movement: "Movement", objective: "Objective", support: "Support", awareness: "Awareness", social: "Social", vehicle: "Vehicle" };
const icons: Record<Wheel, MenuIconName> = { movement: "explore", objective: "missions", support: "support", awareness: "visualizers", social: "social", vehicle: "vehicles" };
const actionIcons: Record<TacticalActionId, MenuIconName> = { context: "vehicles", camera: "display", comms: "social", map: "open_world", missions: "missions", controls: "controller" };
const actionOrder: TacticalActionId[] = ["context", "camera", "comms", "map", "missions", "controls"];
const enabled = ':not(:disabled):not([aria-disabled="true"])';
type Page = "actions" | "comms" | "map" | Wheel;

function TacticalEntryLauncher({ entry, subtitle }: { entry: TacticalEntry; subtitle?: string }) {
  const pressOwner = useMenuPressOwner(".tactical-launcher");
  const pressedSession = useRef<string | null>(null);
  const device = useMenuInputDevice();
  const actions = entry === "actions";
  return <GameButton {...pressOwner} variant="custom" pressFeedback className="tactical-launcher chamfered-frame"
    data-actions-launcher={actions || undefined} data-comms-launcher={!actions || undefined}
    onPointerDownCapture={event => { pressOwner.onPointerDownCapture(event); pressedSession.current = event.button === 0 ? tacticalSession() : null; }}
    onPointerCancelCapture={event => { pressOwner.onPointerCancelCapture(event); pressedSession.current = null; }}
    onPress={event => {
      const original = pressedSession.current; pressedSession.current = null;
      if (event.type === "pointerup" && (!original || original !== tacticalSession())) return;
      openTactical(entry);
    }} aria-label={actions ? "Open actions" : "Open comms"} title={actions ? "Actions · Shift+C · LB + RB + View" : "Comms · Team callouts"}>
    <MenuIcon name={actions ? "other" : "social"} /><span className="tactical-launcher-label"><strong>{actions ? "Actions" : "Comms"}</strong>{subtitle && <small>{subtitle}</small>}</span>
    {actions && device !== "touch" && <span className="tactical-launcher-shortcut" aria-label={device === "controller" ? "LB plus RB plus View" : "Shift plus C"}><ControlGlyph controller={["LB", "RB", "VIEW"]} keyboard="Shift+C" /></span>}
  </GameButton>;
}

export function TacticalLauncher({ subtitle }: { subtitle?: string }) {
  return <TacticalEntryLauncher entry="actions" subtitle={subtitle} />;
}

export function CommsLauncher({ subtitle }: { subtitle?: string }) {
  return <TacticalEntryLauncher entry="comms" subtitle={subtitle} />;
}

export function TacticalLifecycle() {
  const preview = useTacticalStore(s => s.preview), ping = useTacticalStore(s => s.ping);
  const captions = usePreferencesStore(s => s.dialogueSubtitles);
  const overlay = useUIStore(s => s.overlay);
  const entry = useTacticalStore(s => s.entry), session = useTacticalStore(s => s.session);
  const previousSurface = useRef({ overlay, entry, session });
  useEffect(() => {
    const previous = previousSurface.current;
    previousSurface.current = { overlay, entry, session };
    // Role-button activation happens on a fresh press, never this closing
    // gesture's keyup. The remounted launcher is available after this commit.
    if (previous.overlay === "tactical" && overlay === null && previous.session === tacticalSession() && document.hasFocus() && !document.hidden)
      document.querySelector<HTMLElement>(previous.entry === "comms" ? "[data-comms-launcher]" : "[data-actions-launcher]")?.focus({ preventScroll: true });
  }, [overlay, entry, session]);
  useEffect(() => {
    function sync() {
      const key = tacticalSession(), previous = useTacticalStore.getState().session, ui = useUIStore.getState();
      const ownsMenu = ui.overlay === "tactical" || (ui.overlay === "missions" && ui.missionLogParent === "tactical") ||
        (ui.overlay === "settings" && ui.settingsParent === "tactical");
      // A foreground action retains the world that supplied it, including
      // while Mission Log or Controls is in front of its parent Actions page.
      if (ownsMenu && previous !== key) ui.closeOverlay();
      else if (ui.overlay === "tactical" && (!key || !tacticalInputAllowed())) ui.closeOverlay();
      useTacticalStore.getState().sync(key);
    }
    const n = useMotionView.subscribe(sync), u = useUIStore.subscribe(sync), w = useWorldStore.subscribe(sync), s = useSocialStore.subscribe(sync);
    const hidden = (event: Event) => {
      if ((document.hidden || event.type === "blur") && useUIStore.getState().overlay === "tactical") useUIStore.getState().closeOverlay();
    };
    document.addEventListener("visibilitychange", hidden); window.addEventListener("blur", hidden); sync();
    return () => { n(); u(); w(); s(); document.removeEventListener("visibilitychange", hidden); window.removeEventListener("blur", hidden); useTacticalStore.getState().sync(null); };
  }, []);
  useEffect(() => {
    if (!ping && !preview) return;
    const deadline = Math.min(ping?.expiresAt ?? Infinity, preview?.expiresAt ?? Infinity);
    const t = window.setTimeout(() => useTacticalStore.getState().expire(performance.now()), Math.max(0, deadline - performance.now()) + 10);
    return () => window.clearTimeout(t);
  }, [ping, preview]);
  return captions && preview && overlay === null ? <div className="tactical-preview-caption menu-panel-frame" role="status"><small>LOCAL COMMAND PREVIEW · NOT SENT</small><strong>{preview.subtitle}</strong></div> : null;
}

/** Reproject current capability and nearby interaction state while Actions owns input. */
function useContextActions(session: string | null) {
  "use no memo";
  // The guarded adapters read several stores imperatively. These subscriptions
  // invalidate the projection; caching only its unchanged session token would
  // leave availability and nearby-target labels stale in compiler builds.
  useMotionView(s => s.snapshot);
  useMotionView(s => s.connected);
  useSocialStore(s => s.view?.profile.active_character_id ?? s.view?.profile.id);
  useHubStore(s => s);
  useHubTransitionStore(s => s);
  useHubQuestStore(s => s);
  useUriStore(s => s);
  useGameStore(s => s.camera);
  useGameStore(s => s.editor);
  useCombatStore(s => s.scope);
  useWorldStore(s => s.map);
  usePreferencesStore(s => s.inputDevice);
  useUIStore(s => s.overlay);
  return contextualActions(session);
}

export function TacticalWheel() {
  const [openingEntry] = useState(() => useTacticalStore.getState().entry);
  const [page, setPage] = useState<Page>(openingEntry), [notice, setNotice] = useState("");
  const ping = useTacticalStore(s => s.ping), session = useTacticalStore(s => s.session);
  const [openingSession] = useState(() => session ?? tacticalSession());
  const player = useNetworkStore(s => s.playerId);
  const listenerKey = useHubStore(s => hubEnabled && (page === "social" || page === "comms") && s.world === useNetworkStore.getState().room_id
    ? nearbyListenerIds(s.actors, player).join(",") : "");
  const speakingNearby = page === "social" && Boolean(listenerKey);
  const root = useRef<HTMLElement>(null), groupFocus = useRef<Wheel | "map">("movement");
  const [mapParent, setMapParent] = useState<"actions" | "comms">("actions");
  const device = useMenuInputDevice();
  const pressedActions = useRef(new Map<TacticalActionId, string>());
  const pointerOwner = useRef<{ target: Element; pointer: number } | null>(null);
  const pressOwner = useMenuPressOwner(".tactical-overlay");
  const projected = useContextActions(openingSession);
  // TacticalLifecycle expires this store entry. Activation still validates the
  // actual clock in previewTacticalCommand; render follows the live snapshot.
  const hasPing = Boolean(ping && ping.session === openingSession);
  const isGroup = page !== "actions" && page !== "comms" && page !== "map";
  const close = () => useUIStore.getState().closeOverlay();
  const valid = useCallback(() => useUIStore.getState().overlay === "tactical" && openingSession !== null &&
    tacticalSession() === openingSession && tacticalInputAllowed(), [openingSession]);

  const back = useCallback(() => {
    setNotice("");
    if (page === "map") setPage(mapParent);
    else if (isGroup) setPage("comms");
    else if (page === "comms" && openingEntry === "actions") setPage("actions");
    else useUIStore.getState().closeOverlay();
  }, [page, mapParent, isGroup, openingEntry, setNotice]);
  function open(next: Page) {
    if (!valid()) return;
    if (next === "map") {
      setMapParent(page === "comms" ? "comms" : "actions");
      if (page === "comms") groupFocus.current = "map";
    }
    if (next === "comms" || (next === "map" && page !== "comms")) useTacticalStore.setState({ actionFocus: next });
    else if (next !== "actions") groupFocus.current = next;
    setNotice(""); setPage(next);
  }
  function activate(id: TacticalActionId, identity?: string) {
    if (id === "comms" || id === "map") { open(id); return; }
    if (!identity || !activateContextAction(id, openingSession, identity)) setNotice("That action changed. Check its current status and select again.");
  }
  function choose(intent: string) {
    if (valid() && speakingNearby && isSocialIntent(intent)) {
      const hub = useHubStore.getState();
      if (nearbyListenerIds(hub.actors, player).join(",") !== listenerKey) { setNotice("The nearby group changed."); return; }
      const world = hub.world;
      close();
      void requestSocial("nearby_speech", { intent, world_id: world, listeners: listenerKey.split(",") }).catch(error => {
        if (tacticalSession() === openingSession && useHubStore.getState().world === world)
          useHubStore.setState(s => ({ notice: error instanceof Error ? error.message : "The group could not hear you.", noticeRevision: s.noticeRevision + 1 }));
      });
      return;
    }
    if (valid() && previewTacticalCommand(intent)) { close(); return; }
    setNotice("Command unavailable. Check your personal map marker or wait briefly.");
  }
  function clearPopups() {
    if (!valid()) return;
    clearScreenNotices(); dismissCombatNotices();
    useMissionRadioStore.getState().dismissCurrent();
    usePreferencesStore.getState().update({ drivingHints: false });
    setNotice("Popups and driving hints cleared. Restore hints in Controls.");
  }

  useLayoutEffect(() => {
    if (session !== openingSession) { close(); return; }
    const remembered = page === "actions" ? useTacticalStore.getState().actionFocus : page === "comms" ? groupFocus.current : null;
    const selector = page === "map" ? "[data-map-cursor]" : remembered ? `[data-tactical-id="${remembered}"]${enabled}` : `[data-tactical-id]${enabled}`;
    const first = root.current?.querySelector<HTMLElement>(selector) ?? root.current?.querySelector<HTMLElement>(`[data-tactical-id]${enabled}`) ?? root.current?.querySelector<HTMLElement>('[data-tactical-header="close"]');
    first?.focus({ preventScroll: true });
  }, [page, session, openingSession]);

  useEffect(() => {
    const keepFocus = (event: FocusEvent) => {
      if (useUIStore.getState().overlay !== "tactical" || !root.current || root.current.contains(event.target as Node)) return;
      const first = root.current.querySelector<HTMLElement>(`[data-tactical-id]${enabled}`) ?? root.current.querySelector<HTMLElement>('[data-tactical-header="close"]');
      first?.focus({ preventScroll: true });
    };
    document.addEventListener("focusin", keepFocus);
    return () => document.removeEventListener("focusin", keepFocus);
  }, []);

  useEffect(() => {
    function onAction(event: Event) {
      if (!valid()) return;
      const action = (event as CustomEvent<MenuAction>).detail;
      const directory = page === "map" ? root.current?.querySelector<HTMLButtonElement>('[data-map-places][aria-expanded="true"]') : null;
      if (action === "back" && directory) { directory.click(); directory.focus(); return; }
      if (action === "back") { back(); return; }
      const focused = document.activeElement as HTMLElement | null;
      if (action === "activate" && focused && root.current?.contains(focused)) { focused.click(); return; }
      const headers = Array.from(root.current?.querySelectorAll<HTMLElement>("[data-tactical-header]") ?? []);
      const inHeader = focused?.hasAttribute("data-tactical-header");
      if (page === "map") {
        if (!directory && (action === "left" || action === "right") &&
            focused?.matches("[data-map-places], [data-map-trails]")) {
          const destinations = Array.from(root.current?.querySelectorAll<HTMLButtonElement>("[data-map-places], [data-map-trails]") ?? []);
          if (destinations.length > 1) {
            destinations.find(button => button !== focused)?.focus({preventScroll:true});
            return;
          }
        }
        if (directory && ["left","right","up","down"].includes(action)) {
          const places = Array.from(root.current?.querySelectorAll<HTMLButtonElement>("[data-gps-place]") ?? []);
          const index = places.findIndex(p => p === focused);
          const step = action === "left" ? -1 : action === "right" ? 1 : action === "up" ? -2 : 2;
          const next = places[Math.max(0, Math.min(places.length-1,index+step))];
          next?.focus();
          return;
        }
        if (["left", "right", "up", "down"].includes(action)) {
          if (inHeader && (action === "left" || action === "right")) {
            headers[(headers.indexOf(focused!) + 1) % headers.length]?.focus({ preventScroll: true });
          } else {
            root.current?.querySelector<HTMLElement>("[data-map-cursor]")?.focus({ preventScroll: true });
            window.dispatchEvent(new CustomEvent("avensky:map-cursor", { detail: action }));
          }
        } else if (action === "previous_tab" || action === "next_tab") root.current?.querySelector<HTMLElement>('[data-tactical-zoom="' + (action === "next_tab" ? "in" : "out") + '"]')?.click();
        return;
      }
      const items = Array.from(root.current?.querySelectorAll<HTMLElement>(`[data-tactical-id]${enabled}`) ?? []);
      if (!items.length) { headers.at(-1)?.focus({ preventScroll: true }); return; }
      if (action === "activate") { items[0].click(); return; }
      if (!["left", "right", "up", "down", "previous_tab", "next_tab"].includes(action)) return;
      const current = items.indexOf(focused!);
      if (inHeader) {
        if (action === "left" || action === "right") headers[(headers.indexOf(focused!) + 1) % headers.length]?.focus({ preventScroll: true });
        else if (action === "up" || action === "previous_tab") items.at(-1)?.focus({ preventScroll: true });
        else items[0].focus({ preventScroll: true });
        return;
      }
      if (page === "comms" || isGroup) {
        if (action === "previous_tab" || action === "next_tab") {
          const step = action === "previous_tab" ? -1 : 1;
          items[(current + step + items.length) % items.length]?.focus({ preventScroll: true });
        } else {
          const radial = Array.from(root.current?.querySelectorAll<HTMLElement>("[data-radial-x]") ?? []);
          const next = radialNeighbor(radial.indexOf(focused!), action as "left" | "right" | "up" | "down",
            radial.map(item => ({ x: Number(item.dataset.radialX), y: Number(item.dataset.radialY), disabled: item.getAttribute("aria-disabled") === "true" })));
          if (next !== null) radial[next].focus({ preventScroll: true });
          else headers.at(action === "up" || action === "left" ? -1 : 0)?.focus({ preventScroll: true });
        }
        return;
      }
      if (page === "actions" && (action === "up" || action === "down")) {
        const currentSlot = actionOrder.indexOf(focused?.dataset.tacticalId as TacticalActionId);
        const step = action === "up" ? -2 : 2;
        for (let slot = currentSlot + step; slot >= 0 && slot < actionOrder.length; slot += step) {
          const target = items.find(item => item.dataset.tacticalId === actionOrder[slot]);
          if (target) { target.focus({ preventScroll: true }); return; }
        }
        headers.at(-1)?.focus({ preventScroll: true });
        return;
      }
      const step = action === "left" || action === "up" || action === "previous_tab" ? -1 : 1;
      const next = current < 0 ? 0 : current + step;
      (items[next] ?? headers.at(step < 0 ? -1 : 0))?.focus({ preventScroll: true });
    }
    window.addEventListener("avensky:tactical-action", onAction);
    return () => window.removeEventListener("avensky:tactical-action", onAction);
  }, [page, openingSession, back, valid, isGroup]);

  const entries = isGroup ? commandsForWheel(catalog, page as Wheel) : [];
  const title = page === "actions" ? "Actions" : page === "comms" ? "Comms" : page === "map" ? "Map" : labels[page];
  return <section ref={root} {...pressOwner} onKeyDown={event => {
    trapMenuFocus(event);
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || !(page === "comms" || isGroup)) return;
    const digit = /^(?:Digit|Numpad)([1-8])$/.exec(event.code)?.[1];
    if (!digit) return;
    event.preventDefault(); event.stopPropagation();
    if (!event.repeat && valid()) root.current?.querySelector<HTMLElement>(`[data-radial-index="${Number(digit) - 1}"]${enabled}`)?.click();
  }} className="tactical-overlay" data-actions-page={page} data-input-device={device}
    onPointerDownCapture={event => {
      pressOwner.onPointerDownCapture(event);
      const target = (event.target as Element).closest('button,[role="button"]');
      pointerOwner.current = target && event.button === 0 ? { target, pointer: event.pointerId } : null;
    }}
    onPointerUpCapture={event => {
      pressOwner.onPointerUpCapture(event);
      const target = (event.target as Element).closest('button,[role="button"]');
      const original = pointerOwner.current;
      if (target && (original?.target !== target || original.pointer !== event.pointerId)) event.preventDefault();
      pointerOwner.current = null;
    }}
    onPointerCancelCapture={event => {
      pressOwner.onPointerCancelCapture(event); pointerOwner.current = null; pressedActions.current.clear();
    }}
    role="dialog" aria-modal="true" aria-label={title}>
    <div className={`tactical-panel${page === "comms" || isGroup ? "" : " menu-panel-frame"}`} data-radial-panel={page === "comms" || isGroup || undefined}>
      <header className="tactical-heading angled-tab-header">
        {page !== "actions" && <GameButton variant="custom" pressFeedback className="tactical-header-action chamfered-frame"
          data-tactical-header="back" aria-label={isGroup || (page === "map" && mapParent === "comms") ? "Back to Comms" : openingEntry === "comms" ? "Back to world" : "Back to Actions"} onPress={back}><MenuIcon name="back" /><span>Back</span></GameButton>}
        <div className="tactical-title"><strong>{title}</strong>{(page === "comms" || isGroup) && <small>{speakingNearby ? "SPEAK TO NEARBY DRIVERS" : page === "comms" && listenerKey ? "SOCIAL · NEARBY DRIVERS" : "LOCAL PREVIEW · NOT SENT"}</small>}</div>
        {page === "actions" && <GameButton variant="custom" pressFeedback className="tactical-header-action chamfered-frame"
          data-tactical-header="clear-popups" aria-label="Clear popups" onPress={clearPopups}><span>Clear popups</span></GameButton>}
        <GameButton variant="custom" pressFeedback className="tactical-header-action tactical-close chamfered-frame" data-tactical-header="close"
          aria-label={openingEntry === "comms" ? "Close comms" : "Close actions"} onPress={close}><span>Close</span></GameButton>
      </header>
      <div className="tactical-body" key={page}>
        {page === "actions" ? <div className="actions-grid">{actionOrder.map(id => {
          const action = projected.find(item => item.id === id);
          const label = action?.label ?? (id === "comms" ? "Comms" : "Map");
          const detail = action?.reason ?? (id === "comms" ? "Team callouts" : id === "map" ? "View map · personal marker" : id === "missions" ? "Quests & objectives" : id === "controls" ? "Keyboard, controller & touch" : null);
          return <GameButton key={id} variant="custom" pressFeedback className="actions-tile chamfered-frame" data-tactical-id={id}
            disabled={action?.disabled} aria-label={label} aria-describedby={[detail && `actions-detail-${id}`, id === "context" && device !== "touch" && "actions-context-shortcut"].filter(Boolean).join(" ") || undefined}
            onFocus={() => useTacticalStore.setState({ actionFocus: id })}
            onPointerDownCapture={() => { if (action) pressedActions.current.set(id, action.identity); }}
            onPointerCancel={() => pressedActions.current.delete(id)}
            onPress={event => {
              const identity = event.type === "pointerup" ? pressedActions.current.get(id) : action?.identity;
              pressedActions.current.delete(id); activate(id, identity);
            }}>
            <MenuIcon name={actionIcons[id]} /><span className="actions-tile-copy"><strong>{label}</strong>{detail && <small id={`actions-detail-${id}`}>{detail}</small>}
              {id === "context" && device !== "touch" && <small className="actions-direct-hint" id="actions-context-shortcut"><ControlGlyph controller="Y" keyboard="F" /><span>In-world shortcut</span></small>}
            </span>
          </GameButton>;
        })}</div> : page === "map" ? <div className="tactical-map-panel" data-tactical-map>
          <Minimap forceExpanded tacticalMap /><p>Personal marker: tap the map or move the cursor and select. LB/RB or Q/E zooms.</p>
        </div> : <CommsRadialWheel title={title} valid={valid}
          choices={page === "comms" ? WHEELS.map(wheel => ({ id: wheel, label: labels[wheel], icon: icons[wheel], onSelect: () => open(wheel) })) :
            entries.map(command => ({ id: command.intent, label: command.label, icon: icons[page as Wheel],
              disabled: command.requiresActivePing && !hasPing,
              reason: command.requiresActivePing && !hasPing ? "Place a marker on the map first" : undefined,
              onSelect: () => choose(command.intent) }))}
          center={{ id: page === "comms" ? "map" : "back", label: page === "comms" ? "Map" : "Back", icon: page === "comms" ? "open_world" : "back",
            onSelect: () => page === "comms" ? open("map") : back() }} />}
      </div>
      <footer className="tactical-footer">
        {notice && <p className="tactical-notice" role="status">{notice}</p>}
        {(page === "comms" || isGroup || page === "map") && <p className="tactical-marker-status">{hasPing ? "Personal marker active" : "No personal marker"}{page !== "map" && (speakingNearby ? " · Nearby conversation" : page === "comms" && listenerKey ? " · Social speaks nearby" : " · Commands stay on this device")}</p>}
        <MenuShortcuts directions="both" tabs={false} back selectLabel={page === "map" ? "Mark" : "Select"} />
      </footer>
    </div>
  </section>;
}
