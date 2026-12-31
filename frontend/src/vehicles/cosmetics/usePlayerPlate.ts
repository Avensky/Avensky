import { playerDisplayName, useSocialStore } from "../../store/social/socialStore";
import { playerRegistration } from "./plateStyle.ts";

/** Never put the local profile name on a remote vehicle. Use only the
 * public name of that entity in the current room, never a session ID. */
export function usePlayerPlate(remoteId?: string) {
  return useSocialStore(({ view }) => {
    if (!view) return playerRegistration();
    if (remoteId !== undefined) {
      const room = view.worlds.find(world => world.id === view.current_world_id);
      return playerRegistration(room?.members.find(member => member.player_id === remoteId)?.name);
    }
    return playerRegistration(playerDisplayName(view.profile) || view.profile.name);
  });
}
