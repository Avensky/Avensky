import { useCombatStore } from "../../combat/combatStore";
import { activeMenuDevice } from "../../controls/activeMenuDevice";
import { cycleDrivingCamera, drivingCameraLabel } from "../../controls/drivingCamera";
import { resolveMenuInputDevice } from "../../controls/inputDevice";
import { hubMode, interactInHub } from "../../game/hub/hubControls";
import { getBoundHubQuest } from "../../game/hub/hubQuestBinding";
import { canReachQuest, INEZ_ANCHOR, questAction, SHIPMENT_ANCHOR } from "../../game/hub/hubQuestModel";
import { useHubQuestStore } from "../../game/hub/hubQuestStore";
import { hubEnabled, useHubStore } from "../../game/hub/hubStore";
import { hubTransitionLocked, useHubTransitionStore } from "../../game/hub/hubTransitionStore";
import { getBoundUri } from "../../game/hub/uriPrologueBinding";
import { URI_ANCHOR, uriAction } from "../../game/hub/uriPrologueModel";
import { useUriStore } from "../../game/hub/uriPrologueStore";
import { socket } from "../../net/rustSocket";
import { useUIStore } from "../../store/menus/uiStore";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { useGameStore } from "../../store/presentation/gameStore";
import { useNetworkStore } from "../../store/session/networkStore";
import { useSocialStore } from "../../store/social/socialStore";
import { useWorldStore } from "../../store/world/worldStore";
import { tacticalInputAllowed, tacticalSession, type TacticalActionId, useTacticalStore } from "./tacticalStore";

export type ContextActionId = Exclude<TacticalActionId, "comms" | "map">;
export type ContextAction = { id: ContextActionId; label: string; reason: string | null; disabled: boolean; identity: string };
type ActionPresentation = Omit<ContextAction, "identity">;
const action = (id: ContextActionId, label: string, reason: string | null = null, disabled = false): ActionPresentation =>
  ({ id, label, reason, disabled });

/** Project the existing world/HUD rules; these labels never authorize a grant. */
function worldInteraction(): ActionPresentation {
  const network = useNetworkStore.getState(), hub = useHubStore.getState(), mode = hubMode();
  const player = network.playerId, actor = hub.actors[player], target = hub.selected ?? hub.nearby;
  const pending = hub.pending !== null || useHubQuestStore.getState().pending || useUriStore.getState().pending;
  const label = mode === "foot" ? "Get in your car" : "Get out";
  if (!network.connected || !network.getMe() || !socket || socket.readyState !== WebSocket.OPEN)
    return action("context", label, "Waiting for your connection", true);
  if (!hubEnabled || hub.world === null || hub.world !== network.room_id)
    return action("context", label, "On foot unavailable in this world", true);
  if (hubTransitionLocked(player)) {
    const transition = useHubTransitionStore.getState();
    if (transition.preparing?.actorId === player)
      return action("context", "Preparing character…", "Loading your character and car. Close Actions to reach Cancel.", true);
    if (transition.awaiting?.actorId === player)
      return action("context", "Waiting for the world…", "Your request was sent. Waiting for confirmation.", true);
    return action("context", transition.transitions[player]?.kind === "enter" ? "Getting in…" : "Getting out…",
      "Finish getting in or out before interacting.", true);
  }
  if (actor?.taxi?.stage === "riding") return action("context", "Taxi in transit", "You can get out at your stop.", true);
  if (mode !== "foot") {
    if (mode !== "vehicle") return action("context", label, "On foot unavailable for this vehicle", true);
    if (pending) return action("context", label, "Waiting for confirmation", true);
    const speed = network.getMe()?.speed;
    if (speed === undefined || !Number.isFinite(speed)) return action("context", label, "Waiting for your car", true);
    if (Math.abs(speed) > .25) return action("context", label, "Stop to get out", true);
    return action("context", label, "Stand beside your parked car to return");
  }
  if (pending) return action("context", "Waiting…", "Waiting for confirmation", true);
  if (!actor?.grounded) return action("context", "Interact", "Stand on the ground to interact", true);
  if (target?.kind === "quest") {
    const uri = getBoundUri();
    if (target.id === URI_ANCHOR) {
      if (!uri) return action("context", "Talk to Uri", "Waiting for the current encounter", true);
      const next = uriAction(uri, useUriStore.getState().line?.lineId === "uri.loan.001");
      const near = target.reachable && canReachQuest(actor.feet, uri.npc.position);
      return action("context", next.label, !near ? "Walk closer to Uri" : next.action ? null : next.label, !near || !next.action);
    }
    if (target.id === INEZ_ANCHOR || target.id === SHIPMENT_ANCHOR) {
      const quest = getBoundHubQuest();
      if (!quest) return action("context", target.id === INEZ_ANCHOR ? "Talk to Inez" : "Collect parts", "Waiting for the current encounter", true);
      const next = questAction(quest, target.id, uri?.stage === "meet");
      const position = target.id === INEZ_ANCHOR ? quest.npc.position : quest.shipment.position;
      const near = target.reachable && canReachQuest(actor.feet, position);
      return action("context", next.label, !near ? "Walk closer to interact" : next.action ? null : next.label, !near || !next.action);
    }
    return action("context", "Interact", "No available interaction", true);
  }
  if (target?.kind !== "vehicle" || target.id !== player)
    return action("context", "Get in your car", "Walk to your parked car", true);
  return action("context", `Get in ${target.label}`, target.reachable ? null : "Stand beside your car door", !target.reachable);
}

function drivingView(): ActionPresentation {
  if (hubTransitionLocked()) return action("camera", "Camera", "Finish getting in or out to change view", true);
  if (hubMode() === "foot") return action("camera", "Camera", "Available while driving", true);
  if (useCombatStore.getState().scope) return action("camera", "Camera", "Leave scope to change view", true);
  return action("camera", "Camera", drivingCameraLabel(useGameStore.getState().camera));
}

/** A held pointer must not turn an old Talk/Get in label into a new command. */
function actionIdentity(id: ContextActionId): string {
  if (id !== "context") return JSON.stringify([id, id === "camera" ? useGameStore.getState().camera : null]);
  const network = useNetworkStore.getState(), hub = useHubStore.getState(), mode = hubMode();
  const profile = useSocialStore.getState().view?.profile;
  const target = mode === "foot" ? hub.selected ?? hub.nearby : null;
  const base = [id, mode, network.playerId, network.getMe()?.vehicle_id, hub.world,
    profile?.active_character_id ?? profile?.id, useWorldStore.getState().map?.map_revision,
    target?.kind, target?.id];
  if (target?.kind === "quest" && target.id === URI_ANCHOR) {
    const uri = getBoundUri();
    return JSON.stringify([...base, uri?.revision, uri?.stage,
      uri && uriAction(uri, useUriStore.getState().line?.lineId === "uri.loan.001").action]);
  }
  if (target?.kind === "quest" && (target.id === INEZ_ANCHOR || target.id === SHIPMENT_ANCHOR)) {
    const quest = getBoundHubQuest();
    return JSON.stringify([...base, quest?.revision, quest?.stage,
      quest && questAction(quest, target.id, getBoundUri()?.stage === "meet").action,
      target.id === SHIPMENT_ANCHOR ? quest?.shipment.generation : null]);
  }
  return JSON.stringify(base);
}

/** Only the foreground Actions owner may activate these projected commands. */
function currentActionsSession(session: string | null): boolean {
  return session !== null && tacticalSession() === session && tacticalInputAllowed() &&
    useUIStore.getState().overlay === "tactical";
}

export function contextualActions(session: string | null): ContextAction[] {
  const actions = [worldInteraction(), drivingView(), action("missions", "Mission Log"), action("controls", "Controls")]
    .map(item => ({ ...item, identity: actionIdentity(item.id) }));
  if (currentActionsSession(session)) return actions;
  return actions.map(item => ({ ...item, disabled: true, reason: "Actions unavailable in this session" }));
}

export function activateContextAction(id: ContextActionId, session: string | null, expectedIdentity: string): boolean {
  const selected = contextualActions(session).find(item => item.id === id);
  if (!selected || selected.disabled || selected.identity !== expectedIdentity) return false;
  useTacticalStore.setState({ actionFocus: id });
  const ui = useUIStore.getState();
  if (id === "missions") {
    ui.setOverlay("missions");
    return true;
  }
  if (id === "controls") {
    const preference = usePreferencesStore.getState().inputDevice;
    const device = preference === "browser" ? activeMenuDevice.getState() ?? resolveMenuInputDevice(preference) : resolveMenuInputDevice(preference);
    ui.openSettings(device === "controller" ? "controller" : device === "touch" ? "hud" : "keyboard");
    return true;
  }
  // The existing helpers require gameplay input ownership. Close the one
  // foreground overlay first, then recheck the original session and guards.
  ui.closeOverlay();
  if (tacticalSession() !== session || !tacticalInputAllowed() || useUIStore.getState().overlay !== null || actionIdentity(id) !== expectedIdentity) return false;
  if (id === "camera") return cycleDrivingCamera();
  if (worldInteraction().disabled) return false;
  interactInHub();
  return true;
}
