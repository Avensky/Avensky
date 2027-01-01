import { useNetworkStore } from "../../../store/session/networkStore";
import { socket } from "../../../net/rustSocket";
import { isEmergencyVehicle } from "../../../vehicles/emergency/emergencyLenses";
import { useHubStore } from "../../../game/hub/hubStore";
import { validEmergencyReading } from "../../../vehicles/emergency/emergencySnapshot";
import type { EmergencyMode } from "../../../vehicles/emergency/emergencySignals";

function sendEmergencyMode(next:EmergencyMode) {
  const net=useNetworkStore.getState(), me=net.getMe(), snapshot=net.snapshot;
  if(!net.connected || net.room_id===null || !snapshot || !me || !isEmergencyVehicle(me.vehicle_id) ||
     !me.emergency || me.health?.defeated || !validEmergencyReading(me,snapshot.tick) ||
     typeof snapshot.received_at_ms!=="number" || performance.now()-snapshot.received_at_ms>1500 ||
     (net.playerId && useHubStore.getState().actors[net.playerId]) || socket?.readyState!==WebSocket.OPEN)return;
  socket.send(JSON.stringify({type:"emergency_mode",world_id:net.room_id,mode:next}));
}

function EmergencyControls() {
  const mode=useNetworkStore(s=>{
    const me=s.getMe();
    return s.connected && me && isEmergencyVehicle(me.vehicle_id) && !me.health?.defeated &&
      me.emergency && validEmergencyReading(me,s.snapshot?.tick) ? me.emergency.mode : null;
  });
  const player=useNetworkStore(s=>s.playerId);
  const walking=useHubStore(s=>Boolean(player && s.actors[player]));
  if(mode===null || walking)return null;
  return <div className="cockpit-segments" role="group" aria-label="Emergency signals">
    {(["off","lights","wail","yelp"] as const).map(value=><button key={value} aria-label={"Emergency "+value}
      aria-pressed={mode===value} onClick={()=>sendEmergencyMode(value)}>{value.toUpperCase()}</button>)}
  </div>;
}
import { toggleTurnSignal } from "../stalks/commands";
/** Lighting detents and vertical turn-lever targets. Up is right, down is left;
 * visible arrows change direction without changing the shared vehicle masks. */
import { useInputStore } from "../../../store/input/inputStore";
import { useCockpitState } from "../useCockpitState";
import {
  VehicleFlags,
  hasFlag,
} from "../../../store/input/protocol/inputMasks";
export function LightsPanel() {
  const { current, supported } = useCockpitState(),
    vehicle = useInputStore((s) => s.input.vehicleMask),
    change = useInputStore.getState().setCockpit;
  return (
    <div className="cockpit-system">
      <div className="cockpit-segments">
        {["OFF", "AUTO", "LOW", "HIGH"].map((label, index) => (
          <button
            key={label}
            disabled={!supported}
            aria-label={`Lights ${label.toLowerCase()}`}
            aria-pressed={current.lights === index}
            onClick={() => change({ lights: index }, 6)}
          >
            {label}
          </button>
        ))}
      </div>
      <EmergencyControls />
      <div className="wheel-signals turn-signal-lever">
        <button
          aria-label="Right indicator"
          aria-pressed={hasFlag(vehicle, VehicleFlags.BLINKER_RIGHT)}
          onClick={() => toggleTurnSignal(1)}
        >
          ▲
        </button>
        <button
          aria-label="Left indicator"
          aria-pressed={hasFlag(vehicle, VehicleFlags.BLINKER_LEFT)}
          onClick={() => toggleTurnSignal(-1)}
        >
          ▼
        </button>
      </div>
    </div>
  );
}
