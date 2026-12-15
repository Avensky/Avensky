import { useStorm, type Session } from "../../store/missions/stormStore";
import { requestSocial, socialConnectionGeneration } from "../../net/socialClient";
import { useMotionView } from "../../store/session/networkViews";
import { useSocialStore } from "../../store/social/socialStore";
import { useWorldStore } from "../../store/world/worldStore";
import { useNavigationStore } from "../../store/world/navigationStore";
import { activeStorm } from "../../world/stormEvent";
import { clearStormRoute, readProgress } from "../../world/stormTrial";

type Request = "storm_status" | "storm_join" | "storm_leave";
export function stormKey(id: string, player: string, profile: string, career?: string | null) {
  return JSON.stringify([socialConnectionGeneration(), player, profile, career, id]);
}

function current(key: string) {
  const state = useMotionView.getState();
  const view = useSocialStore.getState().view;
  const event = activeStorm(state, useWorldStore.getState().map);
  if (!event || !view || view.alpha?.active?.mode === "editor" || view.regional_world_id !== state.room_id ||
      key !== stormKey(event.event_id, state.playerId, view.profile.id, view.profile.active_character_id)) return null;
  return event;
}

export function endRoute(id: string) {
  const nav = useNavigationStore.getState();
  if (clearStormRoute(nav.destination, id)) nav.setDestination(null);
}

export function trackTurn(session: Session, gate?: 0 | 1) {
  const event = current(session.key);
  if (!event || event.phase === "all_clear" || session.progress?.result) return;
  const point = gate === undefined ? event.refuge?.turn : event.escape?.gates[gate];
  if (!point || (event.escape && (session.progress?.escaped || event.phase === "lifting"))) return;
  const [x, y, z] = point;
  useNavigationStore.getState().setDestination({ x, y, z, stormEventId: event.event_id });
}

// Each polling request waits for the previous reply. An explicit button press
// takes priority and invalidates any preceding status response.
let revision = 0;
export async function stormRequest(key: string, action: Request) {
  const event = current(key);
  const previous = useStorm.getState().session;
  if (!event || previous?.key !== key || previous.busy) return;
  const serial = ++revision;
  if (action !== "storm_status" || previous.error) {
    useStorm.setState({ session: { ...previous, busy: true, error: undefined } });
  }
  try {
    const response = await requestSocial(action, {
      event_id: event.event_id, world_id: event.world_id, map_revision: event.map_revision,
    });
    if (revision !== serial || !current(key)) return;
    // Registration-only servers predate private stop progress. Never supply
    // defaults to an active refuge trial, even during a rolling deployment.
    const progress = readProgress(event.event_id, (event.refuge || event.escape) ? response :
      { held_ms: 0, confirming: false, result: null, ...response });
    if (action === "storm_leave" || progress.result || progress.escaped) endRoute(event.event_id);
    useStorm.setState({ session: { key, event, progress } });
  } catch (error) {
    if (revision !== serial || !current(key)) return;
    useStorm.setState({ session: { ...previous, busy: false,
      error: error instanceof Error ? error.message : "Refresh the storm bulletin." } });
  }
}

export function openStorm(key: string) {
  const event = current(key);
  if (!event) return;
  useStorm.setState({ session: { key, event } });
  let closed = false;
  let timer: number | undefined;
  const refresh = async () => {
    const session = useStorm.getState().session;
    if (closed || session?.key !== key) return;
    if (!session.progress || ((session.event.refuge || session.event.escape) && session.progress.registered && !session.progress.result)) {
      await stormRequest(key, "storm_status");
    }
    if (!closed) timer = window.setTimeout(refresh, 1000);
  };
  void refresh();
  return () => {
    closed = true;
    window.clearTimeout(timer);
    if (useStorm.getState().session?.key === key) {
      revision++;
      useStorm.setState({ session: undefined });
      endRoute(event.event_id);
    }
  };
}
