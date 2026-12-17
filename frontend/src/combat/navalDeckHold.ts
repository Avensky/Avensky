import type { PhysicsEntitySnapshot } from '../store/session/networkStore';
import { VehicleFlags } from '../store/input/protocol/inputMasks.ts';

/** The server reports loaded wheel contact, including motion of the deck. */
export function onNavalDeck(me: PhysicsEntitySnapshot | null | undefined): boolean {
  return Boolean(me && !me.health?.defeated && (me.vehicle_mask & VehicleFlags.DECK_HOLD));
}
