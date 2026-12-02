import { useEffect } from "react";
import { garageBayMotion } from "../game/preview/garageBayMotion";
import { useGarageParking } from "../game/preview/garageParkingStore";
import { useUIStore } from "../store/menus/uiStore";
import { useGameStore } from "../store/presentation/gameStore";
import { useWorldStore } from "../store/world/worldStore";
import { loadGarageAudioClip } from "./garageAudioClips";
import { createSceneAmbience, sceneAmbienceMix } from "./sceneAmbienceMixer";
import { peekVehicleAudio, unlockVehicleAudio, type SharedVehicleAudio } from "./sharedAudio";
import { useVehicleAudioSettings } from "./vehicleAudioSettings";

/** The app shell owns both beds, including the frame where the garage hands off to Harbor. */
export function SceneAmbience() {
  useEffect(() => {
    let runtime: SharedVehicleAudio | null = null;
    let player: ReturnType<typeof createSceneAmbience> | undefined;
    const update = () => {
      const audio = peekVehicleAudio();
      if (audio !== runtime) {
        runtime?.context.removeEventListener("statechange", update);
        player?.dispose();
        runtime = audio;
        player = audio ? createSceneAmbience(audio, () => loadGarageAudioClip("harbor", audio.context)) : undefined;
        runtime?.context.addEventListener("statechange", update);
      }
      if (!runtime || !player) return;
      const settings = useVehicleAudioSettings.getState();
      if (document.hidden || runtime.context.state !== "running" || !useGameStore.getState().sound ||
          !settings.enabled || settings.master === 0 || settings.ambience === 0) {
        player.silence();
        return;
      }

      const ui = useUIStore.getState(), parking = useGarageParking.getState();
      const mix = sceneAmbienceMix({
        screen: ui.screen, loading: ui.isModeLoading || ui.overlay === "team_lineup",
        holdingGarage: ui.screen === "sandbox" && parking.committingDeparture,
        outside: ui.screen === "main" && (parking.departurePhase === "outside" || parking.joining),
        shutterOpen: ui.screen === "main" && garageBayMotion.hasOpenBay(),
        harborWorld: useWorldStore.getState().map?.map_id === "harbor_gate",
      });
      player.update({ garage: mix.garage * settings.ambience, harbor: mix.harbor * settings.ambience });
    };
    const unlock = (event: Event) => {
      const settings = useVehicleAudioSettings.getState();
      if (event.isTrusted && settings.enabled && useGameStore.getState().sound) unlockVehicleAudio();
      update();
    };
    const subscriptions = [
      useUIStore.subscribe(update),
      useGarageParking.subscribe(update),
      useVehicleAudioSettings.subscribe(update),
      garageBayMotion.subscribe(update),
      useGameStore.subscribe((state, before) => { if (state.sound !== before.sound) update(); }),
      useWorldStore.subscribe((state, before) => { if (state.map?.map_id !== before.map?.map_id) update(); }),
    ];
    window.addEventListener("pointerup", unlock, { passive: true });
    window.addEventListener("keydown", unlock);
    document.addEventListener("visibilitychange", update);
    update();
    return () => {
      for (const unsubscribe of subscriptions) unsubscribe();
      window.removeEventListener("pointerup", unlock);
      window.removeEventListener("keydown", unlock);
      document.removeEventListener("visibilitychange", update);
      runtime?.context.removeEventListener("statechange", update);
      player?.dispose();
    };
  }, []);
  return null;
}
