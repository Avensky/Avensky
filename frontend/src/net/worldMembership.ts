export const JOIN_WORLD = "world_join";
export const LEAVE_WORLD = "world_leave";

type Destination =
  | { world_id: number; code?: never; password?: string; garage_departure?: never }
  | { code: string; world_id?: never; password: string; garage_departure?: never }
  | { world_id: number; garage_departure: string; code?: never; password?: never };

/** Room discovery may use an invite code. A provisional garage seat always
 * belongs to a specific installed world and cannot carry a lobby password. */
export function worldJoin(destination: Destination) {
  return [JOIN_WORLD, destination] as const;
}
