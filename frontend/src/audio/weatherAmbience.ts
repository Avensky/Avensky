import { useEffect, useMemo, type RefObject } from "react";
import { useThree } from "@react-three/fiber";
import { useHubStore } from "../game/hub/hubStore";
import { vehiclePresentationSeconds } from "../hooks/usePhysicsInterpolator";
import { useUIStore } from "../store/menus/uiStore";
import { useGameStore } from "../store/presentation/gameStore";
import { snapshotEntity, useNetworkStore } from "../store/session/networkStore";
import { useWorldStore } from "../store/world/worldStore";
import { vehicleSystems } from "../vehicles/vehicleSystems";
import { rainShelter } from "../world/rainCover";
import { roadWetness } from "../world/weather";
import { surfaceWeatherAt, tornadoSite, tornadoSound } from "../world/tornadoTrack";
import { peekVehicleAudio } from "./sharedAudio";
import { useVehicleAudioSettings } from "./vehicleAudioSettings";
import { freshVehicleAudioReceipt } from "./vehicleAudioTiming";
import { createWeatherMixer, roadAirRush, weatherMix } from "./weatherMixer";

/** A small set of looping voices follows the listener at 10 Hz. This component
 * never unlocks a device or starts a second AudioContext. */
export function WeatherAmbience({ submerged, thunderGain }: {
  submerged: RefObject<boolean>;
  thunderGain: RefObject<number>;
}) {
  const camera = useThree(state => state.camera);
  const map = useWorldStore(s => s.map);
  const shelter = useMemo(() => rainShelter(map), [map]);
  useEffect(() => {
    let mixer: ReturnType<typeof createWeatherMixer> | undefined;
    let runtime: ReturnType<typeof peekVehicleAudio> = null;
    let drySince = 0;
    const stop = () => {
      mixer?.dispose();
      mixer = undefined;
      drySince = 0;
      thunderGain.current = 1;
    };
    const update = () => {
      const audio = peekVehicleAudio();
      if (runtime !== audio) { stop(); runtime = audio; }
      const { connected, snapshot, playerId } = useNetworkStore.getState();
      const game = useGameStore.getState(), settings = useVehicleAudioSettings.getState();
      const ui = useUIStore.getState(), now = performance.now();
      if (!audio || audio.context.state !== "running" || document.hidden || submerged.current ||
          !game.sound || !settings.enabled || !settings.master || !settings.ambience ||
          ui.screen !== "sandbox" || ui.isModeLoading || ui.overlay !== null ||
          !snapshot || !freshVehicleAudioReceipt(connected, snapshot.received_at_ms, now)) {
        stop();
        return;
      }

      const seconds = vehiclePresentationSeconds(snapshot);
      const { x, y, z } = camera.position;
      const site = tornadoSite(map);
      const { rain, windMps } = surfaceWeatherAt(site, seconds, x, z, y, map);
      const funnel = tornadoSound(site, seconds, x, z, y);
      const car = snapshotEntity(snapshot, playerId);
      const driving = car?.vehicle_id && vehicleSystems(car.vehicle_id) === "road" &&
        !car.health?.defeated && !useHubStore.getState().actors[playerId] ? car : undefined;
      const rolling = driving && driving.speed > 2 && driving.wheels?.some(wheel => wheel.grounded) ? driving : undefined;
      const wetness = rolling && shelter(...rolling.position) === "street"
        ? roadWetness(seconds, rolling.position[0], rolling.position[2]) : 0;
      const roadRush = rolling ? roadAirRush(rolling.speed, rolling.drafting?.strength) : 0;
      const input = {
        rain, windMps, funnel, surface: shelter(x, y, z), cabin: Boolean(driving && game.camera === "FIRST_PERSON"),
        wetness, roadRush, speed: rolling?.speed ?? 0, ambience: settings.ambience, tires: settings.tires,
      };
      if (rain > 0 || windMps > 2 || wetness > 0 || funnel > 0 || roadRush > 0) {
        mixer ??= createWeatherMixer(audio);
        drySince = 0;
      } else if (mixer) {
        if (!drySince) drySince = now;
        else if (now - drySince > 900) { mixer.dispose(); mixer = undefined; }
      }
      thunderGain.current = mixer?.update(input) ?? weatherMix(input).thunder;
    };

    const timer = window.setInterval(update, 100);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
      stop();
    };
  }, [camera, map, shelter, submerged, thunderGain]);
  return null;
}
