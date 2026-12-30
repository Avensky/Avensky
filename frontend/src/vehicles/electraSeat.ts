type RiderEntity = {
  id: string;
  driver?: unknown;
  bus_riders?: readonly (readonly [string, ...unknown[]])[];
  paddle_crew?: readonly [string, ...unknown[]];
};

// The server keys both a player's vehicle and walking actor by the player ID.
// Their driver descriptor persists when they walk away or board another seat.
export function occupiesElectra(id: string, playerId: string, onFoot: boolean, entities?: readonly RiderEntity[]) {
  if (onFoot || !entities?.some(bike => bike.id === id && (bike.driver || id === playerId))) return false;
  return !entities.some(vehicle => vehicle.paddle_crew?.[0] === id || vehicle.bus_riders?.some(([guest]) => guest === id));
}
