import { useEffect, useRef } from "react";
import { useGameStore } from "../store/presentation/gameStore";
import { useVehicleTelemetryStore } from "../store/telemetry/vehicleTelemetryStore";
import type { engineDisplayState } from "../ui/engineDisplayState";
import { starterRelayAudio } from "../ui/Cockpit/starterRelayAudio";
import { useVehicleAudioSettings } from "./vehicleAudioSettings";

/** A deliberate key press unlocks audio. Only the server can start the motor. */
export function useIgnitionSound(state: ReturnType<typeof engineDisplayState>, heldStart: boolean) {
  const owner = useRef(Symbol("ignition"));
  const vehicle = useVehicleTelemetryStore(s => s.data.vehicleId);
  const sound = useGameStore(s => s.sound);
  const level = useVehicleAudioSettings(s => s.enabled && s.master > 0 ? s.engines : 0);
  useEffect(() => {
    const id = owner.current;
    const cancel = () => starterRelayAudio.setCranking(id, false);
    document.addEventListener("visibilitychange", cancel);
    return () => {
      document.removeEventListener("visibilitychange", cancel);
      cancel();
    };
  }, [vehicle]);
  useEffect(() => {
    starterRelayAudio.setCranking(
      owner.current, state === "cranking" && heldStart, state === "running",
      sound && !document.hidden ? level : 0,
    );
  }, [state, heldStart, sound, level, vehicle]);
  return () => {
    if (sound && level > 0) starterRelayAudio.unlock();
  };
}
