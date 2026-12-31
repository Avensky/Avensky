/** Single-world transportation requests. Pure planning/state transitions;
 * this does not send server commands or imply dispatch is implemented. */
export type TransportPoint = { worldId: number; districtId: string; position: [number,number,number] };
export type TransportService = "taxi" | "deliver_vehicle" | "rescue_with_vehicle";
export type TransportPhase = "requested" | "assigned" | "arriving" | "ready" | "enroute" | "delivered" | "cancelled";
export type TransportRequest = {
  id: string; ownerId: string; service: TransportService;
  origin: TransportPoint; destination: TransportPoint;
  vehicleId?: string; phase: TransportPhase; providerId?: string;
};
const terminal = new Set<TransportPhase>(["delivered", "cancelled"]);
const phases: Record<TransportPhase, readonly TransportPhase[]> = {
  requested:["assigned","cancelled"], assigned:["arriving","cancelled"],
  arriving:["ready","cancelled"], ready:["enroute","cancelled"],
  enroute:["delivered"], delivered:[], cancelled:[],
};
const validPoint = (p:TransportPoint) => Number.isSafeInteger(p.worldId) && p.worldId > 0 &&
  /^[a-z0-9_-]{1,80}$/.test(p.districtId) &&
  Array.isArray(p.position) && p.position.length === 3 && p.position.every(Number.isFinite);
export function validateTransportRequest(request: TransportRequest) {
  if (!request.id || !request.ownerId || !validPoint(request.origin) || !validPoint(request.destination))
    throw Error("A transport request needs a valid owner and two world positions.");
  if (request.origin.worldId !== request.destination.worldId)
    throw Error("Transportation cannot silently change worlds.");
  if (request.service !== "taxi" && !request.vehicleId)
    throw Error("A vehicle-delivery or vehicle-rescue request must identify the owned car.");
  if (request.service === "taxi" && request.vehicleId)
    throw Error("Taxi trips must not move the player's parked car.");
  if (!Object.hasOwn(phases,request.phase)) throw Error("Unknown transport phase.");
  if ((request.phase === "assigned" || request.phase === "arriving" || request.phase === "ready" ||
      request.phase === "enroute" || request.phase === "delivered") && !request.providerId)
    throw Error("Dispatch must confirm the assigned provider before a trip advances.");
  return request;
}
export function advanceTransport(request: TransportRequest, next: TransportPhase, providerId = request.providerId) {
  validateTransportRequest(request);
  if (next === request.phase) return request;
  if (terminal.has(request.phase) || !phases[request.phase].includes(next))
    throw Error(`Invalid transport transition: ${request.phase} to ${next}`);
  return validateTransportRequest({...request, phase:next, providerId});
}
export function transportNeedsPickup(request:TransportRequest) {
  validateTransportRequest(request);
  return request.phase === "ready";
}
/** Present only recognized roadside stops for server-side routing. This is an
 * explicit allowlist, not arbitrary client coordinates with teleport authority. */
export const serviceKinds = ["taxi","deliver_vehicle","rescue_with_vehicle"] as const;
