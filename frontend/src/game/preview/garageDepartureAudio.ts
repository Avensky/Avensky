import { GARAGE_AUDIO_CLIPS, garageAudioAvailable, loadGarageAudioClip, type GarageAudioClip } from "../../audio/garageAudioClips";
import { smoothAudioParam, unlockVehicleAudio } from "../../audio/sharedAudio";
import { useVehicleAudioSettings } from "../../audio/vehicleAudioSettings";
import { createGarageRecordedEngine } from "../../audio/recordedVehicleEngine";
import type { createVehicleAudioEngine } from "../../audio/vehicleAudioEngine";
import { hasVehicleAudioProfile, vehicleAudioProfile } from "../../audio/audioProfiles";
import { freshVehicleAudioReceipt } from "../../audio/vehicleAudioTiming";
import { projectVehicleSound } from "../../audio/vehicleSoundModel";
import { useGameStore } from "../../store/presentation/gameStore";
import { useSocialStore } from "../../store/social/socialStore";
import { useNetworkStore } from "../../store/session/networkStore";
import { useUIStore } from "../../store/menus/uiStore";

type Voice = { source: AudioBufferSourceNode; gain: GainNode; stopAt?: number };

export function startGarageDepartureAudio(signal: AbortSignal, vehicleId: string) {
  if (!garageAudioAvailable || signal.aborted || !useVehicleAudioSettings.getState().enabled || !useGameStore.getState().sound) return;
  const runtime = unlockVehicleAudio();
  if (!runtime) return;
  const { context, output } = runtime;
  const profile = useSocialStore.getState().view?.profile;
  const accountId = profile?.id, characterId = profile?.active_character_id ?? null;
  const ready = new Map<GarageAudioClip, AudioBuffer>();
  const voices = new Set<Voice>();
  const recorded = createGarageRecordedEngine(vehicleId, runtime);
  const family = vehicleAudioProfile(vehicleId);
  const needsFallback = !recorded && hasVehicleAudioProfile(vehicleId) && !family.marine && !family.tracks;
  let fallback: ReturnType<typeof createVehicleAudioEngine> | undefined, loadingFallback = false;
  let buckled = false, moved = false, shutter = false, outside = false;
  let harbor: Voice | undefined, pull: Voice | undefined;
  let rpm = 900, load = 0, lastEngineTick = -1;
  const allowed = () => !signal.aborted && context.state === "running" && !document.hidden &&
    useGameStore.getState().sound && useVehicleAudioSettings.getState().enabled && useVehicleAudioSettings.getState().master > 0;

  const updateEngine = () => {
    if (!buckled || !allowed()) { recorded?.pause(); fallback?.silence(); return; }
    const settings = useVehicleAudioSettings.getState();
    recorded?.update(ready.get("engine-idle"), { rpm, load, engines: settings.engines, duck: pull && !outside ? .24 / .68 : 1 });
    if (needsFallback && !fallback && !loadingFallback) {
      loadingFallback = true;
      // Non-starter families are optional during boarding. Keep their synthesis
      // code out of the initial menu chunk, and reject late work after cancel.
      void import("../../audio/vehicleAudioEngine").then(module => {
        if (signal.aborted) return;
        fallback = module.createVehicleAudioEngine(); updateEngine();
      }).catch(() => { /* Optional engine audio never blocks entering the world. */ });
    }
    fallback?.update([{
      id: "garage-local", profile: family, position: [0, 0, 0], running: true,
      rpm, speed: 0, load, slip: 0, rolling: 0, boost: false, gear: 1, respawns: 0,
    }], { position: [0, 0, 0], forward: [0, 0, -1], up: [0, 1, 0] }, settings);
  };

  const play = (clip: GarageAudioClip, level: number, loop = false, fade = 0) => {
    const buffer = ready.get(clip);
    if (!allowed() || !buffer) return;
    const source = context.createBufferSource(), gain = context.createGain();
    source.buffer = buffer; source.loop = loop; gain.gain.value = fade ? 0 : level;
    source.connect(gain).connect(output);
    const voice = { source, gain };
    voices.add(voice);
    source.onended = () => { voices.delete(voice); source.disconnect(); gain.disconnect(); };
    source.start();
    if (fade) gain.gain.linearRampToValueAtTime(level, context.currentTime + fade);
    return voice;
  };

  const layers = () => {
    updateEngine();
    if (shutter && !harbor) harbor = play("harbor", .42, true, 1.3);
  };
  for (const clip of GARAGE_AUDIO_CLIPS) {
    if (!recorded && (clip === "engine-idle" || clip === "engine-pull")) continue;
    void loadGarageAudioClip(clip, context).then(buffer => {
      if (buffer && !signal.aborted) { ready.set(clip, buffer); layers(); }
    });
  }

  const fadeOut = (voice: Voice, duration: number) => {
    const { source, gain } = voice, now = context.currentTime;
    const stopAt = context.state === "running" ? now + duration : now;
    if (voice.stopAt !== undefined && voice.stopAt <= stopAt) return;
    voice.stopAt = stopAt;
    smoothAudioParam(gain.gain, 0, now, Math.max(.01, duration / 4));
    source.stop(stopAt);
  };
  const quiet = () => {
    for (const voice of voices) fadeOut(voice, document.hidden ? 0 : .06);
    harbor = undefined; pull = undefined;
    recorded?.pause(); fallback?.silence();
  };
  const syncSettings = () => {
    if (!allowed()) quiet();
    else {
      if (pull && pull.stopAt === undefined) smoothAudioParam(pull.gain.gain, .88 * useVehicleAudioSettings.getState().engines, context.currentTime, .04);
      layers();
    }
  };
  const removeSoundListener = useGameStore.subscribe((state, previous) => { if (state.sound !== previous.sound) syncSettings(); });
  const removeSettingsListener = useVehicleAudioSettings.subscribe(syncSettings);
  document.addEventListener("visibilitychange", syncSettings);
  signal.addEventListener("abort", () => {
    removeSoundListener(); removeSettingsListener(); document.removeEventListener("visibilitychange", syncSettings);
    recorded?.stop(); fallback?.dispose();
    for (const voice of voices) fadeOut(voice, .3);
  }, { once: true });

  return {
    footstep(side: number) { play(side === 0 ? "step-left" : "step-right", .52); },
    door() { play("door", .72); },
    buckle() { play("belt", .64); buckled = true; layers(); },
    move(speed: number, opening: boolean) {
      if (!moved && Math.abs(speed) > .45) {
        moved = true;
        // This accelerating recording remains a departure-only one-shot.
        if (recorded) pull = play("engine-pull", .88 * useVehicleAudioSettings.getState().engines);
        if (pull) pull.source.addEventListener("ended", () => { pull = undefined; if (!signal.aborted) updateEngine(); }, { once: true });
      }
      if (!outside && context.currentTime - lastEngineTick >= .05) {
        rpm = 900 + Math.min(2500, Math.abs(speed) * 250); load = Math.min(.65, Math.abs(speed) / 8);
        updateEngine(); lastEngineTick = context.currentTime;
      }
      if (opening && !shutter) { shutter = true; layers(); }
    },
    apron() {
      outside = true; rpm = 900; load = 0;
      for (const voice of voices) if (voice !== harbor) fadeOut(voice, .65);
      // Hold the same idle source while the world paints, even on a slow join.
      updateEngine();
    },
    handoff() {
      const net = useNetworkStore.getState(), ui = useUIStore.getState(), now = useSocialStore.getState().view?.profile;
      const me = net.snapshot?.entities.find(entity => entity.id === net.playerId);
      if (!recorded || !outside || !allowed() || !accountId || now?.id !== accountId ||
          (now.active_character_id ?? null) !== characterId || ui.screen !== "sandbox" || ui.isModeLoading || ui.overlay !== null ||
          net.room_id === null || !me || me.vehicle_id !== vehicleId || me.room_id !== net.room_id ||
          !freshVehicleAudioReceipt(net.connected, net.snapshot?.received_at_ms, performance.now())) return;
      const state = projectVehicleSound(me);
      if (state.running) recorded.handoff({ accountId, characterId, playerId: me.id,
        roomId: net.room_id, vehicleId, respawns: state.respawns });
    },
  };
}
