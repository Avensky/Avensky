import { ridePayload } from "./rideSetup";

type Spawn = {
  map: string;
  vehicle: string;
  mode?: string;
  ticket?: string;
  start?: "home" | "continue";
};

/** Match recovery already owns an acknowledgement timeout and snapshot check.
 * It sends the same packet without asking the server to change mode. */
export function sendVehicleSpawn(connection: WebSocket, { map, vehicle, mode, ticket, start }: Spawn) {
  connection.send(JSON.stringify({
    type: "spawn_request", map, vehicle, ...ridePayload(vehicle),
    ...(mode && { mode }), ...(ticket && { garage_departure: ticket }), ...(start && { garage_start: start }),
  }));
}

type Ready = { origin?: string; walking: boolean };
const requests = new WeakSet<WebSocket>();

/** Listen before sending. Setup, match selection and garage entry share one
 * in-flight request per connection and release every listener on all exits. */
export function requestVehicleSpawn(connection: WebSocket, request: Spawn, playerId?: string | null,
    signal?: AbortSignal, timeoutMs = 12000): Promise<Ready> {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    if (requests.has(connection)) throw Error("Deployment is already in progress.");
    requests.add(connection);
    const clear = () => {
      requests.delete(connection);
      clearTimeout(timer);
      connection.removeEventListener("message", received);
      connection.removeEventListener("close", closed);
      signal?.removeEventListener("abort", cancelled);
    };
    const fail = (error: unknown) => { clear(); reject(error); };
    const closed = () => fail(Error("The game connection closed."));
    const cancelled = () => fail(signal?.reason);
    const received = (event: MessageEvent) => {
      let packet;
      try { packet = JSON.parse(event.data); } catch { return; }
      if (!packet || (packet.map && packet.map !== request.map) ||
          (playerId && packet.player_id && packet.player_id !== playerId)) return;
      if (packet.type === "spawn_error") {
        fail(Error(packet.message ?? "Spawn failed."));
      } else if (packet.type === "spawn_ready" && packet.vehicle === request.vehicle &&
          (!playerId || (packet.player_id === playerId && packet.map === request.map))) {
        clear();
        resolve({
          walking: packet.walking === true,
          origin: request.start && packet.newly_spawned === true && typeof packet.garage_origin === "string"
            ? packet.garage_origin : undefined,
        });
      }
    };
    const timer = setTimeout(() => fail(Error("The server did not confirm deployment.")), timeoutMs);
    connection.addEventListener("message", received);
    connection.addEventListener("close", closed);
    signal?.addEventListener("abort", cancelled, { once: true });
    try { sendVehicleSpawn(connection, request); } catch (error) { fail(error); }
  });
}
