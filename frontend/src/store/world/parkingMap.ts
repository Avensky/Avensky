import { useMotionView, type MotionState } from "../session/networkViews";
import { useSocialStore, type SocialView } from "../social/socialStore";
import { useWorldStore, type MapSnapshot } from "./worldStore";

function freeDriveRoom({ view }: { view: SocialView | null }) {
  return view?.worlds.find(world => world.id === view.current_world_id && world.mode == null)?.id;
}

function activeRoom(state: MotionState) {
  return state.connected && !state.snapshot?.match_state ? state.room_id : null;
}

// The socket binds the accepted map to its room. Never reuse the previous
// room's bays while a new social view or a new map is still loading.
function parkingMap(map: MapSnapshot | null, room: number | null, world: number | undefined) {
  const layout = map?.authored_layout;
  if (room == null || room !== world || map?.combat_world_id !== room || !map.map_revision ||
      layout?.repeat !== false || !layout.objects.some(o =>
        o.piece === "parking-bay" && !o.solid && o.size[0] >= 2 && o.size[0] <= 4 &&
        o.size[2] >= 4 && o.size[2] <= 8)) return null;
  return { world_id: room, revision: map.map_revision };
}

export function canOpenParking() {
  return Boolean(parkingMap(useWorldStore.getState().map, activeRoom(useMotionView.getState()), freeDriveRoom(useSocialStore.getState())));
}

export function useParkingMap() {
  return parkingMap(useWorldStore(s => s.map), useMotionView(activeRoom), useSocialStore(freeDriveRoom));
}
