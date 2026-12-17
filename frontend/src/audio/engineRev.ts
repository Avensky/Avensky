import type { Setup } from "../vehicles/engine/engineBuild.ts";
import type { VehicleAudioSettings } from "./audioSettings.ts";
import type { SharedVehicleAudio } from "./sharedAudio.ts";
import { vehicleAudioProfile } from "./audioProfiles.ts";
import { VEHICLE_AUDIO_INTERVAL_MS } from "./vehicleAudioTiming.ts";

// A repeatable pull, lift and return to idle for comparing kits. This clock
// belongs to the workshop only. Live RPM and pedal input stay authoritative.
const duration = 2.4;
const ear = { position: [0, 0, 0], forward: [0, 0, -1], up: [0, 1, 0] } as const;
export function startEngineRev(
  runtime: SharedVehicleAudio, vehicle: string, setup: Setup,
  settings: () => VehicleAudioSettings, onError: () => void,
) {
  let stopped = false, timer: number | undefined;
  let engine: ReturnType<typeof import("./vehicleAudioEngine.ts").createVehicleAudioEngine> | undefined;
  function stop() {
    stopped = true;
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", stop);
    engine?.dispose();
    engine = undefined;
  }
  function fail() {
    if (!stopped) { stop(); onError(); }
  }
  document.addEventListener("visibilitychange", stop);
  // Keep the driving graph out of the initial menu bundle. A canceled import
  // must never start a voice after Back, Compare, a kit change or another tap.
  void import("./vehicleAudioEngine.ts").then(({ createVehicleAudioEngine }) => {
    if (stopped) return;
    const { context } = runtime;
    const profile = vehicleAudioProfile(vehicle);
    const start = context.currentTime;
    const unlockDeadline = performance.now() + 250;
    engine = createVehicleAudioEngine(() => runtime);
    function tick() {
      const t = context.currentTime - start;
      const mix = settings();
      if (stopped || document.hidden || !mix.enabled || mix.master <= 0 || mix.engines <= 0 || t >= duration)
        return stop();
      if (context.state !== "running") {
        if (context.state !== "suspended" || performance.now() > unlockDeadline) fail();
        return;
      }
      const rise = Math.max(0, Math.min(1, (t - .1) / 1.25));
      const rpm = 900 + 5600 * rise * Math.exp(-Math.max(0, t - 1.35) / .28);
      const load = t < 1.35 ? Math.min(1, rise * 7) : 0;
      const fade = Math.min(1, (duration - t) / .35);
      engine?.update([{
        id: "workshop", vehicleId: vehicle, profile, engineSetup: setup, position: [0, 0, -1],
        running: true, rpm, load, speed: 0, slip: 0, rolling: 0, boost: false, gear: 0, respawns: 0,
      }], ear, { ...mix, engines: mix.engines * fade, turbo: mix.turbo * fade, echo: 0 });
    }
    timer = window.setInterval(tick, VEHICLE_AUDIO_INTERVAL_MS);
    tick();
  }).catch(fail);
  return stop;
}
